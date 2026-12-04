import { logger } from '../logger.js';

/**
 * Maps service criticality and affected regional scope into standard SEV1 - SEV4.
 *
 * @param {'CRITICAL'|'HIGH'|'MEDIUM'|'LOW'} criticality
 * @param {object} [scope]
 * @param {number} [scope.regionsFailing] Number of failing regions
 * @param {number} [scope.totalRegions] Total configured regions
 * @returns {'SEV1'|'SEV2'|'SEV3'|'SEV4'}
 */
export function calculateIncidentSeverity(criticality, scope = {}) {
  const { regionsFailing = 1, totalRegions = 1 } = scope;
  const isGlobalMultiRegionOutage = totalRegions > 1 && regionsFailing >= 2;

  switch (criticality) {
    case 'CRITICAL':
      return isGlobalMultiRegionOutage ? 'SEV1' : 'SEV2';
    case 'HIGH':
      return isGlobalMultiRegionOutage ? 'SEV2' : 'SEV3';
    case 'MEDIUM':
      return 'SEV3';
    case 'LOW':
    default:
      return 'SEV4';
  }
}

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
  constructor({ db, escalationEngine = null, alertQueue = null }) {
    this.db = db;
    this.escalationEngine = escalationEngine;
    this.alertQueue = alertQueue;
  }

  /**
   * Evaluates multi-region quorum for a service check.
   * If service has quorumCount > 1, verifies whether failing regions meet or exceed quorum.
   *
   * @param {object} service
   * @param {boolean} isCurrentSuccess
   * @param {string} currentRegion
   * @returns {Promise<{ quorumMet: boolean, failingRegions: string[] }>}
   */
  async evaluateMultiRegionQuorum(service, isCurrentSuccess, currentRegion) {
    const quorumCount = service.quorumCount || 1;
    const configuredRegions = service.regions || ['us-east-1'];

    // If only 1 region or quorumCount <= 1, single check result dictates outcome
    if (configuredRegions.length <= 1 || quorumCount <= 1) {
      return {
        quorumMet: !isCurrentSuccess,
        failingRegions: !isCurrentSuccess ? [currentRegion] : [],
      };
    }

    // Query recent check results across regions within last check interval window
    const recentWindowMs = Math.max((service.interval || 60) * 2000, 120000);
    const windowStart = new Date(Date.now() - recentWindowMs);

    const recentResults = await this.db.checkResult.findMany({
      where: {
        serviceId: service.id,
        checkedAt: { gte: windowStart },
      },
      orderBy: { checkedAt: 'desc' },
      take: 20,
    });

    const failingRegionSet = new Set();
    if (!isCurrentSuccess) {
      failingRegionSet.add(currentRegion);
    }

    // Keep track of latest result per region
    const latestPerRegion = new Map();
    latestPerRegion.set(currentRegion, isCurrentSuccess);

    for (const res of recentResults) {
      if (!latestPerRegion.has(res.region)) {
        latestPerRegion.set(res.region, res.isSuccess);
        if (!res.isSuccess) {
          failingRegionSet.add(res.region);
        }
      }
    }

    const quorumMet = failingRegionSet.size >= quorumCount;
    return {
      quorumMet,
      failingRegions: Array.from(failingRegionSet),
    };
  }

  /**
   * Updates service health metrics and drives incident lifecycle after a check result.
   *
   * @param {object} service
   * @param {object} checkResult
   * @returns {Promise<{ serviceStatus: string, incident: object|null, action: string }>}
   */
  async processCheckResult(service, checkResult) {
    if (service.status === 'PAUSED') {
      return { serviceStatus: 'PAUSED', incident: null, action: 'none' };
    }

    const isSuccess = Boolean(checkResult.isSuccess);
    const region = checkResult.region || 'us-east-1';

    // 1. Multi-region quorum evaluation
    const { quorumMet, failingRegions } = await this.evaluateMultiRegionQuorum(
      service,
      isSuccess,
      region
    );

    let consecutiveFailures = service.consecutiveFailures || 0;
    let consecutiveSuccesses = service.consecutiveSuccesses || 0;

    let newStatus = service.status || 'OPERATIONAL';
    let incident = null;
    let action = 'none';

    const failureThreshold = service.failureThreshold || 3;
    const successThreshold = service.successThreshold || 2;

    if (!isSuccess) {
      consecutiveFailures += 1;
      consecutiveSuccesses = 0;

      // Determine degraded vs down based on failure threshold and quorum
      if (consecutiveFailures >= failureThreshold && quorumMet) {
        newStatus = 'DOWN';
      } else {
        newStatus = 'DEGRADED';
      }

      // Check if failure threshold reached -> Open or Deduplicate Incident
      if (consecutiveFailures >= failureThreshold && quorumMet) {
        const incidentResult = await this.handleOutageDetected(service, checkResult, {
          failingRegions,
        });
        incident = incidentResult.incident;
        action = incidentResult.action;
      }
    } else {
      consecutiveSuccesses += 1;
      consecutiveFailures = 0;

      // Hysteresis: Only return to OPERATIONAL after M consecutive successes
      if (consecutiveSuccesses >= successThreshold) {
        newStatus = 'OPERATIONAL';

        // Check if an ongoing incident needs auto-resolution
        const resolutionResult = await this.handleRecoveryDetected(service, checkResult);
        if (resolutionResult.resolved) {
          incident = resolutionResult.incident;
          action = 'resolved';
        }
      } else if (newStatus === 'DOWN') {
        // Recovering, but hasn't reached M consecutive successes yet
        newStatus = 'DEGRADED';
      }
    }

    // Update service health state in DB
    await this.db.service.update({
      where: { id: service.id },
      data: {
        status: newStatus,
        consecutiveFailures,
        consecutiveSuccesses,
        lastCheckedAt: new Date(),
      },
    });

    return {
      serviceStatus: newStatus,
      incident,
      action,
    };
  }

  /**
   * Handles outage detection with incident deduplication and grouping.
   */
  async handleOutageDetected(service, checkResult, { failingRegions = [] } = {}) {
    // Deduplication check: Is there already an active (unresolved) incident for this service?
    const existingIncident = await this.db.incident.findFirst({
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

    // No active incident exists: Open new incident
    const severity = calculateIncidentSeverity(service.criticality, {
      regionsFailing: failingRegions.length,
      totalRegions: (service.regions || []).length,
    });

    const failureReason = checkResult.errorMessage || 'Check assertions failed';
    const title = `Service Outage: ${service.name} (${service.environment})`;
    const summary = `Service has failed ${service.failureThreshold} consecutive checks in region(s): ${failingRegions.join(', ') || checkResult.region}. Error: ${failureReason}`;

    const newIncident = await this.db.incident.create({
      data: {
        organizationId: service.organizationId,
        serviceId: service.id,
        status: 'DETECTED',
        severity,
        title,
        summary,
        detectedAt: new Date(),
        startedAt: new Date(Date.now() - (service.interval || 60) * 1000 * (service.failureThreshold || 3)),
        metadata: {
          triggeringCheckResultId: checkResult.id,
          failingRegions,
          assertionResults: checkResult.assertionResults,
        },
      },
    });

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
  async handleRecoveryDetected(service, _checkResult) {
    const existingIncident = await this.db.incident.findFirst({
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

    const resolvedAt = new Date();
    const detectedAt = new Date(existingIncident.detectedAt);
    const startedAt = new Date(existingIncident.startedAt || existingIncident.detectedAt);

    const mttdSeconds = Math.max(0, Math.round((detectedAt.getTime() - startedAt.getTime()) / 1000));
    const mttrSeconds = Math.max(0, Math.round((resolvedAt.getTime() - detectedAt.getTime()) / 1000));

    const updatedIncident = await this.db.incident.update({
      where: { id: existingIncident.id },
      data: {
        status: 'RESOLVED',
        resolvedAt,
        mttdSeconds,
        mttrSeconds,
      },
    });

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

    return { resolved: true, incident: updatedIncident };
  }
}
