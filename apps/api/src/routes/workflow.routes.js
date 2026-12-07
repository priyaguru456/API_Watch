import { Router } from 'express';
import {
  createWorkflowSchema,
  updateWorkflowSchema,
  testWorkflowRunSchema,
  NotFoundError,
} from '@apiwatch/shared';
import { prisma } from '@apiwatch/db';
import { executeWorkflow } from '../../../worker/src/workflows/workflow-engine.js';
import { createRequireAuthMiddleware, createResolveOrgMiddleware } from '../middleware/auth.js';
import { requireEntitlement } from '../middleware/entitlements.js';

export function createWorkflowRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  // Use auth & org resolution on all routes
  router.use(requireAuth, resolveOrg);

  /**
   * GET /api/v1/workflows
   * Lists workflows scoped to the active tenant organization.
   */
  router.get('/', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const workflows = await db.workflow.findMany({
        where: { organizationId },
        include: { runs: true },
      });

      res.json({
        success: true,
        workflows,
        total: workflows.length,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/workflows
   * Creates a new multi-step workflow.
   */
  router.post('/', requireEntitlement('workflows', { db }), async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = createWorkflowSchema.parse(req.body);

      const workflow = await db.workflow.create({
        data: {
          organizationId,
          ...validated,
        },
      });

      res.status(201).json({
        success: true,
        workflow,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/workflows/test-run
   * Performs an immediate live test run of workflow steps without saving.
   */
  router.post('/test-run', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = testWorkflowRunSchema.parse(req.body);

      const ephemeralWorkflow = {
        id: 'test-workflow-ephemeral',
        isEphemeral: true,
        organizationId,
        name: 'Test Workflow Run',
        steps: validated.steps,
        variables: validated.variables || {},
        authConfig: validated.authConfig || null,
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
      };

      const outcome = await executeWorkflow(ephemeralWorkflow, {
        db,
        region: req.body.region || 'us-east-1',
        requestFn: req.app?.locals?.requestFn,
      });

      let stepResults = [];
      if (outcome.run?.id) {
        stepResults = await db.stepResult.findMany({
          where: { runId: outcome.run.id, organizationId },
        });
      }

      res.json({
        success: outcome.isSuccess,
        run: outcome.run,
        stepResults,
        failingStep: outcome.failingStep,
        failingStepName: outcome.failingStepName,
        errorMessage: outcome.errorMessage,
        variables: outcome.variables,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/workflows/:id
   * Retrieves a single workflow by ID.
   */
  router.get('/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const workflow = await db.workflow.findUnique({
        where: { id: req.params.id },
        include: { runs: true },
      });

      if (!workflow || workflow.organizationId !== organizationId) {
        throw new NotFoundError('Workflow not found');
      }

      res.json({
        success: true,
        workflow,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /api/v1/workflows/:id
   * Updates workflow configuration.
   */
  router.patch('/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = updateWorkflowSchema.parse(req.body);

      const existing = await db.workflow.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Workflow not found');
      }

      const updated = await db.workflow.update({
        where: { id: req.params.id },
        data: validated,
      });

      res.json({
        success: true,
        workflow: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /api/v1/workflows/:id
   * Deletes a workflow.
   */
  router.delete('/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const existing = await db.workflow.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Workflow not found');
      }

      await db.workflow.delete({
        where: { id: req.params.id },
      });

      res.json({
        success: true,
        message: 'Workflow deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/workflows/:id/run
   * Manually executes a saved workflow and records the run.
   */
  router.post('/:id/run', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const workflow = await db.workflow.findUnique({
        where: { id: req.params.id },
      });

      if (!workflow || workflow.organizationId !== organizationId) {
        throw new NotFoundError('Workflow not found');
      }

      const outcome = await executeWorkflow(workflow, {
        db,
        region: req.body.region || (workflow.regions && workflow.regions[0]) || 'us-east-1',
      });

      const stepResults = await db.stepResult.findMany({
        where: { runId: outcome.run.id, organizationId },
      });

      res.json({
        success: outcome.isSuccess,
        run: outcome.run,
        stepResults,
        failingStep: outcome.failingStep,
        failingStepName: outcome.failingStepName,
        errorMessage: outcome.errorMessage,
        incident: outcome.incident,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/workflows/:id/runs
   * Lists runs for a specific workflow.
   */
  router.get('/:id/runs', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const runs = await db.workflowRun.findMany({
        where: { workflowId: req.params.id, organizationId },
        include: { stepResults: true },
      });

      res.json({
        success: true,
        runs,
        total: runs.length,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/workflows/runs/:runId
   * Retrieves detailed run with all step results.
   */
  router.get('/runs/:runId', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const run = await db.workflowRun.findUnique({
        where: { id: req.params.runId },
        include: { stepResults: true, workflow: true },
      });

      if (!run || run.organizationId !== organizationId) {
        throw new NotFoundError('Workflow run not found');
      }

      res.json({
        success: true,
        run,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export const workflowRouter = createWorkflowRouter();

