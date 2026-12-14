import { createInitialIncidentState, reduceIncidentState } from '@apiwatch/shared';

export const MAX_BACKTEST_RANGE_DAYS = 30;
export const MAX_SERVICES_SCANNED = 50;
export const MAX_ROWS_SCANNED = 250000;
export const DEFAULT_BATCH_SIZE = 2000;
export const SHORT_LIVED_THRESHOLD_SECONDS = 300;
export const SPARSE_DATA_MIN_CHECKS = 10;

/**
 * Resolves the services matching the backtest scope within an organization.
 */
export async function resolveScopedServices(
  db,
  organizationId,
  scope = {},
  maxServices = MAX_SERVICES_SCANNED
) {
  const where = { organizationId };

  if (scope.serviceId) {
    where.id = scope.serviceId;
  } else if (Array.isArray(scope.serviceIds) && scope.serviceIds.length > 0) {
    where.id = { in: scope.serviceIds };
  }

  if (scope.serviceGroupId) {
    where.serviceGroupId = scope.serviceGroupId;
  }

  const allMatching = await db.service.findMany({
    where,
    orderBy: { createdAt: 'asc' },
  });

  // Tag filtering in JS for full compatibility across Prisma and MockPrisma
  const filterTags = [];
  if (scope.tag) filterTags.push(scope.tag);
  if (Array.isArray(scope.tags)) filterTags.push(...scope.tags);

  const filtered =
    filterTags.length > 0
      ? allMatching.filter((svc) => {
          const svcTags = Array.isArray(svc.tags) ? svc.tags : [];
          return filterTags.some((t) => svcTags.includes(t));
        })
      : allMatching;

  const totalMatchingServices = filtered.length;
  const services = filtered.slice(0, maxServices);
  const servicesTruncated = totalMatchingServices > maxServices;

  return {
    services,
    totalMatchingServices,
    servicesTruncated,
  };
}

/**
 * Builds the reducer config for a service given current or proposed overrides.
 */
function buildServiceConfig(
  service,
  { alertRules, maintenanceWindows, proposed = null, targetRuleId = null }
) {
  const baseMaintenance = Array.isArray(maintenanceWindows) ? maintenanceWindows : [];
  const extraMaintenance =
    proposed && Array.isArray(proposed.maintenanceWindows) ? proposed.maintenanceWindows : [];

  let effectiveRules = Array.isArray(alertRules) ? alertRules : [];
  if (proposed && targetRuleId) {
    effectiveRules = effectiveRules.map((rule) => {
      if (rule.id !== targetRuleId) return rule;
      return {
        ...rule,
        ...(proposed.severities !== undefined ? { severities: proposed.severities } : {}),
        ...(proposed.channelIds !== undefined ? { channelIds: proposed.channelIds } : {}),
        ...(proposed.serviceIds !== undefined ? { serviceIds: proposed.serviceIds } : {}),
        ...(proposed.environments !== undefined ? { environments: proposed.environments } : {}),
        ...(proposed.team !== undefined ? { team: proposed.team } : {}),
        ...(proposed.quietHours !== undefined ? { quietHours: proposed.quietHours } : {}),
        ...(proposed.isEnabled !== undefined ? { isEnabled: proposed.isEnabled } : {}),
      };
    });
  }

  return {
    serviceId: service.id,
    serviceName: service.name,
    environment: service.environment,
    criticality: service.criticality,
    team: service.team,
    interval: service.interval || 60,
    regions:
      Array.isArray(service.regions) && service.regions.length > 0
        ? service.regions
        : ['us-east-1'],
    failureThreshold: proposed?.failureThreshold ?? service.failureThreshold ?? 3,
    successThreshold: proposed?.successThreshold ?? service.successThreshold ?? 2,
    quorumCount: proposed?.quorumCount ?? service.quorumCount ?? 1,
    latencyThresholdMs: proposed?.latencyThresholdMs ?? null,
    maintenanceWindows: [...baseMaintenance, ...extraMaintenance],
    quietHours: proposed?.quietHours ?? null,
    alertRules: effectiveRules,
  };
}

/**
 * Accumulates simulation results for one run (current or proposed).
 */
function createRunAccumulator() {
  return {
    statesByService: new Map(),
    incidents: [],
    notifications: [],
    suppressedNotifications: [],
  };
}

