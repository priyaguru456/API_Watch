import crypto from 'node:crypto';
import { runBacktestSimulation } from './backtest-simulator.service.js';

export const BACKTEST_RESULT_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
export const DEFAULT_MAX_CONCURRENT_PER_ORG = 2;
export const LARGE_RANGE_THRESHOLD_DAYS = 7;

export class BacktestJobManager {
  /**
   * @param {object} [options]
   * @param {any} [options.redis] ioredis client (must use apiwatch: prefix on port 6380)
   * @param {string} [options.keyPrefix]
   * @param {number} [options.maxConcurrentPerOrg]
   * @param {number} [options.resultTtlSeconds]
   */
  constructor({
    redis = null,
    keyPrefix = process.env.REDIS_KEY_PREFIX || 'apiwatch:',
    maxConcurrentPerOrg = DEFAULT_MAX_CONCURRENT_PER_ORG,
    resultTtlSeconds = BACKTEST_RESULT_TTL_SECONDS,
  } = {}) {
    this.redis = redis;
    this.keyPrefix = keyPrefix.endsWith(':') ? keyPrefix : `${keyPrefix}:`;
    this.maxConcurrentPerOrg = maxConcurrentPerOrg;
    this.resultTtlSeconds = resultTtlSeconds;

    // In-memory store (used when redis is not provided and for fast local cancel flags)
    this.jobs = new Map();
    this.activeByOrg = new Map();
    this.cancelledIds = new Set();
  }

  _jobKey(organizationId, jobId) {
    return `${this.keyPrefix}backtest:job:${organizationId}:${jobId}`;
  }

  _cancelKey(jobId) {
    return `${this.keyPrefix}backtest:cancel:${jobId}`;
  }

  _activeCount(organizationId) {
    return this.activeByOrg.get(organizationId)?.size || 0;
  }

  _markActive(organizationId, jobId) {
    if (!this.activeByOrg.has(organizationId)) {
      this.activeByOrg.set(organizationId, new Set());
    }
    this.activeByOrg.get(organizationId).add(jobId);
  }

  _unmarkActive(organizationId, jobId) {
    const set = this.activeByOrg.get(organizationId);
    if (set) {
      set.delete(jobId);
      if (set.size === 0) this.activeByOrg.delete(organizationId);
    }
  }

  async _saveJob(record) {
    const expiresAt = Date.now() + this.resultTtlSeconds * 1000;
    const stored = { ...record, expiresAt };
    this.jobs.set(`${record.organizationId}:${record.id}`, stored);

    if (this.redis && typeof this.redis.set === 'function') {
      try {
        await this.redis.set(
          this._jobKey(record.organizationId, record.id),
          JSON.stringify(stored),
          'EX',
          this.resultTtlSeconds
        );
      } catch {
        // Non-fatal fallback to in-memory store
      }
    }
    return stored;
  }

  async getJob(organizationId, jobId) {
    const memKey = `${organizationId}:${jobId}`;
    const mem = this.jobs.get(memKey);
    if (mem) {
      if (mem.expiresAt && mem.expiresAt < Date.now()) {
        this.jobs.delete(memKey);
      } else {
        return mem;
      }
    }

    if (this.redis && typeof this.redis.get === 'function') {
      try {
        const raw = await this.redis.get(this._jobKey(organizationId, jobId));
        if (raw) {
          const parsed = JSON.parse(raw);
          this.jobs.set(memKey, parsed);
          return parsed;
        }
      } catch {
        // ignore
      }
    }
    return null;
  }

  async isCancelled(jobId) {
    if (this.cancelledIds.has(jobId)) return true;
    if (this.redis && typeof this.redis.get === 'function') {
      try {
        const val = await this.redis.get(this._cancelKey(jobId));
        if (val === '1') {
          this.cancelledIds.add(jobId);
          return true;
        }
      } catch {
        // ignore
      }
    }
    return false;
  }

