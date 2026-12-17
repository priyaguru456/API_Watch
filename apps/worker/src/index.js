import http from 'node:http';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import {
  createServiceMetrics,
  env,
  handleMetricsRequest,
  isMainModule,
  sampleDbPoolMetrics,
  sampleRedisLatency,
  setActiveMetrics,
  validateEnvOrExit,
  workerEnvSchema,
} from '@apiwatch/shared';
import { setSsrfBlockListener } from '@apiwatch/ssrf-guard';
import { checkDatabaseHealth, prisma } from '@apiwatch/db';
import { logger } from './logger.js';
import { LeaderElector } from './scheduler/leader.js';
import { ServiceScheduler, SERVICE_CHECKS_QUEUE } from './scheduler/scheduler.js';
import { createCheckWorker } from './worker.js';
import { processServiceCheck } from './service-processor.js';
import { processMonitorCheck } from './processor.js';
import { DeadLetterQueueManager, DLQ_QUEUE_NAME } from './dlq.js';
import { WorkerHeartbeat } from './heartbeat.js';
import { OutboxRelay, AUTOMATIONS_QUEUE } from './automations/outbox-relay.js';
import { AutomationEngine } from './automations/automation-engine.js';
import {
  ALERT_NOTIFICATIONS_QUEUE,
  processAlertNotification,
  checkMaintenanceWindowSuppression,
  checkQuietHoursSuppression,
} from './alerting/alert-processor.js';
import {
  deliverChannelNotification,
  buildAckUrl,
  generateWebhookSignature,
} from './alerting/delivery.js';
import { EscalationEngine } from './alerting/escalation-engine.js';
import { resolveOnCallUser } from './alerting/on-call.js';
import { PartitionManager } from './rollups/partition-manager.js';
import { RollupEngine, calculatePercentile } from './rollups/rollup-engine.js';
import { MetricRollupEngine } from './rollups/metric-rollup-engine.js';
import { MetricAlertEvaluator } from './alerting/metric-alert-evaluator.js';
import { DriftDetector } from './sync/drift-detector.js';
import { runOverdueActionItemRemindersJob } from './postmortems/postmortem-jobs.js';

export const MONITOR_QUEUE_NAME = 'monitor-checks';
export {
  SERVICE_CHECKS_QUEUE,
  AUTOMATIONS_QUEUE,
  DLQ_QUEUE_NAME,
  ALERT_NOTIFICATIONS_QUEUE,
  OutboxRelay,
  AutomationEngine,
  LeaderElector,
  ServiceScheduler,
  createCheckWorker,
  WorkerHeartbeat,
  DeadLetterQueueManager,
  processServiceCheck,
  processMonitorCheck,
  processAlertNotification,
  checkMaintenanceWindowSuppression,
  checkQuietHoursSuppression,
  deliverChannelNotification,
  buildAckUrl,
  generateWebhookSignature,
  EscalationEngine,
  resolveOnCallUser,
  PartitionManager,
  RollupEngine,
  MetricRollupEngine,
  MetricAlertEvaluator,
  calculatePercentile,
  DriftDetector,
  runOverdueActionItemRemindersJob,
};

let workerInstance = null;
let schedulerInstance = null;
let leaderElector = null;
let redisConnection = null;
let outboxRelay = null;
let automationsWorker = null;
let alertWorker = null;
let driftDetector = null;
let activeQueue = null;
let activeDlqQueue = null;
let workerMetricsInstance = null;
let metricLoopTimer = null;

export function getWorkerMetrics() {
  if (!workerMetricsInstance) {
    workerMetricsInstance = createServiceMetrics('apiwatch-worker');
  }
  return workerMetricsInstance;
}

