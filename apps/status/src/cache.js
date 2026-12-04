/**
 * Two-tier Redis + In-Memory cache for apps/status with stale-while-revalidate
 * and stale-if-error resilience when the main API or DB is slow or down.
 */
export class StatusPageCache {
  constructor({ redis = null, ttlSeconds = 30, staleTtlSeconds = 86400 } = {}) {
    this.redis = redis;
    this.ttlMs = ttlSeconds * 1000;
    this.staleTtlSeconds = staleTtlSeconds;
    this.l1 = new Map(); // key -> { data, expiresAt }
    this.staleMemory = new Map(); // key -> data
  }

  _redisKey(key) {
    return `status:page:${key}`;
  }

  _redisStaleKey(key) {
    return `status:page:stale:${key}`;
  }

  async get(key) {
    const now = Date.now();
    const mem = this.l1.get(key);
    if (mem && mem.expiresAt > now) {
      return { data: mem.data, source: 'memory', stale: false };
    }

    if (this.redis) {
      try {
        const raw = await this.redis.get(this._redisKey(key));
        if (raw) {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          this.l1.set(key, { data: parsed, expiresAt: now + this.ttlMs });
          this.staleMemory.set(key, parsed);
          return { data: parsed, source: 'redis', stale: false };
        }
      } catch {
        // Fall through to stale fallback if Redis fails
      }
    }

    return null;
  }

  async getStale(key) {
    if (this.staleMemory.has(key)) {
      return { data: this.staleMemory.get(key), source: 'memory-stale', stale: true };
    }
    if (this.redis) {
      try {
        const raw = await this.redis.get(this._redisStaleKey(key));
        if (raw) {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          this.staleMemory.set(key, parsed);
          return { data: parsed, source: 'redis-stale', stale: true };
        }
      } catch {
        // Ignore Redis error
      }
    }
    return null;
  }

  async set(key, data) {
    const now = Date.now();
    this.l1.set(key, { data, expiresAt: now + this.ttlMs });
    this.staleMemory.set(key, data);

    if (this.redis) {
      const serialized = JSON.stringify(data);
      const ttlSec = Math.max(1, Math.floor(this.ttlMs / 1000));
      try {
        await this.redis.set(this._redisKey(key), serialized, 'EX', ttlSec);
        await this.redis.set(this._redisStaleKey(key), serialized, 'EX', this.staleTtlSeconds);
      } catch {
        // Ignore Redis write error; L1 still holds the data
      }
    }
  }

  async invalidate(slug = null, customDomain = null) {
    const keys = [];
    if (slug) keys.push(`slug:${slug.toLowerCase()}`);
    if (customDomain) keys.push(`domain:${customDomain.toLowerCase()}`);

    for (const key of keys) {
      this.l1.delete(key);
      this.staleMemory.delete(key);
      if (this.redis) {
        try {
          await this.redis.del(this._redisKey(key), this._redisStaleKey(key));
        } catch {
          // Ignore
        }
      }
    }
  }

  clear() {
    this.l1.clear();
    this.staleMemory.clear();
  }
}
