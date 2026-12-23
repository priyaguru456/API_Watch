import { prisma } from '@apiwatch/db';
import { getActiveMetrics, RateLimitError, OrgSuspendedError } from '@apiwatch/shared';
import { resolveOrgEntitlements, checkEntitlement } from '../services/entitlements.service.js';
import { incrementUsage } from '../services/usage-metering.service.js';

// Sliding window store for per-org API rate limiting when Redis is not present
const memoryRateWindow = new Map(); // orgId -> { windowStartMs, count }

/**
 * Attaches RateLimit and Quota response headers.
 */
export function applyRateLimitHeaders(res, { limit, remaining, resetSeconds }) {
  res.setHeader('RateLimit-Limit', String(limit));
  res.setHeader('RateLimit-Remaining', String(Math.max(0, remaining)));
  res.setHeader('RateLimit-Reset', String(resetSeconds));
  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remaining)));
  res.setHeader('X-RateLimit-Reset', String(resetSeconds));
}

export function applyQuotaHeaders(res, checkResult) {
  if (!checkResult) return;
  if (checkResult.limit != null) {
    res.setHeader('X-Quota-Limit', String(checkResult.limit));
  }
  if (checkResult.remaining != null) {
    res.setHeader('X-Quota-Remaining', String(checkResult.remaining));
  }
  if (checkResult.percentUsed != null) {
    res.setHeader('X-Quota-Usage-Percent', String(checkResult.percentUsed));
  }
  if (checkResult.warningLevel) {
    const msg = `${checkResult.warningLevel} quota threshold reached for ${checkResult.resource}`;
    res.setHeader('X-Quota-Warning', msg);
    res.setHeader('Warning', `199 - "${msg}"`);
  }
  if (checkResult.gracePeriodActive) {
    res.setHeader('X-Quota-Grace-Period', 'active');
  }
}

/**
 * Checks per-org API rate limit using a 60s window.
 */
export async function checkOrgRateLimit(
  organizationId,
  limitPerMin,
  { redis = null, nowMs = Date.now() } = {}
) {
  const limit = Math.max(1, Number(limitPerMin || 60));
  const windowSec = 60;
  const bucket = Math.floor(nowMs / (windowSec * 1000));
  const resetSeconds = Math.max(1, (bucket + 1) * windowSec - Math.floor(nowMs / 1000));

  if (redis && typeof redis.incr === 'function' && (!redis.status || redis.status === 'ready')) {
    try {
      const key = `ratelimit:org:${organizationId}:${bucket}`;
      const count = await redis.incr(key);
      if (count === 1 && typeof redis.expire === 'function') {
        await redis.expire(key, windowSec + 5);
      }
      return {
        allowed: count <= limit,
        limit,
        remaining: Math.max(0, limit - count),
        resetSeconds,
        count,
      };
    } catch {
      // fall through to memory window
    }
  }

  const existing = memoryRateWindow.get(organizationId);
  if (!existing || existing.bucket !== bucket) {
    memoryRateWindow.set(organizationId, { bucket, count: 1 });
    return {
      allowed: true,
      limit,
      remaining: limit - 1,
      resetSeconds,
      count: 1,
    };
  }

  existing.count += 1;
  return {
    allowed: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetSeconds,
    count: existing.count,
  };
}

/**
 * Middleware that resolves org entitlements, blocks suspended tenants,
 * enforces per-org API rate limits, emits RateLimit headers, and meters apiCalls.
 */
export function createOrgEntitlementMiddleware(options = {}) {
  const db = options.db || prisma;
  const redis = options.redis || null;

  return async (req, res, next) => {
    if (!req.organizationId) return next();

    try {
      const resolved = await resolveOrgEntitlements(db, req.organizationId);
      if (!resolved) return next();

      req.entitlementsContext = resolved;
      res.setHeader('X-Plan-Code', resolved.effectivePlanCode);

      if (resolved.isSuspended) {
        return next(
          new OrgSuspendedError(resolved.suspendedReason || 'Organization is suspended', {
            organizationId: req.organizationId,
            suspendedAt: resolved.suspendedAt,
          })
        );
      }

      const effectiveRateLimit =
        process.env.NODE_ENV === 'test' && Number(process.env.E2E_ORG_RATE_LIMIT_OVERRIDE) > 0
          ? Number(process.env.E2E_ORG_RATE_LIMIT_OVERRIDE)
          : resolved.entitlements.apiRateLimitPerMin;

      const rl = await checkOrgRateLimit(req.organizationId, effectiveRateLimit, { redis });
      applyRateLimitHeaders(res, rl);

      if (!rl.allowed) {
        getActiveMetrics()?.rateLimitHitsTotal.inc({
          limiter: 'org_api',
          route: req.path || '/api',
        });
        return next(
          new RateLimitError('Organization API rate limit exceeded', {
            limit: rl.limit,
            resetSeconds: rl.resetSeconds,
            plan: resolved.effectivePlanCode,
          })
        );
      }

      incrementUsage(req.organizationId, 'apiCalls', 1, { redis }).catch(() => {});
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Route-level enforcement middleware for a specific entitlement resource.
 */
export function requireEntitlement(resource, options = {}) {
  const db = options.db || prisma;
  const redis = options.redis || null;

  return async (req, res, next) => {
    if (!req.organizationId) return next();
    try {
      const requestedValue =
        typeof options.getRequestedValue === 'function'
          ? options.getRequestedValue(req)
          : (options.requestedValue ?? 1);

      const result = await checkEntitlement({
        db,
        redis,
        organizationId: req.organizationId,
        resource,
        requestedValue,
        throwOnDeny: false,
      });

      applyQuotaHeaders(res, result);

      if (!result.allowed) {
        await checkEntitlement({
          db,
          redis,
          organizationId: req.organizationId,
          resource,
          requestedValue,
          throwOnDeny: true,
        });
      }

      req.lastEntitlementCheck = result;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function clearRateLimitMemory() {
  memoryRateWindow.clear();
}
