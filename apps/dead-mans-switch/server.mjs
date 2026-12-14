import http from 'node:http';
import { fileURLToPath } from 'node:url';

const DEFAULT_PORT = parseInt(process.env.DMS_PORT || '5003', 10);
const DEFAULT_TARGET_URL = process.env.TARGET_HEALTH_URL || 'http://localhost:5000/health';
const DEFAULT_WEBHOOK_URL = process.env.DMS_ALERT_WEBHOOK_URL || 'http://localhost:9095/webhook';
const DEFAULT_INTERVAL_MS = parseInt(process.env.DMS_POLL_INTERVAL_MS || '10000', 10);
const DEFAULT_TIMEOUT_MS = parseInt(process.env.DMS_TIMEOUT_MS || '5000', 10);
const DEFAULT_FAILURE_THRESHOLD = parseInt(process.env.DMS_FAILURE_THRESHOLD || '2', 10);

/**
 * Independent Dead Man's Switch checker.
 * Polls the public health endpoint on a fixed interval and fires an Alertmanager-compatible
 * webhook when consecutive failures reach `failureThreshold` (and a resolved webhook on recovery).
 */
export function createDeadMansSwitch({
  targetUrl = DEFAULT_TARGET_URL,
  alertWebhookUrl = DEFAULT_WEBHOOK_URL,
  intervalMs = DEFAULT_INTERVAL_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  failureThreshold = DEFAULT_FAILURE_THRESHOLD,
  fetchImpl = globalThis.fetch,
} = {}) {
  const state = {
    targetUrl,
    alertWebhookUrl,
    up: 1,
    consecutiveFailures: 0,
    alertActive: false,
    lastStatus: null,
    lastError: null,
    lastCheckedAt: null,
    lastDurationSeconds: 0,
    alertsSentTotal: 0,
    checksTotal: 0,
    timer: null,
  };

  async function sendWebhook(status, reason) {
    if (!alertWebhookUrl) return false;
    const payload = {
      status,
      alerts: [
        {
          status,
          labels: {
            alertname: 'ApiWatchDeadMansSwitch',
            severity: 'critical',
            service: 'apiwatch-dead-mans-switch',
          },
          annotations: {
            summary:
              status === 'firing'
                ? `Dead man's switch: ${targetUrl} is unreachable`
                : `Dead man's switch recovered: ${targetUrl} is healthy`,
            description: reason || `Health check ${status} for ${targetUrl}`,
          },
          startsAt: new Date().toISOString(),
        },
      ],
    };

    try {
      const res = await fetchImpl(alertWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      state.alertsSentTotal += 1;
      return res.ok;
    } catch {
      return false;
    }
  }

  async function checkOnce() {
    const start = process.hrtime.bigint();
    state.checksTotal += 1;
    let healthy = false;
    let reason = '';

    try {
      const res = await fetchImpl(targetUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(timeoutMs),
      });
      state.lastStatus = res.status;
      if (res.ok) {
        healthy = true;
        state.lastError = null;
      } else {
        reason = `HTTP ${res.status}`;
        state.lastError = reason;
      }
    } catch (err) {
      state.lastStatus = 0;
      reason = err instanceof Error ? err.message : String(err);
      state.lastError = reason;
    }

    state.lastDurationSeconds = Number(process.hrtime.bigint() - start) / 1e9;
    state.lastCheckedAt = new Date().toISOString();

    if (healthy) {
      state.up = 1;
      const wasAlerting = state.alertActive;
      state.consecutiveFailures = 0;
      if (wasAlerting) {
        state.alertActive = false;
        await sendWebhook('resolved', 'Public health endpoint recovered');
      }
    } else {
      state.up = 0;
      state.consecutiveFailures += 1;
      if (!state.alertActive && state.consecutiveFailures >= failureThreshold) {
        state.alertActive = true;
        await sendWebhook(
          'firing',
          `Public health endpoint failed ${state.consecutiveFailures} consecutive check(s): ${reason}`
        );
      }
    }

    return {
      healthy,
      up: state.up,
      consecutiveFailures: state.consecutiveFailures,
      alertActive: state.alertActive,
      lastStatus: state.lastStatus,
      lastError: state.lastError,
    };
  }

  function renderMetrics() {
    return [
      '# HELP apiwatch_dms_up Whether the monitored public health endpoint is up (1) or down (0)',
      '# TYPE apiwatch_dms_up gauge',
      `apiwatch_dms_up{target="${targetUrl}"} ${state.up}`,
      '# HELP apiwatch_dms_consecutive_failures Consecutive failed health checks',
      '# TYPE apiwatch_dms_consecutive_failures gauge',
      `apiwatch_dms_consecutive_failures{target="${targetUrl}"} ${state.consecutiveFailures}`,
      '# HELP apiwatch_dms_last_check_duration_seconds Duration of the last health check in seconds',
      '# TYPE apiwatch_dms_last_check_duration_seconds gauge',
      `apiwatch_dms_last_check_duration_seconds{target="${targetUrl}"} ${state.lastDurationSeconds}`,
      '# HELP apiwatch_dms_alerts_sent_total Total alert webhooks emitted by the dead mans switch',
      '# TYPE apiwatch_dms_alerts_sent_total counter',
      `apiwatch_dms_alerts_sent_total{target="${targetUrl}"} ${state.alertsSentTotal}`,
      '',
    ].join('\n');
  }

  function createHttpServer() {
    return http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (req.method === 'GET' && urlPath === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: state.up ? 'ok' : 'degraded',
            service: 'dead-mans-switch',
            targetUrl: state.targetUrl,
            up: state.up,
            consecutiveFailures: state.consecutiveFailures,
            alertActive: state.alertActive,
            lastStatus: state.lastStatus,
            lastError: state.lastError,
            lastCheckedAt: state.lastCheckedAt,
          })
        );
        return;
      }

      if (req.method === 'GET' && urlPath === '/metrics') {
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
        res.end(renderMetrics());
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });
  }

  function start() {
    if (state.timer) return;
    checkOnce().catch(() => {});
    state.timer = setInterval(() => {
      checkOnce().catch(() => {});
    }, intervalMs);
    if (state.timer.unref) state.timer.unref();
  }

  function stop() {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
  }

  return {
    state,
    checkOnce,
    renderMetrics,
    createHttpServer,
    start,
    stop,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const dms = createDeadMansSwitch();
  const server = dms.createHttpServer();
  dms.start();
  server.listen(DEFAULT_PORT, '0.0.0.0', () => {
    console.info(
      `[DeadMansSwitch] Polling ${dms.state.targetUrl} every ${DEFAULT_INTERVAL_MS}ms; HTTP on :${DEFAULT_PORT}`
    );
  });
  const shutdown = () => {
    dms.stop();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
