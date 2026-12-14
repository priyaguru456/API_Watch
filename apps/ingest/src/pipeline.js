import {
  scrubLogRecord,
  scrubSpanRecord,
  extractLogTemplate,
  computePatternHash,
  deriveDependencyEdgesFromSpans,
} from '@apiwatch/shared';

export const PLAN_QUOTAS = {
  free: { eventsPerDay: 100_000, bytesPerDay: 50 * 1024 * 1024 },
  pro: { eventsPerDay: 5_000_000, bytesPerDay: 2 * 1024 * 1024 * 1024 },
  enterprise: { eventsPerDay: 100_000_000, bytesPerDay: 50 * 1024 * 1024 * 1024 },
};

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Telemetry Ingestion Pipeline
 * - Checks per-org daily quotas (events/day, bytes/day)
 * - Scrubs sensitive data (built-in + org ScrubbingRules)
 * - Buffers in Redis Stream (XADD) or bounded in-memory queue
 * - Enforces backpressure (503 + Retry-After) when queue depth >= maxQueueDepth
 * - Batch-inserts into Postgres, updates quota counters, feeds D2 dependencies, and notifies SSE live tail
 */
export class TelemetryPipeline {
  constructor({
    db = null,
    redis = null,
    streamKey = 'telemetry:ingest',
    maxQueueDepth = 10_000,
    batchSize = 500,
    flushIntervalMs = 250,
    planQuotas = PLAN_QUOTAS,
    onLiveTelemetry = null,
    metrics = null,
  } = {}) {
    this.db = db;
    this.redis = redis;
    this.streamKey = streamKey;
    this.maxQueueDepth = maxQueueDepth;
    this.batchSize = batchSize;
    this.flushIntervalMs = flushIntervalMs;
    this.planQuotas = planQuotas;
    this.onLiveTelemetry = onLiveTelemetry;
    this.metrics = metrics;

    // In-memory fallback buffer when Redis is not attached (unit/load tests)
    this.memoryQueue = [];
    this.quotaCache = new Map(); // `${orgId}:${date}` -> { eventsCount, bytesCount }
    this.flushing = false;
    this.timer = null;
    this.stats = {
      enqueuedEvents: 0,
      flushedEvents: 0,
      rejectedBackpressure: 0,
      rejectedQuota: 0,
    };
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.flushBatch().catch(() => {});
    }, this.flushIntervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async getQueueDepth() {
    if (this.redis && typeof this.redis.xlen === 'function') {
      try {
        return await this.redis.xlen(this.streamKey);
      } catch {
        // fallback to memory queue
      }
    }
    return this.memoryQueue.length;
  }

  async getOrgPlan(organizationId) {
    if (!this.db?.organization?.findUnique) return 'free';
    try {
      const org = await this.db.organization.findUnique({ where: { id: organizationId } });
      return org?.plan || 'free';
    } catch {
      return 'free';
    }
  }

  async checkAndIncrementQuota(organizationId, eventCount, byteCount) {
    const date = todayUtc();
    const plan = await this.getOrgPlan(organizationId);
    const limits = this.planQuotas[plan] || this.planQuotas.free;

    let usage = { eventsCount: 0, bytesCount: 0 };
    if (this.db?.telemetryQuotaUsage?.findUnique) {
      const row = await this.db.telemetryQuotaUsage.findUnique({
        where: { organizationId_date: { organizationId, date } },
      });
      if (row) {
        usage = {
          eventsCount: Number(row.eventsCount || 0),
          bytesCount: Number(row.bytesCount || 0),
        };
      }
    } else {
      const cached = this.quotaCache.get(`${organizationId}:${date}`);
      if (cached) usage = cached;
    }

    if (
      usage.eventsCount + eventCount > limits.eventsPerDay ||
      usage.bytesCount + byteCount > limits.bytesPerDay
    ) {
      this.stats.rejectedQuota++;
      const now = new Date();
      const midnight = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
      );
      const retryAfterSeconds = Math.max(
        60,
        Math.ceil((midnight.getTime() - now.getTime()) / 1000)
      );
      return { allowed: false, retryAfterSeconds, limits, usage };
    }

    // Increment usage counter
    if (this.db?.telemetryQuotaUsage?.upsert) {
      await this.db.telemetryQuotaUsage.upsert({
        where: { organizationId_date: { organizationId, date } },
        create: {
          organizationId,
          date,
          eventsCount: eventCount,
          bytesCount: BigInt(byteCount),
        },
        update: {
          eventsCount: { increment: eventCount },
          bytesCount: { increment: BigInt(byteCount) },
        },
      });
    } else {
      this.quotaCache.set(`${organizationId}:${date}`, {
        eventsCount: usage.eventsCount + eventCount,
        bytesCount: usage.bytesCount + byteCount,
      });
    }

