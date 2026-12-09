import crypto from 'node:crypto';
import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  batchWidgetQuerySchema,
  createDashboardSchema,
  createShareTokenSchema,
  dashboardImportSchema,
  DASHBOARD_TEMPLATES,
  updateDashboardSchema,
} from '@apiwatch/shared';
import { createRequireAuthMiddleware, createResolveOrgMiddleware } from '../middleware/auth.js';
import { executeBatchedWidgetQueries } from '../services/dashboard-query.service.js';

function getUserId(req) {
  return req.user?.id || req.userId;
}

function canViewDashboard(dashboard, req) {
  if (!dashboard) return false;
  if (dashboard.visibility === 'ORG') return true;
  if (dashboard.ownerId === getUserId(req)) return true;
  if (['OWNER', 'ADMIN'].includes(req.orgRole)) return true;
  if (dashboard.visibility === 'TEAM') {
    // Team members (ENGINEER+) or matching team can view TEAM dashboards
    return ['OWNER', 'ADMIN', 'ENGINEER'].includes(req.orgRole);
  }
  return false;
}

function canEditDashboard(dashboard, req) {
  if (!dashboard) return false;
  if (dashboard.ownerId === getUserId(req)) return true;
  if (['OWNER', 'ADMIN'].includes(req.orgRole)) return true;
  return false;
}

