import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';

export const USAGE_METRICS = [
  'checksExecuted',
  'notificationsSent',
  'ingestBytes',
  'aiTokens',
  'apiCalls',
  'reportGenerations',
];

// In-memory fallback buffer when Redis is not connected/provided: Map<`${date}:${orgId}`, Record<string, number>>
const memoryUsageBuffer = new Map();

export function todayUtc(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function bufferKey(organizationId, date) {
  return `${date}:${organizationId}`;
}

function redisHashKey(organizationId, date) {
  return `usage:daily:${date}:${organizationId}`;
}

function isRedisReady(redis) {
  return Boolean(
    redis &&
    typeof redis.hincrby === 'function' &&
    typeof redis.hgetall === 'function' &&
    (!redis.status || redis.status === 'ready' || redis.status === 'connect')
  );
}

/**
 * Increments a usage metric counter in Redis (with in-memory fallback).
 *
 * @param {string} organizationId
 * @param {string} metric
 * @param {number} [amount=1]
 * @param {object} [options]
 * @param {any} [options.redis]
 * @param {string} [options.date]
 */
export async function incrementUsage(organizationId, metric, amount = 1, options = {}) {
  if (!organizationId || !USAGE_METRICS.includes(metric)) return;
  const delta = Math.max(0, Math.trunc(Number(amount) || 0));
  if (delta <= 0) return;

  const date = options.date || todayUtc();
  const redis = options.redis;

  if (isRedisReady(redis)) {
    try {
      const key = redisHashKey(organizationId, date);
      await redis.hincrby(key, metric, delta);
      await redis.expire(key, 60 * 60 * 24 * 7); // 7 day safety TTL
      return;
    } catch {
      // Fall back to memory buffer if Redis fails mid-flight
    }
  }

  const key = bufferKey(organizationId, date);
  const current = memoryUsageBuffer.get(key) || {};
  current[metric] = (current[metric] || 0) + delta;
  memoryUsageBuffer.set(key, current);
}

/**
 * Reads unflushed counters for a given org and date.
 */
export async function getUnflushedUsage(organizationId, options = {}) {
  const date = options.date || todayUtc();
  const redis = options.redis;
  const result = {};
  for (const m of USAGE_METRICS) result[m] = 0;

  if (isRedisReady(redis)) {
    try {
      const raw = await redis.hgetall(redisHashKey(organizationId, date));
      if (raw && typeof raw === 'object') {
        for (const m of USAGE_METRICS) {
          result[m] += Number(raw[m] || 0);
        }
      }
    } catch {
      // ignore and read memory fallback
    }
  }

  const mem = memoryUsageBuffer.get(bufferKey(organizationId, date));
  if (mem) {
    for (const m of USAGE_METRICS) {
      result[m] += Number(mem[m] || 0);
    }
  }

  return result;
}

/**
 * Lists all (organizationId, date) pairs currently holding unflushed counters.
 */
async function listPendingFlushTargets({ redis, date, organizationId } = {}) {
  const targets = new Map(); // `${date}:${orgId}` -> { organizationId, date }

  if (organizationId && date) {
    targets.set(bufferKey(organizationId, date), { organizationId, date });
    return Array.from(targets.values());
  }

  if (isRedisReady(redis) && typeof redis.keys === 'function') {
    try {
      const pattern = date ? `usage:daily:${date}:*` : 'usage:daily:*:*';
      const keys = await redis.keys(pattern);
      for (const k of keys) {
        const parts = k.split(':'); // usage:daily:YYYY-MM-DD:orgId
        if (parts.length >= 4) {
          const d = parts[2];
          const orgId = parts.slice(3).join(':');
          if (!organizationId || orgId === organizationId) {
            targets.set(bufferKey(orgId, d), { organizationId: orgId, date: d });
          }
        }
      }
    } catch {
      // ignore
    }
  }

  for (const k of memoryUsageBuffer.keys()) {
    const idx = k.indexOf(':');
    if (idx > 0) {
      const d = k.slice(0, idx);
      const orgId = k.slice(idx + 1);
      if (date && d !== date) continue;
      if (organizationId && orgId !== organizationId) continue;
      targets.set(k, { organizationId: orgId, date: d });
    }
  }

  return Array.from(targets.values());
}

/**
 * Idempotently flushes Redis/in-memory usage counters to PostgreSQL (`UsageDaily` + `UsageFlushLedger`).
 * If `flushId` is reused for the same `(organizationId, date)`, the ledger prevents double counting.
 */
export async function flushUsageToPostgres({
  db = prisma,
  redis = null,
  date = todayUtc(),
  flushId = null,
  organizationId = null,
} = {}) {
  const targets = await listPendingFlushTargets({ redis, date, organizationId });
  const results = [];

  for (const target of targets) {
    const deltas = await getUnflushedUsage(target.organizationId, { redis, date: target.date });
    const hasNonZero = USAGE_METRICS.some((m) => (deltas[m] || 0) > 0);
    if (!hasNonZero) {
      results.push({
        organizationId: target.organizationId,
        date: target.date,
        flushed: false,
        reason: 'no_pending_usage',
      });
      continue;
    }

    const effectiveFlushId = flushId || crypto.randomUUID();
    const flushKey = `${target.organizationId}:${target.date}:${effectiveFlushId}`;

    const runFlush = async (tx) => {
      const existing = await tx.usageFlushLedger.findUnique({ where: { flushKey } });
      if (existing) {
        return {
          organizationId: target.organizationId,
          date: target.date,
          flushKey,
          flushed: false,
          skipped: true,
          reason: 'already_flushed',
        };
      }

      await tx.usageFlushLedger.create({
        data: {
          flushKey,
          organizationId: target.organizationId,
          date: target.date,
          deltas,
        },
      });

      const incrementUpdate = {};
      const createData = {
        organizationId: target.organizationId,
        date: target.date,
      };
      for (const m of USAGE_METRICS) {
        const val = deltas[m] || 0;
        createData[m] = BigInt(val);
        incrementUpdate[m] = { increment: BigInt(val) };
      }

      await tx.usageDaily.upsert({
        where: {
          organizationId_date: {
            organizationId: target.organizationId,
            date: target.date,
          },
        },
        create: createData,
        update: incrementUpdate,
      });

      return {
        organizationId: target.organizationId,
        date: target.date,
        flushKey,
        flushed: true,
        skipped: false,
        deltas,
      };
    };

    const outcome =
      typeof db.$transaction === 'function'
        ? await db.$transaction((tx) => runFlush(tx))
        : await runFlush(db);

    if (outcome.flushed) {
      // Subtract flushed amounts from Redis/memory so concurrent increments are not lost
      if (isRedisReady(redis)) {
        try {
          const rKey = redisHashKey(target.organizationId, target.date);
          for (const m of USAGE_METRICS) {
            if (deltas[m] > 0) {
              await redis.hincrby(rKey, m, -deltas[m]);
            }
          }
        } catch {
          // ignore
        }
      }
      const mKey = bufferKey(target.organizationId, target.date);
      const mem = memoryUsageBuffer.get(mKey);
      if (mem) {
        for (const m of USAGE_METRICS) {
          mem[m] = Math.max(0, (mem[m] || 0) - (deltas[m] || 0));
        }
        const remaining = USAGE_METRICS.some((m) => (mem[m] || 0) > 0);
        if (!remaining) memoryUsageBuffer.delete(mKey);
        else memoryUsageBuffer.set(mKey, mem);
      }
    }

    results.push(outcome);
  }

  return results;
}

/**
 * Returns monthly usage totals + daily time series for an organization (DB + unflushed today).
 */
export async function getOrgMonthlyUsage(
  db,
  organizationId,
  { redis = null, now = new Date() } = {}
) {
  const yearMonth = now.toISOString().slice(0, 7); // YYYY-MM
  const today = todayUtc(now);

  const rows = db?.usageDaily?.findMany
    ? await db.usageDaily.findMany({
        where: {
          organizationId,
          date: { startsWith: yearMonth },
        },
        orderBy: { date: 'asc' },
      })
    : [];

  const totals = {};
  for (const m of USAGE_METRICS) totals[m] = 0;

  const byDate = new Map();
  for (const r of rows) {
    const entry = { date: r.date };
    for (const m of USAGE_METRICS) {
      const val = Number(r[m] || 0);
      entry[m] = val;
      totals[m] += val;
    }
    byDate.set(r.date, entry);
  }

  // Merge unflushed today counters
  const unflushedToday = await getUnflushedUsage(organizationId, { redis, date: today });
  const todayEntry = byDate.get(today) || {
    date: today,
    checksExecuted: 0,
    notificationsSent: 0,
    ingestBytes: 0,
    aiTokens: 0,
    apiCalls: 0,
    reportGenerations: 0,
  };
  for (const m of USAGE_METRICS) {
    const add = Number(unflushedToday[m] || 0);
    todayEntry[m] += add;
    totals[m] += add;
  }
  byDate.set(today, todayEntry);

  const dailySeries = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));

  return {
    yearMonth,
    today,
    totals,
    dailySeries,
    unflushedToday,
  };
}

