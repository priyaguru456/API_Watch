import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { BadRequestError } from '@apiwatch/shared';
import { createRequireAuthMiddleware, createResolveOrgMiddleware } from '../middleware/auth.js';
import { eventBus } from '../services/event-bus.service.js';

const createNotificationSchema = z.object({
  type: z.enum(['INCIDENT', 'SLO', 'DEPLOYMENT', 'SYSTEM', 'DASHBOARD']).default('SYSTEM'),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).default('INFO'),
  title: z.string().min(1).max(160),
  message: z.string().min(1).max(500),
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  link: z.string().optional(),
  userId: z.string().optional().nullable(),
});

const muteRuleSchema = z.object({
  type: z.enum(['INCIDENT', 'SLO', 'DEPLOYMENT', 'SYSTEM', 'DASHBOARD']).optional().nullable(),
  serviceId: z.string().optional().nullable(),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).optional().nullable(),
  durationMinutes: z.number().int().min(1).max(43200).optional().nullable(),
});

function isMutedByRules(rules, notif) {
  const now = new Date();
  return rules.some((rule) => {
    if (rule.mutedUntil && new Date(rule.mutedUntil) < now) return false;
    if (rule.type && rule.type !== notif.type) return false;
    if (rule.severity && rule.severity !== notif.severity) return false;
    if (rule.serviceId && notif.entityType === 'service' && rule.serviceId !== notif.entityId)
      return false;
    return true;
  });
}

export function createNotificationRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // GET /notifications
  router.get('/', async (req, res, next) => {
    try {
      const onlyUnread = req.query.unread === 'true';
      const all = await db.notification.findMany({
        where: {
          organizationId: req.organizationId,
          userId: req.user?.id || req.userId,
          ...(onlyUnread ? { isRead: false } : {}),
        },
        take: 100,
      });

      const muteRules = await db.notificationMuteRule.findMany({
        where: { organizationId: req.organizationId, userId: req.userId },
      });

      const notifications = all.filter((n) => !isMutedByRules(muteRules, n));
      const unreadCount = notifications.filter((n) => !n.isRead).length;

      res.json({ notifications, unreadCount });
    } catch (err) {
      next(err);
    }
  });

  // POST /notifications/read-all
  router.post('/read-all', async (req, res, next) => {
    try {
      await db.notification.updateMany({
        where: { organizationId: req.organizationId, isRead: false },
        data: { isRead: true, readAt: new Date() },
      });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  // POST /notifications/:id/read
  router.post('/:id/read', async (req, res, next) => {
    try {
      const updated = await db.notification.update({
        where: { id: req.params.id },
        data: { isRead: true, readAt: new Date() },
      });
      res.json({ notification: updated });
    } catch (err) {
      next(err);
    }
  });

  // POST /notifications (create & broadcast via SSE)
  router.post('/', async (req, res, next) => {
    try {
      const parsed = createNotificationSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new BadRequestError('Invalid notification payload', parsed.error.issues));
      }
      const notification = await db.notification.create({
        data: {
          organizationId: req.organizationId,
          userId: parsed.data.userId ?? null,
          type: parsed.data.type,
          severity: parsed.data.severity,
          title: parsed.data.title,
          message: parsed.data.message,
          entityType: parsed.data.entityType ?? null,
          entityId: parsed.data.entityId ?? null,
          link: parsed.data.link ?? null,
        },
      });
      await eventBus.broadcastEvent(req.organizationId, 'notification:new', notification);
      res.status(201).json({ notification });
    } catch (err) {
      next(err);
    }
  });

  // GET /notifications/mute-rules
  router.get('/mute-rules', async (req, res, next) => {
    try {
      const rules = await db.notificationMuteRule.findMany({
        where: { organizationId: req.organizationId, userId: req.userId },
      });
      res.json({ muteRules: rules });
    } catch (err) {
      next(err);
    }
  });

  // POST /notifications/mute-rules
  router.post('/mute-rules', async (req, res, next) => {
    try {
      const parsed = muteRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new BadRequestError('Invalid mute rule payload', parsed.error.issues));
      }
      const mutedUntil = parsed.data.durationMinutes
        ? new Date(Date.now() + parsed.data.durationMinutes * 60_000)
        : null;
      const rule = await db.notificationMuteRule.create({
        data: {
          organizationId: req.organizationId,
          userId: req.user?.id || req.userId,
          type: parsed.data.type ?? null,
          serviceId: parsed.data.serviceId ?? null,
          severity: parsed.data.severity ?? null,
          mutedUntil,
        },
      });
      res.status(201).json({ muteRule: rule });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /notifications/mute-rules/:id
  router.delete('/mute-rules/:id', async (req, res, next) => {
    try {
      await db.notificationMuteRule.delete({ where: { id: req.params.id } });
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
