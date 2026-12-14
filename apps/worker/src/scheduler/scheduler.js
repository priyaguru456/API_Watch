import { getActiveMetrics } from '@apiwatch/shared';
import { logger } from '../logger.js';

export const SERVICE_CHECKS_QUEUE = 'service-checks';

/**
 * ServiceScheduler: Finds due services and enqueues jobs into BullMQ.
 * Guarantees idempotency via deterministic jobId = `${service.id}:${bucket}`
 * and adds random jitter to disperse burst traffic across the interval window.
 */
export class ServiceScheduler {
  /**
   * @param {object} options
   * @param {any} options.db PrismaClient or MockPrisma
   * @param {any} options.queue BullMQ Queue or MockQueue
   * @param {import('./leader.js').LeaderElector} [options.leaderElector]
   * @param {number} [options.tickIntervalMs] Default 1000ms
   * @param {number} [options.maxJitterPercent] Default 0.2 (20% of interval)
   */
  constructor({
    db,
    queue,
    leaderElector = null,
    tickIntervalMs = 1000,
    maxJitterPercent = 0.2,
    regionalQueues = null,
  }) {
    this.db = db;
    this.queue = queue;
    this.regionalQueues = regionalQueues;
    this.leaderElector = leaderElector;
    this.tickIntervalMs = tickIntervalMs;
    this.maxJitterPercent = maxJitterPercent;
    this.timer = null;
    this.isRunning = false;
    // Local set of enqueued job IDs in memory to avoid redundant queue calls in rapid loops
    this.enqueuedJobIds = new Set();
  }

  /**
   * Calculates deterministic bucket identifier for a service check.
   * @param {number} intervalSeconds
   * @param {number} [timestampMs]
   * @returns {number}
   */
  static getBucket(intervalSeconds, timestampMs = Date.now()) {
    const sec = Math.max(1, intervalSeconds || 60);
    const nowSec = Math.floor(timestampMs / 1000);
    return Math.floor(nowSec / sec);
  }

  /**
   * Calculates jitter delay in milliseconds to disperse thundering herds.
   * @param {number} intervalSeconds
   * @param {number} [maxPercent]
   * @returns {number}
   */
  static calculateJitterMs(intervalSeconds, maxPercent = 0.2) {
    const intervalMs = (intervalSeconds || 60) * 1000;
    const maxJitter = Math.min(intervalMs * maxPercent, 5000); // at most 5 seconds jitter
    return Math.floor(Math.random() * maxJitter);
  }

