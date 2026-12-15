import { createVaultService } from '@apiwatch/vault';
import { logger } from '../logger.js';
import { deliverChannelNotification, buildAckUrl } from './delivery.js';

export const ALERT_NOTIFICATIONS_QUEUE = 'alert-notifications';

/**
 * Checks if a service and organization are currently within an active maintenance window.
 *
 * @param {object} params
 * @param {any} params.db Database client
 * @param {string} params.organizationId
 * @param {string} [params.serviceId]
 * @param {Date} [params.atTime=new Date()]
 * @returns {Promise<{ isSuppressed: boolean, maintenanceWindow?: object }>}
 */
export async function checkMaintenanceWindowSuppression({
  db,
  organizationId,
  serviceId = null,
  atTime = new Date(),
}) {
  const windows = await db.maintenanceWindow.findMany({
    where: {
      organizationId,
      suppressAlerts: true,
      startTime: { lte: atTime },
      endTime: { gte: atTime },
    },
  });

  const nowMs = atTime.getTime();

  for (const mw of windows) {
    const startMs = new Date(mw.startTime).getTime();
    const endMs = new Date(mw.endTime).getTime();

    if (nowMs >= startMs && nowMs <= endMs) {
      // Check service scope
      const serviceIds = Array.isArray(mw.serviceIds) ? mw.serviceIds : [];
      if (serviceIds.length === 0 || (serviceId && serviceIds.includes(serviceId))) {
        return { isSuppressed: true, maintenanceWindow: mw };
      }
    }
  }

  return { isSuppressed: false };
}

/**
 * Checks whether the current timestamp falls within configured quiet hours.
 *
 * @param {object} quietHours { enabled, timezone, start: "HH:mm", end: "HH:mm", days: [0..6], bypassSeverities: [] }
 * @param {string} severity Incident severity ('SEV1', 'SEV2', ...)
 * @param {Date} [atTime=new Date()]
 * @returns {boolean} True if alerts should be suppressed due to quiet hours
 */
export function checkQuietHoursSuppression(quietHours, severity, atTime = new Date()) {
  if (!quietHours || !quietHours.enabled) return false;

  const bypass = Array.isArray(quietHours.bypassSeverities)
    ? quietHours.bypassSeverities
    : ['SEV1'];
  if (bypass.includes(severity)) {
    return false; // Critical severity bypasses quiet hours
  }

  // Check day of week (0 = Sunday, 6 = Saturday)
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
    // Same-day window (e.g. 01:00 to 06:00)
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  } else {
    // Overnight window (e.g. 22:00 to 08:00)
    return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
  }
}

/**
 * BullMQ Job Processor for Alert Notifications.
 *
 * @param {object} job BullMQ Job instance
 * @param {object} context
 * @param {any} context.db
 * @param {any} [context.vault]
 */
