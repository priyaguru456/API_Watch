import { prisma, DEFAULT_PLANS } from '@apiwatch/db';
import { PlanLimitError, QuotaExceededError, OrgSuspendedError } from '@apiwatch/shared';
import { getOrgMonthlyUsage } from './usage-metering.service.js';

export const ENTITLEMENT_KEYS = [
  'maxServices',
  'minIntervalSeconds',
  'maxRegions',
  'maxWorkflows',
  'maxBrowserMonitors',
  'browserRunsPerMonth',
  'maxStatusPages',
  'maxMembers',
  'retentionDays',
  'ingestBytesPerMonth',
  'aiTokensPerMonth',
  'apiRateLimitPerMin',
  'customDomains',
  'maxCustomDomains',
  'ssoEnabled',
];

function extractPlanEntitlements(planRow) {
  return {
    maxServices: Number(planRow.maxServices ?? 10),
    minIntervalSeconds: Number(planRow.minIntervalSeconds ?? 60),
    maxRegions: Number(planRow.maxRegions ?? 2),
    maxWorkflows: Number(planRow.maxWorkflows ?? 2),
    maxBrowserMonitors: Number(planRow.maxBrowserMonitors ?? 2),
    browserRunsPerMonth: Number(planRow.browserRunsPerMonth ?? 500),
    maxStatusPages: Number(planRow.maxStatusPages ?? 1),
    maxMembers: Number(planRow.maxMembers ?? 3),
    retentionDays: planRow.retentionDays ?? {
      checks: 7,
      logs: 3,
      traces: 3,
      metrics: 14,
      audit: 14,
    },
    ingestBytesPerMonth: Number(planRow.ingestBytesPerMonth ?? 1073741824),
    aiTokensPerMonth: Number(planRow.aiTokensPerMonth ?? 50000),
    apiRateLimitPerMin: Number(planRow.apiRateLimitPerMin ?? 60),
    customDomains: Boolean(planRow.customDomains ?? false),
    maxCustomDomains: Number(planRow.maxCustomDomains ?? 0),
    ssoEnabled: Boolean(planRow.ssoEnabled ?? false),
  };
}

/**
 * Resolves effective entitlements for an organization directly from the database
 * (Plan table + active Trial + active OrgEntitlementOverride rows).
 * Changing a plan in the DB takes effect immediately on the next call.
 */
export async function resolveOrgEntitlements(
  db = prisma,
  organizationId,
  { now = new Date() } = {}
) {
  const org = await db.organization.findUnique({ where: { id: organizationId } });
  if (!org) {
    return null;
  }

  const isSuspended = Boolean(org.suspendedAt);
  const trialActive = Boolean(
    org.trialPlanCode && org.trialEndsAt && new Date(org.trialEndsAt).getTime() > now.getTime()
  );
  const trialExpired = Boolean(
    org.trialPlanCode && org.trialEndsAt && new Date(org.trialEndsAt).getTime() <= now.getTime()
  );

  const basePlanCode = (org.planCode || org.plan || 'FREE').toUpperCase();
  const effectivePlanCode = trialActive ? org.trialPlanCode.toUpperCase() : basePlanCode;

  let planRow = db.plan?.findUnique
    ? await db.plan.findUnique({ where: { code: effectivePlanCode } })
    : null;

  if (!planRow && db.plan?.findUnique) {
    planRow = await db.plan.findUnique({ where: { code: 'FREE' } });
  }
  if (!planRow) {
    planRow = DEFAULT_PLANS.find((p) => p.code === effectivePlanCode) || DEFAULT_PLANS[0];
  }

  const entitlements = extractPlanEntitlements(planRow);

  const overrides = db.orgEntitlementOverride?.findMany
    ? await db.orgEntitlementOverride.findMany({ where: { organizationId } })
    : [];

  const activeOverrides = overrides.filter(
    (ov) => !ov.expiresAt || new Date(ov.expiresAt).getTime() > now.getTime()
  );

  for (const ov of activeOverrides) {
    if (ENTITLEMENT_KEYS.includes(ov.entitlementKey)) {
      entitlements[ov.entitlementKey] = ov.value;
    }
  }

  const isInGracePeriod = Boolean(
    org.gracePeriodEndsAt && new Date(org.gracePeriodEndsAt).getTime() > now.getTime()
  );

  return {
    organization: org,
    plan: {
      code: planRow.code,
      name: planRow.name,
      description: planRow.description || null,
    },
    basePlanCode,
    effectivePlanCode,
    isTrial: trialActive,
    trialExpired,
    trialPlanCode: org.trialPlanCode || null,
    trialEndsAt: org.trialEndsAt || null,
    isSuspended,
    suspendedAt: org.suspendedAt || null,
    suspendedReason: org.suspendedReason || null,
    gracePeriodEndsAt: org.gracePeriodEndsAt || null,
    isInGracePeriod,
    entitlements,
    overrides: activeOverrides,
  };
}

