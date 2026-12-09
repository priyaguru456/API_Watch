import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  securityEventQuerySchema,
  resolveSecurityEventSchema,
  NotFoundError,
} from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';

export function createSecurityEventRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // List security events with pagination and filtering
  router.get('/', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const parsed = securityEventQuerySchema.parse(req.query);
      const { page, limit, serviceId, eventType, severity, status } = parsed;

      const where = {
        organizationId: req.organizationId,
      };
      if (serviceId) where.serviceId = serviceId;
      if (eventType) where.eventType = eventType;
      if (severity) where.severity = severity;
      if (status) where.status = status;

      const [events, total] = await Promise.all([
        db.securityEvent.findMany({
          where,
          include: { service: true },
          skip: (page - 1) * limit,
          take: limit,
        }),
        db.securityEvent.count({ where }),
      ]);

      res.json({
        success: true,
        data: events,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Summary counts of security events by severity and status
  router.get('/summary', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const allEvents = await db.securityEvent.findMany({
        where: { organizationId: req.organizationId },
      });

      const summary = {
        total: allEvents.length,
        open: allEvents.filter((e) => e.status === 'OPEN').length,
        acknowledged: allEvents.filter((e) => e.status === 'ACKNOWLEDGED').length,
        resolved: allEvents.filter((e) => e.status === 'RESOLVED').length,
        bySeverity: {
          CRITICAL: allEvents.filter((e) => e.severity === 'CRITICAL' && e.status !== 'RESOLVED')
            .length,
          HIGH: allEvents.filter((e) => e.severity === 'HIGH' && e.status !== 'RESOLVED').length,
          MEDIUM: allEvents.filter((e) => e.severity === 'MEDIUM' && e.status !== 'RESOLVED')
            .length,
          LOW: allEvents.filter((e) => e.severity === 'LOW' && e.status !== 'RESOLVED').length,
        },
      };

      res.json({
        success: true,
        summary,
      });
    } catch (err) {
      next(err);
    }
  });

  // Get single security event
  router.get('/:id', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const { id } = req.params;
      const event = await db.securityEvent.findUnique({
        where: { id },
        include: { service: true },
      });

      if (!event || event.organizationId !== req.organizationId) {
        throw new NotFoundError('Security event not found');
      }

      res.json({
        success: true,
        event,
      });
    } catch (err) {
      next(err);
    }
  });

  // Resolve or Acknowledge security event
  router.patch('/:id/resolve', requirePermission('monitors:update'), async (req, res, next) => {
    try {
      const { id } = req.params;
      const parsed = resolveSecurityEventSchema.parse(req.body);

      const event = await db.securityEvent.findUnique({
        where: { id },
      });

      if (!event || event.organizationId !== req.organizationId) {
        throw new NotFoundError('Security event not found');
      }

      const updateData = {
        status: parsed.status,
      };

      if (parsed.status === 'ACKNOWLEDGED') {
        updateData.acknowledgedAt = new Date();
      } else if (parsed.status === 'RESOLVED') {
        updateData.resolvedAt = new Date();
      }

      const updated = await db.securityEvent.update({
        where: { id },
        data: updateData,
      });

      res.json({
        success: true,
        event: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
