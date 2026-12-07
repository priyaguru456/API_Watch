import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import {
  computeServiceReliabilityScores,
  getRecurringFailureAnalysis,
  generateWeeklyInsightsDigest,
  sendWeeklyInsightsDigest,
} from '../services/insights.service.js';
import { getActionItemStats } from '../services/postmortem.service.js';

export function createInsightsRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  router.get('/reliability-scores', requirePermission('analytics:read'), async (req, res, next) => {
    try {
      const windowDays = req.query.windowDays ? Number(req.query.windowDays) : 30;
      const persistSnapshots = req.query.persist === 'true';
      const data = await computeServiceReliabilityScores({
        db,
        organizationId: req.organizationId,
        windowDays,
        persistSnapshots,
      });
      res.json({ success: true, ...data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/recurring-failures', requirePermission('analytics:read'), async (req, res, next) => {
    try {
      const windowDays = req.query.windowDays ? Number(req.query.windowDays) : 30;
      const data = await getRecurringFailureAnalysis({
        db,
        organizationId: req.organizationId,
        windowDays,
      });
      res.json({ success: true, ...data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/action-items', requirePermission('analytics:read'), async (req, res, next) => {
    try {
      const stats = await getActionItemStats({
        db,
        organizationId: req.organizationId,
      });
      res.json({ success: true, stats });
    } catch (err) {
      next(err);
    }
  });

  router.get('/weekly-digest', requirePermission('analytics:read'), async (req, res, next) => {
    try {
      const digest = await generateWeeklyInsightsDigest({
        db,
        organizationId: req.organizationId,
      });
      const recentRuns = db.weeklyDigestRun
        ? await db.weeklyDigestRun.findMany({
            where: { organizationId: req.organizationId },
            orderBy: { createdAt: 'desc' },
            take: 10,
          })
        : [];
      res.json({ success: true, digest, recentRuns });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/weekly-digest/send',
    requirePermission('analytics:read'),
    async (req, res, next) => {
      try {
        const result = await sendWeeklyInsightsDigest({
          db,
          organizationId: req.organizationId,
        });
        res.json({ success: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