/**
 * Evaluates a single entitlement check and returns quota metadata, soft warning level (80% / 100%),
 * and whether the action is allowed.
 */
export async function checkEntitlement({
  db = prisma,
  redis = null,
  organizationId,
  resource,
  currentCount = null,
  requestedValue = null,
  now = new Date(),
  throwOnDeny = false,
}) {
  const resolved = await resolveOrgEntitlements(db, organizationId, { now });
  if (!resolved) {
    throw new PlanLimitError('Organization not found', { organizationId }, 'ORG_NOT_FOUND');
  }

  if (resolved.isSuspended) {
    const err = new OrgSuspendedError(
      resolved.suspendedReason || 'Organization is currently suspended',
      { organizationId, suspendedAt: resolved.suspendedAt }
    );
    if (throwOnDeny) throw err;
    return {
      allowed: false,
      code: err.code,
      message: err.message,
      warningLevel: '100%',
      percentUsed: 100,
      gracePeriodActive: false,
      resolved,
    };
  }

  const ent = resolved.entitlements;
  let allowed = true;
  let limit = null;
  let current = currentCount ?? 0;
  let remaining = null;
  let percentUsed = 0;
  let code = 'PLAN_LIMIT_EXCEEDED';
  let message = 'Plan limit exceeded';
  let isQuotaResource = false;

  switch (resource) {
    case 'services': {
      limit = ent.maxServices;
      if (currentCount == null && db.service?.count) {
        current = await db.service.count({ where: { organizationId } });
      }
      const nextCount = current + (requestedValue ?? 1);
      percentUsed = limit > 0 ? Math.round((current / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - current);
      if (nextCount > limit) {
        allowed = false;
        message = `Service limit reached (${current}/${limit}) on ${resolved.effectivePlanCode} plan`;
      }
      break;
    }
    case 'minIntervalSeconds': {
      limit = ent.minIntervalSeconds;
      const requested = Number(requestedValue ?? 60);
      current = requested;
      if (requested < limit) {
        allowed = false;
        message = `Minimum check interval on ${resolved.effectivePlanCode} plan is ${limit}s (requested ${requested}s)`;
      }
      break;
    }
    case 'regions': {
      limit = ent.maxRegions;
      const requested = Number(requestedValue ?? 1);
      current = requested;
      percentUsed = limit > 0 ? Math.round((requested / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - requested);
      if (requested > limit) {
        allowed = false;
        message = `Region limit exceeded (${requested}/${limit}) on ${resolved.effectivePlanCode} plan`;
      }
      break;
    }
    case 'workflows': {
      limit = ent.maxWorkflows;
      if (currentCount == null && db.workflow?.count) {
        current = await db.workflow.count({ where: { organizationId } });
      }
      const nextCount = current + (requestedValue ?? 1);
      percentUsed = limit > 0 ? Math.round((current / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - current);
      if (nextCount > limit) {
        allowed = false;
        message = `Workflow limit reached (${current}/${limit}) on ${resolved.effectivePlanCode} plan`;
      }
      break;
    }
    case 'browserMonitors': {
      limit = ent.maxBrowserMonitors;
      if (currentCount == null && db.browserMonitor?.count) {
        current = await db.browserMonitor.count({ where: { organizationId } });
      }
      const nextCount = current + (requestedValue ?? 1);
      percentUsed = limit > 0 ? Math.round((current / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - current);
      if (nextCount > limit) {
        allowed = false;
        message = `Browser monitor limit reached (${current}/${limit}) on ${resolved.effectivePlanCode} plan`;
      }
      break;
    }
    case 'browserRuns': {
      isQuotaResource = true;
      limit = ent.browserRunsPerMonth;
      if (currentCount == null && db.usageDaily?.findMany) {
        const monthPrefix = now.toISOString().slice(0, 7);
        const rows = await db.usageDaily.findMany({
          where: {
            organizationId,
            date: { gte: `${monthPrefix}-01`, lte: `${monthPrefix}-31` },
          },
        });
        current = rows.reduce((sum, r) => sum + Number(r.browserRuns || 0), 0);
      }
      const nextCount = current + (requestedValue ?? 1);
      percentUsed = limit > 0 ? Math.round((current / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - current);
      if (nextCount > limit) {
        allowed = false;
        code = 'QUOTA_EXCEEDED';
        message = `Monthly browser run limit reached (${current}/${limit}) on ${resolved.effectivePlanCode} plan`;
      }
      break;
    }
    case 'statusPages': {
      limit = ent.maxStatusPages;
      if (currentCount == null && db.statusPage?.count) {
        current = await db.statusPage.count({ where: { organizationId } });
      }
      const nextCount = current + (requestedValue ?? 1);
      percentUsed = limit > 0 ? Math.round((current / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - current);
      if (nextCount > limit) {
        allowed = false;
        message = `Status page limit reached (${current}/${limit}) on ${resolved.effectivePlanCode} plan`;
      }
      break;
    }
    case 'members': {
      limit = ent.maxMembers;
      if (currentCount == null && db.membership?.count) {
        current = await db.membership.count({ where: { organizationId } });
      }
      const nextCount = current + (requestedValue ?? 1);
      percentUsed = limit > 0 ? Math.round((current / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - current);
      if (nextCount > limit) {
        allowed = false;
        message = `Member limit reached (${current}/${limit}) on ${resolved.effectivePlanCode} plan`;
      }
      break;
    }
    case 'customDomains': {
      limit = ent.customDomains ? ent.maxCustomDomains : 0;
      if (!ent.customDomains || limit <= 0) {
        allowed = false;
        percentUsed = 100;
        remaining = 0;
        message = `Custom domains are not enabled on ${resolved.effectivePlanCode} plan`;
      } else {
        const nextCount = current + (requestedValue ?? 1);
        percentUsed = Math.round((current / limit) * 1000) / 10;
        remaining = Math.max(0, limit - current);
        if (nextCount > limit) {
          allowed = false;
          message = `Custom domain limit reached (${current}/${limit}) on ${resolved.effectivePlanCode} plan`;
        }
      }
      break;
    }
    case 'sso': {
      limit = ent.ssoEnabled ? 1 : 0;
      if (!ent.ssoEnabled) {
        allowed = false;
        percentUsed = 100;
        remaining = 0;
        message = `SSO is not enabled on ${resolved.effectivePlanCode} plan`;
      }
      break;
    }
    case 'ingestBytes': {
      isQuotaResource = true;
      limit = ent.ingestBytesPerMonth;
      const monthly = await getOrgMonthlyUsage(db, organizationId, { redis, now });
      current = monthly.totals.ingestBytes;
      const nextTotal = current + Number(requestedValue ?? 0);
      percentUsed = limit > 0 ? Math.round((nextTotal / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - current);
      if (nextTotal > limit) {
        if (resolved.isInGracePeriod) {
          // Graceful degradation: allow existing ingestion during grace window with 100% warning
          allowed = true;
        } else {
          allowed = false;
          code = 'QUOTA_EXCEEDED';
          message = `Monthly ingest byte quota exceeded (${current}/${limit})`;
        }
      }
      break;
    }
    case 'aiTokens': {
      isQuotaResource = true;
      limit = ent.aiTokensPerMonth;
      const monthly = await getOrgMonthlyUsage(db, organizationId, { redis, now });
      current = monthly.totals.aiTokens;
      const nextTotal = current + Number(requestedValue ?? 0);
      percentUsed = limit > 0 ? Math.round((nextTotal / limit) * 1000) / 10 : 100;
      remaining = Math.max(0, limit - current);
      if (nextTotal > limit) {
        if (resolved.isInGracePeriod) {
          allowed = true;
        } else {
          allowed = false;
          code = 'QUOTA_EXCEEDED';
          message = `Monthly AI token quota exceeded (${current}/${limit})`;
        }
      }
      break;
    }
    default:
      break;
  }

  // Graceful degradation for creation of new resources during grace period:
  // existing checks/services keep running, but creating new ones is paused during grace.
  if (resolved.isInGracePeriod && ['services', 'workflows', 'statusPages'].includes(resource)) {
    allowed = false;
    code = 'GRACE_PERIOD_RESTRICTED';
    message = `Organization is in a grace period: existing resources remain active, but creating new ${resource} is paused until quota or plan is updated.`;
  }

  const warningLevel = percentUsed >= 100 ? '100%' : percentUsed >= 80 ? '80%' : null;

  const result = {
    allowed,
    resource,
    code: allowed ? null : code,
    message: allowed ? null : message,
    limit,
    current,
    remaining,
    percentUsed,
    warningLevel,
    gracePeriodActive: resolved.isInGracePeriod,
    effectivePlanCode: resolved.effectivePlanCode,
    resolved,
  };

  if (!allowed && throwOnDeny) {
    const details = {
      resource,
      limit,
      current,
      remaining,
      percentUsed,
      gracePeriodActive: resolved.isInGracePeriod,
      plan: resolved.effectivePlanCode,
    };
    if (isQuotaResource) {
      throw new QuotaExceededError(message, details);
    }
    throw new PlanLimitError(message, details, code);
  }

  return result;
}