export async function processAlertNotification(
  job,
  { db, vault = createVaultService({ db }), pushSender = null, vapidConfig = null } = {}
) {
  const {
    organizationId,
    incidentId,
    serviceId: jobServiceId,
    channelId,
    channelType: requestedChannelType = null,
    eventType = 'incident.detected',
    dedupeKey,
    customMessage,
    targetUserId,
    quietHours = null,
  } = job.data;

  if (!organizationId) {
    throw new Error('organizationId is required in alert notification payload');
  }

  // 1. Check database deduplication
  if (dedupeKey) {
    const existingDelivery = await db.notificationDelivery.findFirst({
      where: {
        organizationId,
        dedupeKey,
        status: 'DELIVERED',
      },
    });

    if (existingDelivery) {
      logger.info({ dedupeKey, incidentId }, 'Alert notification already delivered; deduplicating');
      return { status: 'deduplicated', deliveryId: existingDelivery.id };
    }
  }

  // 2. Fetch Incident and Service context
  let incident = null;
  let service = null;

  if (incidentId) {
    incident = await db.incident.findUnique({
      where: { id: incidentId },
      include: { service: true },
    });
    if (incident?.service) {
      service = incident.service;
    }
  }

  // 3. Maintenance Window Suppression Check
  const mwCheck = await checkMaintenanceWindowSuppression({
    db,
    organizationId,
    serviceId: service?.id || incident?.serviceId || jobServiceId || null,
    atTime: new Date(),
  });

  if (mwCheck.isSuppressed) {
    logger.info(
      {
        incidentId,
        serviceId: service?.id,
        windowId: mwCheck.maintenanceWindow?.id,
      },
      'Alert notification suppressed due to active Maintenance Window'
    );

    const delivery = await db.notificationDelivery.create({
      data: {
        organizationId,
        incidentId: incidentId || '00000000-0000-0000-0000-000000000000',
        channelId: channelId || null,
        channelType: 'WEBHOOK',
        recipient: 'suppressed',
        status: 'SUPPRESSED',
        reason: 'MAINTENANCE_WINDOW',
        dedupeKey: dedupeKey || `suppressed:${Date.now()}`,
        sentAt: new Date(),
      },
    });

    return { status: 'suppressed', reason: 'MAINTENANCE_WINDOW', deliveryId: delivery.id };
  }

  // 4. Quiet Hours Suppression Check
  if (quietHours && incident) {
    const isQuiet = checkQuietHoursSuppression(quietHours, incident.severity, new Date());
    if (isQuiet) {
      logger.info(
        { incidentId, severity: incident.severity },
        'Alert notification suppressed due to active Quiet Hours'
      );

      const delivery = await db.notificationDelivery.create({
        data: {
          organizationId,
          incidentId,
          channelId: channelId || null,
          channelType: 'WEBHOOK',
          recipient: 'quiet_hours',
          status: 'SUPPRESSED',
          reason: 'QUIET_HOURS',
          dedupeKey: dedupeKey || `quiet:${Date.now()}`,
          sentAt: new Date(),
        },
      });

      return { status: 'suppressed', reason: 'QUIET_HOURS', deliveryId: delivery.id };
    }
  }

  // 5. Resolve Channel
  let channel = null;
  let secret = null;

  if (channelId) {
    channel = await db.alertChannel.findUnique({
      where: { id: channelId },
    });

    if (channel && channel.encryptedSecret) {
      try {
        secret = await vault.decrypt(organizationId, channel.encryptedSecret);
      } catch (err) {
        logger.error({ err, channelId }, 'Failed to decrypt channel secret');
      }
    }
  } else if (targetUserId) {
    // Alerting directly to a user (e.g. from escalation step or on-call)
    const targetUser = await db.user.findUnique({ where: { id: targetUserId } });
    if (requestedChannelType === 'PUSH') {
      channel = {
        id: null,
        organizationId,
        type: 'PUSH',
        name: `Push: ${targetUser?.email || targetUserId}`,
        config: { userId: targetUserId },
      };
    } else {
      channel = {
        id: null,
        type: 'EMAIL',
        name: `User: ${targetUser?.email || targetUserId}`,
        config: { email: targetUser?.email || 'oncall@example.com' },
      };
    }
  }

  if (!channel) {
    logger.warn({ channelId, targetUserId }, 'No valid alert channel found for notification');
    return { status: 'skipped', reason: 'channel_not_found' };
  }

  const ackUrl = incident?.ackToken ? buildAckUrl(incident.ackToken) : null;

  // 6. Deliver to Channel
  const outcome = await deliverChannelNotification({
    channel,
    secret,
    eventType,
    incident,
    service,
    customMessage,
    ackUrl,
    db,
    targetUserId,
    pushSender,
    vapidConfig,
  });

  // 7. Track NotificationDelivery
  const deliveryStatus = outcome.suppressed
    ? 'SUPPRESSED'
    : outcome.success
      ? 'DELIVERED'
      : 'FAILED';
  const deliveryRecord = await db.notificationDelivery.create({
    data: {
      organizationId,
      incidentId: incidentId || '00000000-0000-0000-0000-000000000000',
      channelId: channel.id || null,
      channelType: channel.type,
      recipient: outcome.recipient || 'unknown',
      status: deliveryStatus,
      reason: outcome.reason || null,
      dedupeKey: dedupeKey || `${incidentId}:${channel.type}:${Date.now()}`,
      attemptCount: outcome.attempts || (job.attemptsMade || 0) + 1,
      errorDetails: outcome.error || null,
      deliveredAt: outcome.success && !outcome.suppressed ? new Date() : null,
      sentAt: new Date(),
    },
  });

  if (!outcome.success) {
    throw new Error(`Channel delivery failed: ${outcome.error}`);
  }

  return {
    status: 'delivered',
    deliveryId: deliveryRecord.id,
    recipient: outcome.recipient,
  };
}