function recordStepDecisions(acc, service, decisions) {
  for (const dec of decisions) {
    if (dec.type === 'INCIDENT_OPENED') {
      acc.incidents.push({
        serviceId: service.id,
        serviceName: service.name,
        startedAt: dec.incident.startedAt.toISOString(),
        detectedAt: dec.incident.detectedAt.toISOString(),
        resolvedAt: null,
        durationSeconds: null,
        detectionDelaySeconds: Math.max(
          0,
          Math.round((dec.incident.detectedAt.getTime() - dec.incident.startedAt.getTime()) / 1000)
        ),
        severity: dec.incident.severity,
        triggeringCheckResultId: dec.incident.triggeringCheckResultId,
        failingRegions: dec.failingRegions || [],
        isOpenAtEnd: true,
      });
    } else if (dec.type === 'INCIDENT_RESOLVED') {
      // Find the latest open incident for this service
      for (let i = acc.incidents.length - 1; i >= 0; i--) {
        if (acc.incidents[i].serviceId === service.id && acc.incidents[i].isOpenAtEnd) {
          acc.incidents[i].resolvedAt = dec.incident.resolvedAt.toISOString();
          acc.incidents[i].durationSeconds = dec.mttrSeconds;
          acc.incidents[i].isOpenAtEnd = false;
          break;
        }
      }
    } else if (dec.type === 'NOTIFICATION_WOULD_SEND') {
      acc.notifications.push({
        serviceId: service.id,
        serviceName: service.name,
        eventType: dec.eventType,
        channelIds: dec.channelIds || [],
        ruleIds: dec.ruleIds || [],
        count: dec.count ?? 1,
        at: dec.at.toISOString(),
        suppressed: false,
      });
    } else if (dec.type === 'NOTIFICATION_SUPPRESSED') {
      acc.suppressedNotifications.push({
        serviceId: service.id,
        serviceName: service.name,
        eventType: dec.eventType,
        reason: dec.reason,
        channelIds: dec.channelIds || [],
        ruleIds: dec.ruleIds || [],
        count: dec.count ?? 1,
        at: dec.at.toISOString(),
        suppressed: true,
      });
    }
  }
}

/**
 * Summarizes a run accumulator and compares detection delay against real incidents.
 */
function summarizeRun(acc, realIncidents = [], rangeEndMs) {
  const incidentCount = acc.incidents.length;
  const notificationCount = acc.notifications.reduce((sum, n) => sum + (n.count || 1), 0);
  const suppressedNotificationCount = acc.suppressedNotifications.reduce(
    (sum, n) => sum + (n.count || 1),
    0
  );

  const shortLivedAlerts = acc.incidents.filter(
    (inc) => inc.durationSeconds !== null && inc.durationSeconds <= SHORT_LIVED_THRESHOLD_SECONDS
  );

  const totalDetectionDelay = acc.incidents.reduce(
    (sum, inc) => sum + inc.detectionDelaySeconds,
    0
  );
  const avgDetectionDelaySeconds =
    incidentCount > 0 ? Math.round(totalDetectionDelay / incidentCount) : 0;

  const durations = acc.incidents.map((inc) => {
    if (inc.durationSeconds !== null) return inc.durationSeconds;
    return Math.max(0, Math.round((rangeEndMs - new Date(inc.detectedAt).getTime()) / 1000));
  });
  const avgDurationSeconds =
    durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

  // Compare detection delay against real incidents on the same service within +/- 1 hour
  let matchedCount = 0;
  let totalDeltaVsRealSeconds = 0;
  for (const simInc of acc.incidents) {
    const simDetectedMs = new Date(simInc.detectedAt).getTime();
    let bestMatch = null;
    let bestDiff = Infinity;
    for (const realInc of realIncidents) {
      if (realInc.serviceId !== simInc.serviceId) continue;
      const realDetectedMs = new Date(realInc.detectedAt).getTime();
      const diff = Math.abs(simDetectedMs - realDetectedMs);
      if (diff <= 3600 * 1000 && diff < bestDiff) {
        bestDiff = diff;
        bestMatch = realDetectedMs;
      }
    }
    if (bestMatch !== null) {
      matchedCount += 1;
      totalDeltaVsRealSeconds += Math.round((simDetectedMs - bestMatch) / 1000);
    }
  }

  const detectionDelayVsRealSeconds =
    matchedCount > 0 ? Math.round(totalDeltaVsRealSeconds / matchedCount) : null;

  return {
    incidentCount,
    notificationCount,
    suppressedNotificationCount,
    shortLivedCount: shortLivedAlerts.length,
    shortLivedRate:
      incidentCount > 0 ? Number((shortLivedAlerts.length / incidentCount).toFixed(2)) : 0,
    avgDetectionDelaySeconds,
    avgDurationSeconds,
    detectionDelayVsRealSeconds,
    matchedRealIncidents: matchedCount,
    incidents: acc.incidents,
    notifications: acc.notifications,
    suppressedNotifications: acc.suppressedNotifications,
    shortLivedAlerts,
  };
}

