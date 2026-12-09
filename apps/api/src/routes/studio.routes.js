import { Router } from 'express';
import {
  executeStudioRequestSchema,
  createStudioCollectionSchema,
  updateStudioCollectionSchema,
  createStudioRequestSchema,
  updateStudioRequestSchema,
  createStudioEnvironmentSchema,
  updateStudioEnvironmentSchema,
  promoteToMonitorSchema,
  NotFoundError,
  BadRequestError,
} from '@apiwatch/shared';
import { prisma } from '@apiwatch/db';
import {
  executeStudioRequest,
  importPostmanCollection,
  importOpenApiSpec,
  exportPostmanCollection,
  promoteToMonitor,
} from '../services/studio.service.js';
import { createRequireAuthMiddleware, createResolveOrgMiddleware } from '../middleware/auth.js';

export function createStudioRouter({ db = prisma, vault } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  // Use auth & org resolution on all routes
  router.use(requireAuth, resolveOrg);

  /**
   * POST /api/v1/studio/execute
   * Executes a server-side request through ssrf-guard with per-org rate limits.
   */
  router.post('/execute', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = executeStudioRequestSchema.parse(req.body);

      const outcome = await executeStudioRequest({
        organizationId,
        ...validated,
        db,
        vault,
        requestFn: req.app.locals.requestFn,
      });

      res.json({
        success: outcome.isSuccess,
        ...outcome,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/studio/import/postman
   * Imports a Postman Collection JSON (v2.0 or v2.1).
   */
  router.post('/import/postman', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const postmanJson = req.body.collection || req.body;
      if (!postmanJson || (!postmanJson.info && !postmanJson.item)) {
        throw new BadRequestError('Invalid Postman collection payload: missing info or item');
      }

      const result = await importPostmanCollection(postmanJson, {
        organizationId,
        db,
      });

      res.status(201).json({
        success: true,
        collection: result.collection,
        requestsCount: result.importedRequestsCount,
        requests: result.requests,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/studio/import/openapi
   * Imports an OpenAPI 3.0 / 3.1 specification.
   */
  router.post('/import/openapi', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const spec = req.body.spec || req.body;
      if (!spec || (!spec.openapi && !spec.swagger && !spec.paths)) {
        throw new BadRequestError('Invalid OpenAPI specification payload');
      }

      const result = await importOpenApiSpec(spec, {
        organizationId,
        db,
      });

      res.status(201).json({
        success: true,
        collection: result.collection,
        requestsCount: result.importedRequestsCount,
        requests: result.requests,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/studio/collections
   * Lists studio collections for active tenant.
   */
  router.get('/collections', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const collections = await db.studioCollection.findMany({
        where: { organizationId },
        include: { requests: true },
      });

      res.json({
        success: true,
        collections,
        total: collections.length,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/studio/collections
   * Creates a new collection.
   */
  router.post('/collections', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = createStudioCollectionSchema.parse(req.body);

      const collection = await db.studioCollection.create({
        data: {
          organizationId,
          ...validated,
        },
      });

      res.status(201).json({
        success: true,
        collection,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/studio/collections/:id
   * Retrieves collection by ID with all requests.
   */
  router.get('/collections/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const collection = await db.studioCollection.findUnique({
        where: { id: req.params.id },
        include: { requests: true },
      });

      if (!collection || collection.organizationId !== organizationId) {
        throw new NotFoundError('Collection not found');
      }

      res.json({
        success: true,
        collection,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /api/v1/studio/collections/:id
   * Updates collection metadata.
   */
  router.patch('/collections/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = updateStudioCollectionSchema.parse(req.body);

      const existing = await db.studioCollection.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Collection not found');
      }

      const updated = await db.studioCollection.update({
        where: { id: req.params.id },
        data: validated,
      });

      res.json({
        success: true,
        collection: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /api/v1/studio/collections/:id
   * Deletes collection and all its child requests.
   */
  router.delete('/collections/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const existing = await db.studioCollection.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Collection not found');
      }

      await db.studioCollection.delete({
        where: { id: req.params.id },
      });

      res.json({
        success: true,
        message: 'Collection deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/studio/collections/:id/export
   * Exports collection as Postman Collection v2.1.0 format.
   */
  router.get('/collections/:id/export', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const exported = await exportPostmanCollection(req.params.id, {
        organizationId,
        db,
      });

      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${exported.info?.name || 'collection'}.postman_collection.json"`
      );
      res.json(exported);
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/studio/requests
   * Lists saved requests (with optional collectionId filter).
   */
  router.get('/requests', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const where = { organizationId };

      if (req.query.collectionId) {
        where.collectionId = String(req.query.collectionId);
      }

      const requests = await db.studioRequest.findMany({ where });

      res.json({
        success: true,
        requests,
        total: requests.length,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/studio/requests
   * Saves a new request in Studio.
   */
  router.post('/requests', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = createStudioRequestSchema.parse(req.body);

      const savedRequest = await db.studioRequest.create({
        data: {
          organizationId,
          ...validated,
        },
      });

      res.status(201).json({
        success: true,
        request: savedRequest,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/studio/requests/:id
   * Retrieves saved request by ID.
   */
  router.get('/requests/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const request = await db.studioRequest.findUnique({
        where: { id: req.params.id },
      });

      if (!request || request.organizationId !== organizationId) {
        throw new NotFoundError('Studio request not found');
      }

      res.json({
        success: true,
        request,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /api/v1/studio/requests/:id
   * Updates saved request.
   */
  router.patch('/requests/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = updateStudioRequestSchema.parse(req.body);

      const existing = await db.studioRequest.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Studio request not found');
      }

      const updated = await db.studioRequest.update({
        where: { id: req.params.id },
        data: validated,
      });

      res.json({
        success: true,
        request: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /api/v1/studio/requests/:id
   * Deletes saved request.
   */
  router.delete('/requests/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const existing = await db.studioRequest.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Studio request not found');
      }

      await db.studioRequest.delete({
        where: { id: req.params.id },
      });

      res.json({
        success: true,
        message: 'Request deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/studio/requests/:id/promote-to-monitor
   * POST /api/v1/studio/promote-to-monitor
   * Converts a saved StudioRequest into an active monitored Service in two clicks!
   */
  const handlePromoteToMonitor = async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = promoteToMonitorSchema.parse(req.body);
      const requestId = req.params.id || validated.requestId;

      const service = await promoteToMonitor({
        requestId,
        ...validated,
        organizationId,
        db,
        vault,
      });

      res.status(201).json({
        success: true,
        message: 'Request successfully promoted to monitor',
        service,
      });
    } catch (err) {
      next(err);
    }
  };

  router.post('/requests/:id/promote-to-monitor', handlePromoteToMonitor);
  router.post('/promote-to-monitor', handlePromoteToMonitor);

  /**
   * GET /api/v1/studio/environments
   * Lists studio environments.
   */
  router.get('/environments', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const environments = await db.studioEnvironment.findMany({
        where: { organizationId },
      });

      res.json({
        success: true,
        environments,
        total: environments.length,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/studio/environments
   * Creates a studio environment.
   */
  router.post('/environments', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = createStudioEnvironmentSchema.parse(req.body);

      const environment = await db.studioEnvironment.create({
        data: {
          organizationId,
          ...validated,
        },
      });

      res.status(201).json({
        success: true,
        environment,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /api/v1/studio/environments/:id
   * Updates a studio environment.
   */
  router.patch('/environments/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const validated = updateStudioEnvironmentSchema.parse(req.body);

      const existing = await db.studioEnvironment.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Studio environment not found');
      }

      const updated = await db.studioEnvironment.update({
        where: { id: req.params.id },
        data: validated,
      });

      res.json({
        success: true,
        environment: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /api/v1/studio/environments/:id
   * Deletes a studio environment.
   */
  router.delete('/environments/:id', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const existing = await db.studioEnvironment.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Studio environment not found');
      }

      await db.studioEnvironment.delete({
        where: { id: req.params.id },
      });

      res.json({
        success: true,
        message: 'Environment deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/studio/history
   * Lists studio request execution history.
   */
  router.get('/history', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '50', 10)));

      const history = await db.studioHistory.findMany({
        where: { organizationId },
        take: limit,
      });

      res.json({
        success: true,
        history,
        total: history.length,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /api/v1/studio/history
   * Clears request execution history for active tenant.
   */
  router.delete('/history', async (req, res, next) => {
    try {
      const organizationId = req.organizationId || req.activeTenantOrgId || req.org?.id;

      const deleted = await db.studioHistory.deleteMany({
        where: { organizationId },
      });

      res.json({
        success: true,
        message: 'History cleared',
        deletedCount: deleted.count,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export const studioRouter = createStudioRouter();
