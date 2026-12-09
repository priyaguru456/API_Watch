import { createEvidenceRecord } from '@apiwatch/evidence';
import { isDeploymentFrozen, setDeploymentFreeze, releaseDeploymentFreeze } from '@apiwatch/shared';
import { logger } from '../logger.js';

export { isDeploymentFrozen, setDeploymentFreeze, releaseDeploymentFreeze };

/**
 * Standard Multi-Window Multi-Burn-Rate alerting rules (Google SRE Book, Chapter 5).
 * For a 30-day (720 hour) SLO window:
 * - Fast burn (Critical): 14x burn rate over 1h (long) AND 5m (short) -> Consumes 2% budget in 1 hour.
 * - Slow burn (Warning): 6x burn rate over 6h (long) AND 30m (short) -> Consumes 5% budget in 6 hours.
 */
export const MULTI_BURN_ALERT_RULES = [
  {
    name: 'Fast Burn Rate (Page / Critical)',
    alertType: 'FAST_BURN',
    severity: 'CRITICAL',
    burnRateThreshold: 14.0,
    longWindow: '1h',
    shortWindow: '5m',
    longWindowMinutes: 60, // 1 hour
    shortWindowMinutes: 5, // 5 minutes
    budgetPercentConsumed: 2.0,
  },
  {
    name: 'Slow Burn Rate (Ticket / Warning)',
    alertType: 'SLOW_BURN',
    severity: 'WARNING',
    burnRateThreshold: 6.0,
    longWindow: '6h',
    shortWindow: '30m',
    longWindowMinutes: 360, // 6 hours
    shortWindowMinutes: 30, // 30 minutes
    budgetPercentConsumed: 5.0,
  },
];

export const DEFAULT_MULTI_WINDOW_ALERT_CONFIGS = MULTI_BURN_ALERT_RULES;

/**
 * Computes SLI, Error Budget, Burn Rate, and Projected Breach Date for an SLO.
 * Supports both ({ slo, checkResults, aggregates, atTime }) and (slo, aggregates, atTime).
 */
