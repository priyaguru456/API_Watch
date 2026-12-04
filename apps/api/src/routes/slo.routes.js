import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createSloSchema,
  updateSloSchema,
  sloQuerySchema,
  generateSlaReportSchema,
  slaReportQuerySchema,
  NotFoundError,
} from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import {
  computeSloMetrics,
  evaluateMultiWindowBurnAlerts,
  generateSlaReport,
} from '../../../worker/src/slo/slo-engine.js';

export function createSloRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // ==========================================
  // 1. LIST SLOS FOR ORGANIZATION
  // ==========================================
  router.get('/', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const parsed = sloQuerySchema.safeParse(req.query);
      const query = parsed.success ? parsed.data : {};
      const page = query.page || 1;
      const limit = query.limit || 20;
      const skip = (page - 1) * limit;

      const where = { organizationId: req.organizationId };
      if (query.serviceId) where.serviceId = query.serviceId;
      if (query.sliType) where.sliType = query.sliType;

      const slos = await db.slo.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: { service: true, burnAlerts: true },
      });

      const total = await db.slo.count({ where });

      // Enrich SLOs with live metrics and active alerts
      const enriched = await Promise.all(
        slos.map(async (slo) => {
          // Fetch recent check results for this service/SLO
          const checkWhere = {
            organizationId: req.organizationId,
          };
          if (slo.serviceId) checkWhere.serviceId = slo.serviceId;

          const recentChecks = await db.checkResult.findMany({
            where: checkWhere,
            take: 2000,
            orderBy: { checkedAt: 'desc' },
          });

          const metrics = computeSloMetrics({ slo, checkResults: recentChecks });
          const firingAlerts = (slo.burnAlerts || []).filter((a) => a.status === 'FIRING');

          return {
            ...slo,
            metrics: {
              sli: metrics.sli,
              target: metrics.target,
              consumedBudgetPercent: metrics.consumedErrorBudgetPercent,
              remainingBudgetPercent: metrics.remainingErrorBudgetPercent,
              burnRate: metrics.burnRate,
              projectedBreachAt: metrics.projectedBreachAt,
              hoursToBreach: metrics.hoursToBreach,
            },
            activeAlertsCount: firingAlerts.length,
            firingAlerts,
          };
        })
      );

      res.json({
        success: true,
        data: enriched,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 2. CREATE SLO
  // ==========================================
  router.post('/', requirePermission('monitors:create'), async (req, res, next) => {
    try {
      const data = createSloSchema.parse(req.body);

      // Verify service belongs to this tenant if serviceId provided
      if (data.serviceId) {
        const service = await db.service.findUnique({
          where: { id: data.serviceId },
        });
        if (!service || service.organizationId !== req.organizationId) {
          throw new NotFoundError('Target service not found in organization');
        }
      }

      const slo = await db.slo.create({
        data: {
          ...data,
          organizationId: req.organizationId,
        },
      });

      res.status(201).json({
        success: true,
        data: slo,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 3. GET SINGLE SLO DETAILS & BURN-DOWN
  // ==========================================
  router.get('/:id', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const slo = await db.slo.findUnique({
        where: { id: req.params.id },
        include: { service: true, burnAlerts: true },
      });

      if (!slo || slo.organizationId !== req.organizationId) {
        throw new NotFoundError('SLO not found');
      }

      // Fetch checks for calculation
      const checkWhere = { organizationId: req.organizationId };
      if (slo.serviceId) checkWhere.serviceId = slo.serviceId;

      const checks = await db.checkResult.findMany({
        where: checkWhere,
        take: 5000,
        orderBy: { checkedAt: 'desc' },
      });

      const metrics = computeSloMetrics({ slo, checkResults: checks });

      res.json({
        success: true,
        data: {
          ...slo,
          metrics,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 4. UPDATE SLO
  // ==========================================
  router.patch('/:id', requirePermission('monitors:update'), async (req, res, next) => {
    try {
      const slo = await db.slo.findUnique({
        where: { id: req.params.id },
      });

      if (!slo || slo.organizationId !== req.organizationId) {
        throw new NotFoundError('SLO not found');
      }

      const data = updateSloSchema.parse(req.body);

      if (data.serviceId) {
        const service = await db.service.findUnique({
          where: { id: data.serviceId },
        });
        if (!service || service.organizationId !== req.organizationId) {
          throw new NotFoundError('Target service not found in organization');
        }
      }

      const updated = await db.slo.update({
        where: { id: slo.id },
        data,
      });

      res.json({
        success: true,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 5. DELETE SLO
  // ==========================================
  router.delete('/:id', requirePermission('monitors:delete'), async (req, res, next) => {
    try {
      const slo = await db.slo.findUnique({
        where: { id: req.params.id },
      });

      if (!slo || slo.organizationId !== req.organizationId) {
        throw new NotFoundError('SLO not found');
      }

      await db.slo.delete({
        where: { id: slo.id },
      });

      res.json({
        success: true,
        message: 'SLO deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 6. EVALUATE MULTI-WINDOW BURN-RATE ALERTS ON DEMAND
  // ==========================================
  router.post('/:id/evaluate', requirePermission('monitors:write'), async (req, res, next) => {
    try {
      const slo = await db.slo.findUnique({
        where: { id: req.params.id },
        include: { service: true },
      });

      if (!slo || slo.organizationId !== req.organizationId) {
        throw new NotFoundError('SLO not found');
      }

      const checkWhere = { organizationId: req.organizationId };
      if (slo.serviceId) checkWhere.serviceId = slo.serviceId;

      const checks = await db.checkResult.findMany({
        where: checkWhere,
        take: 5000,
        orderBy: { checkedAt: 'desc' },
      });

      const alerts = await evaluateMultiWindowBurnAlerts({
        db,
        slo,
        checkResults: checks,
        atTime: req.body?.atTime ? new Date(req.body.atTime) : new Date(),
      });

      const metrics = computeSloMetrics({
        slo,
        checkResults: checks,
        atTime: req.body?.atTime ? new Date(req.body.atTime) : new Date(),
      });

      res.json({
        success: true,
        metrics,
        alerts,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 7. LIST BURN ALERTS FOR SLO
  // ==========================================
  router.get('/:id/alerts', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const slo = await db.slo.findUnique({
        where: { id: req.params.id },
      });

      if (!slo || slo.organizationId !== req.organizationId) {
        throw new NotFoundError('SLO not found');
      }

      const alerts = await db.sloBurnAlert.findMany({
        where: {
          sloId: slo.id,
          organizationId: req.organizationId,
        },
        orderBy: { firedAt: 'desc' },
      });

      res.json({
        success: true,
        data: alerts,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 8. LIST SLA REPORTS
  // ==========================================
  router.get('/reports/all', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const parsed = slaReportQuerySchema.safeParse(req.query);
      const query = parsed.success ? parsed.data : {};
      const page = query.page || 1;
      const limit = query.limit || 20;
      const skip = (page - 1) * limit;

      const where = { organizationId: req.organizationId };
      if (query.serviceId) where.serviceId = query.serviceId;
      if (query.sloId) where.sloId = query.sloId;

      const reports = await db.slaReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      });

      res.json({
        success: true,
        data: reports,
        pagination: { page, limit },
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 9. GENERATE SLA REPORT WITH EVIDENCE PROOF
  // ==========================================
  router.post('/reports/generate', requirePermission('monitors:write'), async (req, res, next) => {
    try {
      const input = generateSlaReportSchema.parse(req.body);

      const report = await generateSlaReport({
        db,
        organizationId: req.organizationId,
        sloId: input.sloId || null,
        serviceId: input.serviceId || null,
        period: input.period || '30d',
        startDate: input.startDate || null,
        endDate: input.endDate || new Date(),
        title: input.title || null,
      });

      res.status(201).json({
        success: true,
        data: report,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 10. GET SLA REPORT DETAILS
  // ==========================================
  router.get('/reports/:id', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const report = await db.slaReport.findUnique({
        where: { id: req.params.id },
      });

      if (!report || report.organizationId !== req.organizationId) {
        throw new NotFoundError('SLA Report not found');
      }

      res.json({
        success: true,
        data: report,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
