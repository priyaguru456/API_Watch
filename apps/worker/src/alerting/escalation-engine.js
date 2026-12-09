import { logger } from '../logger.js';
import { resolveOnCallUser } from './on-call.js';
import { ALERT_NOTIFICATIONS_QUEUE } from './alert-processor.js';

/**
 * Escalation & Alert Routing Engine
 * Coordinates alert rule matching, initial dispatch, recovery notifications,
 * and scheduled escalation across unacknowledged incidents.
 */
export class EscalationEngine {
  /**
   * @param {object} options
   * @param {any} options.db PrismaClient or MockPrisma
   * @param {any} [options.alertQueue] BullMQ queue instance for alert notifications
   */
  constructor({ db, alertQueue = null }) {
    this.db = db;
    this.alertQueue = alertQueue;
  }

  /**
   * Finds all matching AlertRules for a given incident and service.
   *
   * @param {object} incident
   * @param {object} [service]
   * @returns {Promise<Array<object>>}
   */
  async matchAlertRules(incident, service = null) {
    const rules = await this.db.alertRule.findMany({
      where: {
        organizationId: incident.organizationId,
        isEnabled: true,
      },
      include: {
        escalationPolicy: {
          include: { steps: true },
        },
      },
    });

    const matching = [];

    for (const rule of rules) {
      // 1. Service filter
      const serviceIds = Array.isArray(rule.serviceIds) ? rule.serviceIds : [];
      if (
        serviceIds.length > 0 &&
        (!incident.serviceId || !serviceIds.includes(incident.serviceId))
      ) {
        continue;
      }

      // 2. Environment filter
      const environments = Array.isArray(rule.environments) ? rule.environments : [];
      if (
        environments.length > 0 &&
        service?.environment &&
        !environments.includes(service.environment)
      ) {
        continue;
      }

      // 3. Severity filter
      const severities = Array.isArray(rule.severities) ? rule.severities : [];
      if (severities.length > 0 && !severities.includes(incident.severity)) {
        continue;
      }

      // 4. Team filter
      if (rule.team && service?.team && rule.team.toLowerCase() !== service.team.toLowerCase()) {
        continue;
      }

      matching.push(rule);
    }

    return matching;
  }

  /**
   * Triggers initial alerts and assigns escalation policy when an incident is opened.
   *
   * @param {object} incident
   * @param {object} [service]
   * @returns {Promise<{ rulesMatched: number, jobsEnqueued: number, escalationPolicyId?: string }>}
   */
  async triggerIncidentAlerts(incident, service = null) {
    const matchingRules = await this.matchAlertRules(incident, service);
    let jobsEnqueued = 0;
    let selectedPolicyId = incident.escalationPolicyId || null;

    for (const rule of matchingRules) {
      // Pick first matched escalation policy if not already set on incident
      if (!selectedPolicyId && rule.escalationPolicyId) {
        selectedPolicyId = rule.escalationPolicyId;
      }

      // Immediate channel notification
      const channelIds = Array.isArray(rule.channelIds) ? rule.channelIds : [];
      for (const channelId of channelIds) {
        const dedupeKey = `incident:${incident.id}:channel:${channelId}:opened`;
        await this.enqueueNotification({
          organizationId: incident.organizationId,
          incidentId: incident.id,
          channelId,
          eventType: 'incident.detected',
          dedupeKey,
          quietHours: rule.quietHours,
        });
        jobsEnqueued++;
      }
    }

    // Attach escalation policy to incident if matched
    if (selectedPolicyId && selectedPolicyId !== incident.escalationPolicyId) {
      await this.db.incident.update({
        where: { id: incident.id },
        data: {
          escalationPolicyId: selectedPolicyId,
          currentEscalationStep: 0,
          lastEscalatedAt: new Date(),
        },
      });

      // Execute Step 1 of the Escalation Policy immediately if stepOrder 1 has delay 0
      const policy = await this.db.escalationPolicy.findUnique({
        where: { id: selectedPolicyId },
        include: { steps: true },
      });

      const steps = (policy?.steps || []).sort((a, b) => a.stepOrder - b.stepOrder);
      if (steps.length > 0 && (steps[0].delayMinutes || 0) === 0) {
        await this.executeEscalationStep(incident, steps[0]);
      }
    }

    return {
      rulesMatched: matchingRules.length,
      jobsEnqueued,
      escalationPolicyId: selectedPolicyId,
    };
  }

  /**
   * Dispatches recovery notifications when an incident is resolved.
   *
   * @param {object} incident
   * @param {object} [service]
   * @returns {Promise<{ recoveryJobsEnqueued: number }>}
   */
  async triggerRecoveryAlerts(incident, service = null) {
    // Find all channels that were previously notified for this incident
    const previousDeliveries = await this.db.notificationDelivery.findMany({
      where: {
        incidentId: incident.id,
        status: 'DELIVERED',
      },
    });

    const notifiedChannelIds = new Set();
    for (const d of previousDeliveries) {
      if (d.channelId) {
        notifiedChannelIds.add(d.channelId);
      }
    }

    // Also check current matching rules to ensure all target channels receive recovery
    const matchingRules = await this.matchAlertRules(incident, service);
    for (const rule of matchingRules) {
      for (const chId of rule.channelIds || []) {
        notifiedChannelIds.add(chId);
      }
    }

    let recoveryJobsEnqueued = 0;

    for (const channelId of notifiedChannelIds) {
      const dedupeKey = `incident:${incident.id}:channel:${channelId}:resolved`;
      await this.enqueueNotification({
        organizationId: incident.organizationId,
        incidentId: incident.id,
        channelId,
        eventType: 'incident.resolved',
        dedupeKey,
      });
      recoveryJobsEnqueued++;
    }

    return { recoveryJobsEnqueued };
  }

