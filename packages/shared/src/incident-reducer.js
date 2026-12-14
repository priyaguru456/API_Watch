const SEVERITY_ORDER = ['SEV4', 'SEV3', 'SEV2', 'SEV1'];

function escalateSeverity(sev) {
  const idx = SEVERITY_ORDER.indexOf(sev);
  if (idx >= 0 && idx < SEVERITY_ORDER.length - 1) {
    return SEVERITY_ORDER[idx + 1];
  }
  return sev;
}

/**
 * Maps service criticality and affected regional/dependency scope into standard SEV1 - SEV4.
 *
 * @param {'CRITICAL'|'HIGH'|'MEDIUM'|'LOW'} criticality
 * @param {object} [scope]
 * @param {number} [scope.regionsFailing] Number of failing regions
 * @param {number} [scope.totalRegions] Total configured regions
 * @param {number} [scope.impactCount] Number of upstream impacted services
 * @param {number} [scope.impactedCriticalCount] Number of impacted CRITICAL services
 * @returns {'SEV1'|'SEV2'|'SEV3'|'SEV4'}
 */
export function calculateIncidentSeverity(criticality, scope = {}) {
  const {
    regionsFailing = 1,
    totalRegions = 1,
    impactCount = 0,
    impactedCriticalCount = 0,
  } = scope;
  const isGlobalMultiRegionOutage = totalRegions > 1 && regionsFailing >= 2;

  let base;
  switch (criticality) {
    case 'CRITICAL':
      base = isGlobalMultiRegionOutage ? 'SEV1' : 'SEV2';
      break;
    case 'HIGH':
      base = isGlobalMultiRegionOutage ? 'SEV2' : 'SEV3';
      break;
    case 'MEDIUM':
      base = 'SEV3';
      break;
    case 'LOW':
    default:
      base = 'SEV4';
      break;
  }

  // Escalate severity if blast radius impacts a CRITICAL service or >= 5 upstream services
  if (impactedCriticalCount >= 1 || impactCount >= 5) {
    base = escalateSeverity(base);
  }

  return base;
}

/**
 * Resolves a clock argument into epoch milliseconds.
 * @param {(() => Date|number)|Date|number|undefined} clock
 * @param {object} [result]
 * @returns {number}
 */
function resolveClockMs(clock, result) {
  if (typeof clock === 'function') {
    const val = clock();
    return val instanceof Date ? val.getTime() : Number(val);
  }
  if (clock instanceof Date) {
    return clock.getTime();
  }
  if (typeof clock === 'number' && Number.isFinite(clock)) {
    return clock;
  }
  if (result?.checkedAt) {
    return new Date(result.checkedAt).getTime();
  }
  return Date.now();
}

/**
 * Checks whether a timestamp falls within any active maintenance window.
 *
 * @param {Array<object>} maintenanceWindows
 * @param {string|null} serviceId
 * @param {number} atMs
 * @returns {{ isSuppressed: boolean, maintenanceWindow: object|null }}
 */
export function isWithinMaintenanceWindow(maintenanceWindows = [], serviceId = null, atMs) {
  if (!Array.isArray(maintenanceWindows) || maintenanceWindows.length === 0) {
    return { isSuppressed: false, maintenanceWindow: null };
  }

  for (const mw of maintenanceWindows) {
    if (mw.suppressAlerts === false) continue;
    const startMs = new Date(mw.startTime).getTime();
    const endMs = new Date(mw.endTime).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    if (atMs >= startMs && atMs <= endMs) {
      const serviceIds = Array.isArray(mw.serviceIds) ? mw.serviceIds : [];
      if (serviceIds.length === 0 || (serviceId && serviceIds.includes(serviceId))) {
        return { isSuppressed: true, maintenanceWindow: mw };
      }
    }
  }

  return { isSuppressed: false, maintenanceWindow: null };
}

/**
 * Pure check for whether an alert should be suppressed due to quiet hours.
 *
 * @param {object|null} quietHours
 * @param {string} severity
 * @param {Date} atTime
 * @returns {boolean}
 */