export function createDashboardRouter({ db = prisma, redis = null } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // GET /dashboards/templates
  router.get('/templates', (_req, res) => {
    res.json({ templates: Object.values(DASHBOARD_TEMPLATES) });
  });

  // POST /dashboards/query (batched widget query endpoint)
  router.post('/query', async (req, res, next) => {
    try {
      const parsed = batchWidgetQuerySchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new BadRequestError('Invalid batch widget query', parsed.error.issues));
      }
      const allowedScopes = req.permissions || [];
      const result = await executeBatchedWidgetQueries({
        db,
        redis,
        organizationId: req.organizationId,
        widgets: parsed.data.widgets,
        variables: parsed.data.variables,
        timeRange: parsed.data.timeRange,
        allowedScopes,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // GET /dashboards
  router.get('/', async (req, res, next) => {
    try {
      const all = await db.dashboard.findMany({
        where: { organizationId: req.organizationId },
      });
      const visible = all.filter((d) => canViewDashboard(d, req));
      res.json({ dashboards: visible });
    } catch (err) {
      next(err);
    }
  });

  // POST /dashboards
  router.post('/', async (req, res, next) => {
    try {
      const parsed = createDashboardSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new BadRequestError('Invalid dashboard payload', parsed.error.issues));
      }

      const data = parsed.data;
      const tpl = data.templateId ? DASHBOARD_TEMPLATES[data.templateId] : null;
      const layout = data.layout?.length ? data.layout : tpl ? tpl.layout : [];
      const variables = Object.keys(data.variables || {}).some((k) => data.variables[k])
        ? data.variables
        : tpl
          ? tpl.variables
          : {};
      const timeRange = data.timeRange || tpl?.timeRange || '24h';
      const refreshInterval = data.refreshInterval ?? tpl?.refreshInterval ?? 0;

      const dashboard = await db.dashboard.create({
        data: {
          organizationId: req.organizationId,
          name: data.name,
          description: data.description ?? tpl?.description ?? null,
          ownerId: getUserId(req),
          team: data.team ?? null,
          visibility: data.visibility,
          layout,
          variables,
          timeRange,
          refreshInterval,
          version: 1,
          isDefault: data.isDefault,
        },
      });

      await db.dashboardVersion.create({
        data: {
          dashboardId: dashboard.id,
          organizationId: req.organizationId,
          version: 1,
          name: dashboard.name,
          layout: dashboard.layout,
          variables: dashboard.variables,
          timeRange: dashboard.timeRange,
          createdById: getUserId(req),
          changeNote: tpl ? `Created from ${tpl.name} template` : 'Initial version',
        },
      });

      res.status(201).json({ dashboard });
    } catch (err) {
      next(err);
    }
  });

  // POST /dashboards/import
  router.post('/import', async (req, res, next) => {
    try {
      const parsed = dashboardImportSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new BadRequestError('Invalid dashboard JSON import', parsed.error.issues));
      }
      const data = parsed.data;
      const dashboard = await db.dashboard.create({
        data: {
          organizationId: req.organizationId,
          name: data.name,
          description: data.description ?? null,
          ownerId: getUserId(req),
          visibility: data.visibility,
          layout: data.layout,
          variables: data.variables,
          timeRange: data.timeRange,
          refreshInterval: data.refreshInterval,
          version: 1,
        },
      });
      await db.dashboardVersion.create({
        data: {
          dashboardId: dashboard.id,
          organizationId: req.organizationId,
          version: 1,
          name: dashboard.name,
          layout: dashboard.layout,
          variables: dashboard.variables,
          timeRange: dashboard.timeRange,
          createdById: getUserId(req),
          changeNote: 'Imported from JSON',
        },
      });
      res.status(201).json({ dashboard });
    } catch (err) {
      next(err);
    }
  });

  // GET /dashboards/:id
  router.get('/:id', async (req, res, next) => {
    try {
      const dashboard = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!dashboard || dashboard.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canViewDashboard(dashboard, req)) {
        return next(new ForbiddenError('You do not have access to this dashboard'));
      }
      res.json({ dashboard });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /dashboards/:id
  router.patch('/:id', async (req, res, next) => {
    try {
      const existing = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canEditDashboard(existing, req)) {
        return next(
          new ForbiddenError('Only the dashboard owner or an admin can edit this dashboard')
        );
      }

      const parsed = updateDashboardSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new BadRequestError('Invalid dashboard update', parsed.error.issues));
      }

      const { changeNote, ...updates } = parsed.data;
      const nextVersion = (existing.version || 1) + 1;

      const updated = await db.dashboard.update({
        where: { id: existing.id },
        data: {
          ...updates,
          version: nextVersion,
        },
      });

      await db.dashboardVersion.create({
        data: {
          dashboardId: updated.id,
          organizationId: req.organizationId,
          version: nextVersion,
          name: updated.name,
          layout: updated.layout,
          variables: updated.variables,
          timeRange: updated.timeRange,
          createdById: getUserId(req),
          changeNote: changeNote || `Updated to v${nextVersion}`,
        },
      });

      res.json({ dashboard: updated });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /dashboards/:id
  router.delete('/:id', async (req, res, next) => {
    try {
      const existing = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canEditDashboard(existing, req)) {
        return next(
          new ForbiddenError('Only the dashboard owner or an admin can delete this dashboard')
        );
      }
      await db.dashboard.delete({ where: { id: existing.id } });
      res.json({ deleted: true, id: existing.id });
    } catch (err) {
      next(err);
    }
  });

  // POST /dashboards/:id/duplicate
  router.post('/:id/duplicate', async (req, res, next) => {
    try {
      const source = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!source || source.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canViewDashboard(source, req)) {
        return next(new ForbiddenError('You do not have access to this dashboard'));
      }

      const copy = await db.dashboard.create({
        data: {
          organizationId: req.organizationId,
          name: req.body?.name || `${source.name} (Copy)`,
          description: source.description,
          ownerId: getUserId(req),
          visibility: 'PRIVATE',
          layout: source.layout,
          variables: source.variables,
          timeRange: source.timeRange,
          refreshInterval: source.refreshInterval,
          version: 1,
        },
      });

      await db.dashboardVersion.create({
        data: {
          dashboardId: copy.id,
          organizationId: req.organizationId,
          version: 1,
          name: copy.name,
          layout: copy.layout,
          variables: copy.variables,
          timeRange: copy.timeRange,
          createdById: getUserId(req),
          changeNote: `Duplicated from ${source.name}`,
        },
      });

      res.status(201).json({ dashboard: copy });
    } catch (err) {
      next(err);
    }
  });

  // GET /dashboards/:id/versions
  router.get('/:id/versions', async (req, res, next) => {
    try {
      const dashboard = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!dashboard || dashboard.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canViewDashboard(dashboard, req)) {
        return next(new ForbiddenError('You do not have access to this dashboard'));
      }
      const versions = await db.dashboardVersion.findMany({
        where: { dashboardId: dashboard.id, organizationId: req.organizationId },
      });
      res.json({ versions });
    } catch (err) {
      next(err);
    }
  });

  // POST /dashboards/:id/versions/:versionId/restore
  router.post('/:id/versions/:versionId/restore', async (req, res, next) => {
    try {
      const dashboard = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!dashboard || dashboard.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canEditDashboard(dashboard, req)) {
        return next(
          new ForbiddenError('Only the dashboard owner or an admin can restore versions')
        );
      }

      const targetVersion = await db.dashboardVersion.findFirst({
        where: {
          id: req.params.versionId,
          dashboardId: dashboard.id,
          organizationId: req.organizationId,
        },
      });
      if (!targetVersion) {
        return next(new NotFoundError('Dashboard version not found'));
      }

      const nextVersion = (dashboard.version || 1) + 1;
      const updated = await db.dashboard.update({
        where: { id: dashboard.id },
        data: {
          name: targetVersion.name,
          layout: targetVersion.layout,
          variables: targetVersion.variables,
          timeRange: targetVersion.timeRange,
          version: nextVersion,
        },
      });

      await db.dashboardVersion.create({
        data: {
          dashboardId: updated.id,
          organizationId: req.organizationId,
          version: nextVersion,
          name: updated.name,
          layout: updated.layout,
          variables: updated.variables,
          timeRange: updated.timeRange,
          createdById: getUserId(req),
          changeNote: `Restored from v${targetVersion.version}`,
        },
      });

      res.json({ dashboard: updated });
    } catch (err) {
      next(err);
    }
  });

  // GET /dashboards/:id/share-tokens
  router.get('/:id/share-tokens', async (req, res, next) => {
    try {
      const dashboard = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!dashboard || dashboard.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canEditDashboard(dashboard, req)) {
        return next(
          new ForbiddenError('Only the dashboard owner or an admin can manage share links')
        );
      }
      const tokens = await db.dashboardShareToken.findMany({
        where: { dashboardId: dashboard.id, organizationId: req.organizationId },
      });
      res.json({
        tokens: tokens.map((t) => ({
          id: t.id,
          tokenPrefix: t.tokenPrefix,
          label: t.label,
          allowedScopes: t.allowedScopes,
          expiresAt: t.expiresAt,
          isRevoked: t.isRevoked,
          createdAt: t.createdAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /dashboards/:id/share-tokens
  router.post('/:id/share-tokens', async (req, res, next) => {
    try {
      const dashboard = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!dashboard || dashboard.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canEditDashboard(dashboard, req)) {
        return next(
          new ForbiddenError('Only the dashboard owner or an admin can create share links')
        );
      }

      const parsed = createShareTokenSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return next(new BadRequestError('Invalid share token options', parsed.error.issues));
      }

      // Ensure viewer can't grant scopes they don't hold
      const callerPerms = req.permissions || [];
      const grantedScopes = parsed.data.allowedScopes.filter(
        (scope) =>
          callerPerms.includes('*') ||
          callerPerms.includes(scope) ||
          callerPerms.includes(`${scope.split(':')[0]}:*`)
      );

      const rawToken = `dsh_${crypto.randomBytes(24).toString('hex')}`;
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = parsed.data.expiresInHours
        ? new Date(Date.now() + parsed.data.expiresInHours * 3600 * 1000)
        : null;

      const record = await db.dashboardShareToken.create({
        data: {
          dashboardId: dashboard.id,
          organizationId: req.organizationId,
          tokenHash,
          tokenPrefix: rawToken.slice(0, 12),
          label: parsed.data.label || 'Read-only link',
          createdById: getUserId(req),
          allowedScopes: grantedScopes.length > 0 ? grantedScopes : ['services:read'],
          expiresAt,
        },
      });

      res.status(201).json({
        token: rawToken,
        shareToken: {
          id: record.id,
          tokenPrefix: record.tokenPrefix,
          label: record.label,
          allowedScopes: record.allowedScopes,
          expiresAt: record.expiresAt,
          createdAt: record.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /dashboards/:id/share-tokens/:tokenId
  router.delete('/:id/share-tokens/:tokenId', async (req, res, next) => {
    try {
      const dashboard = await db.dashboard.findUnique({ where: { id: req.params.id } });
      if (!dashboard || dashboard.organizationId !== req.organizationId) {
        return next(new NotFoundError('Dashboard not found'));
      }
      if (!canEditDashboard(dashboard, req)) {
        return next(
          new ForbiddenError('Only the dashboard owner or an admin can revoke share links')
        );
      }
      await db.dashboardShareToken.update({
        where: { id: req.params.tokenId },
        data: { isRevoked: true },
      });
      res.json({ revoked: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

/**
 * Public Read-Only Shared Dashboard Router (mounted at /public/dashboards)
 */
export function createPublicDashboardRouter({ db = prisma, redis = null } = {}) {
  const router = Router();

  async function resolveShareToken(rawToken) {
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const record = await db.dashboardShareToken.findUnique({
      where: { tokenHash },
      include: { dashboard: true },
    });
    if (!record || record.isRevoked) {
      throw new UnauthorizedError('Invalid or revoked share link');
    }
    if (record.expiresAt && new Date() > new Date(record.expiresAt)) {
      throw new UnauthorizedError('Share link has expired');
    }
    if (!record.dashboard) {
      throw new NotFoundError('Shared dashboard no longer exists');
    }
    return record;
  }

  router.get('/:token', async (req, res, next) => {
    try {
      const record = await resolveShareToken(req.params.token);
      const d = record.dashboard;
      res.json({
        dashboard: {
          id: d.id,
          name: d.name,
          description: d.description,
          layout: d.layout,
          variables: d.variables,
          timeRange: d.timeRange,
          refreshInterval: d.refreshInterval,
          readOnly: true,
          allowedScopes: record.allowedScopes,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:token/query', async (req, res, next) => {
    try {
      const record = await resolveShareToken(req.params.token);
      const parsed = batchWidgetQuerySchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new BadRequestError('Invalid batch widget query', parsed.error.issues));
      }
      const result = await executeBatchedWidgetQueries({
        db,
        redis,
        organizationId: record.organizationId,
        widgets: parsed.data.widgets,
        variables: parsed.data.variables,
        timeRange: parsed.data.timeRange,
        allowedScopes: Array.isArray(record.allowedScopes) ? record.allowedScopes : [],
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
