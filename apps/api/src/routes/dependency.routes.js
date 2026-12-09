import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createServiceDependencySchema,
  updateServiceDependencySchema,
  dependencyGraphQuerySchema,
  bulkImportDependenciesSchema,
  computeBlastRadius,
  findDependencyPaths,
  NotFoundError,
  BadRequestError,
  ConflictError,
} from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import {
  getDependencyGraph,
  recomputeOrgHealthPropagation,
} from '../services/dependency.service.js';

/**
 * Parses CSV lines into dependency import rows.
 */
export function parseDependenciesCsv(csvContent) {
  if (!csvContent || typeof csvContent !== 'string') {
    throw new BadRequestError('CSV content is required');
  }

  const lines = csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length < 2) {
    throw new BadRequestError('CSV must contain a header row and at least one data row');
  }

  const parseRow = (line) => {
    const fields = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        fields.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    fields.push(current.trim());
    return fields;
  };

  const headers = parseRow(lines[0]).map((h) => h.trim());
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseRow(lines[i]);
    if (values.length === 0 || (values.length === 1 && !values[0])) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      const val = values[idx];
      if (val !== undefined && val !== '') {
        obj[h] = val;
      }
    });
    rows.push(obj);
  }

  return rows;
}

export function createDependencyRouter({
  db = prisma,
  auditService = createAuditService({ db }),
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  /**
   * Validates that both fromServiceId and toServiceId exist and belong to `organizationId`.
   */
  async function assertSameOrgServices(organizationId, fromServiceId, toServiceId) {
    if (fromServiceId === toServiceId) {
      throw new BadRequestError('A service cannot depend on itself');
    }

    const [fromSvc, toSvc] = await Promise.all([
      db.service.findUnique({ where: { id: fromServiceId } }),
      db.service.findUnique({ where: { id: toServiceId } }),
    ]);

    if (!fromSvc || fromSvc.organizationId !== organizationId) {
      throw new NotFoundError('Source service not found in this organization');
    }
    if (!toSvc || toSvc.organizationId !== organizationId) {
      throw new NotFoundError('Target dependency service not found in this organization');
    }

    return { fromSvc, toSvc };
  }

  // ==========================================
  // GET /graph - Full dependency graph + analysis + time travel
  // ==========================================
  async function getGraphHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const query = dependencyGraphQuerySchema.parse(req.query);

      const graph = await getDependencyGraph({
        db,
        organizationId,
        environment: query.environment || null,
        serviceGroupId: query.serviceGroupId || null,
        at: query.at || null,
      });

      res.status(200).json({
        success: true,
        ...graph,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // GET /blast-radius/:serviceId - Reverse reachability ("what breaks if X fails")
  // ==========================================
  async function getBlastRadiusHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { serviceId } = req.params;

      const targetService = await db.service.findUnique({ where: { id: serviceId } });
      if (!targetService || targetService.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      const [services, dependencies] = await Promise.all([
        db.service.findMany({ where: { organizationId } }),
        db.serviceDependency.findMany({ where: { organizationId } }),
      ]);

      const blastRadius = computeBlastRadius(serviceId, services, dependencies);

      res.status(200).json({
        success: true,
        service: {
          id: targetService.id,
          name: targetService.name,
          criticality: targetService.criticality,
          environment: targetService.environment,
          status: targetService.status,
          effectiveStatus: targetService.effectiveStatus || targetService.status,
        },
        ...blastRadius,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // GET /paths - Dependency paths between two services
  // ==========================================
  async function getPathsHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { from, to } = req.query;

      if (!from || !to) {
        throw new BadRequestError('Both "from" and "to" service IDs are required');
      }

      await assertSameOrgServices(organizationId, String(from), String(to));

      const [services, dependencies] = await Promise.all([
        db.service.findMany({ where: { organizationId } }),
        db.serviceDependency.findMany({ where: { organizationId } }),
      ]);

      const result = findDependencyPaths(String(from), String(to), services, dependencies);

      res.status(200).json({
        success: true,
        fromServiceId: from,
        toServiceId: to,
        ...result,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // GET / - List dependencies
  // ==========================================
  async function listDependenciesHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { fromServiceId, toServiceId, type, strength, source } = req.query;

      const where = { organizationId };
      if (fromServiceId) where.fromServiceId = String(fromServiceId);
      if (toServiceId) where.toServiceId = String(toServiceId);
      if (type) where.type = String(type);
      if (strength) where.strength = String(strength);
      if (source) where.source = String(source);

      const dependencies = await db.serviceDependency.findMany({
        where,
        include: {
          fromService: true,
          toService: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      res.status(200).json({
        success: true,
        dependencies,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // POST / - Create a dependency edge
  // ==========================================
  async function createDependencyHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const data = createServiceDependencySchema.parse(req.body);

      await assertSameOrgServices(organizationId, data.fromServiceId, data.toServiceId);

      const existing = await db.serviceDependency.findUnique({
        where: {
          organizationId_fromServiceId_toServiceId: {
            organizationId,
            fromServiceId: data.fromServiceId,
            toServiceId: data.toServiceId,
          },
        },
      });

      if (existing) {
        throw new ConflictError('Dependency between these two services already exists');
      }

      const dependency = await db.serviceDependency.create({
        data: {
          organizationId,
          fromServiceId: data.fromServiceId,
          toServiceId: data.toServiceId,
          type: data.type,
          strength: data.strength,
          source: data.source,
          confidence: data.confidence,
          lastSeenAt: data.lastSeenAt ? new Date(data.lastSeenAt) : new Date(),
          metadata: data.metadata || null,
        },
        include: {
          fromService: true,
          toService: true,
        },
      });

      await recomputeOrgHealthPropagation({ db, organizationId });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service_dependency.create',
        target: { type: 'service_dependency', id: dependency.id },
        details: {
          fromServiceId: data.fromServiceId,
          toServiceId: data.toServiceId,
          type: data.type,
          strength: data.strength,
        },
      });

      res.status(201).json({
        success: true,
        dependency,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // PATCH /:id - Update a dependency edge
  // ==========================================
  async function updateDependencyHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const data = updateServiceDependencySchema.parse(req.body);

      const existing = await db.serviceDependency.findUnique({ where: { id } });
      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service dependency not found');
      }

      const dependency = await db.serviceDependency.update({
        where: { id },
        data: {
          ...(data.type !== undefined ? { type: data.type } : {}),
          ...(data.strength !== undefined ? { strength: data.strength } : {}),
          ...(data.source !== undefined ? { source: data.source } : {}),
          ...(data.confidence !== undefined ? { confidence: data.confidence } : {}),
          ...(data.lastSeenAt !== undefined ? { lastSeenAt: new Date(data.lastSeenAt) } : {}),
          ...(data.metadata !== undefined ? { metadata: data.metadata } : {}),
        },
        include: {
          fromService: true,
          toService: true,
        },
      });

      await recomputeOrgHealthPropagation({ db, organizationId });

      res.status(200).json({
        success: true,
        dependency,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // DELETE /:id - Delete a dependency edge
  // ==========================================
  async function deleteDependencyHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const existing = await db.serviceDependency.findUnique({ where: { id } });
      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service dependency not found');
      }

      await db.serviceDependency.delete({ where: { id } });
      await recomputeOrgHealthPropagation({ db, organizationId });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service_dependency.delete',
        target: { type: 'service_dependency', id },
        details: {
          fromServiceId: existing.fromServiceId,
          toServiceId: existing.toServiceId,
        },
      });

      res.status(200).json({
        success: true,
        deletedId: id,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // POST /import - Bulk import from CSV or JSON
  // ==========================================
  async function bulkImportHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const payload = bulkImportDependenciesSchema.parse(req.body);

      let rows = [];
      if (payload.format === 'csv') {
        if (typeof payload.data !== 'string') {
          throw new BadRequestError('CSV import requires string data');
        }
        rows = parseDependenciesCsv(payload.data);
      } else {
        if (!Array.isArray(payload.data)) {
          throw new BadRequestError('JSON import requires an array of dependencies');
        }
        rows = payload.data;
      }

      const orgServices = await db.service.findMany({ where: { organizationId } });
      const byId = new Map(orgServices.map((s) => [s.id, s]));
      const byName = new Map(orgServices.map((s) => [s.name.toLowerCase(), s]));

      const imported = [];
      const errors = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          const fromSvc =
            (row.fromServiceId && byId.get(row.fromServiceId)) ||
            (row.fromServiceName && byName.get(String(row.fromServiceName).toLowerCase())) ||
            (row.from && (byId.get(row.from) || byName.get(String(row.from).toLowerCase())));

          const toSvc =
            (row.toServiceId && byId.get(row.toServiceId)) ||
            (row.toServiceName && byName.get(String(row.toServiceName).toLowerCase())) ||
            (row.to && (byId.get(row.to) || byName.get(String(row.to).toLowerCase())));

          if (!fromSvc || !toSvc) {
            throw new NotFoundError(
              `Row ${i + 1}: Source or target service not found in this organization`
            );
          }

          const validated = createServiceDependencySchema.parse({
            fromServiceId: fromSvc.id,
            toServiceId: toSvc.id,
            type: (row.type || 'SYNC').toUpperCase(),
            strength: (row.strength || 'HARD').toUpperCase(),
            source: (row.source || 'IMPORT').toUpperCase(),
            confidence: row.confidence !== undefined ? Number(row.confidence) : 1.0,
          });

          const dep = await db.serviceDependency.upsert({
            where: {
              organizationId_fromServiceId_toServiceId: {
                organizationId,
                fromServiceId: validated.fromServiceId,
                toServiceId: validated.toServiceId,
              },
            },
            create: {
              organizationId,
              ...validated,
              lastSeenAt: new Date(),
            },
            update: {
              type: validated.type,
              strength: validated.strength,
              source: validated.source,
              confidence: validated.confidence,
              lastSeenAt: new Date(),
            },
          });

          imported.push(dep);
        } catch (rowErr) {
          errors.push({ row: i + 1, message: rowErr.message });
        }
      }

      if (imported.length > 0) {
        await recomputeOrgHealthPropagation({ db, organizationId });
      }

      res.status(200).json({
        success: true,
        importedCount: imported.length,
        errorCount: errors.length,
        dependencies: imported,
        errors,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // POST /propagate - Recompute health propagation
  // ==========================================
  async function propagateHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const result = await recomputeOrgHealthPropagation({ db, organizationId });
      res.status(200).json({
        success: true,
        updatedCount: result.updated.length,
        results: result.results,
      });
    } catch (err) {
      next(err);
    }
  }

  // Mount routes (specific static paths before /:id)
  router.get(
    '/graph',
    requireAuth,
    resolveOrg,
    requirePermission('services:read'),
    getGraphHandler
  );
  router.get(
    '/blast-radius/:serviceId',
    requireAuth,
    resolveOrg,
    requirePermission('services:read'),
    getBlastRadiusHandler
  );
  router.get(
    '/paths',
    requireAuth,
    resolveOrg,
    requirePermission('services:read'),
    getPathsHandler
  );
  router.post(
    '/import',
    requireAuth,
    resolveOrg,
    requirePermission('services:create'),
    bulkImportHandler
  );
  router.post(
    '/propagate',
    requireAuth,
    resolveOrg,
    requirePermission('services:update'),
    propagateHandler
  );

  router.get(
    '/',
    requireAuth,
    resolveOrg,
    requirePermission('services:read'),
    listDependenciesHandler
  );
  router.post(
    '/',
    requireAuth,
    resolveOrg,
    requirePermission('services:create'),
    createDependencyHandler
  );
  router.patch(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('services:update'),
    updateDependencyHandler
  );
  router.delete(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('services:delete'),
    deleteDependencyHandler
  );

  return router;
}
