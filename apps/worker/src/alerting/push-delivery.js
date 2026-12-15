import { createRequire } from 'node:module';
import { env, buildSafePushPayload, generatePushActionToken } from '@apiwatch/shared';
import { logger } from '../logger.js';

const require = createRequire(import.meta.url);
const webPush = require('web-push');

let ephemeralWorkerVapid = null;

/**
 * Resolves VAPID configuration from env (or ephemeral dev/test keys outside production).
 * Private keys are never committed.
 */
export function getWorkerVapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || env.VAPID_PUBLIC_KEY || null;
  const privateKey = process.env.VAPID_PRIVATE_KEY || env.VAPID_PRIVATE_KEY || null;
  const subject = process.env.VAPID_SUBJECT || env.VAPID_SUBJECT || 'mailto:oncall@apiwatch.local';

  if (publicKey && privateKey) {
    return { publicKey, privateKey, subject };
  }

  if ((process.env.NODE_ENV || env.NODE_ENV) === 'production') {
    return null;
  }

  if (!ephemeralWorkerVapid) {
    const keys = webPush.generateVAPIDKeys();
    ephemeralWorkerVapid = {
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
      subject,
    };
  }

  return ephemeralWorkerVapid;
}

/**
 * Evaluates push quiet hours while respecting the SEV1 override.
 *
 * @param {object | null | undefined} quietHours
 * @param {string} severity
 * @param {Date} [atTime=new Date()]
 * @returns {boolean}
 */
export function isPushSuppressedByQuietHours(quietHours, severity, atTime = new Date()) {
  if (!quietHours || !quietHours.enabled) return false;

  // SEV1 always overrides quiet hours unless explicitly disabled
  if (severity === 'SEV1' && quietHours.bypassSev1 !== false) {
    return false;
  }

  const day = atTime.getUTCDay();
  const days = Array.isArray(quietHours.days) ? quietHours.days : [0, 1, 2, 3, 4, 5, 6];
  if (!days.includes(day)) return false;

  const [startH, startM] = String(quietHours.start || '22:00')
    .split(':')
    .map((v) => parseInt(v, 10));
  const [endH, endM] = String(quietHours.end || '08:00')
    .split(':')
    .map((v) => parseInt(v, 10));

  const currentMinutes = atTime.getUTCHours() * 60 + atTime.getUTCMinutes();
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  if (startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  }
  return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
}

function isTransientPushError(err) {
  const code = err?.statusCode || err?.status;
  if (!code) return true; // network error
  return code === 429 || code >= 500;
}

/**
 * Delivers Web Push notifications for an incident to a user's active devices,
 * with retries for transient failures and automatic cleanup of expired (404/410) subscriptions.
 */