/**
 * Builds bucketed timeline data for charting.
 */
function buildTimelineBuckets(rangeStartMs, rangeEndMs, checks, currentSummary, proposedSummary) {
  const spanMs = Math.max(1, rangeEndMs - rangeStartMs);
  const useDaily = spanMs > 48 * 3600 * 1000;
  const bucketMs = useDaily ? 24 * 3600 * 1000 : 3600 * 1000;
  const bucketMap = new Map();

  const startBucket = Math.floor(rangeStartMs / bucketMs) * bucketMs;
  for (let t = startBucket; t <= rangeEndMs; t += bucketMs) {
    const d = new Date(t);
    bucketMap.set(t, {
      timestamp: d.toISOString(),
      label: useDaily
        ? d.toISOString().slice(0, 10)
        : `${d.toISOString().slice(5, 10)} ${d.toISOString().slice(11, 16)}`,
      checksTotal: 0,
      failedChecks: 0,
      currentIncidents: 0,
      proposedIncidents: 0,
      currentNotifications: 0,
      proposedNotifications: 0,
    });
  }

  const getBucket = (isoOrDate) => {
    const ms = new Date(isoOrDate).getTime();
    const key = Math.floor(ms / bucketMs) * bucketMs;
    return bucketMap.get(key);
  };

  for (const c of checks) {
    const b = getBucket(c.checkedAt);
    if (b) {
      b.checksTotal += 1;
      if (!c.isSuccess) b.failedChecks += 1;
    }
  }
  for (const inc of currentSummary.incidents) {
    const b = getBucket(inc.detectedAt);
    if (b) b.currentIncidents += 1;
  }
  for (const inc of proposedSummary.incidents) {
    const b = getBucket(inc.detectedAt);
    if (b) b.proposedIncidents += 1;
  }
  for (const n of currentSummary.notifications) {
    const b = getBucket(n.at);
    if (b) b.currentNotifications += n.count || 1;
  }
  for (const n of proposedSummary.notifications) {
    const b = getBucket(n.at);
    if (b) b.proposedNotifications += n.count || 1;
  }

  return Array.from(bucketMap.values());
}

/**
 * Runs a full side-effect-free backtest simulation across historical check results.
 */
