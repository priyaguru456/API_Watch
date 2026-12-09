import { prisma } from '@apiwatch/db';
import {
  DATA_USE_NOTICE,
  DEFAULT_ANTHROPIC_MODEL,
  generateIncidentInvestigation,
} from '@apiwatch/evidence';
import { assembleIncidentEvidence } from './ai-evidence.service.js';

// In-memory per-org sliding-window rate limiter (requests per minute)
const orgRateWindows = new Map();
const DEFAULT_RATE_LIMIT_PER_MIN = 20;

export function resetAiRateLimits() {
  orgRateWindows.clear();
}

export function checkAndRecordOrgRateLimit(
  organizationId,
  limitPerMin = DEFAULT_RATE_LIMIT_PER_MIN
) {
  const now = Date.now();
  const windowStart = now - 60_000;
  const timestamps = (orgRateWindows.get(organizationId) || []).filter((t) => t > windowStart);
  if (timestamps.length >= limitPerMin) {
    return { allowed: false, remaining: 0, limit: limitPerMin };
  }
  timestamps.push(now);
  orgRateWindows.set(organizationId, timestamps);
  return { allowed: true, remaining: limitPerMin - timestamps.length, limit: limitPerMin };
}

export function estimateCostUsd(inputTokens = 0, outputTokens = 0) {
  // Approximate Claude Sonnet pricing ($3/1M input, $15/1M output)
  return Number(((inputTokens * 3 + outputTokens * 15) / 1_000_000).toFixed(6));
}

export async function getMonthlyTokensUsed({ db = prisma, organizationId }) {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const logs = await db.aiUsageLog.findMany({
    where: {
      organizationId,
      createdAt: { gte: monthStart },
    },
  });
  return logs.reduce((sum, l) => sum + (Number(l.totalTokens) || 0), 0);
}

/**
 * Runs an AI investigation feature ('explain' | 'what_changed' | 'postmortem')
 * with opt-in check, rate limit, monthly token budget, evidence-hash cache,
 * usage logging, and graceful fallback to the plain evidence view.
 */
export async function investigateIncidentWithAi({
  db = prisma,
  organizationId,
  userId,
  incidentId,
  mode = 'explain',
  maxEvidenceTokens = 4000,
  rateLimitPerMin = DEFAULT_RATE_LIMIT_PER_MIN,
  apiKey = process.env.ANTHROPIC_API_KEY,
  model = process.env.ANTHROPIC_MODEL || DEFAULT_ANTHROPIC_MODEL,
  timeoutMs = 15000,
  fetchImpl = globalThis.fetch,
}) {
  const assembled = await assembleIncidentEvidence({
    db,
    organizationId,
    incidentId,
    maxTokens: maxEvidenceTokens,
  });

  if (!assembled) {
    return null;
  }

  const { incident, evidencePack, similarIncidents } = assembled;
  const org = await db.organization.findUnique({ where: { id: organizationId } });

  const buildFallback = (reason, message) => ({
    fallback: true,
    fallbackReason: reason,
    fallbackMessage: message,
    dataUseNotice: DATA_USE_NOTICE,
    aiOptIn: Boolean(org?.aiOptIn),
    evidencePack,
    similarIncidents,
    result: null,
    cached: false,
  });

  if (!org?.aiOptIn) {
    return buildFallback(
      'AI_OPT_IN_REQUIRED',
      'AI Copilot is disabled for this organization. Showing plain evidence view.'
    );
  }

  // Check evidence-hash cache first
  const cachedEntry = await db.aiCacheEntry.findUnique({
    where: {
      organizationId_evidenceHash_feature: {
        organizationId,
        evidenceHash: evidencePack.evidenceHash,
        feature: mode,
      },
    },
  });

  if (cachedEntry && (!cachedEntry.expiresAt || new Date(cachedEntry.expiresAt) > new Date())) {
    await db.aiUsageLog.create({
      data: {
        organizationId,
        userId,
        incidentId,
        feature: mode,
        model: cachedEntry.model || model,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        cached: true,
      },
    });

    return {
      fallback: false,
      dataUseNotice: DATA_USE_NOTICE,
      aiOptIn: true,
      evidencePack,
      similarIncidents,
      result: cachedEntry.responseJson,
      cached: true,
    };
  }

  // Rate limit check
  const rate = checkAndRecordOrgRateLimit(organizationId, rateLimitPerMin);
  if (!rate.allowed) {
    return buildFallback(
      'RATE_LIMIT_EXCEEDED',
      'Organization AI rate limit exceeded. Showing plain evidence view.'
    );
  }

  // Monthly token budget check
  const monthlyUsed = await getMonthlyTokensUsed({ db, organizationId });
  const monthlyBudget = org.aiMonthlyTokenBudget ?? 500000;
  if (monthlyUsed >= monthlyBudget) {
    return buildFallback(
      'TOKEN_BUDGET_EXCEEDED',
      'Monthly AI token budget exhausted for this organization. Showing plain evidence view.'
    );
  }

  if (!apiKey) {
    return buildFallback(
      'AI_NOT_CONFIGURED',
      'Claude API key is not configured on the server. Showing plain evidence view.'
    );
  }

  try {
    const aiResult = await generateIncidentInvestigation({
      incident,
      evidencePack,
      mode,
      apiKey,
      model,
      timeoutMs,
      fetchImpl,
    });

    // Cache by evidenceHash
    await db.aiCacheEntry.upsert({
      where: {
        organizationId_evidenceHash_feature: {
          organizationId,
          evidenceHash: evidencePack.evidenceHash,
          feature: mode,
        },
      },
      create: {
        organizationId,
        incidentId,
        feature: mode,
        evidenceHash: evidencePack.evidenceHash,
        responseJson: aiResult,
        model: aiResult.model || model,
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
      },
      update: {
        responseJson: aiResult,
        model: aiResult.model || model,
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
      },
    });

    await db.aiUsageLog.create({
      data: {
        organizationId,
        userId,
        incidentId,
        feature: mode,
        model: aiResult.model || model,
        inputTokens: aiResult.usage?.inputTokens || 0,
        outputTokens: aiResult.usage?.outputTokens || 0,
        totalTokens: aiResult.usage?.totalTokens || 0,
        estimatedCostUsd: estimateCostUsd(
          aiResult.usage?.inputTokens || 0,
          aiResult.usage?.outputTokens || 0
        ),
        cached: false,
      },
    });

    return {
      fallback: false,
      dataUseNotice: DATA_USE_NOTICE,
      aiOptIn: true,
      evidencePack,
      similarIncidents,
      result: aiResult,
      cached: false,
    };
  } catch (err) {
    return buildFallback(
      err.code || 'AI_UNAVAILABLE',
      `AI service unavailable (${err.message}). Showing plain evidence view.`
    );
  }
}

