import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { NotFoundError, BadRequestError } from '@apiwatch/shared';
import { DATA_USE_NOTICE } from '@apiwatch/evidence';
import { createAuditService } from '../services/audit.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { assembleIncidentEvidence } from '../services/ai-evidence.service.js';
import {
  investigateIncidentWithAi,
  getOrgAiUsageSummary,
  requestActionApproval,
  approveActionRecord,
  checkAndRecordOrgRateLimit,
  getMonthlyTokensUsed,
  estimateCostUsd,
} from '../services/ai-investigation.service.js';
import {
  runCopilotChat,
  runNaturalLanguageAnalytics,
} from '../services/ai-copilot-tools.service.js';

const updateSettingsSchema = z.object({
  aiOptIn: z.boolean().optional(),
  aiMonthlyTokenBudget: z.number().int().min(1000).max(100_000_000).optional(),
});

const investigateSchema = z.object({
  mode: z.enum(['explain', 'what_changed', 'postmortem']).default('explain'),
  maxEvidenceTokens: z.number().int().min(500).max(16000).optional(),
});

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })
    )
    .optional(),
});

const nlAnalyticsSchema = z.object({
  question: z.string().min(2).max(500),
});

const requestActionSchema = z.object({
  actionType: z.enum(['rollback', 'restart', 'scale']),
  actionText: z.string().min(2).max(500),
  rationale: z.string().max(1000).optional(),
  risk: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('HIGH'),
});

const approveActionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']).default('APPROVED'),
});

