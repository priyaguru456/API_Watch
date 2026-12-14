import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServiceMetrics, handleMetricsRequest } from '../packages/shared/src/metrics.js';

const EXPECTED_ALERTS = [
  'ApiWatchQueueBacklog',
  'ApiWatchSchedulerLag',
  'ApiWatchMissingHeartbeat',
  'ApiWatchHighErrorRate',
  'ApiWatchDatabaseSaturation',
  'ApiWatchPartitionJobFailure',
  'ApiWatchNotificationFailures',
  'ApiWatchCertificateExpirySoon',
  'ApiWatchDeadMansSwitch',
];

const WEBHOOK_ALERTS_URL = process.env.ALERT_WEBHOOK_ALERTS_URL || 'http://localhost:9095/alerts';
const TIMEOUT_MS = parseInt(process.env.ALERT_DRILL_TIMEOUT_MS || '90000', 10);

function startMetricsServer(port, metrics) {
  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/metrics') {
      await handleMetricsRequest(metrics, req, res, { allowPublic: true });
      return;
    }
    if (urlPath === '/health') {
      // Return 503 intentionally to trigger Dead Man's Switch
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'unhealthy', drill: true }));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  return new Promise((resolve, reject) => {
    server.listen(port, '0.0.0.0', () => resolve(server));
    server.once('error', reject);
  });
}

async function runAlertDrill() {
  const apiMetrics = createServiceMetrics('apiwatch-api', { registerDefaultMetrics: false });
  const workerMetrics = createServiceMetrics('apiwatch-worker', { registerDefaultMetrics: false });

  // Seed breach values across all 8 alert rules
  const triggerBreaches = () => {
    // 1. Queue backlog (> 50)
    workerMetrics.queueDepth.set({ queue: 'service-checks', state: 'waiting' }, 75);
    // 2. Scheduler lag (> 30s)
    workerMetrics.schedulerLagSeconds.set(45);
    // 3. Missing heartbeat (> 60s old)
    workerMetrics.workerHeartbeatTimestampSeconds.set(
      { worker_id: 'drill-worker-1', region: 'us-east-1' },
      Math.floor(Date.now() / 1000) - 180
    );
    // 4. High 5xx error rate (> 5% and >= 3 errors in 1m)
    apiMetrics.httpRequestsTotal.inc({ method: 'GET', route: '/drill', status_code: '200' }, 5);
    apiMetrics.httpRequestsTotal.inc({ method: 'GET', route: '/drill', status_code: '500' }, 5);
    apiMetrics.httpErrorsTotal.inc({ method: 'GET', route: '/drill', status_code: '500' }, 5);
    // 5. DB saturation (> 80% active or db_up == 0)
    apiMetrics.dbUp.set(0);
    apiMetrics.dbPoolConnections.set({ state: 'active' }, 9);
    apiMetrics.dbPoolConnections.set({ state: 'total' }, 10);
    // 6. Partition job failure
    workerMetrics.partitionJobRunsTotal.inc({ table: 'check_results', status: 'failure' }, 1);
    // 7. Notification failures
    workerMetrics.notificationsTotal.inc({ channel_type: 'SLACK', status: 'failure' }, 1);
    // 8. Certificate expiry soon (< 14 days)
    workerMetrics.tlsCertificateExpirySeconds.set({ host: 'api.apiwatch.local' }, 86400);
  };

  triggerBreaches();
  const pulseTimer = setInterval(triggerBreaches, 5000);

  const apiServer = await startMetricsServer(5000, apiMetrics);
  const workerServer = await startMetricsServer(5002, workerMetrics);

  const startedAt = Date.now();
  const firedAlerts = new Map();

  try {
    while (Date.now() - startedAt < TIMEOUT_MS) {
      try {
        const res = await fetch(WEBHOOK_ALERTS_URL);
        if (res.ok) {
          const data = await res.json();
          for (const event of data.events || []) {
            for (const alert of event.alerts || []) {
              const name = alert.labels?.alertname;
              if (name && alert.status === 'firing' && !firedAlerts.has(name)) {
                firedAlerts.set(name, {
                  alertname: name,
                  severity: alert.labels?.severity || 'unknown',
                  receivedAt: event.receivedAt,
                });
              }
            }
          }
        }
      } catch {
        // Retry until webhook receiver is reachable
      }

      const missing = EXPECTED_ALERTS.filter((a) => !firedAlerts.has(a));
      if (missing.length === 0) {
        return {
          ok: true,
          elapsedMs: Date.now() - startedAt,
          triggeredCount: firedAlerts.size,
          alerts: Array.from(firedAlerts.values()),
        };
      }

      await new Promise((r) => setTimeout(r, 3000));
    }

    const missing = EXPECTED_ALERTS.filter((a) => !firedAlerts.has(a));
    throw new Error(
      `Timed out after ${TIMEOUT_MS}ms waiting for alerts: ${missing.join(', ')}. Received: ${Array.from(firedAlerts.keys()).join(', ')}`
    );
  } finally {
    clearInterval(pulseTimer);
    apiServer.close();
    workerServer.close();
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  runAlertDrill()
    .then((result) => {
      console.info(JSON.stringify(result, null, 2));
      return result;
    })
    .catch((err) => {
      console.error('Alert drill failed:', err.message);
      process.exit(1);
    });
}