export function computeSloMetrics(sloOrParams, maybeAggregates = null, maybeAtTime = new Date()) {
  let slo;
  let checkResults = [];
  let aggregates = [];
  let atTime = new Date();

  if (
    sloOrParams &&
    (sloOrParams.slo || sloOrParams.checkResults || Array.isArray(sloOrParams.aggregates))
  ) {
    slo = sloOrParams.slo || sloOrParams;
    checkResults = sloOrParams.checkResults || [];
    aggregates = sloOrParams.aggregates || [];
    atTime = sloOrParams.atTime || new Date();
  } else {
    slo = sloOrParams || {};
    if (Array.isArray(maybeAggregates)) {
      aggregates = maybeAggregates;
    } else if (maybeAggregates && typeof maybeAggregates === 'object') {
      aggregates = [maybeAggregates];
    }
    atTime = maybeAtTime || new Date();
  }

  const target = Number(slo.targetPercentage ?? slo.target) || 99.0;
  const sliType = (slo.sliType || 'AVAILABILITY').toLowerCase();
  const latencyThresholdMs = slo.latencyThresholdMs ? Number(slo.latencyThresholdMs) : null;
  const windowDays = Number(slo.windowDays) || 30;
  const windowMs = windowDays * 24 * 60 * 60 * 1000;
  const windowStart = new Date(atTime.getTime() - windowMs);

  let totalEvents = 0;
  let goodEvents = 0;
  let badEvents = 0;

  // Filter check results within the window
  const filteredChecks = checkResults.filter((c) => {
    const t = new Date(c.checkedAt).getTime();
    return t >= windowStart.getTime() && t <= atTime.getTime();
  });

  if (filteredChecks.length > 0) {
    totalEvents = filteredChecks.length;
    if (sliType === 'availability') {
      goodEvents = filteredChecks.filter((c) => c.isSuccess).length;
      badEvents = totalEvents - goodEvents;
    } else if (sliType === 'latency' && latencyThresholdMs) {
      goodEvents = filteredChecks.filter(
        (c) => c.isSuccess && (c.responseTimeMs || 0) <= latencyThresholdMs
      ).length;
      badEvents = totalEvents - goodEvents;
    } else {
      goodEvents = filteredChecks.filter((c) => c.isSuccess).length;
      badEvents = totalEvents - goodEvents;
    }
  } else if (aggregates.length > 0) {
    for (const a of aggregates) {
      const tot = a.totalRequests ?? a.totalEvents ?? a.totalChecks ?? 0;
      const good =
        a.goodRequests ??
        a.goodEvents ??
        (a.totalChecks !== undefined ? a.totalChecks - (a.failedChecks || 0) : null);
      const bad = a.badRequests ?? a.badEvents ?? a.failedChecks ?? tot - (good || 0);

      totalEvents += tot;
      badEvents += bad;
      goodEvents += good !== null && good !== undefined ? good : Math.max(0, tot - bad);
    }
  }

  // 1. Current SLI %
  const sli = totalEvents > 0 ? Math.round((goodEvents / totalEvents) * 10000) / 100 : 100.0;

  // 2. Error budget calculations
  // Total Error Budget is (100 - target)%
  const allowedErrorRate = Math.max(0.00001, (100.0 - target) / 100.0);
  const observedErrorRate = totalEvents > 0 ? badEvents / totalEvents : 0.0;

  // Consumed Error Budget % = (Observed Error Rate / Allowed Error Rate) * 100
  const consumedErrorBudgetPercent =
    Math.round((observedErrorRate / allowedErrorRate) * 10000) / 100;

  // Remaining Error Budget % = 100 - Consumed
  const remainingErrorBudgetPercent = Math.max(
    0,
    Math.round((100.0 - consumedErrorBudgetPercent) * 100) / 100
  );

  // 3. Overall Window Burn Rate = observedErrorRate / allowedErrorRate
  let overallBurnRate = Math.round((observedErrorRate / allowedErrorRate) * 100) / 100;

  // If aggregates had explicit window duration (e.g. 180 hours out of 720 hours)
  const observedHours = aggregates[0]?.windowDurationHours || windowDays * 24;
  const totalWindowHours = windowDays * 24;
  if (observedHours > 0 && observedHours < totalWindowHours) {
    const timeFraction = observedHours / totalWindowHours;
    overallBurnRate = Math.round((consumedErrorBudgetPercent / 100 / timeFraction) * 100) / 100;
  }

  // 4. Projected Breach Date
  let projectedBreachAt = null;
  let hoursToBreach = null;

  if (consumedErrorBudgetPercent >= 100) {
    projectedBreachAt = atTime;
    hoursToBreach = 0;
  } else if (overallBurnRate > 0) {
    hoursToBreach =
      Math.round(
        (((remainingErrorBudgetPercent / 100) * totalWindowHours) / overallBurnRate) * 10
      ) / 10;

    if (hoursToBreach <= totalWindowHours * 5) {
      projectedBreachAt = new Date(atTime.getTime() + hoursToBreach * 60 * 60 * 1000);
    }
  }

  // 5. Generate burn-down timeline points
  const burnDownTimeline = generateBurnDownTimeline({
    windowStart,
    atTime,
    checks: filteredChecks,
    target,
    sliType,
    latencyThresholdMs,
  });

  return {
    sloId: slo.id,
    name: slo.name,
    target,
    targetPercentage: target,
    sliType,
    sli,
    sliPercentage: sli,
    totalEvents,
    goodEvents,
    badEvents,
    allowedErrorRate,
    observedErrorRate,
    consumedErrorBudgetPercentage: consumedErrorBudgetPercent,
    remainingErrorBudgetPercentage: remainingErrorBudgetPercent,
    isBudgetExhausted: consumedErrorBudgetPercent >= 100,
    isBreached: consumedErrorBudgetPercent >= 100 || sli < target,
    burnRate: overallBurnRate,
    hoursToBreach,
    projectedBreachAt,
    projectedBreachDate: projectedBreachAt ? projectedBreachAt.toISOString() : null,
    burnDownTimeline,
  };
}

