import { resolveDeploymentMappedServices } from '@apiwatch/shared';

/**
 * Computes window metrics (availability, errorRate, p95, p99, sampleSize) from
 * MetricAggregate buckets, falling back to raw CheckResults if aggregates are absent.
 */
async function computeWindowMetrics(db, { organizationId, serviceIds, start, end }) {
  if (!serviceIds || serviceIds.length === 0) {
    return {
      sampleSize: 0,
      failedChecks: 0,
      availability: null,
      errorRate: null,
      p95Ms: null,
      p99Ms: null,
    };
  }

  let totalChecks = 0;
  let failedChecks = 0;
  let weightedP95Sum = 0;
  let weightedP99Sum = 0;

  if (db.metricAggregate) {
    const allAggregates = await db.metricAggregate.findMany({
      where: {
        organizationId,
        bucketStart: { gte: start, lte: end },
      },
      orderBy: { bucketStart: 'asc' },
    });

    const filtered = allAggregates.filter((a) => serviceIds.includes(a.serviceId));
    for (const agg of filtered) {
      const count = agg.totalChecks || 0;
      totalChecks += count;
      failedChecks += agg.failedChecks || 0;
      weightedP95Sum += (agg.p95Ms || 0) * count;
      weightedP99Sum += (agg.p99Ms || 0) * count;
    }
  }

  if (totalChecks === 0 && db.checkResult) {
    const allChecks = await db.checkResult.findMany({
      where: {
        organizationId,
        checkedAt: { gte: start, lte: end },
      },
      orderBy: { checkedAt: 'asc' },
    });

    const filtered = allChecks.filter((c) => serviceIds.includes(c.serviceId));
    if (filtered.length > 0) {
      totalChecks = filtered.length;
      failedChecks = filtered.filter((c) => !c.isSuccess).length;
      const latencies = filtered.map((c) => c.responseTimeMs || 0).sort((a, b) => a - b);
      const p95Idx = Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95));
      const p99Idx = Math.min(latencies.length - 1, Math.floor(latencies.length * 0.99));
      const p95 = latencies[p95Idx] || 0;
      const p99 = latencies[p99Idx] || 0;

      const availability = Math.round(((totalChecks - failedChecks) / totalChecks) * 10000) / 100;
      const errorRate = Math.round((failedChecks / totalChecks) * 10000) / 100;

      return {
        sampleSize: totalChecks,
        failedChecks,
        availability,
        errorRate,
        p95Ms: Math.round(p95 * 100) / 100,
        p99Ms: Math.round(p99 * 100) / 100,
      };
    }
  }

  if (totalChecks === 0) {
    return {
      sampleSize: 0,
      failedChecks: 0,
      availability: null,
      errorRate: null,
      p95Ms: null,
      p99Ms: null,
    };
  }

  const availability = Math.round(((totalChecks - failedChecks) / totalChecks) * 10000) / 100;
  const errorRate = Math.round((failedChecks / totalChecks) * 10000) / 100;

  return {
    sampleSize: totalChecks,
    failedChecks,
    availability,
    errorRate,
    p95Ms: Math.round((weightedP95Sum / totalChecks) * 100) / 100,
    p99Ms: Math.round((weightedP99Sum / totalChecks) * 100) / 100,
  };
}

/**
 * Compares equal-length windows before and after a deployment (excluding warmupMinutes
 * immediately after deployment) for availability, error rate, p95, and p99.
 */
