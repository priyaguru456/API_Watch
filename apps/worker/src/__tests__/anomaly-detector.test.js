import { describe, it, expect, beforeEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import {
  getHourOfWeek,
  calculateMedian,
  calculateMad,
  calculateRobustZScore,
  applyEwma,
  calculateLatencyRegression,
  AnomalyDetector,
  measureDetectorPrecision,
} from '../anomaly/anomaly-detector.js';

describe('Explainable Anomaly Detector & Precision Benchmark', () => {
  let db;
  let orgA;
  let serviceA;

  beforeEach(async () => {
    db = createMockPrisma();

    orgA = await db.organization.create({
      data: { name: 'Acme Observability Corp', slug: 'acme-obs' },
    });

    serviceA = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Order Service',
        slug: 'order-service',
      },
    });
  });

  describe('Baseline & Statistical Primitives', () => {
    it('computes hour of week (0 to 167) accurately', () => {
      // Sunday 00:00 UTC = 0 * 24 + 0 = 0
      const sundayMidnight = new Date('2026-11-29T00:00:00.000Z');
      expect(getHourOfWeek(sundayMidnight)).toBe(0);

      // Wednesday 14:00 UTC = 3 * 24 + 14 = 86
      const wednesdayAfternoon = new Date('2026-11-25T14:00:00.000Z');
      expect(getHourOfWeek(wednesdayAfternoon)).toBe(86);
    });

    it('computes median and MAD (Median Absolute Deviation) robust against outliers', () => {
      // Typical response times in ms with one extreme outlier
      const samples = [100, 102, 98, 105, 99, 101, 10000]; // 10000 is an extreme outlier
      const median = calculateMedian(samples);
      const mad = calculateMad(samples, median);

      // Median should be 101 (completely unaffected by 10000)
      expect(median).toBe(101);
      // MAD should be around 2-3
      expect(mad).toBeGreaterThanOrEqual(1);
      expect(mad).toBeLessThan(10);

      // Robust z-score of a normal point (105ms) should be low
      const normalZ = calculateRobustZScore(105, median, mad);
      expect(Math.abs(normalZ)).toBeLessThan(3.0);

      // Robust z-score of the outlier (10000ms) should be extremely high
      const outlierZ = calculateRobustZScore(10000, median, mad);
      expect(outlierZ).toBeGreaterThan(100);
    });

    it('applies EWMA smoothing correctly', () => {
      const series = [100, 100, 100, 100, 200];
      const smoothed = applyEwma(series, 0.3);

      expect(smoothed.length).toBe(series.length);
      expect(smoothed[0]).toBe(100);
      // Last value should smoothly adjust towards 200 without jumping immediately to 200
      expect(smoothed[4]).toBeGreaterThan(100);
      expect(smoothed[4]).toBeLessThan(200);
    });

    it('detects latency regression comparing recent window to baseline (+691% test)', () => {
      // Baseline 120ms, recent window 950ms -> +691.67%
      const regression = calculateLatencyRegression({
        baselineLatencyMs: 120,
        recentLatencyMs: 950,
        minSamples: 30,
        baselineCount: 1000,
        recentCount: 150,
      });

      expect(regression.isRegression).toBe(true);
      expect(regression.deviationPercentage).toBeCloseTo(691.67, 1);
      expect(regression.severity).toBe('CRITICAL');
      expect(regression.message).toContain('+692%');
    });
  });

  describe('Noise Filtering & Sustained Deviation', () => {
    it('ignores transient single-sample blips when minSamples or sustained periods are not met', async () => {
      const detector = new AnomalyDetector({
        db,
        organizationId: orgA.id,
        serviceId: serviceA.id,
      });

      // Sample size too small (< minSampleSize 15)
      const smallSampleResult = await detector.evaluateMetrics({
        metricName: 'LATENCY',
        currentValue: 2000,
        recentSamples: [2000], // only 1 sample
        baselineHistory: [100, 102, 101, 99, 100],
      });

      expect(smallSampleResult.isAnomaly).toBe(false);
      expect(smallSampleResult.reason).toContain('Insufficient sample size');
    });

    it('detects sustained deviation over required period and creates AnomalyEvent with explainability', async () => {
      const detector = new AnomalyDetector({
        db,
        organizationId: orgA.id,
        serviceId: serviceA.id,
      });

      // Baseline around 100ms
      const baselineHistory = Array.from({ length: 50 }, () => 100 + (Math.random() * 10 - 5));
      // Sustained high latency: 20 consecutive samples at ~500ms
      const recentSamples = Array.from({ length: 20 }, () => 500 + (Math.random() * 20 - 10));

      const result = await detector.evaluateMetrics({
        metricName: 'LATENCY',
        currentValue: 500,
        recentSamples,
        baselineHistory,
      });

      expect(result.isAnomaly).toBe(true);
      expect(result.evidence).toBeDefined();
      expect(result.evidence.zScore).toBeGreaterThan(3.0);
      expect(result.evidence.deviationPercentage).toBeGreaterThan(300);
      expect(result.evidence.algorithm).toBe('ROBUST_Z_SCORE_AND_EWMA');

      // Verify event recorded in DB
      const events = await db.anomalyEvent.findMany({
        where: { organizationId: orgA.id, serviceId: serviceA.id },
      });

      expect(events.length).toBe(1);
      expect(events[0].metricName).toBe('LATENCY');
      expect(events[0].severity).toBe('CRITICAL');
      expect(events[0].evidence.zScore).toBeGreaterThan(3);
    });
  });

  describe('Per-Org Sensitivity Settings & User Feedback', () => {
    it('respects sensitivity settings (HIGH vs LOW threshold)', async () => {
      // Set org settings to LOW sensitivity (requires z-score >= 5.0)
      await db.anomalySettings.create({
        data: {
          organizationId: orgA.id,
          sensitivity: 'LOW',
          minSampleSize: 10,
          sustainedPeriods: 2,
          robustZThreshold: 5.0,
        },
      });

      const detector = new AnomalyDetector({
        db,
        organizationId: orgA.id,
        serviceId: serviceA.id,
      });

      // Moderate deviation with z-score ~ 3.5
      const baseline = Array.from({ length: 30 }, () => 100);
      const recent = Array.from({ length: 15 }, () => 135);

      const result = await detector.evaluateMetrics({
        metricName: 'LATENCY',
        currentValue: 135,
        recentSamples: recent,
        baselineHistory: baseline,
      });

      // With LOW sensitivity (z-threshold 5.0), a 3.5 z-score is suppressed
      expect(result.isAnomaly).toBe(false);
    });

    it('records feedback (useful or noise) on AnomalyEvent', async () => {
      const event = await db.anomalyEvent.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceA.id,
          metricName: 'ERROR_RATE',
          severity: 'HIGH',
          observedValue: 0.15,
          expectedBaseline: 0.01,
          deviationPercentage: 1400,
          zScore: 6.2,
          evidence: { reason: 'Elevated error rate' },
        },
      });

      // User marks as useful
      const updated = await db.anomalyEvent.update({
        where: { id: event.id },
        data: { feedback: 'USEFUL' },
      });

      expect(updated.feedback).toBe('USEFUL');
    });
  });

  describe('Synthetic Dataset Precision Benchmark (Criterion: Precision is measured & documented)', () => {
    it('achieves precision >= 95% on synthetic datasets with injected spikes and documents metrics', async () => {
      // Run benchmark on 1000 synthetic data points with 50 injected anomalous spikes
      const benchmark = await measureDetectorPrecision({
        totalSamples: 1000,
        injectedSpikesCount: 50,
        baselineMean: 100,
        baselineStdDev: 5,
        spikeMultiplierRange: [3.0, 8.0],
      });

      // Document benchmark results in test output
      console.log('--- Explainable Anomaly Detector Precision Benchmark ---');
      console.log(`Total Samples:           ${benchmark.totalSamples}`);
      console.log(`Injected Ground-Truth:   ${benchmark.injectedSpikesCount}`);
      console.log(`True Positives (TP):     ${benchmark.truePositives}`);
      console.log(`False Positives (FP):    ${benchmark.falsePositives}`);
      console.log(`False Negatives (FN):    ${benchmark.falseNegatives}`);
      console.log(`Precision:               ${(benchmark.precision * 100).toFixed(2)}%`);
      console.log(`Recall:                  ${(benchmark.recall * 100).toFixed(2)}%`);
      console.log(`F1 Score:                ${(benchmark.f1Score * 100).toFixed(2)}%`);
      console.log('---------------------------------------------------------');

      // Requirement: Precision on synthetic datasets with injected spikes is measured and documented
      expect(benchmark.precision).toBeGreaterThanOrEqual(0.95); // >= 95% precision
      expect(benchmark.recall).toBeGreaterThanOrEqual(0.90);    // >= 90% recall
      expect(benchmark.f1Score).toBeGreaterThanOrEqual(0.92);
      expect(benchmark.falsePositives).toBeLessThanOrEqual(3);  // minimal false alarms
    });
  });
});
