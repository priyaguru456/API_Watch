import { createRequire } from 'node:module';
import { env } from '@apiwatch/shared';

const require = createRequire(import.meta.url);
const webPush = require('web-push');

let ephemeralDevVapid = null;

/**
 * Resolves VAPID keys from environment variables (or ephemeral dev/test keys when unset outside production).
 * Private keys are never committed or returned to clients.
 *
 * @returns {{ publicKey: string, privateKey: string, subject: string } | null}
 */
export function getVapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || env.VAPID_PUBLIC_KEY || null;
  const privateKey = process.env.VAPID_PRIVATE_KEY || env.VAPID_PRIVATE_KEY || null;
  const subject = process.env.VAPID_SUBJECT || env.VAPID_SUBJECT || 'mailto:oncall@apiwatch.local';

  if (publicKey && privateKey) {
    return { publicKey, privateKey, subject };
  }

  if ((process.env.NODE_ENV || env.NODE_ENV) === 'production') {
    return null;
  }

  if (!ephemeralDevVapid) {
    const keys = webPush.generateVAPIDKeys();
    ephemeralDevVapid = {
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
      subject,
    };
  }

  return ephemeralDevVapid;
}

/**
 * Checks whether a timestamp falls inside a user's quiet hours, respecting the SEV1 override.
 *
 * @param {object | null | undefined} quietHours
 * @param {string} severity
 * @param {Date} [atTime=new Date()]
 * @returns {boolean}
 */
export function isWithinPushQuietHours(quietHours, severity, atTime = new Date()) {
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

/**
 * Masks a push endpoint URL so raw endpoint tokens are not leaked in list responses.
 *
 * @param {string} endpoint
 * @returns {string}
 */
export function maskPushEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    const tail = u.pathname.length > 12 ? `...${u.pathname.slice(-8)}` : u.pathname;
    return `${u.origin}${tail}`;
  } catch {
    return 'https://push-endpoint/***';
  }
}

/**
 * Sends a Web Push notification to all active devices of a user in an organization,
 * respecting severity preferences, quiet hours (with SEV1 override), and cleaning up expired (404/410) subscriptions.
 */
export async function sendPushToUser({
  db,
  organizationId,
  userId,
  incident = null,
  payload,
  pushSender = null,
  vapidConfig = null,
  atTime = new Date(),
  isTest = false,
}) {
  const pref = await db.pushPreference.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
  });

  if (!isTest) {
    if (pref && pref.enabled === false) {
      return { sent: 0, failed: 0, expired: 0, suppressed: true, reason: 'DISABLED', results: [] };
    }

    if (
      incident &&
      pref &&
      Array.isArray(pref.severities) &&
      pref.severities.length > 0 &&
      !pref.severities.includes(incident.severity)
    ) {
      return {
        sent: 0,
        failed: 0,
        expired: 0,
        suppressed: true,
        reason: 'SEVERITY_FILTERED',
        results: [],
      };
    }

    if (
      incident &&
      pref?.quietHours &&
      isWithinPushQuietHours(pref.quietHours, incident.severity, atTime)
    ) {
      return {
        sent: 0,
        failed: 0,
        expired: 0,
        suppressed: true,
        reason: 'QUIET_HOURS',
        results: [],
      };
    }
  }

  const subscriptions = await db.pushSubscription.findMany({
    where: { organizationId, userId, isActive: true },
  });

  if (subscriptions.length === 0) {
    return {
      sent: 0,
      failed: 0,
      expired: 0,
      suppressed: false,
      reason: 'NO_SUBSCRIPTIONS',
      results: [],
    };
  }

  const resolvedVapid = vapidConfig || getVapidConfig();
  if (!resolvedVapid) {
    throw new Error('VAPID keys are not configured');
  }

  const sender =
    pushSender || ((sub, bodyStr, opts) => webPush.sendNotification(sub, bodyStr, opts));

  const bodyStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  let expired = 0;
  const results = [];

  for (const sub of subscriptions) {
    const subscriptionObj = {
      endpoint: sub.endpoint,
      keys: {
        p256dh: sub.p256dh,
        auth: sub.auth,
      },
    };

    try {
      const res = await sender(subscriptionObj, bodyStr, {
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
      results.push({
        subscriptionId: sub.id,
        deviceLabel: sub.deviceLabel || maskPushEndpoint(sub.endpoint),
        status: 'DELIVERED',
        statusCode: res?.statusCode || 201,
      });
    } catch (err) {
      const statusCode = err?.statusCode || err?.status || 500;
      if (statusCode === 404 || statusCode === 410) {
        // Subscription expired or unsubscribed — clean up
        await db.pushSubscription.update({
          where: { id: sub.id },
          data: {
            isActive: false,
            revokedAt: new Date(),
            failureCount: (sub.failureCount || 0) + 1,
          },
        });
        expired++;
        results.push({
          subscriptionId: sub.id,
          deviceLabel: sub.deviceLabel || maskPushEndpoint(sub.endpoint),
          status: 'EXPIRED',
          statusCode,
          error: err.message,
        });
      } else {
        await db.pushSubscription.update({
          where: { id: sub.id },
          data: {
            failureCount: (sub.failureCount || 0) + 1,
          },
        });
        failed++;
        results.push({
          subscriptionId: sub.id,
          deviceLabel: sub.deviceLabel || maskPushEndpoint(sub.endpoint),
          status: 'FAILED',
          statusCode,
          error: err.message,
        });
      }
    }
  }

  return { sent, failed, expired, suppressed: false, results };
}