  async cancelJob(organizationId, jobId) {
    const job = await this.getJob(organizationId, jobId);
    if (!job) return null;

    this.cancelledIds.add(jobId);
    if (this.redis && typeof this.redis.set === 'function') {
      try {
        await this.redis.set(this._cancelKey(jobId), '1', 'EX', 3600);
      } catch {
        // ignore
      }
    }

    if (job.status === 'PENDING' || job.status === 'RUNNING') {
      const updated = {
        ...job,
        status: 'CANCELLED',
        completedAt: new Date().toISOString(),
      };
      this._unmarkActive(organizationId, jobId);
      await this._saveJob(updated);
      return updated;
    }

    return job;
  }

  /**
   * Starts a backtest either synchronously (small ranges) or as a background job (large ranges).
   */
  async startBacktest({
    db,
    organizationId,
    startTime,
    endTime,
    scope = {},
    proposed = {},
    targetRuleId = null,
    forceAsync = false,
    maxServices,
    maxRows,
  }) {
    if (this._activeCount(organizationId) >= this.maxConcurrentPerOrg) {
      const err = new Error(
        `Organization already has ${this.maxConcurrentPerOrg} concurrent backtest jobs running`
      );
      err.statusCode = 429;
      err.code = 'BACKTEST_CONCURRENCY_LIMIT';
      throw err;
    }

    const rangeMs = new Date(endTime).getTime() - new Date(startTime).getTime();
    const isLargeRange = rangeMs > LARGE_RANGE_THRESHOLD_DAYS * 24 * 60 * 60 * 1000;
    const runAsync = Boolean(forceAsync || isLargeRange);

    const jobId = crypto.randomUUID();
    const initialRecord = {
      id: jobId,
      organizationId,
      targetRuleId,
      status: runAsync ? 'PENDING' : 'RUNNING',
      progress: 0,
      rowsScanned: 0,
      servicesScanned: 0,
      createdAt: new Date().toISOString(),
      startedAt: new Date().toISOString(),
      completedAt: null,
      error: null,
      result: null,
    };

    this._markActive(organizationId, jobId);
    await this._saveJob(initialRecord);

    const execute = async () => {
      try {
        await this._saveJob({ ...initialRecord, status: 'RUNNING' });

        const result = await runBacktestSimulation({
          db,
          organizationId,
          startTime,
          endTime,
          scope,
          proposed,
          targetRuleId,
          maxServices,
          maxRows,
          onProgress: async ({ progress, rowsScanned, servicesScanned }) => {
            const current = await this.getJob(organizationId, jobId);
            if (!current || current.status === 'CANCELLED') return;
            await this._saveJob({
              ...current,
              status: 'RUNNING',
              progress,
              rowsScanned,
              servicesScanned,
            });
          },
          shouldCancel: () => this.isCancelled(jobId),
        });

        const finalRecord = {
          ...initialRecord,
          status: 'COMPLETED',
          progress: 100,
          rowsScanned: result.metadata.rowsScanned,
          servicesScanned: result.metadata.servicesScanned,
          completedAt: new Date().toISOString(),
          result,
        };
        await this._saveJob(finalRecord);
        return finalRecord;
      } catch (err) {
        if (err.code === 'BACKTEST_CANCELLED' || (await this.isCancelled(jobId))) {
          const cancelledRecord = {
            ...initialRecord,
            status: 'CANCELLED',
            completedAt: new Date().toISOString(),
          };
          await this._saveJob(cancelledRecord);
          return cancelledRecord;
        }
        const failedRecord = {
          ...initialRecord,
          status: 'FAILED',
          error: err.message || 'Backtest simulation failed',
          completedAt: new Date().toISOString(),
        };
        await this._saveJob(failedRecord);
        throw err;
      } finally {
        this._unmarkActive(organizationId, jobId);
      }
    };

    if (runAsync) {
      // Run in background without blocking HTTP response
      setImmediate(() => {
        execute().catch(() => {});
      });
      return {
        isAsync: true,
        job: initialRecord,
      };
    }

    const completedJob = await execute();
    return {
      isAsync: false,
      job: completedJob,
    };
  }
}

export const defaultBacktestJobManager = new BacktestJobManager();
