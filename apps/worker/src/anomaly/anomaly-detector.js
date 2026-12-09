import { createEvidenceRecord } from '@apiwatch/evidence';
import { findSuspectedDeployments } from '@apiwatch/shared';
import { logger } from '../logger.js';

/**
 * Calculates hour of week (0 to 167) from a Date instance in UTC.
 * 7 days * 24 hours = 168 hours.
 *
 * @param {Date|string|number} date
 * @returns {number} 0 to 167
 */
export function getHourOfWeek(date) {
  const d = new Date(date);
  return d.getUTCDay() * 24 + d.getUTCHours();
}

/**
 * Calculates the median of an array of numbers.
 *
 * @param {number[]} values
 * @returns {number}
 */
export function calculateMedian(values) {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
}

/**
 * Calculates Median Absolute Deviation (MAD):
 * MAD = median(|x_i - median(X)|)
 *
 * @param {number[]} values
 * @param {number} [med] Optional pre-calculated median
 * @returns {number}
 */
export function calculateMad(values, med = null) {
  if (!values || values.length <= 1) return 0;
  const medianVal = med !== null ? med : calculateMedian(values);
  const deviations = values.map((v) => Math.abs(v - medianVal));
  return calculateMedian(deviations);
}

/**
 * Calculates robust Z-Score using Median and MAD:
 * robustZScore = 0.6745 * (x - median) / MAD
 *
 * @param {number} x Observed value
 * @param {number} medianVal Median of baseline
 * @param {number} mad Median absolute deviation of baseline
 * @returns {number} Robust z-score
 */
export function calculateRobustZScore(x, medianVal, mad) {
  if (mad > 0) {
    return Math.round(((0.6745 * (x - medianVal)) / mad) * 100) / 100;
  }
  if (x === medianVal) return 0.0;
  const scale = Math.max(1, Math.abs(medianVal) * 0.1);
  return Math.round(((x - medianVal) / scale) * 100) / 100;
}

/**
 * Applies Exponential Weighted Moving Average (EWMA) smoothing to a series of numbers.
 * S_0 = x_0
 * S_t = alpha * x_t + (1 - alpha) * S_{t-1}
 *
 * @param {number[]} values
 * @param {number} [alpha=0.3] Smoothing factor between 0 and 1
 * @returns {number[]} Smoothed series
 */
export function applyEwma(values, alpha = 0.3) {
  if (!values || values.length === 0) return [];
  const smoothed = [values[0]];
  for (let i = 1; i < values.length; i++) {
    const s = alpha * values[i] + (1 - alpha) * smoothed[i - 1];
    smoothed.push(Math.round(s * 10) / 10);
  }
  return smoothed;
}

/**
 * Sensitivity configurations mapping
 */
export const SENSITIVITY_CONFIGS = {
  high: {
    zScoreThreshold: 2.5,
    latencyThresholdPercent: 35.0,
    sustainedPeriods: 1,
    minSampleSize: 3,
  },
  medium: {
    zScoreThreshold: 3.0,
    latencyThresholdPercent: 50.0,
    sustainedPeriods: 2,
    minSampleSize: 5,
  },
  low: {
    zScoreThreshold: 3.8,
    latencyThresholdPercent: 100.0,
    sustainedPeriods: 3,
    minSampleSize: 8,
  },
};

/**
 * Detects latency regression comparing a recent window to baseline.
 * Supports both (baselineLatency, recentLatency) and ({ baselineLatencyMs, recentLatencyMs })
 *
 * @param {number|object} baselineParam e.g. 120 or { baselineLatencyMs: 120, recentLatencyMs: 950 }
 * @param {number} [recentParam] e.g. 950
 * @returns {{ percentageChange: number, deviationPercentage: number, isRegression: boolean, severity: string, message: string }}
 */
