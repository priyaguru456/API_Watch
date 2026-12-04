import { Queue } from 'bullmq';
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

export const MONITOR_QUEUE_NAME = 'monitor-checks';
export {
  SERVICE_CHECKS_QUEUE,
  DLQ_QUEUE_NAME,
  ALERT_NOTIFICATIONS_QUEUE,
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
};

let workerInstance = null;
let schedulerInstance = null;
let leaderElector = null;
let redisConnection = null;

export async function startWorkerService(options = {}) {
  const redisUrl = options.redisUrl || env.REDIS_URL || 'redis://localhost:6379';
  redisConnection = options.connection || new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });

  const queue = options.queue || new Queue(SERVICE_CHECKS_QUEUE, {
    connection: redisConnection,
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

  return {
    worker: workerInstance.worker,
    scheduler: schedulerInstance,
    leaderElector,
    connection: redisConnection,
  };
}

// Graceful worker shutdown handler
export async function handleShutdown(signal = 'SIGTERM') {
  logger.info(`Received ${signal}. Shutting down worker and scheduler gracefully...`);
  try {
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
