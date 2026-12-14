import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import { backtestRequestSchema, BadRequestError, NotFoundError } from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { defaultBacktestJobManager } from '../services/backtest-job.service.js';

function resolveTimeRange(parsed) {
  const now = new Date();
  if (parsed.startTime && parsed.endTime) {
    return {
      startTime: new Date(parsed.startTime),
      endTime: new Date(parsed.endTime),
    };
  }
  const days = parsed.rangeDays || 7;
  const endTime = parsed.endTime ? new Date(parsed.endTime) : now;
  const startTime = new Date(endTime.getTime() - days * 24 * 60 * 60 * 1000);
  return { startTime, endTime };
}

/**
 * Router for `POST /alert-rules/:id/backtest` (and `/alerting/rules/:id/backtest`).
 */
export function createAlertRuleBacktestRouter({
  db = prisma,
  backtestJobManager = defaultBacktestJobManager,
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  const handleRuleBacktest = async (req, res, next) => {
    try {
      const rule = await db.alertRule.findUnique({
        where: { id: req.params.id },
      });

      if (!rule || rule.organizationId !== req.organizationId) {
        throw new NotFoundError(`Alert rule ${req.params.id} not found`);
      }

      const parsed = backtestRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const { startTime, endTime } = resolveTimeRange(parsed.data);
      const scope = { ...parsed.data.scope };
      if (
        !scope.serviceId &&
        (!scope.serviceIds || scope.serviceIds.length === 0) &&
        !scope.serviceGroupId &&
        !scope.tag &&
        (!scope.tags || scope.tags.length === 0) &&
        Array.isArray(rule.serviceIds) &&
        rule.serviceIds.length > 0
      ) {
        scope.serviceIds = rule.serviceIds;
      }

      const { isAsync, job } = await backtestJobManager.startBacktest({
        db,
        organizationId: req.organizationId,
        startTime,
        endTime,
        scope,
        proposed: parsed.data.proposed,
        targetRuleId: rule.id,
        forceAsync: Boolean(parsed.data.async),
      });

      if (isAsync) {
        return res.status(202).json({
          success: true,
          async: true,
          job,
        });
      }

      return res.status(200).json({
        success: true,
        async: false,
        job: {
          id: job.id,
          status: job.status,
          progress: job.progress,
          rowsScanned: job.rowsScanned,
          servicesScanned: job.servicesScanned,
          createdAt: job.createdAt,
          completedAt: job.completedAt,
        },
        result: job.result,
      });
    } catch (err) {
      if (err.statusCode === 429) {
        return res.status(429).json({
          success: false,
          error: { code: err.code || 'RATE_LIMITED', message: err.message },
        });
      }
      next(err);
    }
  };

  router.post('/:id/backtest', requirePermission('monitors:read'), handleRuleBacktest);
  router.post('/rules/:id/backtest', requirePermission('monitors:read'), handleRuleBacktest);

  return router;
}

/**
 * Router for `POST /incident-config/backtest`, `GET /incident-config/backtest/:jobId`,
 * `DELETE /incident-config/backtest/:jobId`, and `POST /incident-config/backtest/:jobId/cancel`.
 */
export function createIncidentConfigBacktestRouter({
  db = prisma,
  backtestJobManager = defaultBacktestJobManager,
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  router.post('/backtest', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const parsed = backtestRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const { startTime, endTime } = resolveTimeRange(parsed.data);

      const { isAsync, job } = await backtestJobManager.startBacktest({
        db,
        organizationId: req.organizationId,
        startTime,
        endTime,
        scope: parsed.data.scope,
        proposed: parsed.data.proposed,
        forceAsync: Boolean(parsed.data.async),
      });

      if (isAsync) {
        return res.status(202).json({
          success: true,
          async: true,
          job,
        });
      }

      return res.status(200).json({
        success: true,
        async: false,
        job: {
          id: job.id,
          status: job.status,
          progress: job.progress,
          rowsScanned: job.rowsScanned,
          servicesScanned: job.servicesScanned,
          createdAt: job.createdAt,
          completedAt: job.completedAt,
        },
        result: job.result,
      });
    } catch (err) {
      if (err.statusCode === 429) {
        return res.status(429).json({
          success: false,
          error: { code: err.code || 'RATE_LIMITED', message: err.message },
        });
      }
      next(err);
    }
  });

  router.get('/backtest/:jobId', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const job = await backtestJobManager.getJob(req.organizationId, req.params.jobId);
      if (!job) {
        throw new NotFoundError(`Backtest job ${req.params.jobId} not found`);
      }

      res.json({
        success: true,
        job: {
          id: job.id,
          status: job.status,
          progress: job.progress,
          rowsScanned: job.rowsScanned,
          servicesScanned: job.servicesScanned,
          createdAt: job.createdAt,
          startedAt: job.startedAt,
          completedAt: job.completedAt,
          error: job.error,
        },
        result: job.result || null,
      });
    } catch (err) {
      next(err);
    }
  });

  const handleCancel = async (req, res, next) => {
    try {
      const job = await backtestJobManager.cancelJob(req.organizationId, req.params.jobId);
      if (!job) {
        throw new NotFoundError(`Backtest job ${req.params.jobId} not found`);
      }
      res.json({
        success: true,
        job: {
          id: job.id,
          status: job.status,
          progress: job.progress,
          completedAt: job.completedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  router.delete('/backtest/:jobId', requirePermission('monitors:read'), handleCancel);
  router.post('/backtest/:jobId/cancel', requirePermission('monitors:read'), handleCancel);

  return router;
}
