import {
  scrubLogRecord,
  scrubSpanRecord,
  extractLogTemplate,
  computePatternHash,
  deriveDependencyEdgesFromSpans,
  scrubAttributes,
  computeSeriesHash,
} from '@apiwatch/shared';

export const PLAN_QUOTAS = {
  free: { eventsPerDay: 100_000, bytesPerDay: 50 * 1024 * 1024, cardinalityLimit: 5_000 },
  pro: { eventsPerDay: 5_000_000, bytesPerDay: 2 * 1024 * 1024 * 1024, cardinalityLimit: 50_000 },
  enterprise: {
    eventsPerDay: 100_000_000,
    bytesPerDay: 50 * 1024 * 1024 * 1024,
    cardinalityLimit: 500_000,
  },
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
    maxCardinalityPerOrg = null,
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
    this.maxCardinalityPerOrg = maxCardinalityPerOrg;
    this.onLiveTelemetry = onLiveTelemetry;
    this.metrics = metrics;

    // In-memory fallback buffer when Redis is not attached (unit/load tests)
    this.memoryQueue = [];
    this.quotaCache = new Map(); // `${orgId}:${date}` -> { eventsCount, bytesCount }
    this.cardinalitySets = new Map(); // `${orgId}:${date}` -> Set<seriesHash>
    this.flushing = false;
    this.timer = null;
    this.stats = {
      enqueuedEvents: 0,
      flushedEvents: 0,
      rejectedBackpressure: 0,
      rejectedQuota: 0,
      droppedCardinality: 0,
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

  async getCardinalityLimit(organizationId) {
    if (typeof this.maxCardinalityPerOrg === 'number' && this.maxCardinalityPerOrg >= 0) {
      return this.maxCardinalityPerOrg;
    }
    const plan = await this.getOrgPlan(organizationId);
    const limits = this.planQuotas[plan] || this.planQuotas.free;
    return limits.cardinalityLimit ?? 5_000;
  }

  /**
   * Enforces per-org active label-set cardinality limit for metrics.
   * Drops and counts data points with new seriesHashes once the limit is reached.
   */
  async filterMetricsCardinality(organizationId, items) {
    const limit = await this.getCardinalityLimit(organizationId);
    const date = todayUtc();
    const key = `${organizationId}:${date}`;

    if (
      this.redis &&
      typeof this.redis.sismember === 'function' &&
      typeof this.redis.scard === 'function'
    ) {
      const redisKey = `cardinality:${key}`;
      const accepted = [];
      let dropped = 0;
      let currentCount = await this.redis.scard(redisKey);

      for (const item of items) {
        const hash = item.seriesHash || computeSeriesHash(item.metricName, item.attributes);
        const exists = await this.redis.sismember(redisKey, hash);
        if (exists) {
          accepted.push(item);
        } else if (currentCount < limit) {
          const added = await this.redis.sadd(redisKey, hash);
          if (added) currentCount += 1;
          accepted.push(item);
        } else {
          dropped += 1;
        }
      }

      if (typeof this.redis.expire === 'function' && accepted.length > 0) {
        await this.redis.expire(redisKey, 48 * 3600).catch(() => {});
      }

      if (dropped > 0) {
        this.stats.droppedCardinality += dropped;
        this.metrics?.ingestCardinalityDroppedTotal?.inc(
          { organization_id: organizationId },
          dropped
        );
      }
      return { accepted, dropped };
    }

    let set = this.cardinalitySets.get(key);
    if (!set) {
      set = new Set();
      this.cardinalitySets.set(key, set);
    }

    const accepted = [];
    let dropped = 0;
    for (const item of items) {
      const hash = item.seriesHash || computeSeriesHash(item.metricName, item.attributes);
      if (set.has(hash)) {
        accepted.push(item);
      } else if (set.size < limit) {
        set.add(hash);
        accepted.push(item);
      } else {
        dropped += 1;
      }
    }

    if (dropped > 0) {
      this.stats.droppedCardinality += dropped;
      this.metrics?.ingestCardinalityDroppedTotal?.inc(
        { organization_id: organizationId },
        dropped
      );
    }
    return { accepted, dropped };
  }

  /**
   * Enqueues validated telemetry items into the Redis stream (or memory buffer).
   * Enforces backpressure, per-org cardinality (metrics), and per-org quotas.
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

    let workingItems = items;
    let droppedCardinalityCount = 0;
    if (type === 'metrics') {
      const cardRes = await this.filterMetricsCardinality(organizationId, items);
      workingItems = cardRes.accepted;
      droppedCardinalityCount = cardRes.dropped;
      if (workingItems.length === 0) {
        return {
          status: 'accepted',
          acceptedCount: 0,
          droppedCardinalityCount,
        };
      }
    }

    const quotaCheck = await this.checkAndIncrementQuota(
      organizationId,
      workingItems.length,
      byteSize
    );
    if (!quotaCheck.allowed) {
      this.metrics?.ingestRejectionsTotal.inc({ reason: 'quota' });
      return {
        status: 'quota_exceeded',
        httpStatus: 429,
        retryAfterSeconds: quotaCheck.retryAfterSeconds,
      };
    }

    const customRules = await this.getCustomScrubbingRules(organizationId);
    const scrubbed = workingItems.map((item) => {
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
      if (type === 'metrics') {
        const cleanAttrs = scrubAttributes(item.attributes || {}, { customRules });
        return {
          ...item,
          environment: environment || item.environment || 'prod',
          attributes: cleanAttrs,
          organizationId,
          ts: item.ts instanceof Date ? item.ts.toISOString() : item.ts,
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

    return {
      status: 'accepted',
      acceptedCount: scrubbed.length,
      droppedCardinalityCount,
    };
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
      const batchMetrics = [];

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
              else if (parsed.type === 'metrics') batchMetrics.push(...parsed.items);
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
          else if (entry.type === 'metrics') batchMetrics.push(entry.item);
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

      if (batchMetrics.length > 0 && this.db?.metricPoint?.createMany) {
        await this.db.metricPoint.createMany({
          data: batchMetrics.map((m) => ({
            organizationId: m.organizationId,
            ts: m.ts ? new Date(m.ts) : new Date(),
            metricName: m.metricName,
            metricType: m.metricType || 'GAUGE',
            unit: m.unit || null,
            host: m.host || null,
            serviceName: m.serviceName || 'unknown',
            environment: m.environment || 'prod',
            value: m.value ?? null,
            isMonotonic: m.isMonotonic ?? null,
            temporality: m.temporality || null,
            histogramData: m.histogramData || null,
            exemplars: m.exemplars || null,
            attributes: m.attributes || {},
            seriesHash: m.seriesHash,
          })),
        });

        await this.syncHostsFromBatch(batchMetrics);
      }

      const flushed = batchLogs.length + batchSpans.length + batchMetrics.length;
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
      if (batchMetrics.length > 0) {
        this.metrics?.ingestEventsTotal.inc(
          { signal_type: 'metrics', status: 'flushed' },
          batchMetrics.length
        );
      }
      this.metrics?.ingestQueueDepth.set(await this.getQueueDepth());
      return {
        flushed,
        logs: batchLogs.length,
        spans: batchSpans.length,
        metrics: batchMetrics.length,
      };
    } finally {
      this.flushing = false;
    }
  }

  /**
   * Registers/updates Host records and HostServiceMapping edges from ingested metrics.
   */
  async syncHostsFromBatch(metricPoints) {
    if (!this.db?.host?.upsert) return;
    const hostsByKey = new Map();
    const hostServicePairs = new Map();

    for (const m of metricPoints) {
      if (!m.host) continue;
      const key = `${m.organizationId}:${m.host}`;
      const attrs = m.attributes || {};
      if (!hostsByKey.has(key)) {
        hostsByKey.set(key, {
          organizationId: m.organizationId,
          hostname: m.host,
          environment: m.environment || 'prod',
          os: attrs['os.type'] ? String(attrs['os.type']) : null,
          arch: attrs['host.arch'] ? String(attrs['host.arch']) : null,
          cpuCores: attrs['host.cpu.cores'] ? Number(attrs['host.cpu.cores']) : null,
          memoryBytes: attrs['host.memory.bytes'] ? BigInt(attrs['host.memory.bytes']) : null,
          agentVersion: attrs['agent.version'] ? String(attrs['agent.version']) : null,
          lastSeenAt: m.ts ? new Date(m.ts) : new Date(),
        });
      }
      if (m.serviceName && m.serviceName !== 'unknown' && m.serviceName !== 'apiwatch-agent') {
        hostServicePairs.set(`${key}:${m.serviceName}`, {
          organizationId: m.organizationId,
          hostname: m.host,
          serviceName: m.serviceName,
          lastSeenAt: m.ts ? new Date(m.ts) : new Date(),
        });
      }
    }

    const hostIdMap = new Map();
    for (const [key, h] of hostsByKey.entries()) {
      try {
        const upserted = await this.db.host.upsert({
          where: {
            organizationId_hostname: {
              organizationId: h.organizationId,
              hostname: h.hostname,
            },
          },
          create: {
            organizationId: h.organizationId,
            hostname: h.hostname,
            environment: h.environment,
            os: h.os,
            arch: h.arch,
            cpuCores: h.cpuCores,
            memoryBytes: h.memoryBytes,
            agentVersion: h.agentVersion,
            lastSeenAt: h.lastSeenAt,
          },
          update: {
            environment: h.environment,
            ...(h.os ? { os: h.os } : {}),
            ...(h.arch ? { arch: h.arch } : {}),
            ...(h.cpuCores ? { cpuCores: h.cpuCores } : {}),
            ...(h.memoryBytes ? { memoryBytes: h.memoryBytes } : {}),
            ...(h.agentVersion ? { agentVersion: h.agentVersion } : {}),
            lastSeenAt: h.lastSeenAt,
          },
        });
        hostIdMap.set(key, upserted.id);
      } catch {
        // ignore mock/race
      }
    }

    if (
      hostServicePairs.size > 0 &&
      this.db?.service?.findMany &&
      this.db?.hostServiceMapping?.upsert
    ) {
      const orgIds = [...new Set([...hostServicePairs.values()].map((p) => p.organizationId))];
      for (const orgId of orgIds) {
        const services = await this.db.service.findMany({ where: { organizationId: orgId } });
        const svcByName = new Map(services.map((s) => [s.name.toLowerCase(), s]));
        for (const pair of hostServicePairs.values()) {
          if (pair.organizationId !== orgId) continue;
          const svc = svcByName.get(pair.serviceName.toLowerCase());
          const hostId = hostIdMap.get(`${orgId}:${pair.hostname}`);
          if (!svc || !hostId) continue;
          try {
            await this.db.hostServiceMapping.upsert({
              where: {
                organizationId_hostname_serviceId: {
                  organizationId: orgId,
                  hostname: pair.hostname,
                  serviceId: svc.id,
                },
              },
              create: {
                organizationId: orgId,
                hostId,
                hostname: pair.hostname,
                serviceId: svc.id,
                source: 'AUTO_TELEMETRY',
                confidence: 0.9,
                lastSeenAt: pair.lastSeenAt,
              },
              update: {
                lastSeenAt: pair.lastSeenAt,
              },
            });
          } catch {
            // ignore mock/race
          }
        }
      }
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