export function isWithinQuietHours(quietHours, severity, atTime) {
  if (!quietHours || !quietHours.enabled) return false;

  const bypass = Array.isArray(quietHours.bypassSeverities)
    ? quietHours.bypassSeverities
    : ['SEV1'];
  if (bypass.includes(severity)) {
    return false;
  }

  const currentDay = atTime.getUTCDay();
  const allowedDays = Array.isArray(quietHours.days) ? quietHours.days : [0, 1, 2, 3, 4, 5, 6];
  if (!allowedDays.includes(currentDay)) {
    return false;
  }

  const startStr = quietHours.start || '22:00';
  const endStr = quietHours.end || '08:00';

  const [startH, startM] = startStr.split(':').map((v) => parseInt(v, 10));
  const [endH, endM] = endStr.split(':').map((v) => parseInt(v, 10));

  const currentMinutes = atTime.getUTCHours() * 60 + atTime.getUTCMinutes();
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  if (startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  }
  return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
}

/**
 * Pure alert rule matching for an incident & service.
 *
 * @param {Array<object>} rules
 * @param {object} incident
 * @param {object} [service]
 * @returns {Array<object>}
 */
export function matchAlertRulesPure(rules = [], incident, service = null) {
  if (!Array.isArray(rules)) return [];
  const matching = [];

  for (const rule of rules) {
    if (rule.isEnabled === false) continue;

    const serviceIds = Array.isArray(rule.serviceIds) ? rule.serviceIds : [];
    if (
      serviceIds.length > 0 &&
      (!incident.serviceId || !serviceIds.includes(incident.serviceId))
    ) {
      continue;
    }

    const environments = Array.isArray(rule.environments) ? rule.environments : [];
    if (
      environments.length > 0 &&
      service?.environment &&
      !environments.includes(service.environment)
    ) {
      continue;
    }

    const severities = Array.isArray(rule.severities) ? rule.severities : [];
    if (severities.length > 0 && !severities.includes(incident.severity)) {
      continue;
    }

    if (rule.team && service?.team && rule.team.toLowerCase() !== service.team.toLowerCase()) {
      continue;
    }

    matching.push(rule);
  }

  return matching;
}

/**
 * Evaluates multi-region quorum purely from recent regional results + current check.
 */
export function evaluateRegionalQuorumPure(
  recentRegionalResults = {},
  {
    isSuccess,
    region = 'us-east-1',
    quorumCount = 1,
    configuredRegions = ['us-east-1'],
    interval = 60,
    nowMs,
  }
) {
  const recentWindowMs = Math.max((interval || 60) * 2000, 120000);
  const cutoffMs = nowMs - recentWindowMs;
  const nextRegionalResults = {};

  for (const [reg, entry] of Object.entries(recentRegionalResults || {})) {
    if (entry && typeof entry.checkedAt === 'number' && entry.checkedAt >= cutoffMs) {
      nextRegionalResults[reg] = entry;
    }
  }

  nextRegionalResults[region] = { isSuccess, checkedAt: nowMs };

  if (configuredRegions.length <= 1 || quorumCount <= 1) {
    return {
      quorumMet: !isSuccess,
      failingRegions: !isSuccess ? [region] : [],
      nextRegionalResults,
    };
  }

  const failingRegions = [];
  for (const [reg, entry] of Object.entries(nextRegionalResults)) {
    if (!entry.isSuccess) {
      failingRegions.push(reg);
    }
  }

  return {
    quorumMet: failingRegions.length >= quorumCount,
    failingRegions,
    nextRegionalResults,
  };
}

/**
 * Creates the initial state for the pure incident reducer.
 *
 * @param {object} [service]
 * @returns {object}
 */
export function createInitialIncidentState(service = {}) {
  return {
    status: service.status || 'OPERATIONAL',
    consecutiveFailures: service.consecutiveFailures || 0,
    consecutiveSuccesses: service.consecutiveSuccesses || 0,
    activeIncident: service.activeIncident || null,
    recentRegionalResults: service.recentRegionalResults || {},
  };
}

/**
 * Evaluates notification decisions for an incident event without performing side effects.
 */
