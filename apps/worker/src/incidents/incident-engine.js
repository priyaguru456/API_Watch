import { logger } from '../logger.js';
import { recordDomainEvent } from '@apiwatch/db';
import {
  propagateHealth,
  computeBlastRadius,
  rankProbableOrigins,
  normalizeServiceStatus,
  correlateIncidentWithDeployments,
  calculateIncidentSeverity,
  createInitialIncidentState,
  reduceIncidentState,
  findFailingHardDependency,
  evaluateCorrelationPolicy,
  computeCustomerImpact,
  DEFAULT_TOP_TIER_CUSTOMERS,
} from '@apiwatch/shared';

const SEVERITY_ORDER = ['SEV4', 'SEV3', 'SEV2', 'SEV1'];

function escalateSeverity(sev) {
  const idx = SEVERITY_ORDER.indexOf(sev);
  if (idx >= 0 && idx < SEVERITY_ORDER.length - 1) {
    return SEVERITY_ORDER[idx + 1];
  }
  return sev;
}

export { calculateIncidentSeverity };

/**
 * IncidentEngine: Manages service health state transitions, multi-region quorum evaluation,
 * hysteresis (failure threshold N, resolution threshold M), and incident lifecycle deduplication.
 */
export class IncidentEngine {
  /**
   * @param {object} options
   * @param {any} options.db PrismaClient or MockPrisma
   * @param {any} [options.escalationEngine] EscalationEngine instance
   * @param {any} [options.alertQueue] BullMQ alert notifications queue
   */
  constructor({ db, escalationEngine = null, alertQueue = null, clock = null }) {
    this.db = db;
    this.escalationEngine = escalationEngine;
    this.alertQueue = alertQueue;
    this.clock = clock || (() => new Date());
  }

  /**
   * Loads recent regional check results for multi-region quorum evaluation.
   *
   * @param {object} service
   * @param {number} nowMs
   * @returns {Promise<Record<string, { isSuccess: boolean, checkedAt: number }>>}
   */
  async loadRecentRegionalResults(service, nowMs) {
    const quorumCount = service.quorumCount || 1;
    const configuredRegions = service.regions || ['us-east-1'];

    if (configuredRegions.length <= 1 || quorumCount <= 1) {
      return {};
    }

    const recentWindowMs = Math.max((service.interval || 60) * 2000, 120000);
    const windowStart = new Date(nowMs - recentWindowMs);

    const recentResults = await this.db.checkResult.findMany({
      where: {
        serviceId: service.id,
        checkedAt: { gte: windowStart },
      },
      orderBy: { checkedAt: 'desc' },
      take: 20,
    });

    const latestPerRegion = {};
    for (const res of recentResults) {
      const reg = res.region || 'us-east-1';
      if (!latestPerRegion[reg]) {
        latestPerRegion[reg] = {
          isSuccess: Boolean(res.isSuccess),
          checkedAt: res.checkedAt ? new Date(res.checkedAt).getTime() : nowMs,
        };
      }
    }

    return latestPerRegion;
  }

  /**
   * Evaluates multi-region quorum for a service check.
   * Kept for backwards compatibility; delegates to the pure reducer quorum logic.
   *
   * @param {object} service
   * @param {boolean} isCurrentSuccess
   * @param {string} currentRegion
   * @returns {Promise<{ quorumMet: boolean, failingRegions: string[] }>}
   */
  async evaluateMultiRegionQuorum(service, isCurrentSuccess, currentRegion) {
    const nowMs = this.clock().getTime();
    const recentRegionalResults = await this.loadRecentRegionalResults(service, nowMs);
    const { decisions, newState } = reduceIncidentState(
      createInitialIncidentState({
        ...service,
        status: 'OPERATIONAL',
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
        recentRegionalResults,
      }),
      { isSuccess: isCurrentSuccess, region: currentRegion, checkedAt: new Date(nowMs) },
      { ...service, failureThreshold: 1, successThreshold: 1 },
      () => new Date(nowMs)
    );
    const checkDecision = decisions.find((d) => d.type === 'CHECK_FAILED');
    if (checkDecision) {
      return {
        quorumMet: checkDecision.quorumMet,
        failingRegions: checkDecision.failingRegions,
      };
    }
    return {
      quorumMet: false,
      failingRegions: Object.entries(newState.recentRegionalResults)
        .filter(([, v]) => !v.isSuccess)
        .map(([k]) => k),
    };
  }

