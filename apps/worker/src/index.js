import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '@apiwatch/shared';
import { prisma } from '@apiwatch/db';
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
import { deliverChannelNotification, buildAckUrl, generateWebhookSignature } from './alerting/delivery.js';
import { EscalationEngine } from './alerting/escalation-engine.js';
import { resolveOnCallUser } from './alerting/on-call.js';
import { PartitionManager } from './rollups/partition-manager.js';
import { RollupEngine, calculatePercentile } from './rollups/rollup-engine.js';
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
let driftDetector = null;

export async function startWorkerService(options = {}) {
  const redisUrl = options.redisUrl || env.REDIS_URL || 'redis://localhost:6380';
  // BullMQ joins prefix with ':' internally, so strip trailing ':' to produce apiwatch:<queue>:... keys.
  const bullmqPrefix = (options.bullmqPrefix || env.REDIS_KEY_PREFIX || 'apiwatch:').replace(/:+$/, '') || 'apiwatch';
  redisConnection = options.connection || new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });

  const queue = options.queue || new Queue(SERVICE_CHECKS_QUEUE, {
    connection: redisConnection,
    prefix: bullmqPrefix,
  });

  // 1. Leader election for the scheduler
  leaderElector = new LeaderElector({
    redis: redisConnection,
    workerId: options.workerId,
  });

  // 2. Service Scheduler (enqueues due checks when leader)
  schedulerInstance = new ServiceScheduler({
    db: options.db || prisma,
    queue,
    leaderElector,
    tickIntervalMs: options.tickIntervalMs || 1000,
  });

  // Start leader election & scheduler
  leaderElector.start(5000);
  schedulerInstance.start();

  // 3. Check Worker (executes jobs with configurable concurrency)
  workerInstance = createCheckWorker({
    ...options,
    connection: redisConnection,
  });

  // 4. Transactional Outbox Relay & Automation Worker
  const db = options.db || prisma;
  const automationsQueue = new Queue(AUTOMATIONS_QUEUE, {
    connection: redisConnection,
    prefix: bullmqPrefix,
  });
  const automationEngine = new AutomationEngine({ db });
  outboxRelay = new OutboxRelay({
    db,
    queue: automationsQueue,
    pollIntervalMs: options.outboxPollIntervalMs || 2000,
  });
  outboxRelay.start();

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

  // 5. GitOps Drift Detector (checks CODE-managed resources against syncHash)
  driftDetector = new DriftDetector({
    db,
    leaderElector,
    intervalMs: options.driftIntervalMs || 60000,
  });
  driftDetector.start();

  return {
    worker: workerInstance.worker,
    scheduler: schedulerInstance,
    leaderElector,
    outboxRelay,
    automationsWorker,
    driftDetector,
    connection: redisConnection,
  };
}

// Graceful worker shutdown handler
export async function handleShutdown(signal = 'SIGTERM') {
  logger.info(`Received ${signal}. Shutting down worker and scheduler gracefully...`);
  try {
    if (outboxRelay) {
      outboxRelay.stop();
    }
    if (driftDetector) {
      driftDetector.stop();
    }
    if (automationsWorker) {
      await automationsWorker.close();
    }
    if (schedulerInstance) {
      schedulerInstance.stop();
    }
    if (leaderElector) {
      await leaderElector.release();
    }
    if (workerInstance) {
      await workerInstance.close();
    }
    if (redisConnection) {
      await redisConnection.quit();
    }
    await prisma.$disconnect();
    logger.info('APIWatch Worker shutdown complete.');
    if (process.env.NODE_ENV !== 'test') {
      process.exit(0);
    }
  } catch (err) {
    logger.error({ err }, 'Error during worker shutdown');
    if (process.env.NODE_ENV !== 'test') {
      process.exit(1);
    }
  }
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

// Auto-start in standard execution
if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  startWorkerService().catch((err) => {
    logger.error({ err }, 'Fatal error starting APIWatch Worker');
    process.exit(1);
  });
}
