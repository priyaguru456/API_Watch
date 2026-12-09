import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { ForbiddenError, NotFoundError } from '@apiwatch/shared';
import { createRequireAuthMiddleware, createResolveOrgMiddleware } from '../middleware/auth.js';
import { evaluateAllFlagsForOrg } from '../services/feature-flags.service.js';

const upsertFlagSchema = z.object({
  key: z.string().min(1).max(100),
  name: z.string().min(1).max(150).optional(),
  description: z.string().max(500).optional().nullable(),
  enabled: z.boolean().default(false),
  rolloutPercentage: z.number().int().min(0).max(100).default(0),
});

const overrideFlagSchema = z.object({
  organizationId: z.string().uuid(),
  enabled: z.boolean(),
  reason: z.string().max(500).optional().nullable(),
});

async function requirePlatformAdmin(db, req, next) {
  const user =
    req.user?.id && db.user?.findUnique
      ? await db.user.findUnique({ where: { id: req.user.id } })
      : null;
  if (!user?.isPlatformAdmin) {
    return next(new ForbiddenError('Platform administrator privileges required'));
  }
  return next();
}

export function createFeatureFlagsRouter({ db = prisma, redis = null } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db, redis });

  // Evaluate all feature flags for an organization (used by React hook useFeatureFlag)
  router.get('/orgs/:orgId/feature-flags', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const evaluated = await evaluateAllFlagsForOrg(db, req.organizationId);
      res.json({
        success: true,
        organizationId: req.organizationId,
        ...evaluated,
      });
    } catch (err) {
      next(err);
    }
  });

  // List all global feature flags (Platform Admin)
  router.get(
    '/feature-flags',
    requireAuth,
    (req, _res, next) => requirePlatformAdmin(db, req, next),
    async (_req, res, next) => {
      try {
        const flags = await db.featureFlag.findMany({ include: { overrides: true } });
        res.json({ success: true, flags });
      } catch (err) {
        next(err);
      }
    }
  );

  // Create or update a feature flag (Platform Admin)
  router.put(
    '/feature-flags',
    requireAuth,
    (req, _res, next) => requirePlatformAdmin(db, req, next),
    async (req, res, next) => {
      try {
        const data = upsertFlagSchema.parse(req.body);
        const flag = await db.featureFlag.upsert({
          where: { key: data.key },
          create: {
            key: data.key,
            name: data.name || data.key,
            description: data.description || null,
            enabled: data.enabled,
            rolloutPercentage: data.rolloutPercentage,
          },
          update: {
            ...(data.name ? { name: data.name } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            enabled: data.enabled,
            rolloutPercentage: data.rolloutPercentage,
          },
        });
        res.json({ success: true, flag });
      } catch (err) {
        next(err);
      }
    }
  );

  // Set per-org override on a feature flag (Platform Admin)
  router.put(
    '/feature-flags/:key/overrides',
    requireAuth,
    (req, _res, next) => requirePlatformAdmin(db, req, next),
    async (req, res, next) => {
      try {
        const flag = await db.featureFlag.findUnique({ where: { key: req.params.key } });
        if (!flag) throw new NotFoundError(`Feature flag '${req.params.key}' not found`);

        const data = overrideFlagSchema.parse(req.body);
        const override = await db.featureFlagOverride.upsert({
          where: {
            flagId_organizationId: {
              flagId: flag.id,
              organizationId: data.organizationId,
            },
          },
          create: {
            flagId: flag.id,
            organizationId: data.organizationId,
            enabled: data.enabled,
            reason: data.reason || null,
          },
          update: {
            enabled: data.enabled,
            reason: data.reason || null,
          },
        });
        res.json({ success: true, override });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