export function createAiRouter({
  db = prisma,
  auditService = createAuditService({ db }),
  fetchImpl,
  apiKey,
  model,
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  // GET /ai/settings
  router.get(
    '/settings',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const org = await db.organization.findUnique({ where: { id: req.organizationId } });
        if (!org) throw new NotFoundError('Organization not found');
        res.status(200).json({
          success: true,
          settings: {
            aiOptIn: Boolean(org.aiOptIn),
            aiMonthlyTokenBudget: org.aiMonthlyTokenBudget ?? 500000,
            dataUseNotice: DATA_USE_NOTICE,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /ai/settings
  router.patch(
    '/settings',
    requireAuth,
    resolveOrg,
    requirePermission('settings:update'),
    async (req, res, next) => {
      try {
        const data = updateSettingsSchema.parse(req.body);
        const updated = await db.organization.update({
          where: { id: req.organizationId },
          data,
        });
        await auditService.log({
          organizationId: req.organizationId,
          actorId: req.user.id,
          action: 'AI_SETTINGS_UPDATED',
          resourceType: 'organization',
          resourceId: req.organizationId,
          metadata: data,
        });
        res.status(200).json({
          success: true,
          settings: {
            aiOptIn: Boolean(updated.aiOptIn),
            aiMonthlyTokenBudget: updated.aiMonthlyTokenBudget ?? 500000,
            dataUseNotice: DATA_USE_NOTICE,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /ai/usage
  router.get(
    '/usage',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const summary = await getOrgAiUsageSummary({
          db,
          organizationId: req.organizationId,
        });
        res.status(200).json({ success: true, usage: summary });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /ai/incidents/:incidentId/evidence (always works, even if AI disabled)
  router.get(
    '/incidents/:incidentId/evidence',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const assembled = await assembleIncidentEvidence({
          db,
          organizationId: req.organizationId,
          incidentId: req.params.incidentId,
        });
        if (!assembled) throw new NotFoundError('Incident not found');
        res.status(200).json({
          success: true,
          dataUseNotice: DATA_USE_NOTICE,
          evidencePack: assembled.evidencePack,
          similarIncidents: assembled.similarIncidents,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /ai/incidents/:incidentId/investigate
  router.post(
    '/incidents/:incidentId/investigate',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const body = investigateSchema.parse(req.body || {});
        const response = await investigateIncidentWithAi({
          db,
          organizationId: req.organizationId,
          userId: req.user.id,
          incidentId: req.params.incidentId,
          mode: body.mode,
          maxEvidenceTokens: body.maxEvidenceTokens,
          apiKey: apiKey ?? process.env.ANTHROPIC_API_KEY,
          model: model ?? process.env.ANTHROPIC_MODEL,
          fetchImpl,
        });
        if (!response) throw new NotFoundError('Incident not found');
        res.status(200).json({ success: true, ...response });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /ai/incidents/:incidentId/chat
  router.post(
    '/incidents/:incidentId/chat',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const body = chatSchema.parse(req.body);
        const org = await db.organization.findUnique({ where: { id: req.organizationId } });
        if (!org?.aiOptIn) {
          return res.status(200).json({
            success: true,
            fallback: true,
            fallbackReason: 'AI_OPT_IN_REQUIRED',
            reply:
              'AI Copilot is disabled for this organization. Enable AI Copilot in settings to use interactive chat.',
            toolCalls: [],
          });
        }

        const rate = checkAndRecordOrgRateLimit(req.organizationId);
        if (!rate.allowed) {
          return res.status(200).json({
            success: true,
            fallback: true,
            fallbackReason: 'RATE_LIMIT_EXCEEDED',
            reply: 'Rate limit exceeded. Please wait a moment and try again.',
            toolCalls: [],
          });
        }

        const monthlyUsed = await getMonthlyTokensUsed({ db, organizationId: req.organizationId });
        if (monthlyUsed >= (org.aiMonthlyTokenBudget ?? 500000)) {
          return res.status(200).json({
            success: true,
            fallback: true,
            fallbackReason: 'TOKEN_BUDGET_EXCEEDED',
            reply: 'Monthly AI token budget exhausted.',
            toolCalls: [],
          });
        }

        const effectiveKey = apiKey ?? process.env.ANTHROPIC_API_KEY;
        if (!effectiveKey) {
          return res.status(200).json({
            success: true,
            fallback: true,
            fallbackReason: 'AI_NOT_CONFIGURED',
            reply:
              'Claude API key is not configured. Use the plain evidence view or natural-language metrics query.',
            toolCalls: [],
          });
        }

        const chatRes = await runCopilotChat({
          db,
          auditService,
          organizationId: req.organizationId,
          userId: req.user.id,
          permissions: req.permissions || ['*'],
          incidentId: req.params.incidentId,
          message: body.message,
          history: body.history || [],
          apiKey: effectiveKey,
          model: model ?? process.env.ANTHROPIC_MODEL,
          fetchImpl,
        });

        await db.aiUsageLog.create({
          data: {
            organizationId: req.organizationId,
            userId: req.user.id,
            incidentId: req.params.incidentId,
            feature: 'chat',
            model: chatRes.model,
            inputTokens: chatRes.usage.inputTokens,
            outputTokens: chatRes.usage.outputTokens,
            totalTokens: chatRes.usage.totalTokens,
            estimatedCostUsd: estimateCostUsd(
              chatRes.usage.inputTokens,
              chatRes.usage.outputTokens
            ),
            cached: false,
          },
        });

        res.status(200).json({ success: true, fallback: false, ...chatRes });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /ai/analytics/query (natural-language analytics)
  router.post(
    '/analytics/query',
    requireAuth,
    resolveOrg,
    requirePermission('services:read'),
    async (req, res, next) => {
      try {
        const body = nlAnalyticsSchema.parse(req.body);
        const analytics = await runNaturalLanguageAnalytics({
          db,
          auditService,
          organizationId: req.organizationId,
          userId: req.user.id,
          permissions: req.permissions || ['*'],
          question: body.question,
        });
        res.status(200).json({ success: true, ...analytics });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /ai/incidents/:incidentId/actions
  router.get(
    '/incidents/:incidentId/actions',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const approvals = await db.aiActionApproval.findMany({
          where: {
            organizationId: req.organizationId,
            incidentId: req.params.incidentId,
          },
        });
        res.status(200).json({ success: true, actions: approvals });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /ai/incidents/:incidentId/actions/request
  router.post(
    '/incidents/:incidentId/actions/request',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const body = requestActionSchema.parse(req.body);
        const incident = await db.incident.findUnique({ where: { id: req.params.incidentId } });
        if (!incident || incident.organizationId !== req.organizationId) {
          throw new NotFoundError('Incident not found');
        }
        const record = await requestActionApproval({
          db,
          auditService,
          organizationId: req.organizationId,
          incidentId: req.params.incidentId,
          userId: req.user.id,
          ...body,
        });
        res.status(201).json({ success: true, action: record });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /ai/actions/:approvalId/approve
  router.post(
    '/actions/:approvalId/approve',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const body = approveActionSchema.parse(req.body || {});
        if (!req.params.approvalId) throw new BadRequestError('approvalId required');
        const updated = await approveActionRecord({
          db,
          auditService,
          organizationId: req.organizationId,
          approvalId: req.params.approvalId,
          userId: req.user.id,
          decision: body.decision,
        });
        if (!updated) throw new NotFoundError('Action approval not found');
        res.status(200).json({ success: true, action: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