    return { allowed: true, limits, usage };
  }

  async getCustomScrubbingRules(organizationId) {
    if (!this.db?.scrubbingRule?.findMany) return [];
    try {
      return await this.db.scrubbingRule.findMany({
        where: { organizationId, enabled: true },
      });
    } catch {
      return [];
    }
  }

  /**
   * Enqueues validated telemetry items into the Redis stream (or memory buffer).
   * Enforces backpressure and per-org quotas.
   */
  async ingest({ organizationId, environment, type, items, byteSize }) {
    const queueDepth = await this.getQueueDepth();
    if (queueDepth >= this.maxQueueDepth || queueDepth + items.length > this.maxQueueDepth) {
      this.stats.rejectedBackpressure++;
      this.metrics?.ingestRejectionsTotal.inc({ reason: 'backpressure' });
      return {
        status: 'backpressure',
        httpStatus: 503,
        retryAfterSeconds: 5,
        queueDepth,
      };
    }

    const quotaCheck = await this.checkAndIncrementQuota(organizationId, items.length, byteSize);
    if (!quotaCheck.allowed) {
      this.metrics?.ingestRejectionsTotal.inc({ reason: 'quota' });
      return {
        status: 'quota_exceeded',
        httpStatus: 429,
        retryAfterSeconds: quotaCheck.retryAfterSeconds,
      };
    }

    const customRules = await this.getCustomScrubbingRules(organizationId);
    const scrubbed = items.map((item) => {
      if (type === 'logs') {
        const clean = scrubLogRecord(
          { ...item, environment: environment || item.environment },
          { customRules }
        );
        const template = extractLogTemplate(clean.message);
        return {
          ...clean,
          organizationId,
          patternHash: computePatternHash(template),
        };
      }
      const clean = scrubSpanRecord(
        { ...item, environment: environment || item.environment },
        { customRules }
      );
      return {
        ...clean,
        organizationId,
        durationNs: clean.durationNs !== undefined ? clean.durationNs.toString() : '0',
      };
    });

    if (this.redis && typeof this.redis.xadd === 'function') {
      const payloadStr = JSON.stringify({ organizationId, type, items: scrubbed });
      await this.redis.xadd(this.streamKey, '*', 'payload', payloadStr);
    } else {
      for (const item of scrubbed) {
        this.memoryQueue.push({ organizationId, type, item });
      }
    }

    this.stats.enqueuedEvents += scrubbed.length;
    this.metrics?.ingestEventsTotal.inc(
      { signal_type: type || 'unknown', status: 'accepted' },
      scrubbed.length
    );
    this.metrics?.ingestQueueDepth.set(await this.getQueueDepth());

    // Notify live tail subscribers immediately
    if (this.onLiveTelemetry) {
      try {
        this.onLiveTelemetry(organizationId, type, scrubbed);
      } catch {
        // ignore listener errors
      }
    }
    if (this.redis && typeof this.redis.publish === 'function') {
      try {
        await this.redis.publish(
          `telemetry:live:${organizationId}`,
          JSON.stringify({ type, items: scrubbed })
        );
      } catch {
        // ignore pubsub errors
      }
    }

    return { status: 'accepted', acceptedCount: scrubbed.length };
  }

  /**
   * Drains a batch from the stream and inserts into Postgres.
   */
  async flushBatch() {
    if (this.flushing) return { flushed: 0 };
    this.flushing = true;
    try {
      const batchLogs = [];
      const batchSpans = [];

      if (this.redis && typeof this.redis.xrange === 'function') {
        const entries = await this.redis.xrange(this.streamKey, '-', '+', 'COUNT', 50);
        if (entries && entries.length > 0) {
          const ids = [];
          for (const [id, fields] of entries) {
            ids.push(id);
            const payloadIdx = fields.indexOf('payload');
            if (payloadIdx !== -1 && fields[payloadIdx + 1]) {
              const parsed = JSON.parse(fields[payloadIdx + 1]);
              if (parsed.type === 'logs') batchLogs.push(...parsed.items);
              else if (parsed.type === 'traces') batchSpans.push(...parsed.items);
            }
          }
          if (ids.length > 0 && typeof this.redis.xdel === 'function') {
            await this.redis.xdel(this.streamKey, ...ids);
          }
        }
      } else if (this.memoryQueue.length > 0) {
        const slice = this.memoryQueue.splice(0, this.batchSize);
        for (const entry of slice) {
          if (entry.type === 'logs') batchLogs.push(entry.item);
          else if (entry.type === 'traces') batchSpans.push(entry.item);
        }
      }

      if (batchLogs.length > 0 && this.db?.logEntry?.createMany) {
        await this.db.logEntry.createMany({
          data: batchLogs.map((l) => ({
            organizationId: l.organizationId,
            ts: l.ts ? new Date(l.ts) : new Date(),
            serviceName: l.serviceName,
            environment: l.environment || 'prod',
            level: l.level || 'INFO',
            message: l.message || '',
            attributes: l.attributes || {},
            traceId: l.traceId || null,
            spanId: l.spanId || null,
            patternHash: l.patternHash || null,
          })),
        });
      }

      if (batchSpans.length > 0 && this.db?.traceSpan?.createMany) {
        await this.db.traceSpan.createMany({
          data: batchSpans.map((s) => ({
            organizationId: s.organizationId,
            traceId: s.traceId,
            spanId: s.spanId,
            parentSpanId: s.parentSpanId || null,
            name: s.name,
            kind: s.kind || 'INTERNAL',
            serviceName: s.serviceName,
            environment: s.environment || 'prod',
            startTs: s.startTs ? new Date(s.startTs) : new Date(),
            durationNs: BigInt(s.durationNs || 0),
            statusCode: s.statusCode || 'UNSET',
            statusMessage: s.statusMessage || null,
            attributes: s.attributes || {},
            events: s.events || [],
          })),
        });

        await this.syncDependencyEdgesFromBatch(batchSpans);
      }

      const flushed = batchLogs.length + batchSpans.length;
      this.stats.flushedEvents += flushed;
      if (batchLogs.length > 0) {
        this.metrics?.ingestEventsTotal.inc(
          { signal_type: 'logs', status: 'flushed' },
          batchLogs.length
        );
      }
      if (batchSpans.length > 0) {
        this.metrics?.ingestEventsTotal.inc(
          { signal_type: 'traces', status: 'flushed' },
          batchSpans.length
        );
      }
      this.metrics?.ingestQueueDepth.set(await this.getQueueDepth());
      return { flushed, logs: batchLogs.length, spans: batchSpans.length };
    } finally {
      this.flushing = false;
    }
  }

  /**
   * Feeds D2 ServiceDependency edges from ingested OTel client/server span pairs.
   */
  async syncDependencyEdgesFromBatch(spans) {
    if (!this.db?.service?.findMany || !this.db?.serviceDependency?.upsert) return;
    const byOrg = new Map();
    for (const s of spans) {
      if (!byOrg.has(s.organizationId)) byOrg.set(s.organizationId, []);
      byOrg.get(s.organizationId).push(s);
    }

    for (const [organizationId, orgSpans] of byOrg.entries()) {
      const edges = deriveDependencyEdgesFromSpans(orgSpans);
      if (edges.length === 0) continue;

      const services = await this.db.service.findMany({ where: { organizationId } });
      const svcByName = new Map(services.map((svc) => [svc.name.toLowerCase(), svc]));

      for (const edge of edges) {
        const fromSvc = svcByName.get(edge.fromServiceName.toLowerCase());
        const toSvc = svcByName.get(edge.toServiceName.toLowerCase());
        if (!fromSvc || !toSvc || fromSvc.id === toSvc.id) continue;

        try {
          await this.db.serviceDependency.upsert({
            where: {
              organizationId_fromServiceId_toServiceId: {
                organizationId,
                fromServiceId: fromSvc.id,
                toServiceId: toSvc.id,
              },
            },
            create: {
              organizationId,
              fromServiceId: fromSvc.id,
              toServiceId: toSvc.id,
              type: edge.type,
              strength: 'HARD',
              source: edge.source,
              confidence: edge.confidence,
              lastSeenAt: new Date(edge.lastSeenAt),
              metadata: {
                sampleCount: edge.sampleCount,
                avgDurationMs: edge.avgDurationMs,
              },
            },
            update: {
              confidence: edge.confidence,
              lastSeenAt: new Date(edge.lastSeenAt),
              metadata: {
                sampleCount: edge.sampleCount,
                avgDurationMs: edge.avgDurationMs,
              },
            },
          });
        } catch {
          // Ignore upsert race or missing constraint in mock
        }
      }
    }
  }
}