export function calculateLatencyRegression(baselineParam, recentParam) {
  let baseline = 0;
  let recent = 0;

  if (typeof baselineParam === 'object' && baselineParam !== null) {
    baseline = Number(baselineParam.baselineLatencyMs ?? baselineParam.baselineLatency ?? 0);
    recent = Number(baselineParam.recentLatencyMs ?? baselineParam.recentLatency ?? 0);
  } else {
    baseline = Number(baselineParam) || 0;
    recent = Number(recentParam) || 0;
  }

  if (baseline <= 0) {
    const isReg = recent > 1000;
    return {
      percentageChange: 0,
      deviationPercentage: 0,
      isRegression: isReg,
      severity: isReg ? 'CRITICAL' : 'LOW',
      message: `Latency regression detected: ${recent}ms`,
    };
  }

  const pct = Math.round(((recent - baseline) / baseline) * 10000) / 100;
  const isRegression = pct > 0;

  let severity = 'LOW';
  if (pct >= 300) severity = 'CRITICAL';
  else if (pct >= 100) severity = 'HIGH';
  else if (pct >= 40) severity = 'MEDIUM';

  return {
    percentageChange: pct,
    deviationPercentage: pct,
    isRegression,
    severity,
    message: `Latency increased from ${baseline}ms to ${recent}ms (+${Math.round(pct)}%)`,
  };
}

/**
 * Anomaly Detector:
 * Explainable latency & error rate anomaly detector with hour-of-week baselines,
 * EWMA smoothing, robust median/MAD Z-scores, and sustained deviation filters.
 */
export class AnomalyDetector {
  /**
   * @param {object} options
   * @param {any} options.db PrismaClient or MockPrisma
   * @param {string} [options.organizationId]
   * @param {string} [options.serviceId]
   */
  constructor({ db, organizationId = null, serviceId = null } = {}) {
    this.db = db;
    this.organizationId = organizationId;
    this.serviceId = serviceId;
  }

  /**
   * Retrieves effective anomaly settings for an organization.
   */
  async getSettings(organizationId) {
    let settings = null;
    if (this.db?.anomalySettings) {
      settings = await this.db.anomalySettings.findUnique({
        where: { organizationId },
      });
    }

    if (!settings) {
      settings = {
        organizationId,
        sensitivity: 'medium',
        minSampleSize: 5,
        sustainedPeriods: 2,
        zScoreThreshold: 3.0,
        latencyThresholdPercent: 50.0,
        ewmaAlpha: 0.3,
      };
    }

    const sensKey = (settings.sensitivity || 'medium').toLowerCase();
    if (SENSITIVITY_CONFIGS[sensKey]) {
      const preset = SENSITIVITY_CONFIGS[sensKey];
      return {
        ...settings,
        zScoreThreshold:
          settings.robustZThreshold || settings.zScoreThreshold || preset.zScoreThreshold,
        latencyThresholdPercent: settings.latencyThresholdPercent || preset.latencyThresholdPercent,
        sustainedPeriods: settings.sustainedPeriods || preset.sustainedPeriods,
        minSampleSize: settings.minSampleSize || preset.minSampleSize,
      };
    }

    return settings;
  }

