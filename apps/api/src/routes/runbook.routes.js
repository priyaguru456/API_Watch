import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createRunbookSchema,
  updateRunbookSchema,
  reviewRunbookSchema,
  importRunbookMarkdownSchema,
  draftRunbookFromPostmortemsSchema,
  startRunbookSessionSchema,
  updateRunbookStepStateSchema,
  completeRunbookSessionSchema,
  requestRunbookActionApprovalSchema,
  decideRunbookActionApprovalSchema,
  updateRunbookOrgSettingsSchema,
  NotFoundError,
} from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
  requireRole,
} from '../middleware/auth.js';
import {
  listRunbookTemplates,
  listRunbooks,
  getRunbookById,
  createRunbook,
  createRunbookFromTemplate,
  updateRunbook,
  submitRunbookForReview,
  reviewAndPublishRunbook,
  verifyRunbook,
  importRunbookFromMarkdown,
  exportRunbookMarkdown,
  draftRunbookFromPostmortems,
  matchRunbooksForIncident,
} from '../services/runbook.service.js';
import {
  startRunbookSession,
  getRunbookSession,
  listIncidentRunbookSessions,
  updateRunbookStepState,
  executeRunbookQueryStep,
  requestRunbookActionApproval,
  decideRunbookActionApproval,
  completeRunbookSession,
} from '../services/runbook-session.service.js';
import { getRunbookAnalytics } from '../services/runbook-analytics.service.js';

