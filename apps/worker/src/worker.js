import { Worker, Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { env, generateProbeToken, getActiveMetrics } from '@apiwatch/shared';
import { prisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import { logger } from './logger.js';
import { processServiceCheck } from './service-processor.js';
import { processMonitorCheck } from './processor.js';
import { executeWorkflow } from './workflows/workflow-engine.js';
import { executeBrowserMonitorRun } from './browser/browser-processor.js';
import { DeadLetterQueueManager, DLQ_QUEUE_NAME } from './dlq.js';
import { WorkerHeartbeat } from './heartbeat.js';
import { EscalationEngine } from './alerting/escalation-engine.js';

export const SERVICE_CHECKS_QUEUE = 'service-checks';

/**
 * Creates BullMQ worker, DLQ manager, and worker heartbeat with configurable concurrency.
 */
export function createCheckWorker(options = {}) {
  const db = options.db || prisma;
  const vault = options.vault || createVaultService({ db });
  const redisUrl = options.redisUrl || env.REDIS_URL || 'redis://localhost:6380';
  // BullMQ joins prefix with ':' internally, so strip trailing ':' to produce apiwatch:<queue>:... keys.
  const bullmqPrefix =
    (options.bullmqPrefix || env.REDIS_KEY_PREFIX || 'apiwatch:').replace(/:+$/, '') || 'apiwatch';
  const concurrency = options.concurrency || parseInt(process.env.WORKER_CONCURRENCY || '10', 10);
  const workerId = options.workerId || `worker-${process.pid}-${Date.now().toString(36)}`;
  const region = options.region || process.env.WORKER_REGION || 'us-east-1';
  const queueName =
    options.queueName ||
    (options.useRegionalQueue ? `${SERVICE_CHECKS_QUEUE}-${region}` : SERVICE_CHECKS_QUEUE);
  const probeToken =
    options.probeToken || generateProbeToken({ probeId: workerId, regionCode: region });

  let connection = options.connection;
  if (!connection) {
    connection = new Redis(redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    connection.on('error', (err) => {
      logger.error({ err }, 'Worker Redis connection error');
    });
  }

  // DLQ Queue
  let dlqQueue = options.dlqQueue;
  if (!dlqQueue) {
    dlqQueue = new Queue(DLQ_QUEUE_NAME, { connection, prefix: bullmqPrefix });
  }
  const dlq = new DeadLetterQueueManager({ dlqQueue });

  // Worker Heartbeat per probe
  const heartbeat = new WorkerHeartbeat({
    redis: connection,
    workerId,
    region,
    db,
    intervalMs: options.heartbeatIntervalMs || 10000,
    ttlSeconds: options.heartbeatTtlSeconds || 30,
  });

  const escalationEngine =
    options.escalationEngine ||
    (options.alertQueue ? new EscalationEngine({ db, alertQueue: options.alertQueue }) : null);

  // BullMQ Worker per region queue
  const worker = new Worker(
    queueName,
    async (job) => {
      heartbeat.incrementActive();
      const metrics = getActiveMetrics();
      if (metrics) {
        metrics.workerActiveJobs.set({ worker_id: workerId, region }, heartbeat.activeJobs);
        if (job.timestamp) {
          const waitSec = Math.max(0, (Date.now() - job.timestamp) / 1000);
          metrics.queueJobWaitSeconds.observe({ queue: queueName }, waitSec);
        }
      }
      const jobStart = process.hrtime.bigint();
      const jobType = job.data?.browserMonitorId
        ? 'browser_monitor'
        : job.data?.workflowId
          ? 'workflow'
          : job.data?.serviceId
            ? 'service_check'
            : 'monitor_check';
      let success = false;
      try {
        let result;
        if (job.data?.browserMonitorId) {
          const browserMonitor = await db.browserMonitor.findUnique({
            where: { id: job.data.browserMonitorId },
          });
          if (browserMonitor) {
            result = await executeBrowserMonitorRun(browserMonitor, {
              db,
              vault,
              redis: connection,
              region: job.data?.region || region,
            });
          }
        } else if (job.data?.workflowId) {
          const workflow = await db.workflow.findUnique({ where: { id: job.data.workflowId } });
          if (workflow) {
            result = await executeWorkflow(workflow, {
              db,
              region: job.data?.region || region,
              alertQueue: options.alertQueue,
            });
          }
        } else if (job.data?.serviceId) {
          result = await processServiceCheck(job, {
            db,
            vault,
            dlq,
            escalationEngine,
            alertQueue: options.alertQueue,
            region: job.data?.region || region,
          });
          if (
            result?.serviceStatus &&
            job.data?.organizationId &&
            typeof connection?.publish === 'function'
          ) {
            const orgId = job.data.organizationId;
            const channel = `apiwatch:events:${orgId}`;
            const publishEvent = (type, data) =>
              connection
                .publish(
                  channel,
                  JSON.stringify({
                    type,
                    organizationId: orgId,
                    data,
                    timestamp: new Date().toISOString(),
                  })
                )
                .catch((pubErr) => {
                  logger.debug(
                    { err: pubErr?.message, type },
                    'Failed to publish worker SSE event'
                  );
                });

            await publishEvent('service:status', {
              serviceId: job.data.serviceId,
              status: result.serviceStatus,
              isSuccess: result.isSuccess,
              statusCode: result.statusCode,
              responseTimeMs: result.responseTimeMs,
            });
            if (result.action === 'opened' && result.incident) {
              await publishEvent('incident:created', {
                incident: result.incident,
                serviceId: job.data.serviceId,
              });
            } else if (result.action === 'resolved' && result.incident) {
              await publishEvent('incident:resolved', {
                incident: result.incident,
                serviceId: job.data.serviceId,
              });
            }
          }
        } else {
          result = await processMonitorCheck(job);
        }
        success = Boolean(result?.success || result?.isSuccess);
        return result;
      } finally {
        heartbeat.decrementActive(success);
        if (metrics) {
          const durationSec = Number(process.hrtime.bigint() - jobStart) / 1e9;
          metrics.jobDurationSeconds.observe(
            { queue: queueName, job_type: jobType, status: success ? 'success' : 'failure' },
            durationSec
          );
          metrics.workerActiveJobs.set({ worker_id: workerId, region }, heartbeat.activeJobs);
          if (!success) {
            metrics.jobFailuresTotal.inc({
              queue: queueName,
              job_type: jobType,
              reason: 'check_failed',
            });
          }
        }
      }
    },
    {
      connection,
      prefix: bullmqPrefix,
      concurrency,
      ...(options.workerOptions || {}),
    }
  );

  worker.on('ready', () => {
    logger.info(
      { workerId, region, concurrency, queue: queueName },
      `👷 APIWatch Check Worker ready (${region})`
    );
    heartbeat.start();
  });

  worker.on('completed', (job, result) => {
    logger.info(
      { jobId: job.id, serviceId: job.data?.serviceId, result },
      `Job ${job.id} completed`
    );
  });

  worker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, serviceId: job?.data?.serviceId, err: err.message },
      `Job ${job?.id} failed: ${err.message}`
    );
  });

  async function close() {
    await heartbeat.stop();
    await worker.close();
    if (!options.dlqQueue) {
      await dlqQueue.close();
    }
    if (!options.connection) {
      await connection.quit();
    }
  }

  return {
    worker,
    dlq,
    dlqQueue,
    heartbeat,
    connection,
    workerId,
    region,
    queueName,
    probeToken,
    close,
  };
}
