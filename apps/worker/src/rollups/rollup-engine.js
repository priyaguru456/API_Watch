import { logger } from '../logger.js';

export const RESOLUTION_INTERVALS = {
  '1m': 60 * 1000,
  '1h': 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
};

export const RESOLUTION_PG_INTERVALS = {
  '1m': '1 minute',
  '1h': '1 hour',
  '1d': '1 day',
};

/**
 * Calculates quantile value from a sorted array of numbers using linear interpolation.
 *
 * @param {number[]} sortedNumbers
 * @param {number} q Quantile between 0 and 1 (e.g. 0.5 for p50, 0.95 for p95)
 * @returns {number}
 */
export function calculatePercentile(sortedNumbers, q) {
  if (!sortedNumbers || sortedNumbers.length === 0) return 0;
  if (sortedNumbers.length === 1) return sortedNumbers[0];

  const index = (sortedNumbers.length - 1) * q;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;

  if (upper === lower) {
    return sortedNumbers[lower];
  }

  return (
    Math.round((sortedNumbers[lower] * (1 - weight) + sortedNumbers[upper] * weight) * 10) / 10
  );
}

/**
 * Metric Rollup Engine
 * Executes raw SQL or high-precision in-memory rollups for 1m / 1h / 1d buckets with
 * watermark tracking, closed buckets only, and ON CONFLICT upsert.
 */
export class RollupEngine {
  /**
   * @param {object} options
   * @param {any} options.db PrismaClient or MockPrisma
   * @param {any} [options.redis] Redis instance for watermark caching
   */
  constructor({ db, redis = null }) {
    this.db = db;
    this.redis = redis;
    this.watermarks = new Map(); // key: resolution -> Date
  }

  /**
   * Computes the closed bucket watermark for a resolution.
   * Closed bucket rule: current time floored to bucket boundary.
   *
   * @param {'1m'|'1h'|'1d'} resolution
   * @param {Date} [atTime=new Date()]
   * @returns {Date} Watermark timestamp
   */
  getClosedBucketWatermark(resolution, atTime = new Date()) {
    const intervalMs = RESOLUTION_INTERVALS[resolution] || RESOLUTION_INTERVALS['1m'];
    const nowMs = atTime.getTime();
    const flooredMs = Math.floor(nowMs / intervalMs) * intervalMs;
    return new Date(flooredMs);
  }

  /**
   * Retrieves last processed watermark for resolution.
   */
  async getWatermark(resolution) {
    if (this.redis) {
      try {
        const val = await this.redis.get(`apiwatch:rollup:watermark:${resolution}`);
        if (val) return new Date(val);
      } catch (err) {
        logger.warn({ err }, 'Failed to read watermark from Redis');
      }
    }
    return this.watermarks.get(resolution) || null;
  }

  /**
   * Updates last processed watermark for resolution.
   */
  async setWatermark(resolution, watermark) {
    this.watermarks.set(resolution, watermark);
    if (this.redis) {
      try {
        await this.redis.set(`apiwatch:rollup:watermark:${resolution}`, watermark.toISOString());
      } catch (err) {
        logger.warn({ err }, 'Failed to persist watermark in Redis');
      }
    }
  }

