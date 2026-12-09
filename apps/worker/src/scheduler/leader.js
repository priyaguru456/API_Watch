import crypto from 'node:crypto';
import { logger } from '../logger.js';

/**
 * LeaderElector: Distributed leader election via Redis lock with automatic lease renewal.
 *
 * ARCHITECTURAL DECISION - Redis Lock vs PostgreSQL Advisory Lock:
 * We deliberately choose Redis Lock (SET NX PX with Lua renewal) for the scheduler leader:
 * 1. Performance & Non-blocking: Sub-millisecond lease acquisition and renewal without consuming
 *    PostgreSQL pool connections or transaction slots.
 * 2. Shared Infrastructure: BullMQ already relies on Redis, avoiding additional infrastructure dependencies.
 * 3. Fault-Tolerant Auto-Expiration: Key TTL guarantees that an abruptly terminated or crashed leader
 *    automatically yields the lock after the lease duration without manual DB cleanup.
 * 4. Zero Contention on Relational Storage: Relational Postgres is reserved for multi-tenant business data,
 *    indexes, and time-series rollups, leaving ephemeral distributed coordination to Redis.
 */
export class LeaderElector {
  /**
   * @param {object} options
   * @param {import('ioredis').Redis} options.redis
   * @param {string} [options.lockKey]
   * @param {string} [options.workerId]
   * @param {number} [options.leaseMs] Default 10000ms
   * @param {number} [options.renewIntervalMs] Default 3000ms
   */
  constructor({
    redis,
    lockKey = 'apiwatch:scheduler:leader',
    workerId = crypto.randomUUID(),
    leaseMs = 10000,
    renewIntervalMs = 3000,
  }) {
    this.redis = redis;
    this.lockKey = lockKey;
    this.workerId = workerId;
    this.leaseMs = leaseMs;
    this.renewIntervalMs = renewIntervalMs;
    this.isLeader = false;
    this.renewTimer = null;
    this.pollTimer = null;
    this.stopped = false;
    this.onElectedCallbacks = [];
    this.onDemotedCallbacks = [];
  }

  onElected(fn) {
    this.onElectedCallbacks.push(fn);
  }

  onDemoted(fn) {
    this.onDemotedCallbacks.push(fn);
  }

  /**
   * Attempts to acquire the leader lease.
   * @returns {Promise<boolean>}
   */
  async acquire() {
    if (this.stopped) return false;

    try {
      // SET lockKey workerId NX PX leaseMs
      const acquired = await this.redis.set(this.lockKey, this.workerId, 'PX', this.leaseMs, 'NX');

      if (acquired === 'OK') {
        if (!this.isLeader) {
          this.isLeader = true;
          logger.info(
            { workerId: this.workerId, lockKey: this.lockKey },
            '👑 Elected as scheduler leader'
          );
          for (const cb of this.onElectedCallbacks) {
            try {
              cb();
            } catch (err) {
              logger.error({ err }, 'Error in onElected callback');
            }
          }
        }
        this._startRenewal();
        return true;
      } else {
        // Did not acquire lock. Check if we already own it (re-entrant check)
        const currentOwner = await this.redis.get(this.lockKey);
        if (currentOwner === this.workerId) {
          this.isLeader = true;
          this._startRenewal();
          return true;
        } else if (this.isLeader) {
          this._handleDemotion();
        }
        return false;
      }
    } catch (err) {
      logger.error(
        { err, workerId: this.workerId },
        'Error attempting to acquire scheduler leader lock'
      );
      if (this.isLeader) {
        this._handleDemotion();
      }
      return false;
    }
  }

  /**
   * Renews the leader lease via Lua script to ensure atomicity.
   */
  async renew() {
    if (!this.isLeader || this.stopped) return false;

    const renewScript = `
      if redis.call('get', KEYS[1]) == ARGV[1] then
        return redis.call('pexpire', KEYS[1], ARGV[2])
      else
        return 0
      end
    `;

    try {
      const result = await this.redis.eval(
        renewScript,
        1,
        this.lockKey,
        this.workerId,
        this.leaseMs
      );
      if (result === 1) {
        return true;
      } else {
        logger.warn(
          { workerId: this.workerId },
          'Leader lease renewal failed; key expired or taken over'
        );
        this._handleDemotion();
        return false;
      }
    } catch (err) {
      logger.error({ err }, 'Error executing leader renewal script');
      this._handleDemotion();
      return false;
    }
  }

  _startRenewal() {
    if (this.renewTimer) return;
    this.renewTimer = setInterval(async () => {
      await this.renew();
    }, this.renewIntervalMs);
  }

  _stopRenewal() {
    if (this.renewTimer) {
      clearInterval(this.renewTimer);
      this.renewTimer = null;
    }
  }

  _handleDemotion() {
    this.isLeader = false;
    this._stopRenewal();
    logger.info({ workerId: this.workerId }, 'Scheduler leader demoted');
    for (const cb of this.onDemotedCallbacks) {
      try {
        cb();
      } catch (err) {
        logger.error({ err }, 'Error in onDemoted callback');
      }
    }
  }

  /**
   * Starts periodic leader election polling.
   */
  start(pollIntervalMs = 5000) {
    this.stopped = false;
    this.acquire();
    this.pollTimer = setInterval(async () => {
      if (!this.isLeader) {
        await this.acquire();
      }
    }, pollIntervalMs);
  }

  /**
   * Releases leader lock gracefully on shutdown.
   */
  async release() {
    this.stopped = true;
    this._stopRenewal();
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    if (!this.isLeader) return;

    const releaseScript = `
      if redis.call('get', KEYS[1]) == ARGV[1] then
        return redis.call('del', KEYS[1])
      else
        return 0
      end
    `;

    try {
      await this.redis.eval(releaseScript, 1, this.lockKey, this.workerId);
      logger.info({ workerId: this.workerId }, 'Released scheduler leader lock');
    } catch (err) {
      logger.error({ err }, 'Error releasing leader lock on shutdown');
    } finally {
      this.isLeader = false;
    }
  }
}