export async function computeBeforeAfterComparison(
  db,
  { deployment, windowMinutes = 60, warmupMinutes = 5, minSampleThreshold = 30 }
) {
  const mapped = await resolveDeploymentMappedServices(db, deployment.organizationId, deployment);
  const serviceIds = mapped.map((m) => m.serviceId);

  const anchor = new Date(deployment.finishedAt || deployment.startedAt);
  const windowMs = windowMinutes * 60 * 1000;
  const warmupMs = warmupMinutes * 60 * 1000;

  const beforeStart = new Date(anchor.getTime() - windowMs);
  const beforeEnd = anchor;

  const afterStart = new Date(anchor.getTime() + warmupMs);
  const afterEnd = new Date(afterStart.getTime() + windowMs);

  const [before, after] = await Promise.all([
    computeWindowMetrics(db, {
      organizationId: deployment.organizationId,
      serviceIds,
      start: beforeStart,
      end: beforeEnd,
    }),
    computeWindowMetrics(db, {
      organizationId: deployment.organizationId,
      serviceIds,
      start: afterStart,
      end: afterEnd,
    }),
  ]);

  const delta = (a, b) => (a !== null && b !== null ? Math.round((b - a) * 100) / 100 : null);

  const lowSampleSize =
    before.sampleSize < minSampleThreshold || after.sampleSize < minSampleThreshold;

  const sampleSizeNote = lowSampleSize
    ? `Low sample size warning: before (${before.sampleSize} checks) or after (${after.sampleSize} checks) has fewer than ${minSampleThreshold} samples; deltas may not be statistically significant.`
    : `Sufficient sample size (${before.sampleSize} checks before, ${after.sampleSize} checks after).`;

  return {
    deploymentId: deployment.id,
    serviceIds,
    windowMinutes,
    warmupMinutes,
    windows: {
      before: { start: beforeStart, end: beforeEnd },
      after: { start: afterStart, end: afterEnd },
    },
    before,
    after,
    deltas: {
      availabilityDelta: delta(before.availability, after.availability),
      errorRateDelta: delta(before.errorRate, after.errorRate),
      p95DeltaMs: delta(before.p95Ms, after.p95Ms),
      p99DeltaMs: delta(before.p99Ms, after.p99Ms),
    },
    lowSampleSize,
    minSampleThreshold,
    sampleSizeNote,
  };
}

/**
 * Computes DORA metrics (deployment frequency, change failure rate, MTTR, optional lead time)
 * grouped per team and environment, plus overall summary.
 */
