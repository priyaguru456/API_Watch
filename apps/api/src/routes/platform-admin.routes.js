import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { ForbiddenError, NotFoundError } from '@apiwatch/shared';
import { createRequireAuthMiddleware } from '../middleware/auth.js';
import { createAuditService } from '../services/audit.service.js';
import { getOrgMonthlyUsage } from '../services/usage-metering.service.js';
import { resolveOrgEntitlements } from '../services/entitlements.service.js';

const suspendSchema = z.object({
  reason: z.string().min(3).max(500),
});

const changePlanSchema = z.object({
  planCode: z.enum(['FREE', 'PRO', 'TEAM', 'ENTERPRISE']),
});

export function createPlatformAdminRouter({
  db = prisma,
  redis = null,
  auditService = createAuditService({ db }),
} = {}) {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware({ db });

  const requirePlatformAdmin = async (req, _res, next) => {
    try {
      const user =
        req.user?.id && db.user?.findUnique
          ? await db.user.findUnique({ where: { id: req.user.id } })
          : null;
      if (!user?.isPlatformAdmin) {
        return next(new ForbiddenError('Platform administrator privileges required'));
      }
      req.platformAdmin = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };

  router.use(requireAuth, requirePlatformAdmin);

  // List all tenants with plan, status, resource counts, and monthly usage
  router.get('/tenants', async (_req, res, next) => {
    try {
      const orgs = db.organization.findMany ? await db.organization.findMany() : [];
      const tenants = await Promise.all(
        orgs.map(async (org) => {
          const [resolved, monthly, serviceCount, memberCount] = await Promise.all([
            resolveOrgEntitlements(db, org.id),
            getOrgMonthlyUsage(db, org.id, { redis }),
            db.service?.count ? db.service.count({ where: { organizationId: org.id } }) : 0,
            db.membership?.count ? db.membership.count({ where: { organizationId: org.id } }) : 0,
          ]);

          return {
            id: org.id,
            name: org.name,
            slug: org.slug,
            planCode: resolved?.effectivePlanCode || org.planCode || 'FREE',
            basePlanCode: resolved?.basePlanCode || 'FREE',
            isTrial: Boolean(resolved?.isTrial),
            trialEndsAt: org.trialEndsAt || null,
            isSuspended: Boolean(org.suspendedAt),
            suspendedAt: org.suspendedAt || null,
            suspendedReason: org.suspendedReason || null,
            isInGracePeriod: Boolean(resolved?.isInGracePeriod),
            serviceCount,
            memberCount,
            usage: monthly.totals,
            createdAt: org.createdAt,
          };
        })
      );

      res.json({ success: true, tenants });
    } catch (err) {
      next(err);
    }
  });

  // Top consumers sorted by usage metric
  router.get('/top-consumers', async (req, res, next) => {
    try {
      const metric = String(req.query.metric || 'checksExecuted');
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || 10)));
      const orgs = db.organization.findMany ? await db.organization.findMany() : [];

      const rows = await Promise.all(
        orgs.map(async (org) => {
          const monthly = await getOrgMonthlyUsage(db, org.id, { redis });
          return {
            organizationId: org.id,
            name: org.name,
            slug: org.slug,
            planCode: (org.planCode || org.plan || 'FREE').toUpperCase(),
            isSuspended: Boolean(org.suspendedAt),
            usage: monthly.totals,
            sortValue: Number(monthly.totals[metric] || 0),
          };
        })
      );

      rows.sort((a, b) => b.sortValue - a.sortValue);
      res.json({
        success: true,
        metric,
        consumers: rows.slice(0, limit),
      });
    } catch (err) {
      next(err);
    }
  });

  // Abuse signals: sudden spike in checks + blocked SSRF attempts
  router.get('/abuse-signals', async (_req, res, next) => {
    try {
      const orgs = db.organization.findMany ? await db.organization.findMany() : [];
      const signals = [];

      for (const org of orgs) {
        const monthly = await getOrgMonthlyUsage(db, org.id, { redis });
        const series = monthly.dailySeries || [];

        // 1. Detect sudden spike in checksExecuted (latest day >= 3x prior average & >= 100 checks)
        if (series.length >= 2) {
          const latest = series[series.length - 1];
          const prior = series.slice(0, -1);
          const avgPrior =
            prior.reduce((acc, d) => acc + Number(d.checksExecuted || 0), 0) / prior.length;
          const latestChecks = Number(latest.checksExecuted || 0);
          if (latestChecks >= 100 && (avgPrior === 0 || latestChecks >= avgPrior * 3)) {
            signals.push({
              id: `spike-${org.id}-${latest.date}`,
              type: 'CHECK_SPIKE',
              severity: latestChecks >= avgPrior * 5 ? 'HIGH' : 'MEDIUM',
              organizationId: org.id,
              organizationName: org.name,
              message: `Sudden spike in checks executed (${latestChecks} vs avg ${Math.round(avgPrior)}) on ${latest.date}`,
              observedAt: latest.date,
              metadata: { latestChecks, avgPrior: Math.round(avgPrior) },
            });
          }
        }

        // 2. Blocked SSRF attempts from SecurityEvent
        if (db.securityEvent?.findMany) {
          const events = await db.securityEvent.findMany({
            where: { organizationId: org.id },
          });
          const ssrfEvents = events.filter(
            (e) =>
              String(e.eventType || '')
                .toUpperCase()
                .includes('SSRF') ||
              String(e.type || '')
                .toUpperCase()
                .includes('SSRF') ||
              String(e.title || '')
                .toUpperCase()
                .includes('SSRF') ||
              String(e.description || '')
                .toUpperCase()
                .includes('SSRF') ||
              String(e.message || '')
                .toUpperCase()
                .includes('SSRF')
          );
          if (ssrfEvents.length > 0) {
            signals.push({
              id: `ssrf-${org.id}`,
              type: 'SSRF_BLOCKED',
              severity: ssrfEvents.length >= 5 ? 'HIGH' : 'MEDIUM',
              organizationId: org.id,
              organizationName: org.name,
              message: `${ssrfEvents.length} blocked SSRF attempt(s) recorded`,
              observedAt: ssrfEvents[0].createdAt || new Date().toISOString(),
              metadata: { count: ssrfEvents.length },
            });
          }
        }
      }

      res.json({ success: true, signals });
    } catch (err) {
      next(err);
    }
  });

  // Suspend a tenant
  router.post('/tenants/:orgId/suspend', async (req, res, next) => {
    try {
      const org = await db.organization.findUnique({ where: { id: req.params.orgId } });
      if (!org) throw new NotFoundError('Organization not found');

      const { reason } = suspendSchema.parse(req.body);
      const updated = await db.organization.update({
        where: { id: org.id },
        data: {
          suspendedAt: new Date(),
          suspendedReason: reason,
        },
      });

      await auditService.log({
        organizationId: org.id,
        userId: req.user?.id,
        action: 'platform_admin.tenant.suspend',
        resourceType: 'Organization',
        resourceId: org.id,
        metadata: { reason },
      });

      res.json({
        success: true,
        organizationId: updated.id,
        suspendedAt: updated.suspendedAt,
        suspendedReason: updated.suspendedReason,
      });
    } catch (err) {
      next(err);
    }
  });

  // Unsuspend a tenant
  router.post('/tenants/:orgId/unsuspend', async (req, res, next) => {
    try {
      const org = await db.organization.findUnique({ where: { id: req.params.orgId } });
      if (!org) throw new NotFoundError('Organization not found');

      const updated = await db.organization.update({
        where: { id: org.id },
        data: {
          suspendedAt: null,
          suspendedReason: null,
        },
      });

      await auditService.log({
        organizationId: org.id,
        userId: req.user?.id,
        action: 'platform_admin.tenant.unsuspend',
        resourceType: 'Organization',
        resourceId: org.id,
        metadata: {},
      });

      res.json({
        success: true,
        organizationId: updated.id,
        suspendedAt: null,
      });
    } catch (err) {
      next(err);
    }
  });

  // Change tenant plan in DB (takes effect immediately)
  router.patch('/tenants/:orgId/plan', async (req, res, next) => {
    try {
      const org = await db.organization.findUnique({ where: { id: req.params.orgId } });
      if (!org) throw new NotFoundError('Organization not found');

      const { planCode } = changePlanSchema.parse(req.body);
      const updated = await db.organization.update({
        where: { id: org.id },
        data: {
          planCode,
          plan: planCode.toLowerCase(),
        },
      });

      await auditService.log({
        organizationId: org.id,
        userId: req.user?.id,
        action: 'platform_admin.tenant.plan_changed',
        resourceType: 'Organization',
        resourceId: org.id,
        metadata: { previousPlan: org.planCode || org.plan, newPlan: planCode },
      });

      res.json({
        success: true,
        organizationId: updated.id,
        planCode: updated.planCode,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
