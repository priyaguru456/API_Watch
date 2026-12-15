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
  constructor({ db, alertQueue = null, pushSender = null, vapidConfig = null }) {
    this.db = db;
    this.alertQueue = alertQueue;
    this.pushSender = pushSender;
    this.vapidConfig = vapidConfig;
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
      const hasPush = await this.hasActivePushSubscription(incident.organizationId, targetId);
      if (hasPush) {
        await this.enqueueNotification({
          organizationId: incident.organizationId,
          incidentId: incident.id,
          targetUserId: targetId,
          channelType: 'PUSH',
          eventType: 'incident.escalated',
          dedupeKey: `${dedupeKey}:push`,
        });
      } else {
        await this.enqueueNotification({
          organizationId: incident.organizationId,
          incidentId: incident.id,
          targetUserId: targetId,
          eventType: 'incident.escalated',
          dedupeKey,
        });
      }
    } else if (targetType === 'SCHEDULE') {
      // Lookup on-call user from schedule
      const schedule = await this.db.onCallSchedule.findUnique({
        where: { id: targetId },
        include: { overrides: true },
      });

      if (schedule) {
        const onCall = resolveOnCallUser(schedule, schedule.overrides || [], new Date());
        if (onCall.userId) {
          const hasPush = await this.hasActivePushSubscription(
            incident.organizationId,
            onCall.userId
          );
          await this.enqueueNotification({
            organizationId: incident.organizationId,
            incidentId: incident.id,
            targetUserId: onCall.userId,
            ...(hasPush ? { channelType: 'PUSH' } : {}),
            eventType: 'incident.escalated',
            dedupeKey: `${dedupeKey}:${onCall.userId}${hasPush ? ':push' : ''}`,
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

    // Safety Valve 2: Escalate if upstream incident is ACKNOWLEDGED but suppressed downstream services keep failing
    const ackedIncidents = await this.db.incident.findMany({
      where: {
        status: 'ACKNOWLEDGED',
      },
      include: {
        escalationPolicy: {
          include: { steps: true },
        },
      },
    });

    const orgCache = new Map();
    for (const incident of ackedIncidents) {
      const suppressed = Array.isArray(incident.suppressedServices)
        ? incident.suppressedServices
        : [];
      if (suppressed.length === 0) continue;

      let org = orgCache.get(incident.organizationId);
      if (!org && this.db.organization?.findUnique) {
        org = await this.db.organization.findUnique({ where: { id: incident.organizationId } });
        orgCache.set(incident.organizationId, org);
      }
      const escMinutes = Number(org?.downstreamEscalationMinutes ?? 15);
      const ackMs = incident.acknowledgedAt ? new Date(incident.acknowledgedAt).getTime() : 0;

      let updatedSuppressed = null;
      for (let i = 0; i < suppressed.length; i++) {
        const entry = suppressed[i];
        if (entry.escalatedAt) continue;

        // Check if downstream service is still failing (not OPERATIONAL)
        const svc = this.db.service?.findUnique
          ? await this.db.service.findUnique({ where: { id: entry.serviceId } })
          : null;
        if (svc && svc.status === 'OPERATIONAL') continue;

        const firstSupMs = new Date(entry.firstSuppressedAt).getTime();
        const refMs = Math.max(ackMs, firstSupMs);
        const elapsedMinutes = (nowMs - refMs) / 60000;
        if (elapsedMinutes >= escMinutes) {
          if (!updatedSuppressed) updatedSuppressed = [...suppressed];
          updatedSuppressed[i] = { ...entry, escalatedAt: atTime.toISOString() };

          const reason = `escalated because ${entry.serviceName || entry.serviceId} kept failing for ${Math.round(elapsedMinutes)}m after upstream incident was acknowledged`;
          await this.db.incidentEvent.create({
            data: {
              organizationId: incident.organizationId,
              incidentId: incident.id,
              type: 'CORRELATION_ESCALATED',
              description: reason,
              metadata: {
                serviceId: entry.serviceId,
                serviceName: entry.serviceName,
                safetyValve: 'UPSTREAM_ACK_TIMEOUT',
              },
            },
          });

          const steps = (incident.escalationPolicy?.steps || []).sort(
            (a, b) => a.stepOrder - b.stepOrder
          );
          if (steps.length > 0) {
            await this.executeEscalationStep(incident, steps[0]);
          } else {
            await this.enqueueNotification({
              organizationId: incident.organizationId,
              incidentId: incident.id,
              eventType: 'incident.escalated',
              dedupeKey: `incident:${incident.id}:downstream-esc:${entry.serviceId}`,
              customMessage: reason,
            });
          }
          escalatedCount++;
        }
      }

      if (updatedSuppressed) {
        await this.db.incident.update({
          where: { id: incident.id },
          data: { suppressedServices: updatedSuppressed },
        });
      }
    }

    return {
      incidentsChecked: unacknowledgedIncidents.length + ackedIncidents.length,
      escalatedCount,
    };
  }

  /**
   * Checks whether a user has at least one active Web Push subscription in this org.
   */
  async hasActivePushSubscription(organizationId, userId) {
    if (!this.db?.pushSubscription?.findMany) return false;
    const subs = await this.db.pushSubscription.findMany({
      where: { organizationId, userId, isActive: true },
    });
    return subs.length > 0;
  }

  /**
   * Enqueues job to BullMQ queue or processes immediately if queue is not attached.
   */
  async enqueueNotification(payload) {
    if (this.alertQueue) {
      await this.alertQueue.add('send-notification', payload, {
        jobId: payload.dedupeKey ? payload.dedupeKey.replace(/:/g, '_') : undefined,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
      });
    } else {
      // Process directly with alert processor when queue is not injected (e.g. unit tests)
      const { processAlertNotification } = await import('./alert-processor.js');
      await processAlertNotification(
        { data: payload },
        { db: this.db, pushSender: this.pushSender, vapidConfig: this.vapidConfig }
      );
    }
  }
}