  /**
   * Updates service health metrics and drives incident lifecycle after a check result
   * using the pure deterministic `reduceIncidentState` reducer.
   *
   * @param {object} service
   * @param {object} checkResult
   * @returns {Promise<{ serviceStatus: string, incident: object|null, action: string }>}
   */
  async processCheckResult(service, checkResult) {
    if (service.status === 'PAUSED') {
      return { serviceStatus: 'PAUSED', incident: null, action: 'none' };
    }

    const nowDate = checkResult.checkedAt ? new Date(checkResult.checkedAt) : this.clock();
    const nowMs = nowDate.getTime();

    const [recentRegionalResults, existingIncident] = await Promise.all([
      this.loadRecentRegionalResults(service, nowMs),
      this.db.incident.findFirst({
        where: {
          serviceId: service.id,
          status: {
            notIn: ['RESOLVED'],
          },
        },
      }),
    ]);

    const state = createInitialIncidentState({
      status: service.status || 'OPERATIONAL',
      consecutiveFailures: service.consecutiveFailures || 0,
      consecutiveSuccesses: service.consecutiveSuccesses || 0,
      activeIncident: existingIncident || null,
      recentRegionalResults,
    });

    const config = {
      serviceId: service.id,
      serviceName: service.name,
      environment: service.environment,
      criticality: service.criticality,
      team: service.team,
      interval: service.interval || 60,
      regions: service.regions || ['us-east-1'],
      failureThreshold: service.failureThreshold || 3,
      successThreshold: service.successThreshold || 2,
      quorumCount: service.quorumCount || 1,
    };

    const { newState, decisions } = reduceIncidentState(state, checkResult, config, () => nowDate);

    const newStatus = newState.status;
    const consecutiveFailures = newState.consecutiveFailures;
    const consecutiveSuccesses = newState.consecutiveSuccesses;
    const isSuccess = Boolean(checkResult.isSuccess);

    let incident = null;
    let action = 'none';
    let decision = null;

    const openedDecision = decisions.find((d) => d.type === 'INCIDENT_OPENED');
    const dedupDecision = decisions.find((d) => d.type === 'INCIDENT_DEDUPLICATED');
    const resolvedDecision = decisions.find((d) => d.type === 'INCIDENT_RESOLVED');

    if (dedupDecision && existingIncident) {
      const incidentResult = await this.handleOutageDetected(service, checkResult, {
        failingRegions: dedupDecision.failingRegions,
        existingIncident,
      });
      incident = incidentResult.incident;
      action = incidentResult.action;
    } else if (openedDecision) {
      const incidentResult = await this.handleOutageDetected(service, checkResult, {
        failingRegions: openedDecision.failingRegions,
        existingIncident: null,
        reducerIncident: openedDecision.incident,
      });
      incident = incidentResult.incident;
      action = incidentResult.action;
      decision = incidentResult.decision || null;
    } else if (resolvedDecision && existingIncident) {
      const resolutionResult = await this.handleRecoveryDetected(service, checkResult, {
        existingIncident,
        resolvedAt: nowDate,
      });
      if (resolutionResult.resolved) {
        incident = resolutionResult.incident;
        action = 'resolved';
      }
    }

    const previousOwnStatus = service.status || 'OPERATIONAL';

    // Update service health state in DB (+ transactional outbox event on failure)
    const runServiceUpdate = async (tx) => {
      await tx.service.update({
        where: { id: service.id },
        data: {
          status: newStatus,
          consecutiveFailures,
          consecutiveSuccesses,
          lastCheckedAt: nowDate,
        },
      });
      if (!isSuccess && consecutiveFailures >= 1) {
        await recordDomainEvent(tx, {
          organizationId: service.organizationId,
          eventType: 'check.failed_n',
          aggregateType: 'service',
          aggregateId: service.id,
          payload: {
            service: {
              id: service.id,
              name: service.name,
              criticality: service.criticality,
              environment: service.environment,
              tags: service.tags || [],
            },
            check: {
              consecutiveFailures,
              statusCode: checkResult.statusCode ?? null,
              errorMessage: checkResult.errorMessage ?? null,
              region: checkResult.region ?? null,
            },
            incident: incident ? { id: incident.id, severity: incident.severity } : undefined,
          },
        });
      }
    };

    if (typeof this.db.$transaction === 'function') {
      await this.db.$transaction(runServiceUpdate);
    } else {
      await runServiceUpdate(this.db);
    }

    // Propagate health across dependency graph & record status history
    if (this.db.serviceDependency) {
      await this.syncDependencyPropagation(service.organizationId, {
        changedServiceId: previousOwnStatus !== newStatus ? service.id : null,
        incidentId: incident?.id || null,
      });
    }

    return {
      serviceStatus: newStatus,
      incident,
      action,
      decision,
    };
  }

