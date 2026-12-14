import { ensureProbeRegion } from '@apiwatch/db';
import { getActiveMetrics } from '@apiwatch/shared';
import { logger } from './logger.js';

/**
 * WorkerHeartbeat: Emits periodic heartbeat pings to Redis to signal worker health
 * and report current runtime metrics (uptime, active/completed job count).
 */
export class WorkerHeartbeat {
  /**
   * @param {object} options
   * @param {import('ioredis').Redis} options.redis
   * @param {string} options.workerId
   * @param {string} [options.region]
   * @param {any} [options.db]
   * @param {number} [options.intervalMs] Default 10000ms
   * @param {number} [options.ttlSeconds] Default 30s
   */
  constructor({
    redis,
    workerId,
    region = 'us-east-1',
    db = null,
    intervalMs = 10000,
    ttlSeconds = 30,
  }) {
    this.redis = redis;
    this.workerId = workerId;
    this.region = region;
    this.db = db;
    this.intervalMs = intervalMs;
    this.ttlSeconds = ttlSeconds;
    this.heartbeatKey = `apiwatch:worker:heartbeat:${this.workerId}`;
    this.regionalHeartbeatKey = `apiwatch:probe:heartbeat:${this.region}:${this.workerId}`;
    this.timer = null;
    this.startedAt = Date.now();
    this.activeJobs = 0;
    this.completedJobs = 0;
    this.failedJobs = 0;
  }

  incrementActive() {
    this.activeJobs++;
  }

  decrementActive(success = true) {
    this.activeJobs = Math.max(0, this.activeJobs - 1);
    if (success) this.completedJobs++;
    else this.failedJobs++;
  }

  /**
   * Sends heartbeat ping to Redis and DB probe table.
   */
  async ping() {
    try {
      const payloadObj = {
        workerId: this.workerId,
        probeId: this.workerId,
        region: this.region,
        regionCode: this.region,
        status: 'ONLINE',
        startedAt: new Date(this.startedAt).toISOString(),
        lastHeartbeat: new Date().toISOString(),
        uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
        activeJobs: this.activeJobs,
        completedJobs: this.completedJobs,
        failedJobs: this.failedJobs,
      };
      const payload = JSON.stringify(payloadObj);

      if (this.redis && typeof this.redis.set === 'function') {
        await this.redis.set(this.heartbeatKey, payload, 'EX', this.ttlSeconds);
        await this.redis.set(this.regionalHeartbeatKey, payload, 'EX', this.ttlSeconds);
      }

      const metrics = getActiveMetrics();
      if (metrics) {
        const nowSec = Math.floor(Date.now() / 1000);
        metrics.workerHeartbeatTimestampSeconds.set(
          { worker_id: this.workerId, region: this.region },
          nowSec
        );
        metrics.probeHeartbeatTimestampSeconds.set(
          { probe_id: this.workerId, region: this.region },
          nowSec
        );
        metrics.workerActiveJobs.set(
          { worker_id: this.workerId, region: this.region },
          this.activeJobs
        );
      }

      if (this.db?.probe) {
        try {
          const existing = await this.db.probe.findUnique({ where: { id: this.workerId } });
          if (existing) {
            await this.db.probe.update({
              where: { id: this.workerId },
              data: {
                lastHeartbeat: new Date(),
                status: 'ONLINE',
                metadata: {
                  activeJobs: this.activeJobs,
                  completedJobs: this.completedJobs,
                  failedJobs: this.failedJobs,
                  uptimeSeconds: payloadObj.uptimeSeconds,
                },
              },
            });
          } else {
            await ensureProbeRegion(this.db, this.region);
            await this.db.probe.create({
              data: {
                id: this.workerId,
                name: `Probe ${this.workerId} (${this.region})`,
                regionCode: this.region,
                status: 'ONLINE',
                lastHeartbeat: new Date(),
                metadata: {
                  activeJobs: this.activeJobs,
                  completedJobs: this.completedJobs,
                  failedJobs: this.failedJobs,
                  uptimeSeconds: payloadObj.uptimeSeconds,
                },
              },
            });
          }
        } catch {
          // Ignore non-fatal DB errors
        }
      }
    } catch (err) {
      logger.warn({ err, workerId: this.workerId }, 'Failed to record worker heartbeat');
    }
  }

  /**
   * Starts periodic heartbeat timer.
   */
  start() {
    this.ping();
    this.timer = setInterval(() => {
      this.ping();
    }, this.intervalMs);
  }

  /**
   * Stops heartbeat timer and clears key.
   */
  async stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    try {
      if (this.redis && typeof this.redis.del === 'function') {
        await this.redis.del(this.heartbeatKey);
        await this.redis.del(this.regionalHeartbeatKey);
      }
      if (this.db?.probe) {
        await this.db.probe
          .update({
            where: { id: this.workerId },
            data: { status: 'OFFLINE' },
          })
          .catch(() => {});
      }
    } catch (err) {
      // Ignore on shutdown
    }
  }
}
