import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import { FeatureDisabledError } from '@apiwatch/shared';

/**
 * Deterministic percentage bucket (0..99) for (flagKey, organizationId).
 * Guarantees stable rollout per organization without storing per-org assignments.
 */
export function computeRolloutBucket(flagKey, organizationId) {
  const hash = crypto
    .createHash('sha256')
    .update(`${flagKey}:${organizationId}`)
    .digest();
  const value = hash.readUInt32BE(0);
  return value % 100;
}

/**
 * Evaluates a single feature flag for an organization.
 * Precedence:
 * 1. Per-org override (`FeatureFlagOverride`)
 * 2. Global `enabled` boolean
 * 3. Deterministic `rolloutPercentage` bucket
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {string} key
 * @param {string} organizationId
 * @returns {Promise<boolean>}
 */
export async function isFeatureEnabled(db = prisma, key, organizationId) {
  if (!db?.featureFlag?.findUnique) return false;
  const flag = await db.featureFlag.findUnique({
    where: { key },
    include: { overrides: true },
  });
  if (!flag) return false;

  if (organizationId) {
    let override = Array.isArray(flag.overrides)
      ? flag.overrides.find((o) => o.organizationId === organizationId)
      : null;

    if (!override && db.featureFlagOverride?.findUnique) {
      override = await db.featureFlagOverride.findUnique({
        where: { flagId_organizationId: { flagId: flag.id, organizationId } },
      });
    }

    if (override) {
      return Boolean(override.enabled);
    }
  }

  if (!flag.enabled) return false;
  const pct = Number(flag.rolloutPercentage ?? 0);
  if (pct >= 100) return true;
  if (pct <= 0) return false;
  if (!organizationId) return false;

  return computeRolloutBucket(key, organizationId) < pct;
}

/**
 * Evaluates all feature flags for an organization.
 */
export async function evaluateAllFlagsForOrg(db = prisma, organizationId) {
  if (!db?.featureFlag?.findMany) return { flags: {}, details: [] };
  const allFlags = await db.featureFlag.findMany({
    include: { overrides: true },
  });

  const flags = {};
  const details = [];

  for (const flag of allFlags) {
    let override = Array.isArray(flag.overrides)
      ? flag.overrides.find((o) => o.organizationId === organizationId)
      : null;

    if (!override && organizationId && db.featureFlagOverride?.findUnique) {
      override = await db.featureFlagOverride.findUnique({
        where: { flagId_organizationId: { flagId: flag.id, organizationId } },
      });
    }

    let enabled = false;
    let source = 'global';
    if (override) {
      enabled = Boolean(override.enabled);
      source = 'override';
    } else if (flag.enabled) {
      const pct = Number(flag.rolloutPercentage ?? 0);
      if (pct >= 100) {
        enabled = true;
      } else if (pct > 0 && organizationId) {
        enabled = computeRolloutBucket(flag.key, organizationId) < pct;
        source = 'rollout';
      }
    }

    flags[flag.key] = enabled;
    details.push({
      id: flag.id,
      key: flag.key,
      name: flag.name,
      description: flag.description,
      enabled,
      globalEnabled: Boolean(flag.enabled),
      rolloutPercentage: Number(flag.rolloutPercentage ?? 0),
      hasOverride: Boolean(override),
      source,
    });
  }

  return { flags, details };
}

/**
 * Express middleware to gate unfinished modules behind a feature flag.
 */
export function requireFeatureFlag(key, options = {}) {
  const db = options.db || prisma;
  return async (req, _res, next) => {
    try {
      const enabled = await isFeatureEnabled(db, key, req.organizationId);
      if (!enabled) {
        return next(
          new FeatureDisabledError(`Module '${key}' is not enabled for this organization`, {
            flagKey: key,
            organizationId: req.organizationId,
          })
        );
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