  /**
   * Recomputes effectiveStatus across the org's dependency graph and records ServiceStatusHistory.
   */
  async syncDependencyPropagation(
    organizationId,
    { changedServiceId = null, incidentId = null } = {}
  ) {
    try {
      const [orgServices, orgDependencies] = await Promise.all([
        this.db.service.findMany({ where: { organizationId } }),
        this.db.serviceDependency.findMany({ where: { organizationId } }),
      ]);
      if (!orgServices || orgServices.length === 0) return;

      const { results } = propagateHealth(orgServices, orgDependencies || []);
      const svcById = new Map(orgServices.map((s) => [s.id, s]));
      const now = new Date();

      for (const res of results) {
        const prev = svcById.get(res.serviceId);
        if (!prev) continue;

        const prevEffective = prev.effectiveStatus || normalizeServiceStatus(prev.status);
        const effectiveChanged = prevEffective !== res.effectiveStatus;
        const reasonChanged =
          JSON.stringify(prev.propagationReason || null) !==
          JSON.stringify(res.propagationReason || null);

        if (effectiveChanged || reasonChanged) {
          await this.db.service.update({
            where: { id: res.serviceId },
            data: {
              effectiveStatus: res.effectiveStatus,
              propagationReason: res.propagationReason,
            },
          });
        }

        if (
          this.db.serviceStatusHistory &&
          (effectiveChanged || res.serviceId === changedServiceId)
        ) {
          await this.db.serviceStatusHistory.create({
            data: {
              organizationId,
              serviceId: res.serviceId,
              ownStatus: prev.status || 'OPERATIONAL',
              effectiveStatus: res.effectiveStatus,
              propagationReason: res.propagationReason,
              incidentId,
              recordedAt: now,
            },
          });
        }
      }
    } catch (err) {
      logger.error({ err, organizationId }, 'Failed to sync dependency health propagation');
    }
  }