export async function startWorkerService(options = {}) {
  const workerMetrics = options.metrics || getWorkerMetrics();
  workerMetricsInstance = workerMetrics;
  setActiveMetrics(workerMetrics);
  setSsrfBlockListener((code) => {
    workerMetrics.ssrfBlocksTotal.inc({ reason: code || 'SSRF_BLOCKED' });
  });

  const workerMode = options.workerMode || process.env.WORKER_MODE || 'all';
  const runScheduler = workerMode === 'all' || workerMode === 'scheduler';
  const runWorkers = workerMode === 'all' || workerMode === 'worker';

  const redisUrl = options.redisUrl || env.REDIS_URL || 'redis://localhost:6380';
  // BullMQ joins prefix with ':' internally, so strip trailing ':' to produce apiwatch:<queue>:... keys.
  const bullmqPrefix =
    (options.bullmqPrefix || env.REDIS_KEY_PREFIX || 'apiwatch:').replace(/:+$/, '') || 'apiwatch';
  redisConnection =
    options.connection ||
    new Redis(redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

  const queue =
    options.queue ||
    new Queue(SERVICE_CHECKS_QUEUE, {
      connection: redisConnection,
      prefix: bullmqPrefix,
    });
  activeQueue = queue;
  activeDlqQueue =
    options.dlqQueue ||
    new Queue(DLQ_QUEUE_NAME, {
      connection: redisConnection,
      prefix: bullmqPrefix,
    });

  const db = options.db || prisma;

  if (runScheduler) {
    // 1. Leader election for the scheduler
    leaderElector = new LeaderElector({
      redis: redisConnection,
      workerId: options.workerId,
    });

    // 2. Service Scheduler (enqueues due checks when leader)
    schedulerInstance = new ServiceScheduler({
      db,
      queue,
      leaderElector,
      tickIntervalMs: options.tickIntervalMs || 1000,
    });

    // Start leader election & scheduler
    leaderElector.start(5000);
    schedulerInstance.start();

    // 4. Transactional Outbox Relay
    const automationsQueue = new Queue(AUTOMATIONS_QUEUE, {
      connection: redisConnection,
      prefix: bullmqPrefix,
    });
    outboxRelay = new OutboxRelay({
      db,
      queue: automationsQueue,
      pollIntervalMs: options.outboxPollIntervalMs || 2000,
    });
    outboxRelay.start();

    // 5. GitOps Drift Detector (checks CODE-managed resources against syncHash)
    driftDetector = new DriftDetector({
      db,
      leaderElector,
      intervalMs: options.driftIntervalMs || 60000,
    });
    driftDetector.start();
  }

  if (runWorkers) {
    const alertQueue =
      options.alertQueue ||
      new Queue(ALERT_NOTIFICATIONS_QUEUE, {
        connection: redisConnection,
        prefix: bullmqPrefix,
      });

    // 3. Check Worker (executes jobs with configurable concurrency)
    workerInstance = createCheckWorker({
      ...options,
      connection: redisConnection,
      alertQueue,
    });

    const automationEngine = new AutomationEngine({ db });
    automationsWorker = new Worker(
      AUTOMATIONS_QUEUE,
      async (job) => {
        if (job.name === 'domain-event' && job.data) {
          return automationEngine.processEvent(job.data);
        }
        return null;
      },
      { connection: redisConnection, prefix: bullmqPrefix, concurrency: 5 }
    );

    alertWorker = new Worker(
      ALERT_NOTIFICATIONS_QUEUE,
      async (job) => processAlertNotification(job, { db }),
      { connection: redisConnection, prefix: bullmqPrefix, concurrency: 5 }
    );

    const metricRollupEngine = new MetricRollupEngine({ db, redis: redisConnection });
    const metricAlertEvaluator = new MetricAlertEvaluator({ db, alertQueue });
    const metricsPartitionMgr = new PartitionManager({ db, tableName: 'metrics' });
    metricsPartitionMgr.ensurePartitionsExist().catch(() => {});

    metricLoopTimer = setInterval(async () => {
      try {
        await metricRollupEngine.runAll();
        await metricAlertEvaluator.evaluateAll();
      } catch (err) {
        logger.warn({ err }, 'Periodic metric rollup/alert loop error');
      }
    }, options.metricLoopIntervalMs || 30_000);
    if (metricLoopTimer.unref) metricLoopTimer.unref();
  }

  return {
    worker: workerInstance?.worker || null,
    scheduler: schedulerInstance,
    leaderElector,
    outboxRelay,
    automationsWorker,
    driftDetector,
    connection: redisConnection,
  };
}

// Graceful worker shutdown handler
export async function handleShutdown(
  signal = 'SIGTERM',
  { exit = process.env.NODE_ENV !== 'test', skipDbDisconnect = false } = {}
) {
  logger.info(`Received ${signal}. Shutting down worker and scheduler gracefully...`);
  try {
    if (metricLoopTimer) {
      clearInterval(metricLoopTimer);
      metricLoopTimer = null;
    }
    if (outboxRelay) {
      outboxRelay.stop();
      outboxRelay = null;
    }
    if (driftDetector) {
      driftDetector.stop();
      driftDetector = null;
    }
    if (automationsWorker) {
      await automationsWorker.close();
      automationsWorker = null;
    }
    if (alertWorker) {
      await alertWorker.close();
      alertWorker = null;
    }
    if (schedulerInstance) {
      schedulerInstance.stop();
      schedulerInstance = null;
    }
    if (leaderElector) {
      await leaderElector.release();
      leaderElector = null;
    }
    if (workerInstance) {
      await workerInstance.close();
      workerInstance = null;
    }
    activeQueue = null;
    activeDlqQueue = null;
    if (redisConnection) {
      if (redisConnection.status !== 'wait' && redisConnection.status !== 'end') {
        await redisConnection.quit().catch(() => redisConnection.disconnect());
      }
      redisConnection = null;
    }
    if (!skipDbDisconnect) {
      await prisma.$disconnect().catch(() => {});
    }
    logger.info('APIWatch Worker shutdown complete.');
    if (exit) {
      process.exit(0);
    }
  } catch (err) {
    logger.error({ err }, 'Error during worker shutdown');
    if (exit) {
      process.exit(1);
    }
  }
}

/**
 * Creates the worker HTTP health/readiness server without listening.
 * @param {object} [options]
 * @returns {import('node:http').Server}
 */
export function createApp(options = {}) {
  const db = options.db || prisma;
  const workerMetrics = options.metrics || getWorkerMetrics();
  return http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && urlPath === '/metrics') {
      await handleMetricsRequest(workerMetrics, req, res, {
        onBeforeScrape: async () => {
          const activeRedis = options.connection || redisConnection;
          await Promise.all([
            sampleDbPoolMetrics(db, workerMetrics),
            sampleRedisLatency(activeRedis, workerMetrics),
          ]);
          const q = options.queue || activeQueue;
          if (q && typeof q.getJobCounts === 'function') {
            try {
              const counts = await q.getJobCounts('waiting', 'active', 'delayed', 'failed');
              for (const [state, count] of Object.entries(counts)) {
                workerMetrics.queueDepth.set(
                  { queue: q.name || SERVICE_CHECKS_QUEUE, state },
                  Number(count || 0)
                );
              }
            } catch {
              // Ignore transient queue count errors
            }
          }
          const dq = options.dlqQueue || activeDlqQueue;
          if (dq && typeof dq.getJobCounts === 'function') {
            try {
              const counts = await dq.getJobCounts('waiting', 'delayed', 'failed');
              const total =
                Number(counts.waiting || 0) +
                Number(counts.delayed || 0) +
                Number(counts.failed || 0);
              workerMetrics.dlqSize.set({ queue: dq.name || DLQ_QUEUE_NAME }, total);
            } catch {
              // Ignore transient DLQ count errors
            }
          }
        },
      });
      return;
    }

    if (req.method === 'GET' && urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'healthy',
          service: 'apiwatch-worker',
          uptime: Math.floor(process.uptime()),
          timestamp: new Date().toISOString(),
        })
      );
      return;
    }

    if (req.method === 'GET' && urlPath === '/ready') {
      const dbResult = await checkDatabaseHealth(db);
      let redisHealthy = false;
      let redisError;
      const activeRedis = options.connection || redisConnection;
      if (activeRedis && typeof activeRedis.ping === 'function') {
        try {
          const pong = await activeRedis.ping();
          redisHealthy = pong === 'PONG';
        } catch (err) {
          redisError = err instanceof Error ? err.message : String(err);
        }
      } else if (options.startWorker === false) {
        redisHealthy = true;
      } else {
        redisError = 'Redis connection not initialized';
      }

      const ready = dbResult.isHealthy && redisHealthy;
      res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: ready ? 'ready' : 'unhealthy',
          checks: {
            database: {
              status: dbResult.isHealthy ? 'healthy' : 'unhealthy',
              ...(dbResult.error ? { error: dbResult.error } : {}),
            },
            redis: {
              status: redisHealthy ? 'healthy' : 'unhealthy',
              ...(redisError ? { error: redisError } : {}),
            },
          },
          timestamp: new Date().toISOString(),
        })
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });
}

export async function stopServer(server, options = {}) {
  if (server && server.listening) {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
  await handleShutdown('STOP', { exit: false, skipDbDisconnect: Boolean(options.db) });
}

export async function startServer(options = {}) {
  const parsedEnv = validateEnvOrExit('worker', workerEnvSchema, options.env ?? process.env);
  const port = options.port ?? parsedEnv.WORKER_PORT ?? 5002;
  const host = options.host ?? parsedEnv.HOST ?? '0.0.0.0';

  let workerContext = null;
  if (options.startWorker !== false) {
    workerContext = await startWorkerService(options);
  }

  const app = createApp(options);
  const server = await new Promise((resolve, reject) => {
    app.listen(port, host, () => resolve(app));
    app.once('error', reject);
  });

  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : port;

  return {
    app,
    server,
    port: boundPort,
    workerContext,
    stop: () => stopServer(server, options),
  };
}

if (isMainModule(import.meta.url)) {
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));

  startServer().catch((err) => {
    logger.error({ err }, 'Fatal error starting APIWatch Worker');
    process.exit(1);
  });
}
