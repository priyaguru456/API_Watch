import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { BadRequestError } from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requireRole,
} from '../middleware/auth.js';
import { createAuditService } from '../services/audit.service.js';
import { resolveOrgEntitlements, ENTITLEMENT_KEYS } from '../services/entitlements.service.js';
import {
  getOrgMonthlyUsage,
  computeProjectedOverage,
  flushUsageToPostgres,
} from '../services/usage-metering.service.js';
import { requireFeatureFlag } from '../services/feature-flags.service.js';

const overrideSchema = z.object({
  entitlementKey: z.enum(ENTITLEMENT_KEYS),
  value: z.union([z.number(), z.boolean(), z.record(z.any())]),
  reason: z.string().min(1).max(500).optional(),
  expiresAt: z.string().datetime().optional().nullable(),
});

const trialSchema = z.object({
  trialPlanCode: z.enum(['PRO', 'TEAM', 'ENTERPRISE']),
  days: z.number().int().min(1).max(90).default(14),
});

function serializePlan(plan) {
  return {
    ...plan,
    ingestBytesPerMonth: Number(plan.ingestBytesPerMonth),
  };
}

export function createBillingUsageRouter({
  db = prisma,
  redis = null,
  auditService = createAuditService({ db }),
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db, redis });

  // Public/authenticated catalog of plans from DB
  router.get('/plans', async (_req, res, next) => {
    try {
      const plans = await db.plan.findMany({ where: { isActive: true } });
      res.json({
        success: true,
        plans: plans.map(serializePlan),
      });
    } catch (err) {
      next(err);
    }
  });

  // Org Usage Dashboard data (totals, daily series, projected overage, entitlements, trial)
  router.get('/orgs/:orgId/usage', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const resolved =
        req.entitlementsContext || (await resolveOrgEntitlements(db, req.organizationId));
      const monthly = await getOrgMonthlyUsage(db, req.organizationId, { redis });
      const projection = computeProjectedOverage(monthly.totals, resolved.entitlements);

      const [serviceCount, workflowCount, statusPageCount, memberCount] = await Promise.all([
        db.service?.count ? db.service.count({ where: { organizationId: req.organizationId } }) : 0,
        db.workflow?.count
          ? db.workflow.count({ where: { organizationId: req.organizationId } })
          : 0,
        db.statusPage?.count
          ? db.statusPage.count({ where: { organizationId: req.organizationId } })
          : 0,
        db.membership?.count
          ? db.membership.count({ where: { organizationId: req.organizationId } })
          : 0,
      ]);

      res.json({
        success: true,
        organizationId: req.organizationId,
        plan: resolved.plan,
        effectivePlanCode: resolved.effectivePlanCode,
        isTrial: resolved.isTrial,
        trialExpired: resolved.trialExpired,
        trialPlanCode: resolved.trialPlanCode,
        trialEndsAt: resolved.trialEndsAt,
        isInGracePeriod: resolved.isInGracePeriod,
        gracePeriodEndsAt: resolved.gracePeriodEndsAt,
        entitlements: resolved.entitlements,
        overrides: resolved.overrides,
        resourceCounts: {
          services: serviceCount,
          workflows: workflowCount,
          statusPages: statusPageCount,
          members: memberCount,
        },
        usage: monthly,
        projection,
      });
    } catch (err) {
      next(err);
    }
  });

  // Idempotent flush trigger (Admin/Owner)
  router.post(
    '/orgs/:orgId/usage/flush',
    requireAuth,
    resolveOrg,
    requireRole('ADMIN'),
    async (req, res, next) => {
      try {
        const { date, flushId } = req.body || {};
        const results = await flushUsageToPostgres({
          db,
          redis,
          date,
          flushId,
          organizationId: req.organizationId,
        });
        res.json({ success: true, results });
      } catch (err) {
        next(err);
      }
    }
  );

  // Get effective entitlements + overrides
  router.get('/orgs/:orgId/entitlements', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const resolved = await resolveOrgEntitlements(db, req.organizationId);
      res.json({
        success: true,
        ...resolved,
      });
    } catch (err) {
      next(err);
    }
  });

  // Upsert entitlement override with AuditLog
  router.put(
    '/orgs/:orgId/overrides',
    requireAuth,
    resolveOrg,
    requireRole('ADMIN'),
    async (req, res, next) => {
      try {
        const data = overrideSchema.parse(req.body);
        const override = await db.orgEntitlementOverride.upsert({
          where: {
            organizationId_entitlementKey: {
              organizationId: req.organizationId,
              entitlementKey: data.entitlementKey,
            },
          },
          create: {
            organizationId: req.organizationId,
            entitlementKey: data.entitlementKey,
            value: data.value,
            reason: data.reason || null,
            createdBy: req.user?.id || null,
            expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
          },
          update: {
            value: data.value,
            reason: data.reason || null,
            createdBy: req.user?.id || null,
            expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
          },
        });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user?.id,
          action: 'entitlement.override.upsert',
          resourceType: 'OrgEntitlementOverride',
          resourceId: override.id,
          metadata: {
            entitlementKey: data.entitlementKey,
            value: data.value,
            reason: data.reason || null,
            expiresAt: data.expiresAt || null,
          },
        });

        const resolved = await resolveOrgEntitlements(db, req.organizationId);
        res.json({
          success: true,
          override,
          entitlements: resolved.entitlements,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Remove entitlement override with AuditLog
  router.delete(
    '/orgs/:orgId/overrides/:key',
    requireAuth,
    resolveOrg,
    requireRole('ADMIN'),
    async (req, res, next) => {
      try {
        const key = req.params.key;
        if (!ENTITLEMENT_KEYS.includes(key)) {
          throw new BadRequestError(`Invalid entitlement key: ${key}`);
        }
        await db.orgEntitlementOverride.delete({
          where: {
            organizationId_entitlementKey: {
              organizationId: req.organizationId,
              entitlementKey: key,
            },
          },
        });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user?.id,
          action: 'entitlement.override.delete',
          resourceType: 'OrgEntitlementOverride',
          resourceId: key,
          metadata: { entitlementKey: key },
        });

        const resolved = await resolveOrgEntitlements(db, req.organizationId);
        res.json({
          success: true,
          entitlements: resolved.entitlements,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Start or extend a trial with expiry
  router.post(
    '/orgs/:orgId/trial',
    requireAuth,
    resolveOrg,
    requireRole('OWNER'),
    async (req, res, next) => {
      try {
        const data = trialSchema.parse(req.body);
        const trialEndsAt = new Date(Date.now() + data.days * 24 * 60 * 60 * 1000);
        const updated = await db.organization.update({
          where: { id: req.organizationId },
          data: {
            trialPlanCode: data.trialPlanCode,
            trialEndsAt,
          },
        });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user?.id,
          action: 'organization.trial.started',
          resourceType: 'Organization',
          resourceId: req.organizationId,
          metadata: {
            trialPlanCode: data.trialPlanCode,
            trialEndsAt: trialEndsAt.toISOString(),
            days: data.days,
          },
        });

        res.json({
          success: true,
          trialPlanCode: updated.trialPlanCode,
          trialEndsAt: updated.trialEndsAt,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Unfinished module gated by feature flag
  router.get(
    '/orgs/:orgId/billing-portal',
    requireAuth,
    resolveOrg,
    requireFeatureFlag('billing_portal_v2', { db }),
    (_req, res) => {
      res.json({
        success: true,
        message: 'Billing Portal V2 is enabled for this organization.',
      });
    }
  );

  return router;
}
