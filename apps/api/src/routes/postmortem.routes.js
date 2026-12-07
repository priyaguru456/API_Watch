import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createPostmortemSchema,
  updatePostmortemSchema,
  requestReviewSchema,
  reviewDecisionSchema,
  publicPostmortemUpdateSchema,
  createActionItemSchema,
  updateActionItemSchema,
  createPostmortemCommentSchema,
  NotFoundError,
} from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import {
  assemblePostmortemTimeline,
  generateAiPostmortemDraft,
  createPostmortem,
  getPostmortemById,
  listPostmortems,
  updatePostmortem,
  requestPostmortemReview,
  submitPostmortemReviewDecision,
  publishPostmortem,
  updatePublicPostmortem,
  createActionItem,
  updateActionItem,
  listActionItems,
  getActionItemStats,
  processOverdueActionItemReminders,
  renderPostmortemMarkdown,
  renderPostmortemPdf,
} from '../services/postmortem.service.js';

export function createPostmortemRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // ==========================================
  // ACTION ITEMS (org-wide & stats)
  // ==========================================
  router.get('/action-items', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const items = await listActionItems({
        db,
        organizationId: req.organizationId,
        postmortemId: req.query.postmortemId,
        team: req.query.team,
        status: req.query.status,
        priority: req.query.priority,
        onlyOverdue: req.query.onlyOverdue === 'true',
        limit: req.query.limit ? Number(req.query.limit) : 100,
      });
      res.json({ success: true, actionItems: items });
    } catch (err) {
      next(err);
    }
  });

  router.get('/action-items/stats', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const stats = await getActionItemStats({
        db,
        organizationId: req.organizationId,
      });
      res.json({ success: true, stats });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/action-items/remind-overdue',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const result = await processOverdueActionItemReminders({
          db,
          organizationId: req.organizationId,
        });
        res.json({ success: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/action-items', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const data = createActionItemSchema.parse(req.body);
      const actionItem = await createActionItem({
        db,
        organizationId: req.organizationId,
        data,
      });
      res.status(201).json({ success: true, actionItem });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/action-items/:actionItemId',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const data = updateActionItemSchema.parse(req.body);
        const actionItem = await updateActionItem({
          db,
          organizationId: req.organizationId,
          actionItemId: req.params.actionItemId,
          data,
        });
        res.json({ success: true, actionItem });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/action-items/:actionItemId',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const existing = await db.postmortemActionItem.findUnique({
          where: { id: req.params.actionItemId },
        });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Action item not found');
        }
        await db.postmortemActionItem.delete({ where: { id: existing.id } });
        res.json({ success: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // POSTMORTEMS CRUD & WORKFLOW
  // ==========================================
  router.get('/', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const postmortems = await listPostmortems({
        db,
        organizationId: req.organizationId,
        status: req.query.status,
        serviceId: req.query.serviceId,
        incidentId: req.query.incidentId,
      });
      res.json({ success: true, postmortems });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const input = createPostmortemSchema.parse(req.body);
      const postmortem = await createPostmortem({
        db,
        organizationId: req.organizationId,
        userId: req.user?.id,
        input,
      });
      res.status(201).json({ success: true, postmortem });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:postmortemId', requirePermission('incidents:read'), async (req, res, next) => {
    try {
      const postmortem = await getPostmortemById({
        db,
        organizationId: req.organizationId,
        postmortemId: req.params.postmortemId,
      });
      res.json({ success: true, postmortem });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:postmortemId', requirePermission('incidents:write'), async (req, res, next) => {
    try {
      const data = updatePostmortemSchema.parse(req.body);
      const postmortem = await updatePostmortem({
        db,
        organizationId: req.organizationId,
        postmortemId: req.params.postmortemId,
        data,
      });
      res.json({ success: true, postmortem });
    } catch (err) {
      next(err);
    }
  });

  // Re-assemble timeline from real incident events, notifications, deployments, anomalies
  router.post(
    '/:postmortemId/assemble-timeline',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const pm = await getPostmortemById({
          db,
          organizationId: req.organizationId,
          postmortemId: req.params.postmortemId,
        });
        const incidentIds = (pm.incidents || []).map((pi) => pi.incidentId);
        const timeline = await assemblePostmortemTimeline({
          db,
          organizationId: req.organizationId,
          incidentIds,
        });
        const updated = await updatePostmortem({
          db,
          organizationId: req.organizationId,
          postmortemId: pm.id,
          data: { timeline },
        });
        res.json({ success: true, postmortem: updated, timeline });
      } catch (err) {
        next(err);
      }
    }
  );

  // Optional AI draft from D4
  router.post(
    '/:postmortemId/ai-draft',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const pm = await getPostmortemById({
          db,
          organizationId: req.organizationId,
          postmortemId: req.params.postmortemId,
        });
        const primary = (pm.incidents || []).find((i) => i.isPrimary) || (pm.incidents || [])[0];
        if (!primary) {
          throw new NotFoundError('No linked incident found for AI draft');
        }
        const aiDraft = await generateAiPostmortemDraft({
          db,
          organizationId: req.organizationId,
          userId: req.user?.id,
          incidentId: primary.incidentId,
        });
        if (!aiDraft) {
          throw new NotFoundError('Unable to assemble evidence for AI draft');
        }
        const updated = await db.postmortem.update({
          where: { id: pm.id },
          data: {
            summary: aiDraft.summary || pm.summary,
            impact: aiDraft.impact || pm.impact,
            rootCauseFiveWhys:
              aiDraft.rootCauseFiveWhys?.length > 0
                ? aiDraft.rootCauseFiveWhys
                : pm.rootCauseFiveWhys,
            contributingFactors:
              aiDraft.contributingFactors?.length > 0
                ? aiDraft.contributingFactors
                : pm.contributingFactors,
            detectionAnalysis: aiDraft.detectionAnalysis || pm.detectionAnalysis,
            whatWentWell:
              aiDraft.whatWentWell?.length > 0 ? aiDraft.whatWentWell : pm.whatWentWell,
            whatWentPoorly:
              aiDraft.whatWentPoorly?.length > 0 ? aiDraft.whatWentPoorly : pm.whatWentPoorly,
            lessons: aiDraft.lessons?.length > 0 ? aiDraft.lessons : pm.lessons,
            aiDrafted: true,
            aiDraftNotice: aiDraft.aiDraftNotice,
            aiEvidenceRefs: aiDraft.aiEvidenceRefs,
          },
        });
        const hydrated = await getPostmortemById({
          db,
          organizationId: req.organizationId,
          postmortemId: updated.id,
        });
        res.json({
          success: true,
          postmortem: hydrated,
          aiDraft,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Workflow: Request review
  router.post(
    '/:postmortemId/request-review',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const { reviewerIds } = requestReviewSchema.parse(req.body);
        const postmortem = await requestPostmortemReview({
          db,
          organizationId: req.organizationId,
          postmortemId: req.params.postmortemId,
          reviewerIds,
          requesterName: req.user?.name || req.user?.email || 'Teammate',
        });
        res.json({ success: true, postmortem });
      } catch (err) {
        next(err);
      }
    }
  );

  // Workflow: Approve or Request Changes
  router.post(
    '/:postmortemId/review',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const { status, decisionNote } = reviewDecisionSchema.parse(req.body);
        const postmortem = await submitPostmortemReviewDecision({
          db,
          organizationId: req.organizationId,
          postmortemId: req.params.postmortemId,
          userId: req.user?.id || 'reviewer',
          userName: req.user?.name || req.user?.email || 'Reviewer',
          status,
          decisionNote,
        });
        res.json({ success: true, postmortem });
      } catch (err) {
        next(err);
      }
    }
  );

  // Workflow: Publish internally
  router.post(
    '/:postmortemId/publish',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const postmortem = await publishPostmortem({
          db,
          organizationId: req.organizationId,
          postmortemId: req.params.postmortemId,
          userId: req.user?.id,
        });
        res.json({ success: true, postmortem });
      } catch (err) {
        next(err);
      }
    }
  );

  // Public status page sanitized postmortem
  router.put(
    '/:postmortemId/public',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const data = publicPostmortemUpdateSchema.parse(req.body);
        const postmortem = await updatePublicPostmortem({
          db,
          organizationId: req.organizationId,
          postmortemId: req.params.postmortemId,
          userId: req.user?.id,
          data,
        });
        res.json({ success: true, postmortem });
      } catch (err) {
        next(err);
      }
    }
  );

  // Comments
  router.post(
    '/:postmortemId/comments',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const data = createPostmortemCommentSchema.parse(req.body);
        const pm = await getPostmortemById({
          db,
          organizationId: req.organizationId,
          postmortemId: req.params.postmortemId,
        });
        const comment = await db.postmortemComment.create({
          data: {
            organizationId: req.organizationId,
            postmortemId: pm.id,
            authorId: req.user?.id || null,
            authorName: req.user?.name || req.user?.email || 'Team Member',
            section: data.section,
            body: data.body,
          },
        });
        res.status(201).json({ success: true, comment });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:postmortemId/comments/:commentId',
    requirePermission('incidents:write'),
    async (req, res, next) => {
      try {
        const comment = await db.postmortemComment.update({
          where: { id: req.params.commentId },
          data: {
            resolved: Boolean(req.body.resolved),
          },
        });
        res.json({ success: true, comment });
      } catch (err) {
        next(err);
      }
    }
  );

  // Export Markdown or PDF
  router.get(
    '/:postmortemId/export',
    requirePermission('incidents:read'),
    async (req, res, next) => {
      try {
        const format = String(req.query.format || 'markdown').toLowerCase();
        const postmortem = await getPostmortemById({
          db,
          organizationId: req.organizationId,
          postmortemId: req.params.postmortemId,
        });
        const safeSlug = postmortem.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 60);

        if (format === 'pdf') {
          const pdfBuffer = renderPostmortemPdf(postmortem);
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="postmortem-${safeSlug || postmortem.id}.pdf"`
          );
          return res.status(200).send(pdfBuffer);
        }

        const md = renderPostmortemMarkdown(postmortem);
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="postmortem-${safeSlug || postmortem.id}.md"`
        );
        return res.status(200).send(md);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