/**
 * Computes burn-down timeline showing remaining error budget over time.
 */
function generateBurnDownTimeline({
  windowStart,
  atTime,
  checks = [],
  target,
  sliType,
  latencyThresholdMs,
}) {
  const steps = 12;
  const stepMs = (atTime.getTime() - windowStart.getTime()) / steps;
  const timeline = [];
  const allowedErrorRate = Math.max(0.00001, (100.0 - target) / 100.0);

  for (let i = 0; i <= steps; i++) {
    const pointTime = new Date(windowStart.getTime() + stepMs * i);
    const checksUpToPoint = checks.filter(
      (c) => new Date(c.checkedAt).getTime() <= pointTime.getTime()
    );

    let budgetRemaining = 100.0;
    if (checksUpToPoint.length > 0) {
      let bad = 0;
      if (sliType === 'availability') {
        bad = checksUpToPoint.filter((c) => !c.isSuccess).length;
      } else if (sliType === 'latency' && latencyThresholdMs) {
        bad = checksUpToPoint.filter(
          (c) => !c.isSuccess || (c.responseTimeMs || 0) > latencyThresholdMs
        ).length;
      } else {
        bad = checksUpToPoint.filter((c) => !c.isSuccess).length;
      }
      const errRate = bad / checksUpToPoint.length;
      const consumed = (errRate / allowedErrorRate) * 100;
      budgetRemaining = Math.max(-100, Math.round((100.0 - consumed) * 10) / 10);
    }

    timeline.push({
      timestamp: pointTime.toISOString(),
      remainingBudget: budgetRemaining,
    });
  }

  return timeline;
}

/**
 * Calculates burn rate over an arbitrary time window in minutes.
 */
export function calculateWindowBurnRate(
  checksOrAggregates,
  windowMinutes,
  allowedErrorRate,
  slo,
  atTime = new Date()
) {
  if (!checksOrAggregates) return 0.0;

  if (
    checksOrAggregates &&
    !Array.isArray(checksOrAggregates) &&
    checksOrAggregates.totalRequests !== undefined
  ) {
    const tot = checksOrAggregates.totalRequests || 0;
    if (tot === 0) return 0.0;
    const bad =
      checksOrAggregates.badRequests ??
      checksOrAggregates.badEvents ??
      tot - (checksOrAggregates.goodRequests || 0);
    const rate = bad / tot;
    return Math.round((rate / allowedErrorRate) * 100) / 100;
  }

  const checks = Array.isArray(checksOrAggregates) ? checksOrAggregates : [];
  const windowMs = windowMinutes * 60 * 1000;
  const start = atTime.getTime() - windowMs;

  const windowChecks = checks.filter((c) => {
    const t = new Date(c.checkedAt).getTime();
    return t >= start && t <= atTime.getTime();
  });

  if (windowChecks.length === 0) return 0.0;

  let badChecks = 0;
  const sliType = (slo.sliType || '').toLowerCase();
  if (sliType === 'latency' && slo.latencyThresholdMs) {
    badChecks = windowChecks.filter(
      (c) => !c.isSuccess || (c.responseTimeMs || 0) > slo.latencyThresholdMs
    ).length;
  } else {
    badChecks = windowChecks.filter((c) => !c.isSuccess).length;
  }

  const observedRate = badChecks / windowChecks.length;
  return Math.round((observedRate / allowedErrorRate) * 100) / 100;
}

/**
 * Evaluates multi-window multi-burn-rate alerting rules for an SLO.
 * Triggers alerts when BOTH long window and short window burn rates exceed thresholds.
 */