  /**
   * Executes a single escalation step target (CHANNEL, USER, or SCHEDULE).
   */
  async executeEscalationStep(incident, step) {
    const targetType = step.targetType || 'CHANNEL';
    const targetId = step.targetId;
    const dedupeKey = `incident:${incident.id}:step:${step.stepOrder}:${targetId}`;

    logger.info(
      {
        incidentId: incident.id,
        stepOrder: step.stepOrder,
        targetType,
        targetId,
      },
      `Executing escalation step ${step.stepOrder}`
    );

    if (targetType === 'CHANNEL') {
      await this.enqueueNotification({
        organizationId: incident.organizationId,
        incidentId: incident.id,
        channelId: targetId,
        eventType: 'incident.escalated',
        dedupeKey,
      });
    } else if (targetType === 'USER') {
      await this.enqueueNotification({
        organizationId: incident.organizationId,
        incidentId: incident.id,
        targetUserId: targetId,
        eventType: 'incident.escalated',
        dedupeKey,
      });
    } else if (targetType === 'SCHEDULE') {
      // Lookup on-call user from schedule
      const schedule = await this.db.onCallSchedule.findUnique({
        where: { id: targetId },
        include: { overrides: true },
      });

      if (schedule) {
        const onCall = resolveOnCallUser(schedule, schedule.overrides || [], new Date());
        if (onCall.userId) {
          await this.enqueueNotification({
            organizationId: incident.organizationId,
            incidentId: incident.id,
            targetUserId: onCall.userId,
            eventType: 'incident.escalated',
            dedupeKey: `${dedupeKey}:${onCall.userId}`,
            customMessage: `Escalated to On-Call (${schedule.name}${onCall.isOverride ? ' Override' : ''}): User ${onCall.userId}`,
          });
        }
      }
    }

    // Update incident step tracking & timeline event
    await this.db.incident.update({
      where: { id: incident.id },
      data: {
        currentEscalationStep: step.stepOrder,
        lastEscalatedAt: new Date(),
      },
    });

    await this.db.incidentEvent.create({
      data: {
        organizationId: incident.organizationId,
        incidentId: incident.id,
        type: 'STATUS_CHANGE',
        description: `Incident escalated to step ${step.stepOrder} (${targetType} ${targetId})`,
        metadata: {
          stepOrder: step.stepOrder,
          targetType,
          targetId,
        },
      },
    });
  }

  /**
   * Scans unacknowledged incidents and triggers due escalation steps.
   *
   * @param {Date} [atTime=new Date()]
   * @returns {Promise<{ escalatedCount: number, incidentsChecked: number }>}
   */
  async processPendingEscalations(atTime = new Date()) {
    const nowMs = atTime.getTime();

    // Query unacknowledged, unresolved incidents with an escalation policy
    const unacknowledgedIncidents = await this.db.incident.findMany({
      where: {
        status: { in: ['DETECTED', 'OPEN', 'INVESTIGATING'] },
      },
      include: {
        escalationPolicy: {
          include: { steps: true },
        },
      },
    });

    let escalatedCount = 0;

    for (const incident of unacknowledgedIncidents) {
      if (!incident.escalationPolicy || !incident.escalationPolicy.steps) {
        continue;
      }

      const steps = incident.escalationPolicy.steps.sort((a, b) => a.stepOrder - b.stepOrder);
      if (steps.length === 0) continue;

      const currentStep = incident.currentEscalationStep || 0;
      const nextStep = steps.find((s) => s.stepOrder > currentStep);

      if (!nextStep) {
        // All steps reached
        continue;
      }

      const refDate = incident.lastEscalatedAt || incident.detectedAt || incident.startedAt;
      const elapsedMs = nowMs - new Date(refDate).getTime();
      const requiredDelayMs = (nextStep.delayMinutes || 0) * 60 * 1000;

      if (elapsedMs >= requiredDelayMs) {
        await this.executeEscalationStep(incident, nextStep);
        escalatedCount++;
      }
    }

    return {
      incidentsChecked: unacknowledgedIncidents.length,
      escalatedCount,
    };
  }

  /**
   * Enqueues job to BullMQ queue or processes immediately if queue is not attached.
   */
  async enqueueNotification(payload) {
    if (this.alertQueue) {
      await this.alertQueue.add('send-notification', payload, {
        jobId: payload.dedupeKey,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
      });
    } else {
      // Process directly with alert processor when queue is not injected (e.g. unit tests)
      const { processAlertNotification } = await import('./alert-processor.js');
      await processAlertNotification({ data: payload }, { db: this.db });
    }
  }
}
