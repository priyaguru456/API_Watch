import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createServiceGroupSchema,
  updateServiceGroupSchema,
  BadRequestError,
  NotFoundError,
  ConflictError,
} from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';

export function createServiceGroupRouter({
  db = prisma,
  auditService = createAuditService({ db }),
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  // List all service groups in organization
  async function listServiceGroupsHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const groups = await db.serviceGroup.findMany({
        where: { organizationId },
        orderBy: { name: 'asc' },
      });

      res.status(200).json({
        success: true,
        serviceGroups: groups,
      });
    } catch (err) {
      next(err);
    }
  }

  // Create a service group
  async function createServiceGroupHandler(req, res, next) {
    try {
      const data = createServiceGroupSchema.parse(req.body);
      const { organizationId } = req;

      const existing = await db.serviceGroup.findUnique({
        where: {
          organizationId_name: {
            organizationId,
            name: data.name,
          },
        },
      });

      if (existing) {
        throw new ConflictError(`Service group "${data.name}" already exists in this organization`);
      }

      const group = await db.serviceGroup.create({
        data: {
          organizationId,
          name: data.name,
          description: data.description || null,
        },
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service_group.create',
        target: { type: 'service_group', id: group.id },
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: { name: group.name },
      });

      res.status(201).json({
        success: true,
        serviceGroup: group,
      });
    } catch (err) {
      next(err);
    }
  }

  // Get single service group
  async function getServiceGroupHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const group = await db.serviceGroup.findUnique({
        where: { id },
      });

      if (!group || group.organizationId !== organizationId) {
        throw new NotFoundError('Service group not found');
      }

      res.status(200).json({
        success: true,
        serviceGroup: group,
      });
    } catch (err) {
      next(err);
    }
  }

  // Update service group
  async function updateServiceGroupHandler(req, res, next) {
    try {
      const data = updateServiceGroupSchema.parse(req.body);
      const { organizationId } = req;
      const { id } = req.params;

      const existing = await db.serviceGroup.findUnique({
        where: { id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service group not found');
      }

      const updated = await db.serviceGroup.update({
        where: { id },
        data: {
          ...(data.name ? { name: data.name } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
        },
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service_group.update',
        target: { type: 'service_group', id: updated.id },
        before: existing,
        after: updated,
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: { name: updated.name },
      });

      res.status(200).json({
        success: true,
        serviceGroup: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  // Delete service group
  async function deleteServiceGroupHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const existing = await db.serviceGroup.findUnique({
        where: { id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service group not found');
      }

      await db.serviceGroup.delete({
        where: { id },
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service_group.delete',
        target: { type: 'service_group', id: existing.id },
        before: existing,
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: { name: existing.name },
      });

      res.status(200).json({
        success: true,
        message: 'Service group deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  }

  // Routes
  router.get(
    '/',
    requireAuth,
    resolveOrg,
    requirePermission('service_groups:read', 'services:read'),
    listServiceGroupsHandler
  );
  router.post(
    '/',
    requireAuth,
    resolveOrg,
    requirePermission('service_groups:create', 'services:create'),
    createServiceGroupHandler
  );
  router.get(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('service_groups:read', 'services:read'),
    getServiceGroupHandler
  );
  router.put(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('service_groups:update', 'services:update'),
    updateServiceGroupHandler
  );
  router.patch(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('service_groups:update', 'services:update'),
    updateServiceGroupHandler
  );
  router.delete(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('service_groups:delete', 'services:delete'),
    deleteServiceGroupHandler
  );

  return router;
}