export async function evaluateMultiWindowBurnAlerts(
  sloOrParams,
  maybeAggregatesOrChecks,
  maybeDb,
  maybeAtTime = new Date()
) {
  let slo;
  let db;
  let checkResults = [];
  let aggregatesByWindow = null;
  let atTime = new Date();

  if (sloOrParams && sloOrParams.slo && sloOrParams.db) {
    slo = sloOrParams.slo;
    db = sloOrParams.db;
    checkResults = sloOrParams.checkResults || [];
    aggregatesByWindow = sloOrParams.aggregatesByWindow || null;
    atTime = sloOrParams.atTime || new Date();
  } else {
    slo = sloOrParams;
    if (Array.isArray(maybeAggregatesOrChecks)) {
      checkResults = maybeAggregatesOrChecks;
    } else if (maybeAggregatesOrChecks && typeof maybeAggregatesOrChecks === 'object') {
      aggregatesByWindow = maybeAggregatesOrChecks;
    }
    db = maybeDb;
    atTime = maybeAtTime || new Date();
  }

  const target = Number(slo.targetPercentage ?? slo.target) || 99.0;
  const allowedErrorRate = Math.max(0.00001, (100.0 - target) / 100.0);
  const evaluatedAlerts = [];

  for (const rule of MULTI_BURN_ALERT_RULES) {
    let longBurnRate = 0;
    let shortBurnRate = 0;

    if (aggregatesByWindow) {
      const longAgg =
        aggregatesByWindow[rule.longWindow] || aggregatesByWindow[`${rule.longWindowMinutes}m`];
      const shortAgg =
        aggregatesByWindow[rule.shortWindow] || aggregatesByWindow[`${rule.shortWindowMinutes}m`];

      if (longAgg) {
        longBurnRate = calculateWindowBurnRate(
          longAgg,
          rule.longWindowMinutes,
          allowedErrorRate,
          slo,
          atTime
        );
      }
      if (shortAgg) {
        shortBurnRate = calculateWindowBurnRate(
          shortAgg,
          rule.shortWindowMinutes,
          allowedErrorRate,
          slo,
          atTime
        );
      }
    } else {
      longBurnRate = calculateWindowBurnRate(
        checkResults,
        rule.longWindowMinutes,
        allowedErrorRate,
        slo,
        atTime
      );
      shortBurnRate = calculateWindowBurnRate(
        checkResults,
        rule.shortWindowMinutes,
        allowedErrorRate,
        slo,
        atTime
      );
    }

    const isExceeded =
      longBurnRate >= rule.burnRateThreshold && shortBurnRate >= rule.burnRateThreshold;

    const existingAlert = await db.sloBurnAlert.findFirst({
      where: {
        sloId: slo.id,
        alertType: rule.alertType,
        status: { in: ['TRIGGERED', 'FIRING', 'ACTIVE'] },
      },
    });

    if (isExceeded) {
      if (!existingAlert) {
        const createdAlert = await db.sloBurnAlert.create({
          data: {
            organizationId: slo.organizationId,
            sloId: slo.id,
            alertType: rule.alertType,
            severity: rule.severity,
            burnRate: longBurnRate,
            longWindowBurnRate: longBurnRate,
            shortWindowBurnRate: shortBurnRate,
            windowShort: rule.shortWindow,
            windowLong: rule.longWindow,
            status: 'TRIGGERED',
            message: `⚠️ Multi-Burn Rate Alert: ${rule.name}. Burning error budget at ${longBurnRate}x over ${rule.longWindow} and ${shortBurnRate}x over ${rule.shortWindow}.`,
            triggeredAt: atTime,
          },
        });

        evaluatedAlerts.push(createdAlert);

        if (rule.severity === 'CRITICAL' && slo.freezeOnCritical && db?.deploymentFreeze) {
          await setDeploymentFreeze(db, {
            organizationId: slo.organizationId,
            serviceId: slo.serviceId || null,
            reason: `SLO critical burn rate (${longBurnRate}x) on ${slo.name || slo.id}`,
            source: 'SLO_POLICY',
          }).catch(() => {});
        }
      } else {
        evaluatedAlerts.push(existingAlert);
      }
    } else if (existingAlert) {
      const resolved = await db.sloBurnAlert.update({
        where: { id: existingAlert.id },
        data: {
          status: 'RESOLVED',
          resolvedAt: atTime,
        },
      });

      evaluatedAlerts.push(resolved);
    }
  }

  return evaluatedAlerts;
}

/**
 * Generates an SLA Report with cryptographic proof using @apiwatch/evidence.
 */