  /**
   * Generates PostgreSQL raw SQL query for closed bucket rollups with ON CONFLICT.
   *
   * @param {'1m'|'1h'|'1d'} resolution
   * @param {string} fromTimestamp ISO string
   * @param {string} toTimestamp ISO string (closed bucket watermark)
   * @returns {string}
   */
  buildPostgresRollupSql(resolution, fromTimestamp, toTimestamp) {
    const pgInterval = RESOLUTION_PG_INTERVALS[resolution] || '1 minute';

    return `
      INSERT INTO "metric_aggregates" (
        "id",
        "organizationId", "serviceId", "bucketResolution", "bucketStart", "bucketEnd",
        "totalChecks", "failedChecks", "successRate",
        "avgResponseTimeMs", "minResponseTimeMs", "maxResponseTimeMs",
        "p50Ms", "p75Ms", "p90Ms", "p95Ms", "p99Ms",
        "regions", "updatedAt"
      )
      SELECT
        gen_random_uuid()::text,
        "organizationId",
        "serviceId",
        '${resolution}' AS "bucketResolution",
        date_bin('${pgInterval}'::interval, "checkedAt", TIMESTAMPTZ '2000-01-01') AS "bucketStart",
        date_bin('${pgInterval}'::interval, "checkedAt", TIMESTAMPTZ '2000-01-01') + '${pgInterval}'::interval AS "bucketEnd",
        COUNT(*)::int AS "totalChecks",
        COUNT(*) FILTER (WHERE "isSuccess" = false)::int AS "failedChecks",
        ROUND((COUNT(*) FILTER (WHERE "isSuccess" = true)::float / NULLIF(COUNT(*), 0) * 100.0)::numeric, 2)::float AS "successRate",
        ROUND(AVG("responseTimeMs")::numeric, 2)::float AS "avgResponseTimeMs",
        MIN("responseTimeMs")::int AS "minResponseTimeMs",
        MAX("responseTimeMs")::int AS "maxResponseTimeMs",
        percentile_cont(0.50) WITHIN GROUP (ORDER BY "responseTimeMs") AS "p50Ms",
        percentile_cont(0.75) WITHIN GROUP (ORDER BY "responseTimeMs") AS "p75Ms",
        percentile_cont(0.90) WITHIN GROUP (ORDER BY "responseTimeMs") AS "p90Ms",
        percentile_cont(0.95) WITHIN GROUP (ORDER BY "responseTimeMs") AS "p95Ms",
        percentile_cont(0.99) WITHIN GROUP (ORDER BY "responseTimeMs") AS "p99Ms",
        jsonb_agg(DISTINCT "region") AS "regions",
        NOW() AS "updatedAt"
      FROM "check_results"
      WHERE "checkedAt" >= '${fromTimestamp}' AND "checkedAt" < '${toTimestamp}'
      GROUP BY "organizationId", "serviceId", "bucketStart", "bucketEnd"
      ON CONFLICT ("organizationId", "serviceId", "bucketResolution", "bucketStart")
      DO UPDATE SET
        "bucketEnd" = EXCLUDED."bucketEnd",
        "totalChecks" = EXCLUDED."totalChecks",
        "failedChecks" = EXCLUDED."failedChecks",
        "successRate" = EXCLUDED."successRate",
        "avgResponseTimeMs" = EXCLUDED."avgResponseTimeMs",
        "minResponseTimeMs" = EXCLUDED."minResponseTimeMs",
        "maxResponseTimeMs" = EXCLUDED."maxResponseTimeMs",
        "p50Ms" = EXCLUDED."p50Ms",
        "p75Ms" = EXCLUDED."p75Ms",
        "p90Ms" = EXCLUDED."p90Ms",
        "p95Ms" = EXCLUDED."p95Ms",
        "p99Ms" = EXCLUDED."p99Ms",
        "regions" = EXCLUDED."regions",
        "updatedAt" = EXCLUDED."updatedAt";
    `.trim();
  }

  /**
   * Executes rollup job for the given resolution across closed buckets.
   *
   * @param {object} [options]
   * @param {'1m'|'1h'|'1d'} [options.resolution='1m']
   * @param {Date} [options.fromDate]
   * @param {Date} [options.atTime=new Date()]
   * @returns {Promise<{ resolution: string, bucketsUpserted: number, watermark: Date }>}
   */
  async runRollup({ resolution = '1m', fromDate = null, atTime = new Date() } = {}) {
    const watermark = this.getClosedBucketWatermark(resolution, atTime);
    const intervalMs = RESOLUTION_INTERVALS[resolution] || RESOLUTION_INTERVALS['1m'];

    // If fromDate is not explicitly provided, look up last watermark or look back 1 interval
    let start = fromDate;
    if (!start) {
      const lastWatermark = await this.getWatermark(resolution);
      if (lastWatermark && lastWatermark < watermark) {
        start = lastWatermark;
      } else {
        start = new Date(watermark.getTime() - intervalMs * 2);
      }
    }

    if (start >= watermark) {
      return { resolution, bucketsUpserted: 0, watermark };
    }

    // In-memory rollup processing (works with both MockPrisma and real DB records)
    const checkResults = await this.db.checkResult.findMany({
      where: {
        checkedAt: {
          gte: start,
          lt: watermark,
        },
      },
      take: 100000,
    });

    // Group checks into [bucketStart, bucketEnd) by (organizationId, serviceId)
    const bucketMap = new Map();

    for (const cr of checkResults) {
      if (!cr.serviceId || !cr.organizationId) continue;

      const checkTime = new Date(cr.checkedAt).getTime();
      const bStartMs = Math.floor(checkTime / intervalMs) * intervalMs;
      const bEndMs = bStartMs + intervalMs;

      // Closed buckets only rule: Skip bucket if it ends after watermark
      if (bEndMs > watermark.getTime()) continue;

      const groupKey = `${cr.organizationId}:${cr.serviceId}:${bStartMs}`;
      if (!bucketMap.has(groupKey)) {
        bucketMap.set(groupKey, {
          organizationId: cr.organizationId,
          serviceId: cr.serviceId,
          bucketResolution: resolution,
          bucketStart: new Date(bStartMs),
          bucketEnd: new Date(bEndMs),
          latencies: [],
          failures: 0,
          total: 0,
          regions: new Set(),
        });
      }

      const b = bucketMap.get(groupKey);
      b.total++;
      if (!cr.isSuccess) b.failures++;
      b.latencies.push(cr.responseTimeMs || 0);
      if (cr.region) b.regions.add(cr.region);
    }

    let bucketsUpserted = 0;

    for (const b of bucketMap.values()) {
      b.latencies.sort((x, y) => x - y);

      const totalChecks = b.total;
      const failedChecks = b.failures;
      const successChecks = totalChecks - failedChecks;
      const successRate =
        totalChecks > 0 ? Math.round((successChecks / totalChecks) * 10000) / 100 : 100.0;

      const sumLatency = b.latencies.reduce((acc, v) => acc + v, 0);
      const avgResponseTimeMs =
        totalChecks > 0 ? Math.round((sumLatency / totalChecks) * 10) / 10 : 0;
      const minResponseTimeMs = b.latencies.length > 0 ? b.latencies[0] : 0;
      const maxResponseTimeMs = b.latencies.length > 0 ? b.latencies[b.latencies.length - 1] : 0;

      const p50Ms = calculatePercentile(b.latencies, 0.5);
      const p75Ms = calculatePercentile(b.latencies, 0.75);
      const p90Ms = calculatePercentile(b.latencies, 0.9);
      const p95Ms = calculatePercentile(b.latencies, 0.95);
      const p99Ms = calculatePercentile(b.latencies, 0.99);

      const aggregateData = {
        organizationId: b.organizationId,
        serviceId: b.serviceId,
        bucketResolution: resolution,
        bucketStart: b.bucketStart,
        bucketEnd: b.bucketEnd,
        totalChecks,
        failedChecks,
        successRate,
        avgResponseTimeMs,
        minResponseTimeMs,
        maxResponseTimeMs,
        p50Ms,
        p75Ms,
        p90Ms,
        p95Ms,
        p99Ms,
        regions: Array.from(b.regions),
      };

      await this.db.metricAggregate.upsert({
        where: {
          organizationId_serviceId_bucketResolution_bucketStart: {
            organizationId: b.organizationId,
            serviceId: b.serviceId,
            bucketResolution: resolution,
            bucketStart: b.bucketStart,
          },
        },
        create: aggregateData,
        update: aggregateData,
      });

      bucketsUpserted++;
    }

    await this.setWatermark(resolution, watermark);

    logger.info(
      { resolution, bucketsUpserted, watermark: watermark.toISOString() },
      `Rollup ${resolution} completed successfully`
    );

    return {
      resolution,
      bucketsUpserted,
      watermark,
    };
  }

