import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  ACTION_TYPES,
  AUTOMATION_RECIPES,
  BadRequestError,
  DESTRUCTIVE_ACTION_TYPES,
  EVENT_CATALOG,
  ForbiddenError,
  NotFoundError,
  TRIGGER_TYPES,
  hasDestructiveActions,
  validateConditionAst,
} from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requireRole,
} from '../middleware/auth.js';
import { createAuditService } from '../services/audit.service.js';
import { AutomationEngine } from '../../../worker/src/automations/automation-engine.js';

export function createAutomationRouter(options = {}) {
  const router = Router();
  const db = options.db || prisma;
  const auditService = options.auditService || createAuditService({ db });
  const engine = options.automationEngine || new AutomationEngine({ db });

  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth, resolveOrg);

  // Static metadata endpoints (must be before /:id)
  router.get('/recipes', (_req, res) => {
    res.json({ recipes: AUTOMATION_RECIPES });
  });

  router.get('/catalog', (_req, res) => {
    res.json({
      events: EVENT_CATALOG,
      triggers: Object.values(TRIGGER_TYPES),
      actions: Object.values(ACTION_TYPES),
      destructiveActions: Array.from(DESTRUCTIVE_ACTION_TYPES),
    });
  });

  router.get('/settings/kill-switch', async (_req, res, next) => {
    try {
      const setting = await db.automationSetting.findUnique({ where: { key: 'global' } });
      const active =
        process.env.AUTOMATION_KILL_SWITCH === 'true' || Boolean(setting?.value?.killSwitch);
      res.json({
        killSwitch: active,
        updatedBy: setting?.updatedBy || null,
        updatedAt: setting?.updatedAt || null,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put(
    '/settings/kill-switch',
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const killSwitch = Boolean(req.body?.killSwitch);
        const setting = await db.automationSetting.upsert({
          where: { key: 'global' },
          create: {
            key: 'global',
            value: { killSwitch },
            updatedBy: req.user.id,
          },
          update: {
            value: { killSwitch },
            updatedBy: req.user.id,
          },
        });
        await auditService.log({
          organizationId: req.organizationId,
          actorUserId: req.user.id,
          action: killSwitch ? 'AUTOMATION_KILL_SWITCH_ENABLED' : 'AUTOMATION_KILL_SWITCH_DISABLED',
          resourceType: 'automation_setting',
          resourceId: 'global',
          metadata: { killSwitch },
        });
        res.json({
          killSwitch: Boolean(setting.value?.killSwitch),
          updatedBy: setting.updatedBy,
          updatedAt: setting.updatedAt,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Executions list (supports ?status=FAILED&automationId=...)
  router.get('/executions', async (req, res, next) => {
    try {
      const where = { organizationId: req.organizationId };
      if (req.query.status) where.status = String(req.query.status);
      if (req.query.automationId) where.automationId = String(req.query.automationId);
      const executions = await db.automationExecution.findMany({
        where,
        include: { actionLogs: true, automation: true, approvals: true },
        orderBy: { createdAt: 'desc' },
        take: Math.min(Number(req.query.limit || 50), 200),
      });
      res.json({ executions });
    } catch (err) {
      next(err);
    }
  });

  // Re-run failed execution
  router.post(
    '/executions/:executionId/rerun',
    requireRole('OWNER', 'ADMIN', 'ENGINEER'),
    async (req, res, next) => {
      try {
        const existing = await db.automationExecution.findUnique({
          where: { id: req.params.executionId },
        });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Automation execution not found');
        }
        const result = await engine.rerunExecution(existing.id);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Approvals list & decision
  router.get('/approvals', async (req, res, next) => {
    try {
      const where = { organizationId: req.organizationId };
      if (req.query.status) where.status = String(req.query.status);
      const approvals = await db.automationApproval.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });
      res.json({ approvals });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/approvals/expire',
    requireRole('OWNER', 'ADMIN', 'ENGINEER'),
    async (_req, res, next) => {
      try {
        const processed = await engine.processExpiredApprovals(new Date());
        res.json({ processedCount: processed.length, results: processed });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/approvals/:approvalId/decide',
    requireRole('OWNER', 'ADMIN', 'ENGINEER'),
    async (req, res, next) => {
      try {
        const approval = await db.automationApproval.findUnique({
          where: { id: req.params.approvalId },
        });
        if (!approval || approval.organizationId !== req.organizationId) {
          throw new NotFoundError('Approval not found');
        }
        const decision = String(req.body?.decision || '').toUpperCase();
        if (!['APPROVED', 'REJECTED'].includes(decision)) {
          throw new BadRequestError('decision must be APPROVED or REJECTED');
        }
        const result = await engine.resolveApproval(approval.id, {
          decision,
          decidedBy: req.user.id,
          note: req.body?.note || null,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // List automations
  router.get('/', async (req, res, next) => {
    try {
      const automations = await db.automation.findMany({
        where: { organizationId: req.organizationId },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ automations });
    } catch (err) {
      next(err);
    }
  });

  // Install from recipe
  router.post(
    '/from-recipe/:recipeId',
    requireRole('OWNER', 'ADMIN', 'ENGINEER'),
    async (req, res, next) => {
      try {
        const recipe = AUTOMATION_RECIPES.find((r) => r.id === req.params.recipeId);
        if (!recipe) {
          throw new NotFoundError('Recipe not found');
        }
        if (hasDestructiveActions(recipe.actions) && !['OWNER', 'ADMIN'].includes(req.orgRole)) {
          throw new ForbiddenError('Automations with destructive actions require ADMIN or OWNER role');
        }
        const created = await db.$transaction(async (tx) => {
          const auto = await tx.automation.create({
            data: {
              organizationId: req.organizationId,
              name: req.body?.name || recipe.name,
              description: recipe.description,
              trigger: recipe.trigger,
              conditions: recipe.conditions,
              actions: recipe.actions,
              enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : true,
              dryRun: Boolean(req.body?.dryRun),
              version: 1,
              ownerId: req.user.id,
              recipeId: recipe.id,
            },
          });
          await tx.automationVersion.create({
            data: {
              automationId: auto.id,
              organizationId: req.organizationId,
              version: 1,
              name: auto.name,
              trigger: auto.trigger,
              conditions: auto.conditions,
              actions: auto.actions,
              dryRun: auto.dryRun,
              changedBy: req.user.id,
              changeNote: `Created from recipe "${recipe.id}"`,
            },
          });
          return auto;
        });
        res.status(201).json({ automation: created });
      } catch (err) {
        next(err);
      }
    }
  );

  // Create automation
  router.post(
    '/',
    requireRole('OWNER', 'ADMIN', 'ENGINEER'),
    async (req, res, next) => {
      try {
        const { name, description, trigger, conditions = null, actions = [], enabled = true, dryRun = false } =
          req.body || {};

        if (!name || typeof name !== 'string' || !name.trim()) {
          throw new BadRequestError('Automation name is required');
        }
        if (!trigger || typeof trigger !== 'object' || !trigger.type) {
          throw new BadRequestError('Automation trigger with type is required');
        }
        if (!Array.isArray(actions) || actions.length === 0) {
          throw new BadRequestError('Automation must have at least one action');
        }
        const astCheck = validateConditionAst(conditions);
        if (!astCheck.valid) {
          throw new BadRequestError(`Invalid condition AST: ${astCheck.errors.join('; ')}`);
        }
        if (hasDestructiveActions(actions) && !['OWNER', 'ADMIN'].includes(req.orgRole)) {
          throw new ForbiddenError('Automations with destructive actions require ADMIN or OWNER role');
        }

        const created = await db.$transaction(async (tx) => {
          const auto = await tx.automation.create({
            data: {
              organizationId: req.organizationId,
              name: name.trim(),
              description: description || null,
              trigger,
              conditions,
              actions,
              enabled: Boolean(enabled),
              dryRun: Boolean(dryRun),
              version: 1,
              ownerId: req.user.id,
            },
          });
          await tx.automationVersion.create({
            data: {
              automationId: auto.id,
              organizationId: req.organizationId,
              version: 1,
              name: auto.name,
              trigger: auto.trigger,
              conditions: auto.conditions,
              actions: auto.actions,
              dryRun: auto.dryRun,
              changedBy: req.user.id,
              changeNote: 'Initial version',
            },
          });
          return auto;
        });

        await auditService.log({
          organizationId: req.organizationId,
          actorUserId: req.user.id,
          action: 'AUTOMATION_CREATED',
          resourceType: 'automation',
          resourceId: created.id,
          metadata: { name: created.name, triggerType: trigger.type },
        });

        res.status(201).json({ automation: created });
      } catch (err) {
        next(err);
      }
    }
  );

  // Get single automation
  router.get('/:id', async (req, res, next) => {
    try {
      const automation = await db.automation.findUnique({
        where: { id: req.params.id },
        include: { versions: true, executions: true },
      });
      if (!automation || automation.organizationId !== req.organizationId) {
        throw new NotFoundError('Automation not found');
      }
      res.json({ automation });
    } catch (err) {
      next(err);
    }
  });

  // Update automation (bumps version + records AutomationVersion)
  router.patch(
    '/:id',
    requireRole('OWNER', 'ADMIN', 'ENGINEER'),
    async (req, res, next) => {
      try {
        const existing = await db.automation.findUnique({ where: { id: req.params.id } });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Automation not found');
        }

        const nextActions = req.body.actions ?? existing.actions;
        const nextConditions =
          req.body.conditions !== undefined ? req.body.conditions : existing.conditions;

        const astCheck = validateConditionAst(nextConditions);
        if (!astCheck.valid) {
          throw new BadRequestError(`Invalid condition AST: ${astCheck.errors.join('; ')}`);
        }
        if (hasDestructiveActions(nextActions) && !['OWNER', 'ADMIN'].includes(req.orgRole)) {
          throw new ForbiddenError('Automations with destructive actions require ADMIN or OWNER role');
        }

        const nextVersion = (existing.version || 1) + 1;
        const updated = await db.$transaction(async (tx) => {
          const auto = await tx.automation.update({
            where: { id: existing.id },
            data: {
              name: req.body.name !== undefined ? String(req.body.name).trim() : existing.name,
              description:
                req.body.description !== undefined ? req.body.description : existing.description,
              trigger: req.body.trigger ?? existing.trigger,
              conditions: nextConditions,
              actions: nextActions,
              enabled:
                req.body.enabled !== undefined ? Boolean(req.body.enabled) : existing.enabled,
              dryRun: req.body.dryRun !== undefined ? Boolean(req.body.dryRun) : existing.dryRun,
              version: nextVersion,
            },
          });
          await tx.automationVersion.create({
            data: {
              automationId: auto.id,
              organizationId: req.organizationId,
              version: nextVersion,
              name: auto.name,
              trigger: auto.trigger,
              conditions: auto.conditions,
              actions: auto.actions,
              dryRun: auto.dryRun,
              changedBy: req.user.id,
              changeNote: req.body.changeNote || `Updated to v${nextVersion}`,
            },
          });
          return auto;
        });

        res.json({ automation: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // Toggle enabled
  router.post(
    '/:id/toggle',
    requireRole('OWNER', 'ADMIN', 'ENGINEER'),
    async (req, res, next) => {
      try {
        const existing = await db.automation.findUnique({ where: { id: req.params.id } });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Automation not found');
        }
        const enabled =
          req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !existing.enabled;
        const updated = await db.automation.update({
          where: { id: existing.id },
          data: { enabled },
        });
        res.json({ automation: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // Version history
  router.get('/:id/versions', async (req, res, next) => {
    try {
      const existing = await db.automation.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Automation not found');
      }
      const versions = await db.automationVersion.findMany({
        where: { automationId: existing.id, organizationId: req.organizationId },
        orderBy: { version: 'desc' },
      });
      res.json({ versions });
    } catch (err) {
      next(err);
    }
  });

  // Dry-run against last N events (or provided events)
  router.post(
    '/:id/dry-run',
    requireRole('OWNER', 'ADMIN', 'ENGINEER'),
    async (req, res, next) => {
      try {
        const existing = await db.automation.findUnique({ where: { id: req.params.id } });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Automation not found');
        }
        const events = Array.isArray(req.body?.events) ? req.body.events : null;
        const limit = Math.min(Number(req.body?.limit || 5), 20);
        const results = await engine.dryRunAutomation(existing, events, limit);
        res.json({ results });
      } catch (err) {
        next(err);
      }
    }
  );

  // Delete automation
  router.delete(
    '/:id',
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const existing = await db.automation.findUnique({ where: { id: req.params.id } });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Automation not found');
        }
        await db.automation.delete({ where: { id: existing.id } });
        res.json({ deleted: true, id: existing.id });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export default createAutomationRouter;
