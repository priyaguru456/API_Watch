import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { PartitionManager } from '../../apps/worker/src/rollups/partition-manager.js';
import { createIntegrationContext } from './harness.js';

describe('PostgreSQL Partitioning & Pruning Integration', () => {
  let ctx;
  let partitionManager;

  beforeAll(async () => {
    ctx = await createIntegrationContext({ name: 'partitions' });
    partitionManager = new PartitionManager({ db: ctx.adminDb, tableName: 'check_results' });
  });

  beforeEach(async () => {
    await ctx.truncateAll();
  });

  afterAll(async () => {
    if (ctx) await ctx.cleanup();
  });

  it('creates next month partition, drops expired partitions, keeps queries working, and EXPLAIN shows partition pruning', async () => {
    const now = new Date();
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 15));
    const expiredMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 15));

    // 1. Create current + next month partitions via PartitionManager
    const ensured = await partitionManager.ensurePartitionsExist(now);
    const nextPartName = partitionManager.getPartitionNameForDate(nextMonth);
    expect(ensured.some((p) => p.partitionName === nextPartName)).toBe(true);

    // 2. Create an expired partition (6 months ago)
    const expiredPartName = partitionManager.getPartitionNameForDate(expiredMonth);
    await ctx.adminDb.$queryRawUnsafe(
      'SELECT create_monthly_partition($1::text, $2::timestamptz)',
      'check_results',
      expiredMonth.toISOString()
    );

    const beforeDrop = await ctx.adminDb.$queryRawUnsafe(
      `SELECT c.relname FROM pg_inherits i
       JOIN pg_class p ON p.oid = i.inhparent
       JOIN pg_class c ON c.oid = i.inhrelid
       WHERE p.relname = 'check_results'`
    );
    const namesBefore = beforeDrop.map((r) => r.relname);
    expect(namesBefore).toContain(nextPartName);
    expect(namesBefore).toContain(expiredPartName);

    // 3. Drop expired partitions older than 3 months
    const droppedResult = await ctx.adminDb.$queryRawUnsafe(
      `SELECT drop_expired_monthly_partitions('check_results', 3) AS dropped`
    );
    expect(droppedResult[0].dropped).toBeGreaterThanOrEqual(1);

    const afterDrop = await ctx.adminDb.$queryRawUnsafe(
      `SELECT c.relname FROM pg_inherits i
       JOIN pg_class p ON p.oid = i.inhparent
       JOIN pg_class c ON c.oid = i.inhrelid
       WHERE p.relname = 'check_results'`
    );
    const namesAfter = afterDrop.map((r) => r.relname);
    expect(namesAfter).toContain(nextPartName);
    expect(namesAfter).not.toContain(expiredPartName);

    // 4. Insert data into current month & next month and confirm queries work
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Partition Org', slug: 'partition-org' },
    });
    const service = await ctx.adminDb.service.create({
      data: {
        organizationId: org.id,
        name: 'Partitioned Service',
        url: 'https://part.example.com/health',
      },
    });

    const curMonthTime = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 10, 12, 0, 0));
    const nextMonthTime = new Date(
      Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth(), 10, 12, 0, 0)
    );

    await ctx.adminDb.checkResult.createMany({
      data: [
        {
          organizationId: org.id,
          serviceId: service.id,
          region: 'us-east-1',
          isSuccess: true,
          statusCode: 200,
          responseTimeMs: 42,
          checkedAt: curMonthTime,
        },
        {
          organizationId: org.id,
          serviceId: service.id,
          region: 'us-east-1',
          isSuccess: true,
          statusCode: 200,
          responseTimeMs: 55,
          checkedAt: nextMonthTime,
        },
      ],
    });

    const { startDate, endDate } = partitionManager.getPartitionBoundsForDate(nextMonth);
    const queriedNext = await ctx.adminDb.checkResult.findMany({
      where: {
        serviceId: service.id,
        checkedAt: { gte: new Date(startDate), lt: new Date(endDate) },
      },
    });
    expect(queriedNext).toHaveLength(1);
    expect(queriedNext[0].responseTimeMs).toBe(55);

    // 5. Verify EXPLAIN shows partition pruning (only nextMonth partition is scanned)
    const explainRows = await ctx.adminDb.$queryRawUnsafe(
      `EXPLAIN (FORMAT TEXT) SELECT * FROM "check_results" WHERE "checkedAt" >= $1::timestamptz AND "checkedAt" < $2::timestamptz`,
      startDate,
      endDate
    );
    const planText = explainRows.map((r) => r['QUERY PLAN']).join('\n');
    const curPartName = partitionManager.getPartitionNameForDate(now);

    expect(planText).toContain(nextPartName);
    expect(planText).not.toContain(curPartName);
  });
});