export async function runBacktestSimulation({
  db,
  organizationId,
  startTime,
  endTime,
  scope = {},
  proposed = {},
  targetRuleId = null,
  maxServices = MAX_SERVICES_SCANNED,
  maxRows = MAX_ROWS_SCANNED,
  batchSize = DEFAULT_BATCH_SIZE,
  onProgress = null,
  shouldCancel = null,
}) {
  const startedRunMs = Date.now();
  const rangeStart = new Date(startTime);
  const rangeEnd = new Date(endTime);
  const rangeStartMs = rangeStart.getTime();
  const rangeEndMs = rangeEnd.getTime();

  const { services, totalMatchingServices, servicesTruncated } = await resolveScopedServices(
    db,
    organizationId,
    scope,
    maxServices
  );

  if (services.length === 0) {
    const emptySummary = summarizeRun(createRunAccumulator(), [], rangeEndMs);
    return {
      current: emptySummary,
      proposed: emptySummary,
      comparison: {
        current: {
          incidentCount: 0,
          notificationCount: 0,
          suppressedNotificationCount: 0,
          shortLivedCount: 0,
          avgDetectionDelaySeconds: 0,
          avgDurationSeconds: 0,
        },
        proposed: {
          incidentCount: 0,
          notificationCount: 0,
          suppressedNotificationCount: 0,
          shortLivedCount: 0,
          avgDetectionDelaySeconds: 0,
          avgDurationSeconds: 0,
        },
        delta: {
          incidentsDelta: 0,
          incidentsPctChange: 0,
          notificationsDelta: 0,
          notificationsPctChange: 0,
          shortLivedDelta: 0,
          avgDetectionDelayDeltaSeconds: 0,
        },
      },
      timeline: [],
      metadata: {
        servicesScanned: 0,
        totalMatchingServices: 0,
        rowsScanned: 0,
        truncated: false,
        truncationReason: null,
        sparseData: true,
        sparseDataReason: 'No services matched the selected scope.',
        rangeStart: rangeStart.toISOString(),
        rangeEnd: rangeEnd.toISOString(),
        durationMs: Date.now() - startedRunMs,
      },
    };
  }

  const serviceById = new Map(services.map((s) => [s.id, s]));
  const serviceIds = services.map((s) => s.id);

  const [alertRules, maintenanceWindows, realIncidents] = await Promise.all([
    db.alertRule
      ? db.alertRule.findMany({
          where: { organizationId },
          include: { escalationPolicy: { include: { steps: true } } },
        })
      : Promise.resolve([]),
    db.maintenanceWindow
      ? db.maintenanceWindow.findMany({
          where: {
            organizationId,
            startTime: { lte: rangeEnd },
            endTime: { gte: rangeStart },
          },
        })
      : Promise.resolve([]),
    db.incident
      ? db.incident.findMany({
          where: {
            organizationId,
            serviceId: { in: serviceIds },
            detectedAt: { gte: rangeStart, lte: rangeEnd },
          },
        })
      : Promise.resolve([]),
  ]);

  const currentConfigs = new Map();
  const proposedConfigs = new Map();
  const currentAcc = createRunAccumulator();
  const proposedAcc = createRunAccumulator();

  for (const svc of services) {
    currentConfigs.set(
      svc.id,
      buildServiceConfig(svc, { alertRules, maintenanceWindows, proposed: null, targetRuleId })
    );
    proposedConfigs.set(
      svc.id,
      buildServiceConfig(svc, { alertRules, maintenanceWindows, proposed, targetRuleId })
    );
    const initial = createInitialIncidentState({ status: 'OPERATIONAL' });
    currentAcc.statesByService.set(svc.id, initial);
    proposedAcc.statesByService.set(svc.id, initial);
  }

  let rowsScanned = 0;
  let rowsTruncated = false;
  let skip = 0;
  const timelineSamples = [];

  while (rowsScanned < maxRows) {
    if (shouldCancel && (await shouldCancel())) {
      const err = new Error('Backtest job cancelled');
      err.code = 'BACKTEST_CANCELLED';
      throw err;
    }

    const take = Math.min(batchSize, maxRows - rowsScanned);
    const batch = await db.checkResult.findMany({
      where: {
        organizationId,
        serviceId: { in: serviceIds },
        checkedAt: { gte: rangeStart, lte: rangeEnd },
      },
      orderBy: { checkedAt: 'asc' },
      skip,
      take,
    });

    if (!batch || batch.length === 0) break;

    for (const check of batch) {
      const svc = serviceById.get(check.serviceId);
      if (!svc) continue;

      const checkClock = () => new Date(check.checkedAt);

      const curState = currentAcc.statesByService.get(svc.id);
      const curStep = reduceIncidentState(curState, check, currentConfigs.get(svc.id), checkClock);
      currentAcc.statesByService.set(svc.id, curStep.newState);
      recordStepDecisions(currentAcc, svc, curStep.decisions);

      const propState = proposedAcc.statesByService.get(svc.id);
      const propStep = reduceIncidentState(
        propState,
        check,
        proposedConfigs.get(svc.id),
        checkClock
      );
      proposedAcc.statesByService.set(svc.id, propStep.newState);
      recordStepDecisions(proposedAcc, svc, propStep.decisions);

      timelineSamples.push({
        checkedAt: check.checkedAt,
        isSuccess: Boolean(check.isSuccess),
      });
    }

    rowsScanned += batch.length;
    skip += batch.length;

    if (onProgress) {
      const lastCheckMs = new Date(batch[batch.length - 1].checkedAt).getTime();
      const timePct = Math.min(
        95,
        Math.max(
          5,
          Math.round(((lastCheckMs - rangeStartMs) / Math.max(1, rangeEndMs - rangeStartMs)) * 100)
        )
      );
      await onProgress({ progress: timePct, rowsScanned, servicesScanned: services.length });
    }

    if (batch.length < take) break;
    if (rowsScanned >= maxRows) {
      rowsTruncated = true;
      break;
    }
  }

  const currentSummary = summarizeRun(currentAcc, realIncidents, rangeEndMs);
  const proposedSummary = summarizeRun(proposedAcc, realIncidents, rangeEndMs);

  const pctChange = (cur, prop) => {
    if (cur === 0) return prop === 0 ? 0 : 100;
    return Math.round(((prop - cur) / cur) * 100);
  };

  const comparison = {
    current: {
      incidentCount: currentSummary.incidentCount,
      notificationCount: currentSummary.notificationCount,
      suppressedNotificationCount: currentSummary.suppressedNotificationCount,
      shortLivedCount: currentSummary.shortLivedCount,
      avgDetectionDelaySeconds: currentSummary.avgDetectionDelaySeconds,
      avgDurationSeconds: currentSummary.avgDurationSeconds,
    },
    proposed: {
      incidentCount: proposedSummary.incidentCount,
      notificationCount: proposedSummary.notificationCount,
      suppressedNotificationCount: proposedSummary.suppressedNotificationCount,
      shortLivedCount: proposedSummary.shortLivedCount,
      avgDetectionDelaySeconds: proposedSummary.avgDetectionDelaySeconds,
      avgDurationSeconds: proposedSummary.avgDurationSeconds,
    },
    delta: {
      incidentsDelta: proposedSummary.incidentCount - currentSummary.incidentCount,
      incidentsPctChange: pctChange(currentSummary.incidentCount, proposedSummary.incidentCount),
      notificationsDelta: proposedSummary.notificationCount - currentSummary.notificationCount,
      notificationsPctChange: pctChange(
        currentSummary.notificationCount,
        proposedSummary.notificationCount
      ),
      shortLivedDelta: proposedSummary.shortLivedCount - currentSummary.shortLivedCount,
      avgDetectionDelayDeltaSeconds:
        proposedSummary.avgDetectionDelaySeconds - currentSummary.avgDetectionDelaySeconds,
    },
  };

  const timeline = buildTimelineBuckets(
    rangeStartMs,
    rangeEndMs,
    timelineSamples,
    currentSummary,
    proposedSummary
  );

  const sparseData = rowsScanned < SPARSE_DATA_MIN_CHECKS;
  const sparseDataReason = sparseData
    ? rowsScanned === 0
      ? 'No historical check results found in the selected window.'
      : `Only ${rowsScanned} check results found in this window (fewer than ${SPARSE_DATA_MIN_CHECKS}); simulation results may not be representative.`
    : null;

  const truncated = servicesTruncated || rowsTruncated;
  let truncationReason = null;
  if (servicesTruncated && rowsTruncated) {
    truncationReason = `Capped at ${maxServices} services and ${maxRows} check rows.`;
  } else if (servicesTruncated) {
    truncationReason = `Scoped to first ${maxServices} of ${totalMatchingServices} matching services.`;
  } else if (rowsTruncated) {
    truncationReason = `Capped at ${maxRows} check rows scanned.`;
  }

  return {
    current: currentSummary,
    proposed: proposedSummary,
    comparison,
    timeline,
    metadata: {
      servicesScanned: services.length,
      totalMatchingServices,
      rowsScanned,
      truncated,
      truncationReason,
      sparseData,
      sparseDataReason,
      rangeStart: rangeStart.toISOString(),
      rangeEnd: rangeEnd.toISOString(),
      durationMs: Date.now() - startedRunMs,
    },
  };
}