export async function deliverPushNotifications({
  db,
  organizationId,
  userId,
  incident,
  service = null,
  eventType = 'incident.detected',
  pushSender = null,
  vapidConfig = null,
  maxRetries = 2,
  atTime = new Date(),
}) {
  if (!db?.pushSubscription) {
    return {
      success: false,
      suppressed: false,
      sent: 0,
      failed: 0,
      expired: 0,
      attempts: 0,
      recipient: `user:${userId}`,
      error: 'PushSubscription model not available',
    };
  }

  // 1. Check per-user push preferences
  const pref = db.pushPreference
    ? await db.pushPreference.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
      })
    : null;

  if (pref && pref.enabled === false) {
    return {
      success: true,
      suppressed: true,
      reason: 'PUSH_DISABLED',
      sent: 0,
      failed: 0,
      expired: 0,
      attempts: 0,
      recipient: `user:${userId}`,
    };
  }

  if (
    incident &&
    pref &&
    Array.isArray(pref.severities) &&
    pref.severities.length > 0 &&
    !pref.severities.includes(incident.severity)
  ) {
    return {
      success: true,
      suppressed: true,
      reason: 'SEVERITY_FILTERED',
      sent: 0,
      failed: 0,
      expired: 0,
      attempts: 0,
      recipient: `user:${userId}`,
    };
  }

  if (
    incident &&
    pref?.quietHours &&
    isPushSuppressedByQuietHours(pref.quietHours, incident.severity, atTime)
  ) {
    return {
      success: true,
      suppressed: true,
      reason: 'QUIET_HOURS',
      sent: 0,
      failed: 0,
      expired: 0,
      attempts: 0,
      recipient: `user:${userId}`,
    };
  }

  // 2. Fetch active subscriptions
  const subscriptions = await db.pushSubscription.findMany({
    where: { organizationId, userId, isActive: true },
  });

  if (subscriptions.length === 0) {
    return {
      success: false,
      suppressed: false,
      reason: 'NO_ACTIVE_SUBSCRIPTIONS',
      sent: 0,
      failed: 0,
      expired: 0,
      attempts: 0,
      recipient: `user:${userId}`,
      error: 'No active push subscriptions for user',
    };
  }

  const resolvedVapid = vapidConfig || getWorkerVapidConfig();
  if (!resolvedVapid) {
    return {
      success: false,
      suppressed: false,
      sent: 0,
      failed: subscriptions.length,
      expired: 0,
      attempts: 0,
      recipient: `user:${userId}`,
      error: 'VAPID keys are not configured',
    };
  }

  // 3. Build secret-free payload with short-lived signed ack token
  const ackToken = generatePushActionToken({
    incidentId: incident.id,
    organizationId,
    userId,
    action: 'acknowledge',
  });

  const payload = buildSafePushPayload({
    incident,
    service,
    ackToken,
    apiBaseUrl: process.env.API_BASE_URL || env.API_BASE_URL || '',
    appBaseUrl: process.env.APP_URL || process.env.FRONTEND_URL || '',
  });
  payload.eventType = eventType;

  const payloadStr = JSON.stringify(payload);
  const sender = pushSender || ((sub, body, opts) => webPush.sendNotification(sub, body, opts));

  let sent = 0;
  let failed = 0;
  let expired = 0;
  let totalAttempts = 0;
  let lastError = null;
  const deliveredTargets = [];

  for (const sub of subscriptions) {
    const subObj = {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.p256dh, auth: sub.auth },
    };

    let delivered = false;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      totalAttempts++;
      try {
        await sender(subObj, payloadStr, {
          TTL: 300,
          urgency: incident?.severity === 'SEV1' ? 'high' : 'normal',
          vapidDetails: {
            subject: resolvedVapid.subject,
            publicKey: resolvedVapid.publicKey,
            privateKey: resolvedVapid.privateKey,
          },
        });

        await db.pushSubscription.update({
          where: { id: sub.id },
          data: { lastUsedAt: new Date(), failureCount: 0 },
        });

        sent++;
        delivered = true;
        deliveredTargets.push(sub.deviceLabel || sub.id);
        break;
      } catch (err) {
        const statusCode = err?.statusCode || err?.status || 500;
        lastError = err.message || String(err);

        if (statusCode === 404 || statusCode === 410) {
          // Expired or unsubscribed — deactivate immediately
          await db.pushSubscription.update({
            where: { id: sub.id },
            data: {
              isActive: false,
              revokedAt: new Date(),
              failureCount: (sub.failureCount || 0) + 1,
            },
          });
          expired++;
          logger.info(
            { subscriptionId: sub.id, userId, statusCode },
            'Cleaned up expired push subscription'
          );
          break;
        }

        if (!isTransientPushError(err) || attempt === maxRetries) {
          await db.pushSubscription.update({
            where: { id: sub.id },
            data: { failureCount: (sub.failureCount || 0) + 1 },
          });
          failed++;
          break;
        }
      }
    }

    if (delivered) continue;
  }

  return {
    success: sent > 0,
    suppressed: false,
    sent,
    failed,
    expired,
    attempts: totalAttempts,
    recipient: deliveredTargets.join(', ') || `user:${userId}`,
    payload,
    error: sent === 0 ? lastError || 'Push delivery failed' : null,
  };
}