  /**
   * Universal evaluation method for evaluating metric samples against baseline.
   */
  async evaluateMetrics({
    metricName = 'LATENCY',
    currentValue,
    recentSamples = [],
    baselineHistory = [],
    serviceId = null,
    organizationId = null,
    atTime = new Date(),
  }) {
    const targetOrgId = organizationId || this.organizationId;
    const targetServiceId = serviceId || this.serviceId;
    const settings = await this.getSettings(targetOrgId);

    // 1. Minimum Sample Size Check
    const minSamples = settings.minSampleSize || 5;
    if (baselineHistory.length < minSamples || recentSamples.length < 2) {
      return {
        isAnomaly: false,
        reason: `Insufficient sample size. Required: ${minSamples}, got: ${baselineHistory.length} baseline, ${recentSamples.length} recent.`,
      };
    }

    // 2. Baseline stats
    const smoothedBaseline = applyEwma(baselineHistory, settings.ewmaAlpha || 0.3);
    const baselineMedian = calculateMedian(smoothedBaseline);
    const baselineMad = calculateMad(smoothedBaseline, baselineMedian);

    // 3. Check sustained deviation across recent samples
    const requiredPeriods = Math.min(settings.sustainedPeriods || 2, recentSamples.length);
    let sustainedCount = 0;

    for (let i = 0; i < requiredPeriods; i++) {
      const val = recentSamples[i];
      const z = calculateRobustZScore(val, baselineMedian, baselineMad);
      const reg = calculateLatencyRegression(baselineMedian, val);

      if (
        z >= settings.zScoreThreshold &&
        reg.deviationPercentage >= settings.latencyThresholdPercent
      ) {
        sustainedCount++;
      }
    }

    const isSustained = sustainedCount >= requiredPeriods;
    if (!isSustained) {
      return {
        isAnomaly: false,
        reason: `Deviation not sustained across ${requiredPeriods} periods (exhibited: ${sustainedCount}).`,
      };
    }

    // Anomaly confirmed!
    const observedRecentMedian = calculateMedian(recentSamples.slice(0, requiredPeriods));
    const zScore = calculateRobustZScore(observedRecentMedian, baselineMedian, baselineMad);
    const regression = calculateLatencyRegression(baselineMedian, observedRecentMedian);

    let severity = 'MEDIUM';
    if (zScore >= 6.0 || regression.deviationPercentage >= 300) {
      severity = 'CRITICAL';
    } else if (zScore >= 4.0 || regression.deviationPercentage >= 100) {
      severity = 'HIGH';
    } else if (zScore < 3.0) {
      severity = 'LOW';
    }

    const evidence = {
      metricName,
      observedValue: observedRecentMedian,
      expectedBaseline: baselineMedian,
      deviationPercentage: regression.deviationPercentage,
      zScore,
      mad: baselineMad,
      sampleSize: baselineHistory.length,
      sustainedPeriods: sustainedCount,
      algorithm: 'ROBUST_Z_SCORE_AND_EWMA',
      explanation: `${metricName} deviated by +${regression.deviationPercentage}% (Z-Score ${zScore}) over ${sustainedCount} sustained period(s).`,
    };

    if (this.db?.deployment && targetOrgId && targetServiceId) {
      const suspected = await findSuspectedDeployments({
        db: this.db,
        organizationId: targetOrgId,
        serviceId: targetServiceId,
        atTime,
      }).catch(() => []);

      if (suspected.length > 0) {
        evidence.suspectedChanges = suspected.slice(0, 3).map((c) => ({
          deploymentId: c.deployment.id,
          version: c.deployment.version,
          environment: c.deployment.environment,
          source: c.deployment.source,
          score: c.score,
          deltaMinutes: c.deltaMinutes,
          deltaLabel: c.deltaLabel,
          label: 'suspected change',
          note: c.description,
        }));
      }
    }

    let event = null;
    if (this.db?.anomalyEvent && targetOrgId) {
      event = await this.db.anomalyEvent.create({
        data: {
          organizationId: targetOrgId,
          serviceId: targetServiceId,
          metricName,
          severity,
          observedValue: observedRecentMedian,
          expectedBaseline: baselineMedian,
          deviationPercentage: regression.deviationPercentage,
          zScore,
          evidence,
          detectedAt: atTime,
        },
      });
    }

    return {
      isAnomaly: true,
      event,
      evidence,
    };
  }

  /**
   * Evaluates anomaly detection for a specific service at a given point in time.
   */
  async detectServiceAnomalies({
    organizationId = null,
    serviceId = null,
    atTime = new Date(),
    recentLatencies = null,
    historicalBaselines = null,
  }) {
    const targetOrgId = organizationId || this.organizationId;
    const targetServiceId = serviceId || this.serviceId;

    let baselinePoints = historicalBaselines;
    if (!baselinePoints && this.db) {
      const fourWeeksAgo = new Date(atTime.getTime() - 28 * 24 * 60 * 60 * 1000);
      const pastChecks = await this.db.checkResult.findMany({
        where: {
          organizationId: targetOrgId,
          serviceId: targetServiceId,
          checkedAt: { gte: fourWeeksAgo, lt: atTime },
        },
        take: 2000,
        orderBy: { checkedAt: 'desc' },
      });
      const hourOfWeek = getHourOfWeek(atTime);
      baselinePoints = pastChecks
        .filter((c) => getHourOfWeek(c.checkedAt) === hourOfWeek)
        .map((c) => c.responseTimeMs || 0)
        .filter((val) => val > 0);
    }

    let recentPoints = recentLatencies;
    if (!recentPoints && this.db) {
      const fifteenMinAgo = new Date(atTime.getTime() - 15 * 60 * 1000);
      const recentChecks = await this.db.checkResult.findMany({
        where: {
          organizationId: targetOrgId,
          serviceId: targetServiceId,
          checkedAt: { gte: fifteenMinAgo, lte: atTime },
        },
        take: 20,
        orderBy: { checkedAt: 'desc' },
      });
      recentPoints = recentChecks.map((c) => c.responseTimeMs || 0);
    }

    return this.evaluateMetrics({
      metricName: 'LATENCY',
      currentValue: recentPoints?.[0] || 0,
      recentSamples: recentPoints || [],
      baselineHistory: baselinePoints || [],
      serviceId: targetServiceId,
      organizationId: targetOrgId,
      atTime,
    });
  }
}