function evaluateNotificationDecisions({ eventType, incident, config, nowDate, nowMs }) {
  const decisions = [];
  const mwCheck = isWithinMaintenanceWindow(config.maintenanceWindows, config.serviceId, nowMs);

  const matchingRules = matchAlertRulesPure(config.alertRules, incident, {
    id: config.serviceId,
    environment: config.environment,
    team: config.team,
  });

  // If no alertRules are provided in config, still emit a generic notification decision
  // if maintenance window or quiet hours apply, or for default alerting estimate.
  if (!Array.isArray(config.alertRules)) {
    if (mwCheck.isSuppressed) {
      decisions.push({
        type: 'NOTIFICATION_SUPPRESSED',
        eventType,
        reason: 'MAINTENANCE_WINDOW',
        channelIds: [],
        ruleIds: [],
        at: nowDate,
      });
    } else if (isWithinQuietHours(config.quietHours, incident.severity, nowDate)) {
      decisions.push({
        type: 'NOTIFICATION_SUPPRESSED',
        eventType,
        reason: 'QUIET_HOURS',
        channelIds: [],
        ruleIds: [],
        at: nowDate,
      });
    } else {
      decisions.push({
        type: 'NOTIFICATION_WOULD_SEND',
        eventType,
        channelIds: [],
        ruleIds: [],
        at: nowDate,
      });
    }
    return decisions;
  }

  for (const rule of matchingRules) {
    const channelIds = Array.isArray(rule.channelIds) ? rule.channelIds : [];
    const stepChannels =
      rule.escalationPolicy?.steps
        ?.filter((s) => (s.delayMinutes || 0) === 0)
        ?.map((s) => s.targetId) || [];
    const totalTargets = channelIds.length + stepChannels.length;
    if (totalTargets === 0) continue;

    if (mwCheck.isSuppressed) {
      decisions.push({
        type: 'NOTIFICATION_SUPPRESSED',
        eventType,
        reason: 'MAINTENANCE_WINDOW',
        ruleIds: [rule.id],
        channelIds,
        count: totalTargets,
        at: nowDate,
      });
    } else if (
      eventType === 'incident.detected' &&
      isWithinQuietHours(rule.quietHours || config.quietHours, incident.severity, nowDate)
    ) {
      decisions.push({
        type: 'NOTIFICATION_SUPPRESSED',
        eventType,
        reason: 'QUIET_HOURS',
        ruleIds: [rule.id],
        channelIds,
        count: totalTargets,
        at: nowDate,
      });
    } else {
      decisions.push({
        type: 'NOTIFICATION_WOULD_SEND',
        eventType,
        ruleIds: [rule.id],
        channelIds,
        count: totalTargets,
        at: nowDate,
      });
    }
  }

  return decisions;
}

/**
 * Pure, deterministic incident decision reducer:
 * `(state, result, config, clock) => { newState, decisions }`
 *
 * Used by both the live IncidentEngine pipeline and the backtest/replay simulator.
 *
 * @param {object} state
 * @param {object} result CheckResult record
 * @param {object} config Service & threshold configuration
 * @param {(() => Date|number)|Date|number} [clock]
 * @returns {{ newState: object, decisions: Array<object> }}
 */