export async function getOrgAiUsageSummary({ db = prisma, organizationId }) {
  const org = await db.organization.findUnique({ where: { id: organizationId } });
  const logs = await db.aiUsageLog.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
  });
  const toolLogs = await db.aiToolAuditLog.findMany({
    where: { organizationId },
    take: 50,
  });

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthlyLogs = logs.filter((l) => new Date(l.createdAt) >= monthStart);

  const monthlyTokensUsed = monthlyLogs.reduce((s, l) => s + (Number(l.totalTokens) || 0), 0);
  const monthlyBudget = org?.aiMonthlyTokenBudget ?? 500000;
  const totalCostUsd = Number(
    monthlyLogs.reduce((s, l) => s + (Number(l.estimatedCostUsd) || 0), 0).toFixed(4)
  );
  const cacheHits = monthlyLogs.filter((l) => l.cached).length;
  const cacheHitRate = monthlyLogs.length
    ? Number(((cacheHits / monthlyLogs.length) * 100).toFixed(1))
    : 0;

  return {
    aiOptIn: Boolean(org?.aiOptIn),
    monthlyBudget,
    monthlyTokensUsed,
    remainingTokens: Math.max(0, monthlyBudget - monthlyTokensUsed),
    totalRequestsThisMonth: monthlyLogs.length,
    cacheHits,
    cacheHitRate,
    totalCostUsd,
    dataUseNotice: DATA_USE_NOTICE,
    recentUsage: logs.slice(0, 25),
    recentToolCalls: toolLogs.slice(0, 25),
  };
}

export async function requestActionApproval({
  db = prisma,
  auditService,
  organizationId,
  incidentId,
  userId,
  actionType,
  actionText,
  rationale,
  risk = 'HIGH',
}) {
  const record = await db.aiActionApproval.create({
    data: {
      organizationId,
      incidentId,
      actionType,
      actionText,
      rationale,
      risk,
      status: 'PENDING_APPROVAL',
      requestedBy: userId,
      executed: false,
    },
  });

  if (auditService?.log) {
    await auditService.log({
      organizationId,
      actorId: userId,
      action: 'AI_ACTION_APPROVAL_REQUESTED',
      resourceType: 'ai_action_approval',
      resourceId: record.id,
      metadata: { incidentId, actionType, actionText, risk, executed: false },
    });
  }

  return record;
}

export async function approveActionRecord({
  db = prisma,
  auditService,
  organizationId,
  approvalId,
  userId,
  decision = 'APPROVED',
}) {
  const existing = await db.aiActionApproval.findUnique({ where: { id: approvalId } });
  if (!existing || existing.organizationId !== organizationId) {
    return null;
  }

  const updated = await db.aiActionApproval.update({
    where: { id: approvalId },
    data: {
      status: decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
      approvedBy: userId,
      approvedAt: new Date(),
      executed: false, // Never auto-executes
    },
  });

  if (auditService?.log) {
    await auditService.log({
      organizationId,
      actorId: userId,
      action: `AI_ACTION_${updated.status}`,
      resourceType: 'ai_action_approval',
      resourceId: updated.id,
      metadata: {
        incidentId: updated.incidentId,
        actionType: updated.actionType,
        executed: false,
      },
    });
  }

  return updated;
}