  /**
   * Executes EXPLAIN ANALYZE demonstration on partitioned check_results.
   * Demonstrates partition pruning and index utilization.
   *
   * @param {string} serviceId
   * @returns {Promise<Array<string>>}
   */
  async explainAnalyzePartitionQuery(serviceId) {
    const sql = `EXPLAIN (ANALYZE, BUFFERS)
      SELECT * FROM "check_results_partitioned"
      WHERE "serviceId" = '${serviceId}' AND "checkedAt" >= NOW() - INTERVAL '30 days'
      ORDER BY "checkedAt" DESC LIMIT 100;`;

    let plan = [];
    if (typeof this.db.$queryRawUnsafe === 'function') {
      const res = await this.db.$queryRawUnsafe(sql);
      plan = Array.isArray(res) ? res.map((r) => r['QUERY PLAN'] || JSON.stringify(r)) : [];
    }

    return plan;
  }

  /**
   * Precomputes UptimeDaily rows from 1d MetricAggregate records for fast status page rendering.
   *
   * @param {object} [options]
   * @param {string} [options.organizationId]
   * @param {string} [options.date] YYYY-MM-DD
   * @returns {Promise<{ upserted: number }>}
   */
  async computeUptimeDaily({ organizationId = null, date = null } = {}) {
    if (!this.db.uptimeDaily?.upsert) return { upserted: 0 };

    const where = { bucketResolution: '1d' };
    if (organizationId) where.organizationId = organizationId;
    if (date) {
      const start = new Date(`${date}T00:00:00.000Z`);
      const end = new Date(`${date}T23:59:59.999Z`);
      where.bucketStart = { gte: start, lte: end };
    }

    const aggregates = await this.db.metricAggregate.findMany({ where });
    let upserted = 0;

    for (const agg of aggregates) {
      const dateStr = new Date(agg.bucketStart).toISOString().slice(0, 10);
      const totalChecks = agg.totalChecks || 0;
      const failedChecks = agg.failedChecks || 0;
      const uptimePercentage =
        agg.successRate !== undefined
          ? agg.successRate
          : totalChecks > 0
            ? Math.round(((totalChecks - failedChecks) / totalChecks) * 10000) / 100
            : 100.0;
      const downtimeMinutes = Math.round(((100 - uptimePercentage) / 100) * 1440);

      await this.db.uptimeDaily.upsert({
        where: {
          organizationId_serviceId_date: {
            organizationId: agg.organizationId,
            serviceId: agg.serviceId,
            date: dateStr,
          },
        },
        create: {
          organizationId: agg.organizationId,
          serviceId: agg.serviceId,
          date: dateStr,
          totalChecks,
          failedChecks,
          uptimePercentage,
          downtimeMinutes,
          incidentCount: failedChecks > 0 ? 1 : 0,
        },
        update: {
          totalChecks,
          failedChecks,
          uptimePercentage,
          downtimeMinutes,
          incidentCount: failedChecks > 0 ? 1 : 0,
        },
      });
      upserted++;
    }

    return { upserted };
  }
}