export function createRunbookRouter({
  db = prisma,
  auditService = createAuditService({ db }),
  fetchFn,
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // ==========================================
  // ORG SAFETY SETTINGS (ADMIN-ONLY TOGGLE)
  // ==========================================
  router.get('/settings', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const org = await db.organization.findUnique({ where: { id: req.organizationId } });
      if (!org) throw new NotFoundError('Organization not found');
      res.json({
        success: true,
        settings: {
          runbookActionsEnabled: Boolean(org.runbookActionsEnabled),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/settings', requireRole('OWNER', 'ADMIN'), async (req, res, next) => {
    try {
      const data = updateRunbookOrgSettingsSchema.parse(req.body);
      const updated = await db.organization.update({
        where: { id: req.organizationId },
        data: { runbookActionsEnabled: data.runbookActionsEnabled },
      });

      await auditService.log({
        organizationId: req.organizationId,
        actorId: req.user?.id,
        action: 'RUNBOOK_ACTION_SETTING_UPDATED',
        resourceType: 'organization',
        resourceId: req.organizationId,
        metadata: { runbookActionsEnabled: Boolean(updated.runbookActionsEnabled) },
      });

      res.json({
        success: true,
        settings: {
          runbookActionsEnabled: Boolean(updated.runbookActionsEnabled),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // TEMPLATES, ANALYTICS & MATCHING
  // ==========================================
  router.get('/templates', requirePermission('incidents:read'), (_req, res) => {
    res.json({ success: true, templates: listRunbookTemplates() });
  });

  router.get('/analytics', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const analytics = await getRunbookAnalytics({
        db,
        organizationId: req.organizationId,
      });
      res.json({ success: true, analytics });
    } catch (err) {
      next(err);
    }
  });

  router.get('/match', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      let incident = null;
      if (req.query.incidentId) {
        incident = await db.incident.findUnique({
          where: { id: String(req.query.incidentId) },
        });
        if (!incident || incident.organizationId !== req.organizationId) {
          throw new NotFoundError('Incident not found');
        }
      } else {
        incident = {
          serviceId: req.query.serviceId ? String(req.query.serviceId) : null,
          title: req.query.title ? String(req.query.title) : '',
          summary: req.query.summary ? String(req.query.summary) : '',
          severity: req.query.severity ? String(req.query.severity) : null,
          metadata: req.query.alertRuleId ? { alertRuleId: String(req.query.alertRuleId) } : {},
        };
      }

      const matches = await matchRunbooksForIncident({
        db,
        organizationId: req.organizationId,
        incident,
        alertRuleId: req.query.alertRuleId ? String(req.query.alertRuleId) : null,
        errorMessage: req.query.errorMessage ? String(req.query.errorMessage) : null,
        includeDrafts: req.query.includeDrafts === 'true',
      });
      res.json({ success: true, matches });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // SESSIONS & EXECUTION
  // ==========================================
  router.post('/sessions', requirePermission('incidents:update'), async (req, res, next) => {
    try {
      const data = startRunbookSessionSchema.parse(req.body);
      const session = await startRunbookSession({
        db,
        organizationId: req.organizationId,
        userId: req.user?.id,
        incidentId: data.incidentId,
        runbookId: data.runbookId,
        notes: data.notes,
      });
      res.status(201).json({ success: true, session });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/sessions/incident/:incidentId',
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const sessions = await listIncidentRunbookSessions({
          db,
          organizationId: req.organizationId,
          incidentId: req.params.incidentId,
        });
        res.json({ success: true, sessions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/sessions/:sessionId',
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const session = await getRunbookSession({
          db,
          organizationId: req.organizationId,
          sessionId: req.params.sessionId,
        });
        res.json({ success: true, session });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/sessions/:sessionId/steps/:stepId',
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const data = updateRunbookStepStateSchema.parse(req.body);
        const session = await updateRunbookStepState({
          db,
          organizationId: req.organizationId,
          userId: req.user?.id,
          sessionId: req.params.sessionId,
          stepId: req.params.stepId,
          input: data,
        });
        res.json({ success: true, session });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/sessions/:sessionId/steps/:stepId/query',
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const session = await executeRunbookQueryStep({
          db,
          organizationId: req.organizationId,
          userId: req.user?.id,
          sessionId: req.params.sessionId,
          stepId: req.params.stepId,
        });
        res.json({ success: true, session });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/sessions/:sessionId/steps/:stepId/request-approval',
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const data = requestRunbookActionApprovalSchema.parse(req.body || {});
        const result = await requestRunbookActionApproval({
          db,
          organizationId: req.organizationId,
          userId: req.user?.id,
          sessionId: req.params.sessionId,
          stepId: req.params.stepId,
          reason: data.reason,
        });
        res.status(201).json({ success: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/approvals/:approvalId/decide',
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const data = decideRunbookActionApprovalSchema.parse(req.body);
        const result = await decideRunbookActionApproval({
          db,
          organizationId: req.organizationId,
          userId: req.user?.id,
          approvalId: req.params.approvalId,
          decision: data.decision,
          reason: data.reason,
          auditService,
          fetchFn,
        });
        res.json({ success: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/sessions/:sessionId/complete',
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const data = completeRunbookSessionSchema.parse(req.body || {});
        const session = await completeRunbookSession({
          db,
          organizationId: req.organizationId,
          userId: req.user?.id,
          sessionId: req.params.sessionId,
          outcome: data.outcome,
          notes: data.notes,
        });
        res.json({ success: true, session });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // AUTHORING, TEMPLATES, IMPORT/EXPORT, AI DRAFT
  // ==========================================
  router.get('/', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const runbooks = await listRunbooks({
        db,
        organizationId: req.organizationId,
        status: req.query.status ? String(req.query.status) : null,
        isTemplate: req.query.isTemplate !== undefined ? req.query.isTemplate === 'true' : null,
        serviceId: req.query.serviceId ? String(req.query.serviceId) : null,
        tag: req.query.tag ? String(req.query.tag) : null,
        search: req.query.search ? String(req.query.search) : null,
      });
      res.json({ success: true, runbooks });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requirePermission('incidents:update'), async (req, res, next) => {
    try {
      const data = createRunbookSchema.parse(req.body);
      const runbook = await createRunbook({
        db,
        organizationId: req.organizationId,
        userId: req.user?.id,
        input: data,
      });
      res.status(201).json({ success: true, runbook });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/from-template/:templateKey',
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const runbook = await createRunbookFromTemplate({
          db,
          organizationId: req.organizationId,
          userId: req.user?.id,
          templateKey: req.params.templateKey,
          overrides: req.body || {},
        });
        res.status(201).json({ success: true, runbook });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/import-markdown', requirePermission('incidents:update'), async (req, res, next) => {
    try {
      const data = importRunbookMarkdownSchema.parse(req.body);
      const runbook = await importRunbookFromMarkdown({
        db,
        organizationId: req.organizationId,
        userId: req.user?.id,
        input: data,
      });
      res.status(201).json({ success: true, runbook });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/draft-from-postmortems',
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const data = draftRunbookFromPostmortemsSchema.parse(req.body);
        const runbook = await draftRunbookFromPostmortems({
          db,
          organizationId: req.organizationId,
          userId: req.user?.id,
          input: data,
        });
        res.status(201).json({ success: true, runbook });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/:id', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const runbook = await getRunbookById({
        db,
        organizationId: req.organizationId,
        runbookId: req.params.id,
      });
      res.json({ success: true, runbook });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requirePermission('incidents:update'), async (req, res, next) => {
    try {
      const data = updateRunbookSchema.parse(req.body);
      const runbook = await updateRunbook({
        db,
        organizationId: req.organizationId,
        userId: req.user?.id,
        runbookId: req.params.id,
        input: data,
      });
      res.json({ success: true, runbook });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requirePermission('incidents:update'), async (req, res, next) => {
    try {
      await getRunbookById({
        db,
        organizationId: req.organizationId,
        runbookId: req.params.id,
      });
      await db.runbook.delete({ where: { id: req.params.id } });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/submit-review',
    requirePermission('incidents:update'),
    async (req, res, next) => {
      try {
        const runbook = await submitRunbookForReview({
          db,
          organizationId: req.organizationId,
          runbookId: req.params.id,
        });
        res.json({ success: true, runbook });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/:id/publish', requirePermission('incidents:update'), async (req, res, next) => {
    try {
      const data = reviewRunbookSchema.parse(req.body || {});
      const runbook = await reviewAndPublishRunbook({
        db,
        organizationId: req.organizationId,
        userId: req.user?.id,
        runbookId: req.params.id,
        approved: data.approved,
        reviewNote: data.reviewNote,
      });
      res.json({ success: true, runbook });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/verify', requirePermission('incidents:update'), async (req, res, next) => {
    try {
      const runbook = await verifyRunbook({
        db,
        organizationId: req.organizationId,
        runbookId: req.params.id,
      });
      res.json({ success: true, runbook });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/:id/export-markdown',
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const exported = await exportRunbookMarkdown({
          db,
          organizationId: req.organizationId,
          runbookId: req.params.id,
        });
        res.json({ success: true, ...exported });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
