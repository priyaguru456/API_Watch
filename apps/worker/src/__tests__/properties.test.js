import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  calculatePercentile,
  RESOLUTION_INTERVALS,
  RollupEngine,
} from '../rollups/rollup-engine.js';
import { createInitialIncidentState, reduceIncidentState } from '@apiwatch/shared';

function createInMemoryRollupDb(checkResults) {
  const aggregates = new Map();
  return {
    aggregates,
    checkResult: {
      findMany: async ({ where }) =>
        checkResults.filter((cr) => {
          const t = new Date(cr.checkedAt).getTime();
          return t >= where.checkedAt.gte.getTime() && t < where.checkedAt.lt.getTime();
        }),
    },
    metricAggregate: {
      upsert: async ({ where, create }) => {
        const k = where.organizationId_serviceId_bucketResolution_bucketStart;
        const key = `${k.organizationId}:${k.serviceId}:${k.bucketResolution}:${k.bucketStart.getTime()}`;
        aggregates.set(key, create);
        return create;
      },
    },
  };
}

describe('Property-based tests: rollup merging & incident reducer', () => {
  it('calculatePercentile is bounded by [min, max] and monotonic in q', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 10000 }), { minLength: 1, maxLength: 60 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (nums, qA, qB) => {
          const sorted = [...nums].sort((a, b) => a - b);
          const [q1, q2] = qA <= qB ? [qA, qB] : [qB, qA];
          const p1 = calculatePercentile(sorted, q1);
          const p2 = calculatePercentile(sorted, q2);

          expect(p1).toBeGreaterThanOrEqual(sorted[0]);
          expect(p1).toBeLessThanOrEqual(sorted[sorted.length - 1]);
          expect(p2).toBeGreaterThanOrEqual(sorted[0]);
          expect(p2).toBeLessThanOrEqual(sorted[sorted.length - 1]);
          // Allow 0.1 rounding tolerance from Math.round(x * 10) / 10
          expect(p2 + 0.1).toBeGreaterThanOrEqual(p1);
        }
      ),
      { numRuns: 150 }
    );
  });

  it('RollupEngine closed watermark aligns to resolution boundary and runRollup preserves aggregate invariants idempotently', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom('1m', '1h', '1d'),
        fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 }),
        fc.array(
          fc.record({
            isSuccess: fc.boolean(),
            responseTimeMs: fc.integer({ min: 1, max: 5000 }),
            offsetMs: fc.integer({ min: 1, max: 59_000 }),
          }),
          { minLength: 1, maxLength: 30 }
        ),
        async (resolution, atMs, samples) => {
          const engine = new RollupEngine({ db: {} });
          const atTime = new Date(atMs);
          const watermark = engine.getClosedBucketWatermark(resolution, atTime);
          const intervalMs = RESOLUTION_INTERVALS[resolution];

          expect(watermark.getTime()).toBeLessThanOrEqual(atMs);
          expect(watermark.getTime() % intervalMs).toBe(0);

          const bucketStartMs = watermark.getTime() - intervalMs;
          const checkResults = samples.map((s, idx) => ({
            id: `cr-${idx}`,
            organizationId: 'org-1',
            serviceId: 'svc-1',
            checkedAt: new Date(bucketStartMs + (s.offsetMs % intervalMs)),
            isSuccess: s.isSuccess,
            responseTimeMs: s.responseTimeMs,
            region: 'us-east-1',
          }));

          const db = createInMemoryRollupDb(checkResults);
          const runner = new RollupEngine({ db });
          await runner.runRollup({
            resolution,
            fromDate: new Date(bucketStartMs),
            atTime,
          });
          const firstSnapshot = Array.from(db.aggregates.values());

          // Re-running on the same closed window must be idempotent
          await runner.runRollup({
            resolution,
            fromDate: new Date(bucketStartMs),
            atTime,
          });
          const secondSnapshot = Array.from(db.aggregates.values());
          expect(secondSnapshot).toEqual(firstSnapshot);

          for (const agg of firstSnapshot) {
            expect(agg.totalChecks).toBe(checkResults.length);
            expect(agg.failedChecks).toBeGreaterThanOrEqual(0);
            expect(agg.failedChecks).toBeLessThanOrEqual(agg.totalChecks);
            expect(agg.successRate).toBeGreaterThanOrEqual(0);
            expect(agg.successRate).toBeLessThanOrEqual(100);
            expect(agg.minResponseTimeMs).toBeLessThanOrEqual(agg.avgResponseTimeMs);
            expect(agg.avgResponseTimeMs).toBeLessThanOrEqual(agg.maxResponseTimeMs);
            expect(agg.p50Ms).toBeLessThanOrEqual(agg.p75Ms + 0.1);
            expect(agg.p75Ms).toBeLessThanOrEqual(agg.p90Ms + 0.1);
            expect(agg.p90Ms).toBeLessThanOrEqual(agg.p95Ms + 0.1);
            expect(agg.p95Ms).toBeLessThanOrEqual(agg.p99Ms + 0.1);
          }
        }
      ),
      { numRuns: 50 }
    );
  });

  it('incident reducer maintains at most one open incident per service and monotonic lifecycle', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.array(
          fc.record({
            isSuccess: fc.boolean(),
            responseTimeMs: fc.integer({ min: 5, max: 500 }),
          }),
          { minLength: 1, maxLength: 60 }
        ),
        (failureThreshold, successThreshold, checks) => {
          let state = createInitialIncidentState({ status: 'OPERATIONAL' });
          let seenIncidentIds = new Set();
          let currentIncidentId = null;
          let t = 1_700_000_000_000;

          const config = {
            serviceId: 'svc-prop',
            failureThreshold,
            successThreshold,
            quorumCount: 1,
            regions: ['us-east-1'],
            interval: 60,
          };

          for (const check of checks) {
            t += 60_000;
            const { newState, decisions } = reduceIncidentState(
              state,
              {
                isSuccess: check.isSuccess,
                responseTimeMs: check.responseTimeMs,
                region: 'us-east-1',
                checkedAt: new Date(t),
              },
              config,
              t
            );

            // At most one open incident per service (single object or null, never >1)
            expect(Array.isArray(newState.activeIncident)).toBe(false);
            expect(newState.consecutiveFailures).toBeGreaterThanOrEqual(0);
            expect(newState.consecutiveSuccesses).toBeGreaterThanOrEqual(0);

            if (check.isSuccess) {
              expect(newState.consecutiveFailures).toBe(0);
            } else {
              expect(newState.consecutiveSuccesses).toBe(0);
            }

            // Monotonic lifecycle: an opened incident keeps its identity until resolved,
            // and a resolved incident ID is never reopened.
            if (newState.activeIncident) {
              const id = newState.activeIncident.id || newState.activeIncident.startedAt;
              if (currentIncidentId !== null) {
                expect(id).toBe(currentIncidentId);
              } else {
                expect(seenIncidentIds.has(id)).toBe(false);
                seenIncidentIds.add(id);
                currentIncidentId = id;
              }
            } else {
              currentIncidentId = null;
            }

            // Verify decision consistency: cannot open and resolve in the same step
            const types = decisions.map((d) => d.type);
            expect(!(types.includes('OPEN_INCIDENT') && types.includes('RESOLVE_INCIDENT'))).toBe(
              true
            );

            state = newState;
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('incident reducer never mutates state when status is PAUSED', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.integer({ min: 0, max: 5000 }), (isSuccess, responseTimeMs) => {
        const paused = createInitialIncidentState({ status: 'PAUSED' });
        const { newState, decisions } = reduceIncidentState(
          paused,
          { isSuccess, responseTimeMs, region: 'us-east-1' },
          { serviceId: 'svc-1' },
          1_700_000_000_000
        );
        expect(newState).toBe(paused);
        expect(decisions[0].type).toBe('SKIPPED_PAUSED');
      }),
      { numRuns: 50 }
    );
  });
});