export async function computeDoraMetrics(
  db,
  { organizationId, rangeDays = 30, environment = null, team = null, failureWindowMinutes = 60 }
) {
  const now = new Date();
  const startDate = new Date(now.getTime() - rangeDays * 24 * 60 * 60 * 1000);
  const failureWindowMs = failureWindowMinutes * 60 * 1000;

  const [deployments, services, incidents] = await Promise.all([
    db.deployment.findMany({
      where: {
        organizationId,
        startedAt: { gte: startDate, lte: now },
        ...(environment ? { environment } : {}),
      },
      orderBy: { startedAt: 'desc' },
    }),
    db.service.findMany({ where: { organizationId } }),
    db.incident.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const serviceMap = new Map(services.map((s) => [s.id, s]));

  // Enrich each deployment with resolved team & mapped serviceIds
  const enriched = [];
  for (const dep of deployments) {
    const mapped = await resolveDeploymentMappedServices(db, organizationId, dep);
    const mappedServiceIds = mapped.map((m) => m.serviceId);
    const primaryService = mappedServiceIds.length > 0 ? serviceMap.get(mappedServiceIds[0]) : null;
    const resolvedTeam = primaryService?.team || dep.metadata?.team || 'unassigned';

    if (team && resolvedTeam !== team) continue;

    // Determine if this deployment was followed by an incident within failureWindowMinutes
    const depTime = new Date(dep.startedAt).getTime();
    const followedIncidents = incidents.filter((inc) => {
      const incTime = new Date(inc.startedAt || inc.detectedAt || inc.createdAt).getTime();
      if (incTime < depTime || incTime > depTime + failureWindowMs) return false;
      if (mappedServiceIds.length > 0 && inc.serviceId) {
        return mappedServiceIds.includes(inc.serviceId);
      }
      const incService = inc.serviceId ? serviceMap.get(inc.serviceId) : null;
      if (incService && dep.environment && incService.environment !== dep.environment) {
        return false;
      }
      return true;
    });

    const isChangeFailure =
      dep.status === 'FAILED' || dep.isRollback || followedIncidents.length > 0;

    let leadTimeSeconds = null;
    if (dep.commitTimestamp) {
      const commitMs = new Date(dep.commitTimestamp).getTime();
      if (!Number.isNaN(commitMs) && depTime >= commitMs) {
        leadTimeSeconds = Math.round((depTime - commitMs) / 1000);
      }
    }

    enriched.push({
      deployment: dep,
      team: resolvedTeam,
      environment: dep.environment || 'prod',
      isChangeFailure,
      followedIncidents,
      leadTimeSeconds,
    });
  }

  function summarizeGroup(items) {
    const totalDeployments = items.length;
    const perDay = Math.round((totalDeployments / Math.max(1, rangeDays)) * 100) / 100;
    const perWeek = Math.round((totalDeployments / Math.max(1, rangeDays / 7)) * 100) / 100;

    let freqRating = 'Low';
    if (perDay >= 1) freqRating = 'Elite';
    else if (perWeek >= 1) freqRating = 'High';
    else if (totalDeployments >= 1) freqRating = 'Medium';

    const failedCount = items.filter((i) => i.isChangeFailure).length;
    const changeFailureRatePercent =
      totalDeployments > 0 ? Math.round((failedCount / totalDeployments) * 10000) / 100 : 0;

    let cfrRating = 'Elite';
    if (changeFailureRatePercent > 45) cfrRating = 'Low';
    else if (changeFailureRatePercent > 15) cfrRating = 'Medium';
    else if (changeFailureRatePercent > 5) cfrRating = 'High';

    const incidentIdsSeen = new Set();
    const mttrValues = [];
    for (const item of items) {
      for (const inc of item.followedIncidents) {
        if (incidentIdsSeen.has(inc.id)) continue;
        incidentIdsSeen.add(inc.id);
        if (inc.mttrSeconds !== null && inc.mttrSeconds !== undefined) {
          mttrValues.push(inc.mttrSeconds);
        } else if (inc.resolvedAt && (inc.startedAt || inc.createdAt)) {
          const secs = Math.max(
            0,
            Math.round(
              (new Date(inc.resolvedAt).getTime() -
                new Date(inc.startedAt || inc.createdAt).getTime()) /
                1000
            )
          );
          mttrValues.push(secs);
        }
      }
    }

    const meanTimeToRestoreSeconds =
      mttrValues.length > 0
        ? Math.round(mttrValues.reduce((sum, v) => sum + v, 0) / mttrValues.length)
        : 0;

    const leadTimes = items.map((i) => i.leadTimeSeconds).filter((v) => v !== null);
    const leadTimeForChangesSeconds =
      leadTimes.length > 0
        ? Math.round(leadTimes.reduce((sum, v) => sum + v, 0) / leadTimes.length)
        : null;

    return {
      deploymentFrequency: {
        totalDeployments,
        perDay,
        perWeek,
        rating: freqRating,
      },
      changeFailureRate: {
        failedDeployments: failedCount,
        totalDeployments,
        percentage: changeFailureRatePercent,
        rating: cfrRating,
      },
      meanTimeToRestoreSeconds,
      mttrSampleCount: mttrValues.length,
      leadTimeForChangesSeconds,
      leadTimeSampleCount: leadTimes.length,
    };
  }

  const groupMap = new Map();
  for (const item of enriched) {
    const key = `${item.team}::${item.environment}`;
    if (!groupMap.has(key)) {
      groupMap.set(key, { team: item.team, environment: item.environment, items: [] });
    }
    groupMap.get(key).items.push(item);
  }

  const breakdown = Array.from(groupMap.values()).map((g) => ({
    team: g.team,
    environment: g.environment,
    ...summarizeGroup(g.items),
  }));

  return {
    rangeDays,
    failureWindowMinutes,
    summary: summarizeGroup(enriched),
    breakdown,
  };
}
