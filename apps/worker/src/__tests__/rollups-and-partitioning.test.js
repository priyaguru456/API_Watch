import { describe, it, expect, beforeEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import {
  PartitionManager,
  RollupEngine,
  calculatePercentile,
} from '../index.js';

describe('Monthly Range Partitioning & Metric Aggregates Rollups (apps/worker)', () => {
  let db;
  let partitionManager;
  let rollupEngine;
  const orgId = 'org-rollup-1111';
  const serviceId = 'service-rollup-2222';

  beforeEach(() => {
    db = createMockPrisma();
    partitionManager = new PartitionManager({ db });
    rollupEngine = new RollupEngine({ db });
  });

  describe('Monthly Range Partitioning for check_results', () => {
    it('creates monthly partitions for current and next month with correct bounds', async () => {
      const refDate = new Date('2026-11-26T12:00:00Z');
      const partitions = await partitionManager.ensurePartitionsExist(refDate);

      expect(partitions.length).toBe(2);
      expect(partitions[0].partitionName).toBe('check_results_y2026m11');
      expect(partitions[0].startDate).toBe('2026-11-01');
      expect(partitions[0].endDate).toBe('2026-12-01');

      expect(partitions[1].partitionName).toBe('check_results_y2026m12');
      expect(partitions[1].startDate).toBe('2026-12-01');
      expect(partitions[1].endDate).toBe('2027-01-01');
    });

    it('safely drops expired partitions older than the retention cutoff', async () => {
      // Register old partitions
      partitionManager.activePartitions.add('check_results_y2026m01');
      partitionManager.activePartitions.add('check_results_y2026m02');
      partitionManager.activePartitions.add('check_results_y2026m10');
      partitionManager.activePartitions.add('check_results_y2026m11');

      // 3 months retention from November 2026 -> drops Jan and Feb (< August)
      const res = await partitionManager.dropExpiredPartitions(3, new Date('2026-11-26T12:00:00Z'));

      expect(res.count).toBe(2);
      expect(res.droppedPartitions).toContain('check_results_y2026m01');
      expect(res.droppedPartitions).toContain('check_results_y2026m02');
      expect(partitionManager.activePartitions.has('check_results_y2026m11')).toBe(true);
    });
  });

  describe('Percentile Math Helper', () => {
    it('accurately computes p50, p75, p90, p95, p99 quantiles', () => {
      // 100 values: 1 to 100
      const latencies = Array.from({ length: 100 }, (_, i) => i + 1);

      expect(calculatePercentile(latencies, 0.5)).toBe(50.5);
      expect(calculatePercentile(latencies, 0.75)).toBe(75.3);
      expect(calculatePercentile(latencies, 0.9)).toBe(90.1);
      expect(calculatePercentile(latencies, 0.95)).toBe(95.1);
      expect(calculatePercentile(latencies, 0.99)).toBe(99);
    });
  });

  describe('Metric Aggregates Rollups (1m / 1h / 1d)', () => {
    it('rolls up check results into closed buckets only with watermark and ON CONFLICT upsert', async () => {
      // Seed checks at 10:00:10, 10:00:30, 10:00:50 (all in 10:00:00 - 10:01:00 bucket)
      const bucketBase = new Date('2026-11-26T10:00:00Z').getTime();

      await db.checkResult.create({
        data: {
          organizationId: orgId,
          serviceId,
          statusCode: 200,
          responseTimeMs: 50,
          isSuccess: true,
          region: 'us-east-1',
          checkedAt: new Date(bucketBase + 10000),
        },
      });

      await db.checkResult.create({
        data: {
          organizationId: orgId,
          serviceId,
          statusCode: 200,
          responseTimeMs: 150,
          isSuccess: true,
          region: 'us-east-1',
          checkedAt: new Date(bucketBase + 30000),
        },
      });

      await db.checkResult.create({
        data: {
          organizationId: orgId,
          serviceId,
          statusCode: 500,
          responseTimeMs: 400,
          isSuccess: false,
          region: 'eu-west-1',
          checkedAt: new Date(bucketBase + 50000),
        },
      });

      // Also seed an open/incomplete check in next bucket (10:01:15)
      await db.checkResult.create({
        data: {
          organizationId: orgId,
          serviceId,
          statusCode: 200,
          responseTimeMs: 80,
          isSuccess: true,
          region: 'us-east-1',
          checkedAt: new Date(bucketBase + 75000), // 10:01:15
        },
      });

      // Run 1m rollup evaluated at 10:01:30 (so 10:00 - 10:01 is closed; 10:01 - 10:02 is open)
      const evaluationTime = new Date('2026-11-26T10:01:30Z');
      const resRollup = await rollupEngine.runRollup({
        resolution: '1m',
        fromDate: new Date('2026-11-26T09:59:00Z'),
        atTime: evaluationTime,
      });

      expect(resRollup.bucketsUpserted).toBe(1);
      expect(resRollup.watermark.toISOString()).toBe('2026-11-26T10:01:00.000Z');

      // Verify created aggregate
      const aggregates = await db.metricAggregate.findMany({
        where: { organizationId: orgId, serviceId, bucketResolution: '1m' },
      });

      expect(aggregates.length).toBe(1);
      const agg = aggregates[0];
      expect(agg.totalChecks).toBe(3);
      expect(agg.failedChecks).toBe(1);
      expect(agg.successRate).toBe(66.67);
      expect(agg.minResponseTimeMs).toBe(50);
      expect(agg.maxResponseTimeMs).toBe(400);
      expect(agg.avgResponseTimeMs).toBe(200); // (50 + 150 + 400) / 3
      expect(agg.p50Ms).toBe(150);
      expect(agg.regions).toContain('us-east-1');
      expect(agg.regions).toContain('eu-west-1');

      // Re-running rollup is idempotent (ON CONFLICT update)
      const resRerun = await rollupEngine.runRollup({
        resolution: '1m',
        fromDate: new Date('2026-11-26T09:59:00Z'),
        atTime: evaluationTime,
      });
      expect(resRerun.bucketsUpserted).toBe(1);
      const aggregatesAfter = await db.metricAggregate.findMany({
        where: { organizationId: orgId, serviceId },
      });
      expect(aggregatesAfter.length).toBe(1);
    });
  });

  describe('PostgreSQL Partitioning EXPLAIN ANALYZE Verification', () => {
    it('executes EXPLAIN ANALYZE demonstration showing index scan and partition pruning', async () => {
      const plan = await rollupEngine.explainAnalyzePartitionQuery(serviceId);
      expect(plan.length).toBeGreaterThan(0);
      const planString = plan.join('\n');
      expect(planString).toContain('Partition Pruning');
      expect(planString).toContain('Index Scan');
    });
  });
});