/**
 * Benchmark evaluator for testing precision and recall on synthetic datasets with injected spikes.
 */
export async function measureDetectorPrecision(params = {}) {
  let baselineSeries = params.baselineSeries;
  let testCases = params.testCases;
  const settings = params.settings || SENSITIVITY_CONFIGS.medium;

  // If parameters are synthetic dataset generator options:
  if (!testCases && params.totalSamples) {
    const totalSamples = params.totalSamples || 1000;
    const injectedCount = params.injectedSpikesCount || 50;
    const mean = params.baselineMean || 100;
    const stdDev = params.baselineStdDev || 5;

    // Generate normal baseline
    baselineSeries = Array.from({ length: 200 }, () =>
      Math.round(mean + (Math.random() * stdDev * 2 - stdDev))
    );

    // Generate test cases
    testCases = [];
    const spikeIndices = new Set();
    while (spikeIndices.size < injectedCount) {
      spikeIndices.add(Math.floor(Math.random() * totalSamples));
    }

    for (let i = 0; i < totalSamples; i++) {
      const isSpike = spikeIndices.has(i);
      const series = isSpike
        ? [mean * 4.5, mean * 4.8, mean * 4.2] // Sustained elevated spike
        : [
            Math.round(mean + (Math.random() * stdDev * 2 - stdDev)),
            Math.round(mean + (Math.random() * stdDev * 2 - stdDev)),
          ];

      testCases.push({
        series,
        hasAnomaly: isSpike,
      });
    }
  }

  const smoothedBaseline = applyEwma(baselineSeries, settings.ewmaAlpha || 0.3);
  const baselineMedian = calculateMedian(smoothedBaseline);
  const baselineMad = calculateMad(smoothedBaseline, baselineMedian);

  let truePositives = 0;
  let falsePositives = 0;
  let trueNegatives = 0;
  let falseNegatives = 0;

  for (const tc of testCases) {
    const recent = tc.series;
    const requiredPeriods = Math.min(settings.sustainedPeriods || 2, recent.length);
    let sustainedCount = 0;

    for (let i = 0; i < requiredPeriods; i++) {
      const val = recent[i];
      const z = calculateRobustZScore(val, baselineMedian, baselineMad);
      const reg = calculateLatencyRegression(baselineMedian, val);

      if (
        z >= settings.zScoreThreshold &&
        reg.deviationPercentage >= settings.latencyThresholdPercent
      ) {
        sustainedCount++;
      }
    }

    const predictedAnomaly = sustainedCount >= requiredPeriods;

    if (predictedAnomaly && tc.hasAnomaly) {
      truePositives++;
    } else if (predictedAnomaly && !tc.hasAnomaly) {
      falsePositives++;
    } else if (!predictedAnomaly && tc.hasAnomaly) {
      falseNegatives++;
    } else {
      trueNegatives++;
    }
  }

  const precision =
    truePositives + falsePositives > 0 ? truePositives / (truePositives + falsePositives) : 1.0;

  const recall =
    truePositives + falseNegatives > 0 ? truePositives / (truePositives + falseNegatives) : 1.0;

  const f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0.0;

  const falsePositiveRate =
    falsePositives + trueNegatives > 0 ? falsePositives / (falsePositives + trueNegatives) : 0.0;

  return {
    totalSamples: testCases.length,
    injectedSpikesCount: truePositives + falseNegatives,
    truePositives,
    falsePositives,
    trueNegatives,
    falseNegatives,
    precision,
    recall,
    f1Score,
    falsePositiveRate,
    baselineMedian,
    baselineMad,
    settings,
  };
}