export async function generateSlaReport({
  db,
  slo = null,
  organizationId = null,
  sloId = null,
  serviceId = null,
  period = '30d',
  periodStart = null,
  startDate = null,
  periodEnd = null,
  endDate = new Date(),
  aggregates = null,
  title = null,
}) {
  const targetOrgId = organizationId || slo?.organizationId;
  const targetSloId = sloId || slo?.id;
  const end = periodEnd
    ? new Date(periodEnd)
    : endDate instanceof Date
      ? endDate
      : new Date(endDate);
  const start = periodStart
    ? new Date(periodStart)
    : startDate
      ? new Date(startDate)
      : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

  let target = Number(slo?.targetPercentage ?? slo?.target) || 99.0;
  let targetServiceId = serviceId || slo?.serviceId;

  if (!slo && targetSloId && db) {
    const fetchedSlo = await db.slo.findUnique({ where: { id: targetSloId } });
    if (fetchedSlo) {
      target = Number(fetchedSlo.targetPercentage ?? fetchedSlo.target) || 99.0;
      targetServiceId = targetServiceId || fetchedSlo.serviceId;
    }
  }

  let totalChecks = 0;
  let goodChecks = 0;
  let failedChecks = 0;

  if (aggregates) {
    totalChecks = aggregates.totalRequests ?? aggregates.totalEvents ?? aggregates.totalChecks ?? 0;
    goodChecks =
      aggregates.goodRequests ??
      aggregates.goodEvents ??
      totalChecks - (aggregates.badRequests || aggregates.badEvents || 0);
    failedChecks =
      aggregates.badRequests ??
      aggregates.badEvents ??
      aggregates.failedChecks ??
      totalChecks - goodChecks;
  } else if (db) {
    const checkWhere = {
      organizationId: targetOrgId,
      checkedAt: { gte: start, lte: end },
    };
    if (targetServiceId) checkWhere.serviceId = targetServiceId;

    const checks = await db.checkResult.findMany({
      where: checkWhere,
      take: 50000,
    });

    totalChecks = checks.length;
    failedChecks = checks.filter((c) => !c.isSuccess).length;
    goodChecks = totalChecks - failedChecks;
  }

  const attainedSli =
    totalChecks > 0 ? Math.round((goodChecks / totalChecks) * 10000) / 100 : 100.0;

  const allowedErrorRate = Math.max(0.00001, (100.0 - target) / 100.0);
  const observedErrorRate = totalChecks > 0 ? failedChecks / totalChecks : 0.0;
  const errorBudgetSpent = Math.round((observedErrorRate / allowedErrorRate) * 10000) / 100;

  const isMet = attainedSli >= target;
  const status = isMet ? 'MET' : 'BREACHED';

  const verificationData = {
    sloId: targetSloId,
    organizationId: targetOrgId,
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    targetPercentage: target,
    achievedPercentage: attainedSli,
    totalEvents: totalChecks,
    goodEvents: goodChecks,
  };

  const evidenceRecord = createEvidenceRecord({ payload: verificationData });

  let savedReport = null;
  if (db && targetOrgId) {
    savedReport = await db.slaReport.create({
      data: {
        organizationId: targetOrgId,
        serviceId: targetServiceId,
        sloId: targetSloId,
        title: title || `SLA Attainment Report (${period})`,
        period,
        startDate: start,
        endDate: end,
        target,
        attainedSli,
        errorBudgetSpent,
        status,
        summary: {
          totalChecks,
          failedChecks,
          goodChecks,
          errorBudgetSpent,
        },
        evidenceHash: evidenceRecord.evidenceHash,
        evidenceProof: evidenceRecord,
      },
    });
  }

  return {
    ...savedReport,
    id: savedReport?.id || 'sla-report-generated',
    organizationId: targetOrgId,
    sloId: targetSloId,
    serviceId: targetServiceId,
    targetPercentage: target,
    achievedPercentage: attainedSli,
    isMet,
    status,
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    totalChecks,
    goodChecks,
    failedChecks,
    evidenceHash: evidenceRecord.evidenceHash,
    evidenceProof: evidenceRecord,
  };
}