  /**
   * Evaluates due services and enqueues them.
   * Returns stats: { totalActive, enqueued, skipped }
   */
  async tick(currentTime = Date.now()) {
    // If leader election is attached, only proceed if we are leader
    if (this.leaderElector && !this.leaderElector.isLeader) {
      return { status: 'standby', enqueued: 0, skipped: 0 };
    }

    const tickStart = process.hrtime.bigint();
    const metrics = getActiveMetrics();
    let maxLagSeconds = 0;

    try {
      const activeServices = await this.db.service.findMany({
        where: {
          status: {
            notIn: ['PAUSED'],
          },
        },
        take: 100000,
      });

      let enqueued = 0;
      let skipped = 0;

      for (const service of activeServices) {
        const intervalMs = (service.interval || 60) * 1000;
        const lastCheckedMs = service.lastCheckedAt ? new Date(service.lastCheckedAt).getTime() : 0;

        const isDue = lastCheckedMs === 0 || currentTime - lastCheckedMs >= intervalMs;

        if (!isDue) {
          skipped++;
          continue;
        }

        if (lastCheckedMs > 0) {
          const lagSec = Math.max(0, (currentTime - (lastCheckedMs + intervalMs)) / 1000);
          if (lagSec > maxLagSeconds) maxLagSeconds = lagSec;
        }

        const bucket = ServiceScheduler.getBucket(service.interval, currentTime);
        const jobId = `${service.id}_${bucket}`;

        const jitterMs = ServiceScheduler.calculateJitterMs(
          service.interval,
          this.maxJitterPercent
        );

        const targetRegions =
          Array.isArray(service.regions) && service.regions.length > 0
            ? service.regions
            : ['us-east-1'];

        for (const reg of targetRegions) {
          const regionalJobId = targetRegions.length > 1 ? `${jobId}_${reg}` : jobId;

          if (this.enqueuedJobIds.has(regionalJobId)) {
            skipped++;
            continue;
          }

          const targetQueue = (this.regionalQueues && this.regionalQueues[reg]) || this.queue;
          const jobPayload = {
            serviceId: service.id,
            organizationId: service.organizationId,
            bucket,
            region: reg,
            scheduledAt: new Date(currentTime).toISOString(),
          };

          const jobOptions = {
            jobId: regionalJobId,
            delay: jitterMs,
            attempts: (service.retries || 0) + 1,
            backoff: {
              type: 'exponential',
              delay: 1000,
            },
            removeOnComplete: 1000,
            removeOnFail: 5000,
          };

          try {
            await targetQueue.add('check', jobPayload, jobOptions);
            this.enqueuedJobIds.add(regionalJobId);
            enqueued++;
            metrics?.schedulerEnqueuedTotal.inc();

            // Clean up old entries from local set to prevent memory growth
            if (this.enqueuedJobIds.size > 20000) {
              this.enqueuedJobIds.clear();
            }
          } catch (queueErr) {
            // If queue rejects because job with identical jobId already exists (deduplication)
            if (queueErr.message?.includes('already exists') || queueErr.code === 'JOB_EXISTS') {
              skipped++;
            } else {
              logger.error(
                { queueErr, serviceId: service.id, jobId: regionalJobId },
                'Failed to enqueue due check job'
              );
              skipped++;
            }
          }
        }
      }

      // Check due multi-step workflows
      if (this.db.workflow && typeof this.db.workflow.findMany === 'function') {
        const activeWorkflows = await this.db.workflow.findMany({
          where: {
            status: { notIn: ['PAUSED'] },
          },
          take: 10000,
        });

        for (const wf of activeWorkflows) {
          const intervalMs = (wf.interval || 300) * 1000;
          const lastRunMs = wf.lastRunAt ? new Date(wf.lastRunAt).getTime() : 0;
          const isDue = lastRunMs === 0 || currentTime - lastRunMs >= intervalMs;

          if (!isDue) {
            skipped++;
            continue;
          }

          const bucket = ServiceScheduler.getBucket(wf.interval || 300, currentTime);
          const jobId = `wf:${wf.id}:${bucket}`;
          const targetRegions =
            Array.isArray(wf.regions) && wf.regions.length > 0 ? wf.regions : ['us-east-1'];

          for (const reg of targetRegions) {
            const regionalJobId = targetRegions.length > 1 ? `${jobId}:${reg}` : jobId;
            if (this.enqueuedJobIds.has(regionalJobId)) {
              skipped++;
              continue;
            }

            const targetQueue = (this.regionalQueues && this.regionalQueues[reg]) || this.queue;
            try {
              await targetQueue.add(
                'workflow-check',
                {
                  workflowId: wf.id,
                  organizationId: wf.organizationId,
                  bucket,
                  region: reg,
                  scheduledAt: new Date(currentTime).toISOString(),
                },
                {
                  jobId: regionalJobId,
                  removeOnComplete: 1000,
                  removeOnFail: 5000,
                }
              );
              this.enqueuedJobIds.add(regionalJobId);
              enqueued++;
            } catch {
              skipped++;
            }
          }
        }
      }

      // Check due synthetic browser monitors
      if (this.db.browserMonitor && typeof this.db.browserMonitor.findMany === 'function') {
        const activeBrowserMonitors = await this.db.browserMonitor.findMany({
          where: {
            status: { notIn: ['PAUSED'] },
          },
          take: 10000,
        });

        for (const bm of activeBrowserMonitors) {
          const intervalMs = (bm.interval || 300) * 1000;
          const lastRunMs = bm.lastRunAt ? new Date(bm.lastRunAt).getTime() : 0;
          const isDue = lastRunMs === 0 || currentTime - lastRunMs >= intervalMs;

          if (!isDue) {
            skipped++;
            continue;
          }

          const bucket = ServiceScheduler.getBucket(bm.interval || 300, currentTime);
          const jobId = `bm:${bm.id}:${bucket}`;
          const targetRegions =
            Array.isArray(bm.regions) && bm.regions.length > 0 ? bm.regions : ['us-east-1'];

          for (const reg of targetRegions) {
            const regionalJobId = targetRegions.length > 1 ? `${jobId}:${reg}` : jobId;
            if (this.enqueuedJobIds.has(regionalJobId)) {
              skipped++;
              continue;
            }

            const targetQueue = (this.regionalQueues && this.regionalQueues[reg]) || this.queue;
            try {
              await targetQueue.add(
                'browser-check',
                {
                  browserMonitorId: bm.id,
                  organizationId: bm.organizationId,
                  bucket,
                  region: reg,
                  scheduledAt: new Date(currentTime).toISOString(),
                },
                {
                  jobId: regionalJobId,
                  removeOnComplete: 1000,
                  removeOnFail: 5000,
                }
              );
              this.enqueuedJobIds.add(regionalJobId);
              enqueued++;
            } catch {
              skipped++;
            }
          }
        }
      }

      if (metrics) {
        metrics.schedulerLagSeconds.set(maxLagSeconds);
        metrics.schedulerTickDurationSeconds.observe(
          Number(process.hrtime.bigint() - tickStart) / 1e9
        );
      }

      return {
        totalActive: activeServices.length,
        enqueued,
        skipped,
      };
    } catch (err) {
      logger.error({ err }, 'Error during scheduler tick execution');
      return { error: err.message, enqueued: 0, skipped: 0 };
    }
  }

  /**
   * Starts periodic scheduler loop.
   */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    logger.info({ tickIntervalMs: this.tickIntervalMs }, 'ServiceScheduler loop started');

    this.timer = setInterval(async () => {
      await this.tick();
    }, this.tickIntervalMs);
  }

  /**
   * Stops scheduler loop.
   */
  stop() {
    this.isRunning = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    logger.info('ServiceScheduler loop stopped');
  }
}
