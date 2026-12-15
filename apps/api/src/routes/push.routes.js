import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  pushPreferenceSchema,
  pushSubscriptionSchema,
} from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import { createRequireAuthMiddleware, createResolveOrgMiddleware } from '../middleware/auth.js';
import { getVapidConfig, maskPushEndpoint, sendPushToUser } from '../services/push.service.js';

const DEFAULT_PUSH_PREFERENCES = {
  enabled: true,
  severities: ['SEV1', 'SEV2'],
  quietHours: {
    enabled: false,
    timezone: 'UTC',
    start: '22:00',
    end: '08:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    bypassSev1: true,
  },
};

export function createPushRouter({
  db = prisma,
  auditService = createAuditService({ db }),
  pushSender = null,
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);

  // GET /vapid-public-key - Public VAPID key for Web Push browser subscription
  router.get('/vapid-public-key', (req, res, next) => {
    try {
      const vapid = getVapidConfig();
      if (!vapid?.publicKey) {
        return res.status(503).json({
          success: false,
          error: 'Web Push VAPID keys are not configured on this server',
        });
      }
      res.json({ success: true, publicKey: vapid.publicKey });
    } catch (err) {
      next(err);
    }
  });

  // Org-scoped endpoints
  router.use(resolveOrg);

  // GET /subscriptions - List current user's registered devices in this org
  router.get('/subscriptions', async (req, res, next) => {
    try {
      const userId = req.user?.id || req.userId;
      const subs = await db.pushSubscription.findMany({
        where: { organizationId: req.organizationId, userId },
      });

      const devices = subs.map((s) => ({
        id: s.id,
        deviceLabel: s.deviceLabel || 'Browser Device',
        userAgent: s.userAgent,
        endpointPreview: maskPushEndpoint(s.endpoint),
        isActive: s.isActive,
        revokedAt: s.revokedAt,
        lastUsedAt: s.lastUsedAt,
        failureCount: s.failureCount,
        createdAt: s.createdAt,
      }));

      res.json({ success: true, subscriptions: devices });
    } catch (err) {
      next(err);
    }
  });

  // POST /subscriptions - Register or re-activate a device push subscription
  router.post('/subscriptions', async (req, res, next) => {
    try {
      const parsed = pushSubscriptionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Invalid push subscription payload', parsed.error.issues);
      }

      const userId = req.user?.id || req.userId;
      const { endpoint, keys, deviceLabel } = parsed.data;
      const userAgent = req.headers['user-agent']
        ? String(req.headers['user-agent']).slice(0, 250)
        : null;

      const sub = await db.pushSubscription.upsert({
        where: {
          organizationId_userId_endpoint: {
            organizationId: req.organizationId,
            userId,
            endpoint,
          },
        },
        create: {
          organizationId: req.organizationId,
          userId,
          endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
          deviceLabel: deviceLabel || 'Web Browser',
          userAgent,
          isActive: true,
          revokedAt: null,
          failureCount: 0,
        },
        update: {
          p256dh: keys.p256dh,
          auth: keys.auth,
          deviceLabel: deviceLabel || undefined,
          userAgent,
          isActive: true,
          revokedAt: null,
          failureCount: 0,
        },
      });

      await auditService.log({
        organizationId: req.organizationId,
        userId,
        action: 'push_subscription.register',
        entityType: 'PushSubscription',
        entityId: sub.id,
        after: { deviceLabel: sub.deviceLabel, endpointPreview: maskPushEndpoint(sub.endpoint) },
        req,
      });

      res.status(201).json({
        success: true,
        subscription: {
          id: sub.id,
          deviceLabel: sub.deviceLabel,
          endpointPreview: maskPushEndpoint(sub.endpoint),
          isActive: sub.isActive,
          createdAt: sub.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /subscriptions/:id - Revoke a registered device
  router.delete('/subscriptions/:id', async (req, res, next) => {
    try {
      const userId = req.user?.id || req.userId;
      const existing = await db.pushSubscription.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Push subscription not found');
      }

      if (existing.userId !== userId) {
        throw new ForbiddenError('Cannot revoke another user push subscription');
      }

      const revoked = await db.pushSubscription.update({
        where: { id: existing.id },
        data: { isActive: false, revokedAt: new Date() },
      });

      await auditService.log({
        organizationId: req.organizationId,
        userId,
        action: 'push_subscription.revoke',
        entityType: 'PushSubscription',
        entityId: revoked.id,
        after: { isActive: false, revokedAt: revoked.revokedAt },
        req,
      });

      res.json({ success: true, id: revoked.id, isActive: false });
    } catch (err) {
      next(err);
    }
  });

  // GET /preferences - Get per-user push notification preferences
  router.get('/preferences', async (req, res, next) => {
    try {
      const userId = req.user?.id || req.userId;
      const pref = await db.pushPreference.findUnique({
        where: {
          organizationId_userId: { organizationId: req.organizationId, userId },
        },
      });

      res.json({
        success: true,
        preferences: pref || {
          organizationId: req.organizationId,
          userId,
          ...DEFAULT_PUSH_PREFERENCES,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // PUT /preferences - Update per-user push notification preferences
  router.put('/preferences', async (req, res, next) => {
    try {
      const parsed = pushPreferenceSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Invalid push preferences payload', parsed.error.issues);
      }

      const userId = req.user?.id || req.userId;
      const pref = await db.pushPreference.upsert({
        where: {
          organizationId_userId: { organizationId: req.organizationId, userId },
        },
        create: {
          organizationId: req.organizationId,
          userId,
          enabled: parsed.data.enabled ?? DEFAULT_PUSH_PREFERENCES.enabled,
          severities: parsed.data.severities ?? DEFAULT_PUSH_PREFERENCES.severities,
          quietHours: parsed.data.quietHours ?? DEFAULT_PUSH_PREFERENCES.quietHours,
        },
        update: {
          ...(parsed.data.enabled !== undefined ? { enabled: parsed.data.enabled } : {}),
          ...(parsed.data.severities !== undefined ? { severities: parsed.data.severities } : {}),
          ...(parsed.data.quietHours !== undefined ? { quietHours: parsed.data.quietHours } : {}),
        },
      });

      res.json({ success: true, preferences: pref });
    } catch (err) {
      next(err);
    }
  });

  // POST /test - Send a test push notification to current user's active devices
  router.post('/test', async (req, res, next) => {
    try {
      const userId = req.user?.id || req.userId;
      const result = await sendPushToUser({
        db,
        organizationId: req.organizationId,
        userId,
        isTest: true,
        pushSender,
        payload: {
          type: 'notification.test',
          title: '[TEST] APIWatch Push Ready',
          body: 'Push notifications are active on this device.',
          tag: `apiwatch-test-${userId}`,
          openUrl: '/settings?tab=preferences',
          timestamp: Date.now(),
        },
      });

      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