  /**
   * Handles outage detection with incident deduplication and grouping.
   */
  async handleOutageDetected(
    service,
    checkResult,
    {
      failingRegions = [],
      existingIncident: passedExisting = undefined,
      reducerIncident = null,
    } = {}
  ) {
    // Deduplication check: Is there already an active (unresolved) incident for this service?
    const existingIncident =
      passedExisting !== undefined
        ? passedExisting
        : await this.db.incident.findFirst({
            where: {
              serviceId: service.id,
              status: {
                notIn: ['RESOLVED'],
              },
            },
          });

    if (existingIncident) {
      // DEDUPLICATION: Do not spawn a new incident; record event in ongoing timeline
      await this.db.incidentEvent.create({
        data: {
          organizationId: service.organizationId,
          incidentId: existingIncident.id,
          type: 'CHECK_FAILED',
          description: `Consecutive check failure detected in region ${checkResult.region}: ${checkResult.errorMessage || 'Assertion failure'}`,
          metadata: {
            statusCode: checkResult.statusCode,
            responseTimeMs: checkResult.responseTimeMs,
            assertionResults: checkResult.assertionResults,
            failingRegions,
          },
        },
      });

      return { incident: existingIncident, action: 'deduplicated' };
    }

    const now = this.clock ? this.clock() : new Date();

    // Load org settings, graph, open incidents, and customer mappings for correlation & impact
    const org = this.db.organization?.findUnique
      ? await this.db.organization.findUnique({ where: { id: service.organizationId } })
      : null;

    const orgSettings = {
      correlationMode: org?.correlationMode || 'SUPPRESS',
      correlationWindowMinutes: org?.correlationWindowMinutes ?? 30,
      allowSuppressCriticalSev1: Boolean(org?.allowSuppressCriticalSev1),
      downstreamEscalationMinutes: org?.downstreamEscalationMinutes ?? 15,
      raiseSeverityForTopTierCustomers: Boolean(org?.raiseSeverityForTopTierCustomers),
      topTierCustomerTiers: org?.topTierCustomerTiers || DEFAULT_TOP_TIER_CUSTOMERS,
    };

    const [orgServices, orgDependencies, openIncidents, customerServices] = await Promise.all([
      this.db.service.findMany({ where: { organizationId: service.organizationId } }),
      this.db.serviceDependency
        ? this.db.serviceDependency.findMany({ where: { organizationId: service.organizationId } })
        : Promise.resolve([]),
      this.db.incident.findMany({
        where: {
          organizationId: service.organizationId,
          status: { notIn: ['RESOLVED'] },
        },
      }),
      this.db.customerService
        ? this.db.customerService.findMany({
            where: { organizationId: service.organizationId },
            include: { customer: true, service: true },
          })
        : Promise.resolve([]),
    ]);

    const normalizedServices = (orgServices.length > 0 ? orgServices : [service]).map((s) =>
      s.id === service.id ? { ...s, status: 'DOWN' } : s
    );

    // Compute dependency blast radius, customer impact & probable origin
    let impactedServices = [];
    let impactCount = 0;
    let impactedCriticalCount = 0;
    let impactScore = 0;
    let affectedCustomers = [];
    let affectedCustomerCount = 0;
    let topTierAffected = false;
    let probableOriginId = null;
    let probableOriginReason = null;

    try {
      const impact = computeCustomerImpact({
        rootServiceId: service.id,
        services: normalizedServices,
        dependencies: orgDependencies || [],
        customerServices: customerServices || [],
        topTierCustomerTiers: orgSettings.topTierCustomerTiers,
      });
      impactedServices = impact.impactedServices;
      impactCount = impact.impactCount;
      impactedCriticalCount = impactedServices.filter((i) => i.criticality === 'CRITICAL').length;
      impactScore = impact.impactScore;
      affectedCustomers = impact.affectedCustomers;
      affectedCustomerCount = impact.affectedCustomerCount;
      topTierAffected = impact.topTierAffected;

      if (orgDependencies && orgDependencies.length > 0) {
        const origin = rankProbableOrigins(normalizedServices, orgDependencies);
        probableOriginId = origin.probableOrigin?.serviceId || null;
        probableOriginReason = origin.probableOrigin || null;
      }
    } catch (err) {
      logger.error({ err, serviceId: service.id }, 'Failed to compute incident blast radius');
    }

    let severity = calculateIncidentSeverity(service.criticality, {
      regionsFailing: failingRegions.length,
      totalRegions: (service.regions || []).length,
      impactCount,
      impactedCriticalCount,
    });

    if (orgSettings.raiseSeverityForTopTierCustomers && topTierAffected) {
      severity = escalateSeverity(severity);
    }

    // Correlation check: Does a HARD dependency already have an open incident within the time window?
    const hardMatch = findFailingHardDependency({
      failingServiceId: service.id,
      services: normalizedServices,
      dependencies: orgDependencies || [],
      openIncidents: openIncidents || [],
      correlationWindowMinutes: orgSettings.correlationWindowMinutes,
      now,
    });

    const policyResult = evaluateCorrelationPolicy({
      failingService: service,
      calculatedSeverity: severity,
      match: hardMatch,
      orgSettings,
      now,
    });

    if (policyResult.action === 'SUPPRESS' || policyResult.action === 'GROUP') {
      const upstreamInc = policyResult.upstreamIncident;
      const existingImpacted = Array.isArray(upstreamInc.impactedServices)
        ? upstreamInc.impactedServices
        : [];
      const additionalImpacted = [
        ...existingImpacted,
        {
          serviceId: service.id,
          name: service.name,
          criticality: service.criticality || 'MEDIUM',
          depth: policyResult.path ? Math.max(1, policyResult.path.length - 1) : 1,
          strength: 'HARD',
          path: [...(policyResult.path || [service.id, upstreamInc.serviceId])].reverse(),
        },
      ];

      const upstreamImpact = computeCustomerImpact({
        rootServiceId: upstreamInc.serviceId,
        services: normalizedServices,
        dependencies: orgDependencies || [],
        customerServices: customerServices || [],
        additionalImpactedServices: additionalImpacted,
        topTierCustomerTiers: orgSettings.topTierCustomerTiers,
      });

      const existingDecisions = Array.isArray(upstreamInc.correlationDecisions)
        ? upstreamInc.correlationDecisions
        : [];
      const newDecision = {
        serviceId: service.id,
        serviceName: service.name,
        upstreamServiceId: policyResult.upstreamService.id,
        upstreamServiceName: policyResult.upstreamService.name,
        upstreamIncidentId: upstreamInc.id,
        decision: policyResult.decision,
        mode: policyResult.mode,
        path: policyResult.pathNames || [],
        timestamp: now.toISOString(),
      };

      const existingSuppressed = Array.isArray(upstreamInc.suppressedServices)
        ? [...upstreamInc.suppressedServices]
        : [];
      const supIdx = existingSuppressed.findIndex((s) => s.serviceId === service.id);
      if (supIdx >= 0) {
        existingSuppressed[supIdx] = {
          ...existingSuppressed[supIdx],
          lastFailedAt: now.toISOString(),
        };
      } else {
        existingSuppressed.push({
          serviceId: service.id,
          serviceName: service.name,
          firstSuppressedAt: now.toISOString(),
          lastFailedAt: now.toISOString(),
          escalatedAt: null,
        });
      }

      const nextSeverity =
        orgSettings.raiseSeverityForTopTierCustomers &&
        upstreamImpact.topTierAffected &&
        upstreamInc.severity !== 'SEV1'
          ? escalateSeverity(upstreamInc.severity)
          : upstreamInc.severity;

      const updatedUpstream = await this.db.incident.update({
        where: { id: upstreamInc.id },
        data: {
          severity: nextSeverity,
          impactedServices: upstreamImpact.impactedServices,
          impactCount: upstreamImpact.impactCount,
          impactScore: upstreamImpact.impactScore,
          affectedCustomers: upstreamImpact.affectedCustomers,
          affectedCustomerCount: upstreamImpact.affectedCustomerCount,
          suppressedAlertCount: (upstreamInc.suppressedAlertCount || 0) + 1,
          correlationDecisions: [...existingDecisions, newDecision],
          suppressedServices: existingSuppressed,
        },
      });

      await this.syncCustomerImpacts(updatedUpstream, upstreamImpact.affectedCustomers);

      await this.db.incidentEvent.create({
        data: {
          organizationId: service.organizationId,
          incidentId: upstreamInc.id,
          type: 'CORRELATION_SUPPRESSED',
          description: policyResult.decision,
          metadata: newDecision,
        },
      });

      logger.info(
        {
          suppressedServiceId: service.id,
          upstreamIncidentId: upstreamInc.id,
          decision: policyResult.decision,
        },
        `🔇 Suppressed alert for ${service.name}: ${policyResult.decision}`
      );

      return {
        incident: updatedUpstream,
        action: policyResult.action === 'GROUP' ? 'grouped' : 'suppressed',
        decision: policyResult.decision,
      };
    }

    if (policyResult.action === 'ESCALATE_DOWNSTREAM') {
      const upstreamInc = policyResult.upstreamIncident;
      const existingSuppressed = Array.isArray(upstreamInc.suppressedServices)
        ? upstreamInc.suppressedServices.map((s) =>
            s.serviceId === service.id ? { ...s, escalatedAt: now.toISOString() } : s
          )
        : [];
      const existingDecisions = Array.isArray(upstreamInc.correlationDecisions)
        ? upstreamInc.correlationDecisions
        : [];
      const escDecision = {
        serviceId: service.id,
        serviceName: service.name,
        upstreamServiceId: policyResult.upstreamService.id,
        upstreamServiceName: policyResult.upstreamService.name,
        upstreamIncidentId: upstreamInc.id,
        decision: policyResult.decision,
        safetyValve: policyResult.safetyValve,
        timestamp: now.toISOString(),
      };

      await this.db.incident.update({
        where: { id: upstreamInc.id },
        data: {
          suppressedServices: existingSuppressed,
          correlationDecisions: [...existingDecisions, escDecision],
        },
      });

      await this.db.incidentEvent.create({
        data: {
          organizationId: service.organizationId,
          incidentId: upstreamInc.id,
          type: 'CORRELATION_ESCALATED',
          description: policyResult.decision,
          metadata: escDecision,
        },
      });
    }

    const initialDecisions = policyResult.decision
      ? [
          {
            serviceId: service.id,
            serviceName: service.name,
            upstreamServiceId: policyResult.upstreamService?.id || null,
            upstreamServiceName: policyResult.upstreamService?.name || null,
            upstreamIncidentId: policyResult.upstreamIncident?.id || null,
            decision: policyResult.decision,
            mode: policyResult.mode || null,
            safetyValve: policyResult.safetyValve || null,
            timestamp: now.toISOString(),
          },
        ]
      : [];

    const failureReason = checkResult.errorMessage || 'Check assertions failed';
    const title = `Service Outage: ${service.name} (${service.environment})`;
    const summary = `Service has failed ${service.failureThreshold} consecutive checks in region(s): ${failingRegions.join(', ') || checkResult.region}. Error: ${failureReason}`;

    const detectedAt = reducerIncident?.detectedAt
      ? new Date(reducerIncident.detectedAt)
      : checkResult.checkedAt
        ? new Date(checkResult.checkedAt)
        : now;
    const startedAt = reducerIncident?.startedAt
      ? new Date(reducerIncident.startedAt)
      : new Date(
          detectedAt.getTime() - (service.interval || 60) * 1000 * (service.failureThreshold || 3)
        );

    const createIncidentTx = async (tx) => {
      // Serialize concurrent incident creation per serviceId to prevent duplicate open incidents under burst load
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${service.id}))`;
      }
      const existingOpen = await tx.incident.findFirst({
        where: {
          organizationId: service.organizationId,
          serviceId: service.id,
          status: { not: 'RESOLVED' },
        },
        orderBy: { startedAt: 'desc' },
      });
      if (existingOpen) {
        return { incident: existingOpen, deduplicated: true };
      }

      const created = await tx.incident.create({
        data: {
          organizationId: service.organizationId,
          serviceId: service.id,
          status: 'DETECTED',
          severity,
          title,
          summary,
          impactedServices,
          impactCount,
          impactScore,
          affectedCustomers,
          affectedCustomerCount,
          suppressedAlertCount: 0,
          correlationDecisions: initialDecisions.length > 0 ? initialDecisions : null,
          probableOriginId,
          probableOriginReason,
          detectedAt,
          startedAt,
          metadata: {
            triggeringCheckResultId: checkResult.id,
            failingRegions,
            assertionResults: checkResult.assertionResults,
            impactCount,
            impactScore,
            affectedCustomerCount,
            probableOriginId,
            escalatedFromIncidentId:
              policyResult.action === 'ESCALATE_DOWNSTREAM'
                ? policyResult.upstreamIncident?.id
                : undefined,
          },
        },
      });
      await recordDomainEvent(tx, {
        organizationId: service.organizationId,
        eventType: 'incident.created',
        aggregateType: 'incident',
        aggregateId: created.id,
        payload: {
          incident: {
            id: created.id,
            title: created.title,
            severity: created.severity,
            status: created.status,
          },
          service: {
            id: service.id,
            name: service.name,
            criticality: service.criticality,
          },
        },
      });
      return { incident: created, deduplicated: false };
    };

    const txOutcome =
      typeof this.db.$transaction === 'function'
        ? await this.db.$transaction(createIncidentTx)
        : await createIncidentTx(this.db);

    const newIncident = txOutcome.incident;
    if (txOutcome.deduplicated) {
      return {
        incident: newIncident,
        action: 'deduplicated',
      };
    }

    // Record initial detection event
    await this.db.incidentEvent.create({
      data: {
        organizationId: service.organizationId,
        incidentId: newIncident.id,
        type: 'STATUS_CHANGE',
        fromStatus: null,
        toStatus: 'DETECTED',
        description: `Incident automatically opened: ${summary}`,
        metadata: { severity },
      },
    });

    await correlateIncidentWithDeployments({
      db: this.db,
      incident: newIncident,
    }).catch(() => []);

    await this.syncCustomerImpacts(newIncident, affectedCustomers);
    await this.createDraftStatusPageUpdates(newIncident, service, impactedServices);

    logger.warn(
      {
        incidentId: newIncident.id,
        serviceId: service.id,
        severity,
      },
      `🚨 Incident ${newIncident.id} opened for ${service.name}`
    );

    // Trigger alert notifications and escalation policy if engine provided
    if (this.escalationEngine) {
      try {
        await this.escalationEngine.triggerIncidentAlerts(newIncident, service);
      } catch (err) {
        logger.error({ err, incidentId: newIncident.id }, 'Failed to trigger incident alerts');
      }
    }

    return { incident: newIncident, action: 'opened' };
  }

  /**
   * Handles recovery detection with hysteresis auto-resolution and MTTD/MTTR calculation.
   */
  async handleRecoveryDetected(
    service,
    checkResult,
    { existingIncident: passedExisting = undefined, resolvedAt: passedResolvedAt = null } = {}
  ) {
    const existingIncident =
      passedExisting !== undefined
        ? passedExisting
        : await this.db.incident.findFirst({
            where: {
              serviceId: service.id,
              status: {
                notIn: ['RESOLVED'],
              },
            },
          });

    if (!existingIncident) {
      return { resolved: false, incident: null };
    }

    const resolvedAt =
      passedResolvedAt || (checkResult?.checkedAt ? new Date(checkResult.checkedAt) : this.clock());
    const detectedAt = new Date(existingIncident.detectedAt);
    const startedAt = new Date(existingIncident.startedAt || existingIncident.detectedAt);

    const mttdSeconds = Math.max(
      0,
      Math.round((detectedAt.getTime() - startedAt.getTime()) / 1000)
    );
    const mttrSeconds = Math.max(
      0,
      Math.round((resolvedAt.getTime() - detectedAt.getTime()) / 1000)
    );

    const resolveIncidentTx = async (tx) => {
      const updated = await tx.incident.update({
        where: { id: existingIncident.id },
        data: {
          status: 'RESOLVED',
          resolvedAt,
          mttdSeconds,
          mttrSeconds,
        },
      });
      await recordDomainEvent(tx, {
        organizationId: service.organizationId,
        eventType: 'incident.resolved',
        aggregateType: 'incident',
        aggregateId: updated.id,
        payload: {
          incident: {
            id: updated.id,
            severity: updated.severity,
            durationMs: mttrSeconds * 1000,
          },
          service: { id: service.id, name: service.name },
        },
      });
      return updated;
    };

    const updatedIncident =
      typeof this.db.$transaction === 'function'
        ? await this.db.$transaction(resolveIncidentTx)
        : await resolveIncidentTx(this.db);

    // Record resolution event
    await this.db.incidentEvent.create({
      data: {
        organizationId: service.organizationId,
        incidentId: existingIncident.id,
        type: 'AUTO_RESOLVED',
        fromStatus: existingIncident.status,
        toStatus: 'RESOLVED',
        description: `Service recovered. Auto-resolved after ${service.successThreshold} consecutive successful checks. MTTR: ${mttrSeconds}s`,
        metadata: { mttdSeconds, mttrSeconds },
      },
    });

    logger.info(
      {
        incidentId: updatedIncident.id,
        serviceId: service.id,
        mttrSeconds,
      },
      `✅ Incident ${updatedIncident.id} auto-resolved`
    );

    // Trigger recovery notifications
    if (this.escalationEngine) {
      try {
        await this.escalationEngine.triggerRecoveryAlerts(updatedIncident, service);
      } catch (err) {
        logger.error({ err, incidentId: updatedIncident.id }, 'Failed to trigger recovery alerts');
      }
    }

    // Finalize IncidentCustomerImpact durations
    if (this.db.incidentCustomerImpact) {
      try {
        const impacts = await this.db.incidentCustomerImpact.findMany({
          where: { incidentId: updatedIncident.id },
        });
        for (const imp of impacts) {
          const startMs = new Date(imp.startedAt || startedAt).getTime();
          const durationMinutes = Math.max(0, Math.round((resolvedAt.getTime() - startMs) / 60000));
          await this.db.incidentCustomerImpact.update({
            where: { id: imp.id },
            data: { resolvedAt, durationMinutes },
          });
        }
      } catch (err) {
        logger.error(
          { err, incidentId: updatedIncident.id },
          'Failed to finalize customer impact durations'
        );
      }
    }

    return { resolved: true, incident: updatedIncident };
  }

  /**
   * Persists IncidentCustomerImpact records for per-incident and monthly reporting.
   */
  async syncCustomerImpacts(incident, affectedCustomers = []) {
    if (!this.db.incidentCustomerImpact || !incident || !Array.isArray(affectedCustomers)) return;
    try {
      for (const cust of affectedCustomers) {
        await this.db.incidentCustomerImpact.upsert({
          where: {
            incidentId_customerId: {
              incidentId: incident.id,
              customerId: cust.customerId,
            },
          },
          create: {
            organizationId: incident.organizationId,
            incidentId: incident.id,
            customerId: cust.customerId,
            customerName: cust.name,
            customerTier: cust.tier || 'STANDARD',
            impactScore: cust.score || 0,
            matchedServices: cust.matchedServices || [],
            startedAt: incident.startedAt || incident.detectedAt || new Date(),
          },
          update: {
            customerName: cust.name,
            customerTier: cust.tier || 'STANDARD',
            impactScore: cust.score || 0,
            matchedServices: cust.matchedServices || [],
          },
        });
      }
    } catch (err) {
      logger.error({ err, incidentId: incident.id }, 'Failed to sync customer impacts');
    }
  }

  /**
   * Pre-fills affected components in a DRAFT status page announcement (never auto-publishes).
   */
  async createDraftStatusPageUpdates(incident, service, impactedServices = []) {
    if (!this.db.statusPageComponent || !this.db.statusPageAnnouncement || !incident) return;
    try {
      const affectedServiceIds = new Set(
        [
          service?.id || incident.serviceId,
          ...(impactedServices || []).map((i) => i.serviceId),
        ].filter(Boolean)
      );
      if (affectedServiceIds.size === 0) return;

      const components = await this.db.statusPageComponent.findMany({
        where: { organizationId: incident.organizationId },
      });
      const byPage = new Map();
      for (const comp of components) {
        if (!comp.serviceId || !affectedServiceIds.has(comp.serviceId)) continue;
        if (!byPage.has(comp.statusPageId)) byPage.set(comp.statusPageId, []);
        byPage.get(comp.statusPageId).push(comp.id);
      }

      const spSeverity =
        incident.severity === 'SEV1'
          ? 'CRITICAL'
          : incident.severity === 'SEV2'
            ? 'MAJOR'
            : 'MINOR';

      for (const [statusPageId, affectedComponentIds] of byPage.entries()) {
        const existing = await this.db.statusPageAnnouncement.findFirst({
          where: {
            organizationId: incident.organizationId,
            statusPageId,
            incidentId: incident.id,
          },
        });
        if (existing) {
          if (existing.status === 'DRAFT') {
            await this.db.statusPageAnnouncement.update({
              where: { id: existing.id },
              data: { affectedComponentIds },
            });
          }
          continue;
        }
        const draft = await this.db.statusPageAnnouncement.create({
          data: {
            statusPageId,
            organizationId: incident.organizationId,
            incidentId: incident.id,
            type: 'INCIDENT',
            title: incident.title,
            status: 'DRAFT',
            severity: spSeverity,
            affectedComponentIds,
          },
        });
        if (this.db.statusPageAnnouncementUpdate) {
          await this.db.statusPageAnnouncementUpdate.create({
            data: {
              announcementId: draft.id,
              organizationId: incident.organizationId,
              status: 'DRAFT',
              message:
                incident.summary ||
                `Draft status update pre-filled for ${service?.name || 'service'} outage.`,
            },
          });
        }
      }
    } catch (err) {
      logger.error({ err, incidentId: incident.id }, 'Failed to pre-fill status page draft');
    }
  }
}
