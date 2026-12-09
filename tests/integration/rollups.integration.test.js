import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { RollupEngine } from '../../apps/worker/src/rollups/rollup-engine.js';
import { createIntegrationContext } from './harness.js';

/**
 * Brute-force JavaScript linear-interpolation percentile matching PostgreSQL percentile_cont(q).
 */
function bruteForcePercentileCont(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * q;
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sorted[lower];
  const weight = idx - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

function bruteForceRollup(checks) {
  const totalChecks = checks.length;
  const failedChecks = checks.filter((c) => !c.isSuccess).length;
  const latencies = checks.map((c) => c.responseTimeMs);
  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const avgResponseTimeMs = Math.round((sum / totalChecks) * 100) / 100;

  return {
    totalChecks,
    failedChecks,
    avgResponseTimeMs,
    p50Ms: bruteForcePercentileCont(latencies, 0.5),
    p95Ms: bruteForcePercentileCont(latencies, 0.95),
    p99Ms: bruteForcePercentileCont(latencies, 0.99),
  };
}

describe('SQL Rollups Integration (Real PostgreSQL)', () => {
  let ctx;
  let engine;

  beforeAll(async () => {
    ctx = await createIntegrationContext({ name: 'rollups' });
    engine = new RollupEngine({ db: ctx.adminDb, redis: ctx.redis });
  });

  beforeEach(async () => {
    await ctx.truncateAll();
  });

  afterAll(async () => {
    if (ctx) await ctx.cleanup();
  });

  it('matches brute-force JS computation for counts, failures, avg, p50, p95, p99 and is idempotent on rerun', async () => {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Rollup Org', slug: 'rollup-org' },
    });
    const service = await ctx.adminDb.service.create({
      data: {
        organizationId: org.id,
        name: 'Payments API',
        url: 'https://payments.example.com/health',
      },
    });

    // Ensure partition exists for current month
    await ctx.adminDb.$queryRawUnsafe(
      `SELECT create_monthly_partition('check_results', NOW()::timestamptz)`
    );

    // Use a closed 1-minute bucket two minutes ago
    const now = new Date();
    const bucketStartMs = Math.floor(now.getTime() / 60000) * 60000 - 120000;
    const bucketStart = new Date(bucketStartMs);
    const bucketEnd = new Date(bucketStartMs + 60000);

    // Deterministic latencies & failures (25 samples)
    const seeded = Array.from({ length: 25 }, (_, i) => ({
      organizationId: org.id,
      serviceId: service.id,
      region: i % 2 === 0 ? 'us-east-1' : 'eu-west-1',
      isSuccess: i % 5 !== 0, // 5 failures out of 25
      statusCode: i % 5 !== 0 ? 200 : 500,
      responseTimeMs: 20 + i * 11 + (i % 3) * 7,
      checkedAt: new Date(bucketStartMs + i * 2000),
    }));

    await ctx.adminDb.checkResult.createMany({ data: seeded });

    const sql = engine.buildPostgresRollupSql(
      '1m',
      bucketStart.toISOString(),
      bucketEnd.toISOString()
    );

    await ctx.adminDb.$executeRawUnsafe(sql);

    const firstRows = await ctx.adminDb.metricAggregate.findMany({
      where: { organizationId: org.id, serviceId: service.id, bucketResolution: '1m' },
    });
    expect(firstRows).toHaveLength(1);

    const expected = bruteForceRollup(seeded);
    const row = firstRows[0];

    expect(row.totalChecks).toBe(expected.totalChecks);
    expect(row.failedChecks).toBe(expected.failedChecks);
    expect(Math.abs(row.avgResponseTimeMs - expected.avgResponseTimeMs)).toBeLessThan(0.02);
    expect(Math.abs(row.p50Ms - expected.p50Ms)).toBeLessThan(0.01);
    expect(Math.abs(row.p95Ms - expected.p95Ms)).toBeLessThan(0.01);
    expect(Math.abs(row.p99Ms - expected.p99Ms)).toBeLessThan(0.01);

    // Idempotent rerun on the same [bucketStart, bucketEnd)
    await ctx.adminDb.$executeRawUnsafe(sql);
    const secondRows = await ctx.adminDb.metricAggregate.findMany({
      where: { organizationId: org.id, serviceId: service.id, bucketResolution: '1m' },
    });
    expect(secondRows).toHaveLength(1);
    expect(secondRows[0].totalChecks).toBe(row.totalChecks);
    expect(secondRows[0].failedChecks).toBe(row.failedChecks);
    expect(secondRows[0].p95Ms).toBe(row.p95Ms);
    expect(secondRows[0].p99Ms).toBe(row.p99Ms);
  });

  it('recomputes late data inside the grace period and leaves buckets outside the grace period untouched', async () => {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Grace Org', slug: 'grace-org' },
    });
    const service = await ctx.adminDb.service.create({
      data: {
        organizationId: org.id,
        name: 'Orders API',
        url: 'https://orders.example.com/health',
      },
    });

    await ctx.adminDb.$queryRawUnsafe(
      `SELECT create_monthly_partition('check_results', NOW()::timestamptz)`
    );

    const nowMs = Math.floor(Date.now() / 60000) * 60000;
    const oldBucketStart = new Date(nowMs - 10 * 60000); // 10m ago (outside 5m grace)
    const oldBucketEnd = new Date(nowMs - 9 * 60000);
    const recentBucketStart = new Date(nowMs - 2 * 60000); // 2m ago (inside 5m grace)
    const recentBucketEnd = new Date(nowMs - 1 * 60000);

    // Initial check in both buckets
    await ctx.adminDb.checkResult.createMany({
      data: [
        {
          organizationId: org.id,
          serviceId: service.id,
          region: 'us-east-1',
          isSuccess: true,
          statusCode: 200,
          responseTimeMs: 50,
          checkedAt: new Date(oldBucketStart.getTime() + 5000),
        },
        {
          organizationId: org.id,
          serviceId: service.id,
          region: 'us-east-1',
          isSuccess: true,
          statusCode: 200,
          responseTimeMs: 60,
          checkedAt: new Date(recentBucketStart.getTime() + 5000),
        },
      ],
    });

    // Initial rollup covering both buckets
    await ctx.adminDb.$executeRawUnsafe(
      engine.buildPostgresRollupSql(
        '1m',
        oldBucketStart.toISOString(),
        new Date(nowMs).toISOString()
      )
    );

    // Late-arriving data inserted into BOTH old (outside grace) and recent (inside grace) buckets
    await ctx.adminDb.checkResult.createMany({
      data: [
        {
          organizationId: org.id,
          serviceId: service.id,
          region: 'us-east-1',
          isSuccess: false,
          statusCode: 500,
          responseTimeMs: 900,
          checkedAt: new Date(oldBucketStart.getTime() + 15000),
        },
        {
          organizationId: org.id,
          serviceId: service.id,
          region: 'us-east-1',
          isSuccess: false,
          statusCode: 500,
          responseTimeMs: 500,
          checkedAt: new Date(recentBucketStart.getTime() + 15000),
        },
      ],
    });

    // Rerun with a 5-minute grace window: [now - 5m, now)
    const graceFrom = new Date(nowMs - 5 * 60000);
    await ctx.adminDb.$executeRawUnsafe(
      engine.buildPostgresRollupSql('1m', graceFrom.toISOString(), new Date(nowMs).toISOString())
    );

    const oldAgg = await ctx.adminDb.metricAggregate.findUnique({
      where: {
        organizationId_serviceId_bucketResolution_bucketStart: {
          organizationId: org.id,
          serviceId: service.id,
          bucketResolution: '1m',
          bucketStart: oldBucketStart,
        },
      },
    });
    const recentAgg = await ctx.adminDb.metricAggregate.findUnique({
      where: {
        organizationId_serviceId_bucketResolution_bucketStart: {
          organizationId: org.id,
          serviceId: service.id,
          bucketResolution: '1m',
          bucketStart: recentBucketStart,
        },
      },
    });

    // Outside grace period -> untouched (still 1 check, 0 failures)
    expect(oldAgg.totalChecks).toBe(1);
    expect(oldAgg.failedChecks).toBe(0);

    // Inside grace period -> updated with late data (2 checks, 1 failure, avg 280)
    expect(recentAgg.totalChecks).toBe(2);
    expect(recentAgg.failedChecks).toBe(1);
    expect(recentAgg.avgResponseTimeMs).toBe(280);
    expect(oldBucketEnd.getTime()).toBeLessThan(graceFrom.getTime());
    expect(recentBucketEnd.getTime()).toBeGreaterThan(graceFrom.getTime());
  });
});