export function reduceIncidentState(state, result, config = {}, clock) {
  const currentState = state || createInitialIncidentState();
  const nowMs = resolveClockMs(clock, result);
  const nowDate = new Date(nowMs);

  if (currentState.status === 'PAUSED') {
    return {
      newState: currentState,
      decisions: [{ type: 'SKIPPED_PAUSED', at: nowDate }],
    };
  }

  let isSuccess = Boolean(result.isSuccess);
  let latencyBreached = false;
  if (
    isSuccess &&
    config.latencyThresholdMs != null &&
    config.latencyThresholdMs > 0 &&
    typeof result.responseTimeMs === 'number' &&
    result.responseTimeMs > config.latencyThresholdMs
  ) {
    isSuccess = false;
    latencyBreached = true;
  }

  const region = result.region || 'us-east-1';
  const configuredRegions =
    Array.isArray(config.regions) && config.regions.length > 0 ? config.regions : ['us-east-1'];
  const quorumCount = config.quorumCount || 1;
  const interval = config.interval || 60;
  const failureThreshold = config.failureThreshold || 3;
  const successThreshold = config.successThreshold || 2;

  const { quorumMet, failingRegions, nextRegionalResults } = evaluateRegionalQuorumPure(
    currentState.recentRegionalResults,
    {
      isSuccess,
      region,
      quorumCount,
      configuredRegions,
      interval,
      nowMs,
    }
  );

  let consecutiveFailures = currentState.consecutiveFailures || 0;
  let consecutiveSuccesses = currentState.consecutiveSuccesses || 0;
  const previousStatus = currentState.status || 'OPERATIONAL';
  let newStatus = previousStatus;
  let activeIncident = currentState.activeIncident || null;
  const decisions = [];

  if (!isSuccess) {
    consecutiveFailures += 1;
    consecutiveSuccesses = 0;

    if (consecutiveFailures >= failureThreshold && quorumMet) {
      newStatus = 'DOWN';
    } else {
      newStatus = 'DEGRADED';
    }

    if (consecutiveFailures >= failureThreshold && quorumMet) {
      if (activeIncident) {
        decisions.push({
          type: 'INCIDENT_DEDUPLICATED',
          incidentId: activeIncident.id || null,
          failingRegions,
          latencyBreached,
          at: nowDate,
        });
      } else {
        const severity = calculateIncidentSeverity(config.criticality, {
          regionsFailing: failingRegions.length,
          totalRegions: configuredRegions.length,
          impactCount: config.blastRadius?.impactCount || 0,
          impactedCriticalCount: config.blastRadius?.impactedCriticalCount || 0,
        });

        const failureReason = latencyBreached
          ? `Response time ${result.responseTimeMs}ms exceeded threshold ${config.latencyThresholdMs}ms`
          : result.errorMessage || 'Check assertions failed';

        const serviceName = config.serviceName || config.name || 'Service';
        const environment = config.environment || 'prod';
        const title = `Service Outage: ${serviceName} (${environment})`;
        const summary = `Service has failed ${failureThreshold} consecutive checks in region(s): ${failingRegions.join(', ') || region}. Error: ${failureReason}`;
        const startedAt = new Date(nowMs - interval * 1000 * failureThreshold);

        activeIncident = {
          id: null,
          serviceId: config.serviceId || result.serviceId || null,
          severity,
          title,
          summary,
          detectedAt: nowDate,
          startedAt,
          failingRegions,
          triggeringCheckResultId: result.id || null,
          latencyBreached,
        };

        decisions.push({
          type: 'INCIDENT_OPENED',
          incident: activeIncident,
          failingRegions,
          severity,
          at: nowDate,
        });

        decisions.push(
          ...evaluateNotificationDecisions({
            eventType: 'incident.detected',
            incident: activeIncident,
            config,
            nowDate,
            nowMs,
          })
        );
      }
    }

    decisions.push({
      type: 'CHECK_FAILED',
      consecutiveFailures,
      quorumMet,
      failingRegions,
      latencyBreached,
      at: nowDate,
    });
  } else {
    consecutiveSuccesses += 1;
    consecutiveFailures = 0;

    if (consecutiveSuccesses >= successThreshold) {
      newStatus = 'OPERATIONAL';

      if (activeIncident) {
        const detectedAt = new Date(activeIncident.detectedAt);
        const startedAt = new Date(activeIncident.startedAt || activeIncident.detectedAt);
        const mttdSeconds = Math.max(
          0,
          Math.round((detectedAt.getTime() - startedAt.getTime()) / 1000)
        );
        const mttrSeconds = Math.max(0, Math.round((nowMs - detectedAt.getTime()) / 1000));

        const resolvedIncident = {
          ...activeIncident,
          resolvedAt: nowDate,
          mttdSeconds,
          mttrSeconds,
        };

        decisions.push({
          type: 'INCIDENT_RESOLVED',
          incident: resolvedIncident,
          mttdSeconds,
          mttrSeconds,
          at: nowDate,
        });

        decisions.push(
          ...evaluateNotificationDecisions({
            eventType: 'incident.resolved',
            incident: resolvedIncident,
            config,
            nowDate,
            nowMs,
          })
        );

        activeIncident = null;
      }
    } else if (newStatus === 'DOWN') {
      newStatus = 'DEGRADED';
    }

    decisions.push({
      type: 'CHECK_PASSED',
      consecutiveSuccesses,
      at: nowDate,
    });
  }

  if (newStatus !== previousStatus) {
    decisions.unshift({
      type: 'SERVICE_STATUS_CHANGED',
      from: previousStatus,
      to: newStatus,
      at: nowDate,
    });
  }

  return {
    newState: {
      status: newStatus,
      consecutiveFailures,
      consecutiveSuccesses,
      activeIncident,
      recentRegionalResults: nextRegionalResults,
    },
    decisions,
  };
}