/**
 * Computes projected monthly usage and overage against entitlements.
 */
export function computeProjectedOverage(totals, entitlements, now = new Date()) {
  const dayOfMonth = Math.max(1, now.getUTCDate());
  const daysInMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const scale = daysInMonth / dayOfMonth;

  const buildMetricProjection = (used, limit) => {
    const numUsed = Number(used || 0);
    const numLimit = limit != null ? Number(limit) : null;
    const projected = Math.round(numUsed * scale);
    const percentUsed = numLimit && numLimit > 0 ? Math.round((numUsed / numLimit) * 1000) / 10 : 0;
    const projectedOverage = numLimit && numLimit > 0 ? Math.max(0, projected - numLimit) : 0;
    const warningLevel =
      numLimit && numLimit > 0
        ? percentUsed >= 100
          ? '100%'
          : percentUsed >= 80
            ? '80%'
            : null
        : null;

    return {
      used: numUsed,
      limit: numLimit,
      remaining: numLimit != null ? Math.max(0, numLimit - numUsed) : null,
      percentUsed,
      projected,
      projectedOverage,
      warningLevel,
    };
  };

  return {
    dayOfMonth,
    daysInMonth,
    metrics: {
      ingestBytes: buildMetricProjection(totals.ingestBytes, entitlements.ingestBytesPerMonth),
      aiTokens: buildMetricProjection(totals.aiTokens, entitlements.aiTokensPerMonth),
      checksExecuted: buildMetricProjection(totals.checksExecuted, null),
      notificationsSent: buildMetricProjection(totals.notificationsSent, null),
      apiCalls: buildMetricProjection(totals.apiCalls, null),
      reportGenerations: buildMetricProjection(totals.reportGenerations, null),
    },
  };
}

/**
 * Clears the in-memory usage buffer (used in tests).
 */
export function clearMemoryUsageBuffer() {
  memoryUsageBuffer.clear();
}
