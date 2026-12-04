import { describe, it, expect, beforeEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import {
  computeSloMetrics,
  calculateWindowBurnRate,
  evaluateMultiWindowBurnAlerts,
  generateSlaReport,
  DEFAULT_MULTI_WINDOW_ALERT_CONFIGS,
} from '../slo/slo-engine.js';
import { verifyEvidenceProof } from '@apiwatch/evidence';

describe('SLO Engine, Multi-Burn-Rate Alerts & SLA Reports', () => {
  let db;
  let orgA;
  let serviceA;

  beforeEach(async () => {
    db = createMockPrisma();

    orgA = await db.organization.create({
      data: { name: 'Acme Reliability Inc', slug: 'acme-reliability' },
    });

    serviceA = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Payment Gateway',
        slug: 'payment-gateway',
        baseUrl: 'https://payment.internal.acme.com',
      },
    });
  });

  describe('SLI Calculation & Error Budget Metrics', () => {
    it('computes availability SLI and remaining/consumed error budget correctly', () => {
      // 99.9% target over 30 days = 0.1% allowable error budget (0.001)
      const slo = {
        id: 'slo-1',
        organizationId: orgA.id,
        name: '99.9% Availability SLO',
        sliType: 'AVAILABILITY',
        targetPercentage: 99.9,
        windowDays: 30,
        windowType: 'ROLLING',
      };

      // In 10,000 total events: 9,985 good, 15 bad
      // Actual SLI = 99.85%
      // Allowable failure budget = 0.001 * 10,000 = 10 events
      // Bad events = 15 -> Budget consumed = 15 / 10 = 150% (budget exhausted)
      const aggregates = {
        totalRequests: 10000,
        goodRequests: 9985,
        totalEvents: 10000,
        goodEvents: 9985,
        badEvents: 15,
        windowDurationHours: 720, // 30 days * 24
      };

      const metrics = computeSloMetrics(slo, aggregates);

      expect(metrics.sliPercentage).toBe(99.85);
      expect(metrics.targetPercentage).toBe(99.9);
      expect(metrics.consumedErrorBudgetPercentage).toBe(150);
      expect(metrics.remainingErrorBudgetPercentage).toBe(0);
      expect(metrics.isBudgetExhausted).toBe(true);
      expect(metrics.isBreached).toBe(true);
    });

    it('computes latency SLI with latency threshold correctly', () => {
      const slo = {
        id: 'slo-2',
        organizationId: orgA.id,
        name: '99.0% Latency < 200ms',
        sliType: 'LATENCY',
        targetPercentage: 99.0,
        windowDays: 7,
        latencyThresholdMs: 200,
        windowType: 'ROLLING',
      };

      // 1000 requests, 995 requests under 200ms, 5 slow
      // Allowable budget = 1.0% = 10 requests
      // Consumed = 5 / 10 = 50%
      // Remaining = 50%
      const aggregates = {
        totalRequests: 1000,
        goodRequests: 995,
        badRequests: 5,
        windowDurationHours: 168,
      };

      const metrics = computeSloMetrics(slo, aggregates);

      expect(metrics.sliPercentage).toBe(99.5);
      expect(metrics.consumedErrorBudgetPercentage).toBe(50);
      expect(metrics.remainingErrorBudgetPercentage).toBe(50);
      expect(metrics.isBudgetExhausted).toBe(false);
      expect(metrics.isBreached).toBe(false);
    });

    it('computes projected breach date when burn rate is elevated', () => {
      const slo = {
        id: 'slo-3',
        organizationId: orgA.id,
        name: '99.9% Availability with Projection',
        sliType: 'AVAILABILITY',
        targetPercentage: 99.9,
        windowDays: 30,
        windowType: 'ROLLING',
      };

      // Half the budget consumed in 1/4 of the window -> burn rate = 2.0x
      // Consumed 50% in 7.5 days. At this rate, remaining 50% consumed in 7.5 days.
      const aggregates = {
        totalRequests: 100000,
        goodRequests: 99950,
        badEvents: 50, // budget is 100 bad events
        windowDurationHours: 180, // 7.5 days observed
      };

      const metrics = computeSloMetrics(slo, aggregates);

      expect(metrics.consumedErrorBudgetPercentage).toBe(50);
      expect(metrics.remainingErrorBudgetPercentage).toBe(50);
      expect(metrics.burnRate).toBe(2);
      expect(metrics.projectedBreachDate).toBeDefined();

      const projectedDate = new Date(metrics.projectedBreachDate);
      const now = Date.now();
      expect(projectedDate.getTime()).toBeGreaterThan(now);
    });
  });

  describe('Multi-Window Multi-Burn-Rate Alerting (Criterion: Injected failures trigger fast-burn alert)', () => {
    it('triggers fast-burn alert (14x over 1h and 5m) at the expected time when failures are injected', async () => {
      const slo = await db.slo.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceA.id,
          name: 'Core Checkout Availability',
          sliType: 'AVAILABILITY',
          targetPercentage: 99.9, // 0.1% error budget
          windowDays: 30,
          windowType: 'ROLLING',
        },
      });

      // Target = 99.9%, Budget = 0.001
      // 14x burn rate over 1 hour:
      // Failure rate needed = 14 * 0.001 = 0.014 (1.4% failure rate)
      // If 10,000 requests per hour, 140 failures in 1h = 14x burn rate!
      // If 1,000 requests in 5m, 14 failures in 5m = 14x burn rate!

      const window1hAggregates = {
        totalRequests: 10000,
        goodRequests: 9860,
        badRequests: 140, // 1.4% failures = exactly 14x burn rate
        windowHours: 1,
      };

      const window5mAggregates = {
        totalRequests: 1000,
        goodRequests: 985,
        badRequests: 15, // 1.5% failures = 15x burn rate
        windowHours: 5 / 60,
      };

      const aggregatesByWindow = {
        '1h': window1hAggregates,
        '5m': window5mAggregates,
      };

      const alerts = await evaluateMultiWindowBurnAlerts(slo, aggregatesByWindow, db);

      // Fast burn alert must be triggered!
      expect(alerts.length).toBeGreaterThanOrEqual(1);
      const fastBurnAlert = alerts.find((a) => a.alertType === 'FAST_BURN');
      expect(fastBurnAlert).toBeDefined();
      expect(fastBurnAlert.severity).toBe('CRITICAL');
      expect(fastBurnAlert.longWindowBurnRate).toBeCloseTo(14, 0);
      expect(fastBurnAlert.shortWindowBurnRate).toBeGreaterThanOrEqual(14);
      expect(fastBurnAlert.status).toBe('TRIGGERED');

      // Verify alert stored in DB
      const storedAlerts = await db.sloBurnAlert.findMany({
        where: { sloId: slo.id, organizationId: orgA.id },
      });
      expect(storedAlerts.length).toBe(1);
      expect(storedAlerts[0].alertType).toBe('FAST_BURN');
      expect(storedAlerts[0].severity).toBe('CRITICAL');
    });

    it('does NOT trigger fast-burn alert on transient 5m spike when 1h window is low (noise suppression)', async () => {
      const slo = await db.slo.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceA.id,
          name: 'Search API Latency',
          sliType: 'AVAILABILITY',
          targetPercentage: 99.9,
          windowDays: 30,
        },
      });

      // 5m has high burn (e.g. 15x), but 1h total burn is only 1.2x (transient momentary blip)
      const aggregatesByWindow = {
        '1h': {
          totalRequests: 12000,
          goodRequests: 11985,
          badRequests: 15, // ~1.25x burn rate (below 14x threshold)
          windowHours: 1,
        },
        '5m': {
          totalRequests: 1000,
          goodRequests: 985,
          badRequests: 15, // 15x burn rate
          windowHours: 5 / 60,
        },
      };

      const alerts = await evaluateMultiWindowBurnAlerts(slo, aggregatesByWindow, db);

      // Fast burn requires BOTH 1h and 5m to exceed threshold -> should NOT trigger
      const fastBurn = alerts.find((a) => a.alertType === 'FAST_BURN');
      expect(fastBurn).toBeUndefined();
    });

    it('triggers slow-burn alert (6x over 6h and 30m)', async () => {
      const slo = await db.slo.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceA.id,
          name: 'Inventory Sync SLO',
          sliType: 'AVAILABILITY',
          targetPercentage: 99.9,
          windowDays: 30,
        },
      });

      // 6x burn rate = 0.6% failure rate
      const aggregatesByWindow = {
        '6h': {
          totalRequests: 60000,
          goodRequests: 59640,
          badRequests: 360, // 0.6% = 6x burn rate
          windowHours: 6,
        },
        '30m': {
          totalRequests: 5000,
          goodRequests: 4970,
          badRequests: 30, // 0.6% = 6x burn rate
          windowHours: 0.5,
        },
      };

      const alerts = await evaluateMultiWindowBurnAlerts(slo, aggregatesByWindow, db);

      const slowBurn = alerts.find((a) => a.alertType === 'SLOW_BURN');
      expect(slowBurn).toBeDefined();
      expect(slowBurn.severity).toBe('WARNING');
      expect(slowBurn.longWindowBurnRate).toBeCloseTo(6, 0);
      expect(slowBurn.shortWindowBurnRate).toBeCloseTo(6, 0);
    });

    it('resolves active alert when burn rate falls below threshold', async () => {
      const slo = await db.slo.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceA.id,
          name: 'User Profile SLO',
          sliType: 'AVAILABILITY',
          targetPercentage: 99.9,
          windowDays: 30,
        },
      });

      // Pre-seed an active alert
      const activeAlert = await db.sloBurnAlert.create({
        data: {
          organizationId: orgA.id,
          sloId: slo.id,
          alertType: 'FAST_BURN',
          severity: 'CRITICAL',
          burnRate: 15.0,
          windowShort: '5m',
          windowLong: '1h',
          status: 'TRIGGERED',
          message: 'Active fast burn',
        },
      });

      // Now failures have stopped, burn rate is healthy (0.1x)
      const healthyAggregates = {
        '1h': { totalRequests: 10000, goodRequests: 10000, badRequests: 0, windowHours: 1 },
        '5m': { totalRequests: 1000, goodRequests: 1000, badRequests: 0, windowHours: 5 / 60 },
      };

      await evaluateMultiWindowBurnAlerts(slo, healthyAggregates, db);

      const updatedAlert = await db.sloBurnAlert.findUnique({
        where: { id: activeAlert.id },
      });

      expect(updatedAlert.status).toBe('RESOLVED');
      expect(updatedAlert.resolvedAt).toBeDefined();
    });
  });

  describe('SLA Reports with Cryptographic Evidence Proof', () => {
    it('generates SLA report and verifies SHA-256 evidence proof via @apiwatch/evidence', async () => {
      const slo = await db.slo.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceA.id,
          name: 'Enterprise SLA Commitment',
          sliType: 'AVAILABILITY',
          targetPercentage: 99.9,
          windowDays: 30,
        },
      });

      const startDate = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const endDate = new Date().toISOString();

      const aggregates = {
        totalRequests: 500000,
        goodRequests: 499750,
        badRequests: 250, // 99.95% SLI -> Target 99.9% MET!
        windowDurationHours: 720,
      };

      const report = await generateSlaReport({
        slo,
        periodStart: startDate,
        periodEnd: endDate,
        aggregates,
        db,
      });

      expect(report).toBeDefined();
      expect(report.achievedPercentage).toBe(99.95);
      expect(report.targetPercentage).toBe(99.9);
      expect(report.isMet).toBe(true);
      expect(report.evidenceHash).toBeDefined();
      expect(report.evidenceProof).toBeDefined();

      // Cryptographic verification of the SLA evidence proof
      const isProofValid = verifyEvidenceProof({
        data: {
          sloId: slo.id,
          organizationId: orgA.id,
          periodStart: startDate,
          periodEnd: endDate,
          targetPercentage: 99.9,
          achievedPercentage: 99.95,
          totalEvents: 500000,
          goodEvents: 499750,
        },
        proof: report.evidenceProof,
      });

      expect(isProofValid).toBe(true);
    });
  });

  describe('Tenant Isolation on SLOs', () => {
    it('prevents tenant B from reading or evaluating tenant A SLOs', async () => {
      const orgB = await db.organization.create({
        data: { name: 'Tenant B Competitor', slug: 'tenant-b' },
      });

      const sloA = await db.slo.create({
        data: {
          organizationId: orgA.id,
          name: 'Tenant A Confidential SLO',
          sliType: 'AVAILABILITY',
          targetPercentage: 99.9,
          windowDays: 30,
        },
      });

      // Tenant B query should return null
      const result = await db.slo.findFirst({
        where: { id: sloA.id, organizationId: orgB.id },
      });

      expect(result).toBeNull();
    });
  });
});