/**
 * Replays a past incident's check window with both current and proposed settings,
 * returning the full check timeline with decision points.
 */
export async function replayIncidentWindow({
  db,
  organizationId,
  incidentId,
  paddingMinutes = 15,
  proposed = {},
}) {
  const incident = await db.incident.findFirst({
    where: { id: incidentId, organizationId },
    include: { service: true },
  });

  if (!incident) {
    return null;
  }

  const service =
    incident.service ||
    (incident.serviceId
      ? await db.service.findFirst({ where: { id: incident.serviceId, organizationId } })
      : null);

  const startBase = new Date(incident.startedAt || incident.detectedAt).getTime();
  const endBase = new Date(incident.resolvedAt || incident.detectedAt).getTime();
  const padMs = paddingMinutes * 60 * 1000;
  const windowStart = new Date(startBase - padMs);
  const windowEnd = new Date(endBase + padMs);

  const checks = service
    ? await db.checkResult.findMany({
        where: {
          organizationId,
          serviceId: service.id,
          checkedAt: { gte: windowStart, lte: windowEnd },
        },
        orderBy: { checkedAt: 'asc' },
        take: 5000,
      })
    : [];

  const [alertRules, maintenanceWindows] = await Promise.all([
    db.alertRule
      ? db.alertRule.findMany({
          where: { organizationId },
          include: { escalationPolicy: { include: { steps: true } } },
        })
      : Promise.resolve([]),
    db.maintenanceWindow
      ? db.maintenanceWindow.findMany({
          where: {
            organizationId,
            startTime: { lte: windowEnd },
            endTime: { gte: windowStart },
          },
        })
      : Promise.resolve([]),
  ]);

  const currentAcc = createRunAccumulator();
  const proposedAcc = createRunAccumulator();

  const currentConfig = service
    ? buildServiceConfig(service, { alertRules, maintenanceWindows, proposed: null })
    : {};
  const proposedConfig = service
    ? buildServiceConfig(service, { alertRules, maintenanceWindows, proposed })
    : {};

  let curState = createInitialIncidentState({ status: 'OPERATIONAL' });
  let propState = createInitialIncidentState({ status: 'OPERATIONAL' });

  const checkTimeline = [];

  for (const check of checks) {
    const checkClock = () => new Date(check.checkedAt);
    const curStep = reduceIncidentState(curState, check, currentConfig, checkClock);
    const propStep = reduceIncidentState(propState, check, proposedConfig, checkClock);

    curState = curStep.newState;
    propState = propStep.newState;

    if (service) {
      recordStepDecisions(currentAcc, service, curStep.decisions);
      recordStepDecisions(proposedAcc, service, propStep.decisions);
    }

    const extractPrimaryDecision = (decisions) => {
      const priority = [
        'INCIDENT_OPENED',
        'INCIDENT_RESOLVED',
        'INCIDENT_DEDUPLICATED',
        'SERVICE_STATUS_CHANGED',
        'CHECK_FAILED',
        'CHECK_PASSED',
      ];
      for (const t of priority) {
        const found = decisions.find((d) => d.type === t);
        if (found) return found.type;
      }
      return 'NONE';
    };

    checkTimeline.push({
      id: check.id,
      checkedAt: new Date(check.checkedAt).toISOString(),
      region: check.region || 'us-east-1',
      statusCode: check.statusCode,
      responseTimeMs: check.responseTimeMs,
      isSuccess: Boolean(check.isSuccess),
      errorMessage: check.errorMessage || null,
      currentDecision: extractPrimaryDecision(curStep.decisions),
      proposedDecision: extractPrimaryDecision(propStep.decisions),
      currentDecisions: curStep.decisions,
      proposedDecisions: propStep.decisions,
      currentStateAfter: {
        status: curState.status,
        consecutiveFailures: curState.consecutiveFailures,
        consecutiveSuccesses: curState.consecutiveSuccesses,
      },
      proposedStateAfter: {
        status: propState.status,
        consecutiveFailures: propState.consecutiveFailures,
        consecutiveSuccesses: propState.consecutiveSuccesses,
      },
    });
  }

  const currentSummary = summarizeRun(currentAcc, [incident], windowEnd.getTime());
  const proposedSummary = summarizeRun(proposedAcc, [incident], windowEnd.getTime());

  return {
    incident: {
      id: incident.id,
      title: incident.title,
      severity: incident.severity,
      status: incident.status,
      serviceId: incident.serviceId,
      serviceName: service?.name || null,
      startedAt: incident.startedAt ? new Date(incident.startedAt).toISOString() : null,
      detectedAt: incident.detectedAt ? new Date(incident.detectedAt).toISOString() : null,
      resolvedAt: incident.resolvedAt ? new Date(incident.resolvedAt).toISOString() : null,
      mttdSeconds: incident.mttdSeconds ?? null,
      mttrSeconds: incident.mttrSeconds ?? null,
    },
    window: {
      start: windowStart.toISOString(),
      end: windowEnd.toISOString(),
      paddingMinutes,
      checksCount: checks.length,
    },
    current: currentSummary,
    proposed: proposedSummary,
    comparison: {
      incidentsDelta: proposedSummary.incidentCount - currentSummary.incidentCount,
      notificationsDelta: proposedSummary.notificationCount - currentSummary.notificationCount,
      avgDetectionDelayDeltaSeconds:
        proposedSummary.avgDetectionDelaySeconds - currentSummary.avgDetectionDelaySeconds,
    },
    checkTimeline,
  };
}
