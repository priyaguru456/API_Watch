import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  matchesPermission,
} from '../middleware/auth.js';

function hasPerm(perms, required) {
  return perms.some((p) => matchesPermission(p, required));
}

function fuzzyScore(text, query) {
  if (!query) return 1;
  const hay = (text || '').toLowerCase();
  const needle = query.toLowerCase().trim();
  if (!needle) return 1;
  if (hay === needle) return 100;
  if (hay.startsWith(needle)) return 80;
  if (hay.includes(needle)) return 60;

  // Subsequence fuzzy match
  let hi = 0;
  let ni = 0;
  let gaps = 0;
  while (hi < hay.length && ni < needle.length) {
    if (hay[hi] === needle[ni]) {
      ni++;
    } else if (ni > 0) {
      gaps++;
    }
    hi++;
  }
  if (ni === needle.length) {
    return Math.max(10, 45 - gaps);
  }
  return 0;
}

const SETTINGS_PAGES = [
  {
    id: 'settings-general',
    title: 'Organization & General Settings',
    subtitle: 'Workspace name, plan, AI opt-in',
    path: '/settings?tab=general',
    permission: 'settings:read',
  },
  {
    id: 'settings-members',
    title: 'Team & Members',
    subtitle: 'Manage members, invitations, and roles',
    path: '/settings?tab=members',
    permission: 'members:read',
  },
  {
    id: 'settings-roles',
    title: 'Custom RBAC Roles',
    subtitle: 'Granular permissions and role assignments',
    path: '/settings?tab=roles',
    permission: 'roles:read',
  },
  {
    id: 'settings-apikeys',
    title: 'API Keys & Tokens',
    subtitle: 'Scoped automation API keys',
    path: '/settings?tab=api-keys',
    permission: 'api_keys:read',
  },
  {
    id: 'settings-audit',
    title: 'Audit Logs',
    subtitle: 'Security & compliance audit trail',
    path: '/settings?tab=audit',
    permission: 'audit:read',
  },
  {
    id: 'settings-preferences',
    title: 'User Preferences',
    subtitle: 'Theme, density, timezone, default time range, reduced motion',
    path: '/settings?tab=preferences',
    permission: null,
  },
];

export function createSearchRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  router.get('/', async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const limit = Math.min(Number(req.query.limit) || 25, 50);
      const perms = req.permissions || [];
      const userId = req.user?.id || req.userId;
      const orgId = req.organizationId;

      const results = {
        services: [],
        incidents: [],
        dashboards: [],
        runbooks: [],
        settings: [],
      };

      // 1. Services (requires services:read)
      if (hasPerm(perms, 'services:read')) {
        const services = await db.service.findMany({ where: { organizationId: orgId } });
        results.services = services
          .map((s) => ({
            id: s.id,
            type: 'service',
            title: s.name,
            subtitle: `${s.environment} • ${s.status}`,
            path: `/services/${s.id}`,
            status: s.status,
            score: Math.max(
              fuzzyScore(s.name, q),
              fuzzyScore(s.url, q),
              fuzzyScore((s.tags || []).join(' '), q)
            ),
          }))
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, limit);
      }

      // 2. Incidents (requires incidents:read)
      if (hasPerm(perms, 'incidents:read')) {
        const incidents = await db.incident.findMany({ where: { organizationId: orgId } });
        results.incidents = incidents
          .map((inc) => ({
            id: inc.id,
            type: 'incident',
            title: inc.title,
            subtitle: `${inc.severity} • ${inc.status}`,
            path: `/incidents/${inc.id}`,
            status: inc.status,
            severity: inc.severity,
            score: Math.max(fuzzyScore(inc.title, q), fuzzyScore(inc.summary || '', q)),
          }))
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, limit);
      }

      // 3. Dashboards (visibility filtered: PRIVATE owner, TEAM engineer+, ORG all)
      const dashboards = await db.dashboard.findMany({ where: { organizationId: orgId } });
      results.dashboards = dashboards
        .filter((d) => {
          if (d.visibility === 'ORG') return true;
          if (d.ownerId === userId) return true;
          if (['OWNER', 'ADMIN'].includes(req.orgRole)) return true;
          if (d.visibility === 'TEAM' && ['OWNER', 'ADMIN', 'ENGINEER'].includes(req.orgRole))
            return true;
          return false;
        })
        .map((d) => ({
          id: d.id,
          type: 'dashboard',
          title: d.name,
          subtitle: `${d.visibility} • v${d.version}`,
          path: `/dashboard?id=${d.id}`,
          score: Math.max(fuzzyScore(d.name, q), fuzzyScore(d.description || '', q)),
        }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);

      // 4. Runbooks (IncidentLinks of type RUNBOOK + Automations, requires incidents:read or monitors:read)
      if (hasPerm(perms, 'incidents:read') || hasPerm(perms, 'monitors:read')) {
        const links = await db.incidentLink.findMany({ where: { organizationId: orgId } });
        const runbookLinks = links
          .filter((l) => l.type === 'RUNBOOK')
          .map((l) => ({
            id: l.id,
            type: 'runbook',
            title: l.title,
            subtitle: l.url || 'Incident Runbook',
            path: `/incidents/${l.incidentId}`,
            url: l.url,
            score: fuzzyScore(l.title, q),
          }))
          .filter((item) => item.score > 0);

        const automations = await db.automation.findMany({ where: { organizationId: orgId } });
        const automationRunbooks = automations
          .map((a) => ({
            id: a.id,
            type: 'runbook',
            title: a.name,
            subtitle: `Automation Runbook • ${a.isEnabled ? 'Enabled' : 'Disabled'}`,
            path: `/automations/${a.id}`,
            score: Math.max(fuzzyScore(a.name, q), fuzzyScore(a.description || '', q)),
          }))
          .filter((item) => item.score > 0);

        results.runbooks = [...runbookLinks, ...automationRunbooks]
          .sort((a, b) => b.score - a.score)
          .slice(0, limit);
      }

      // 5. Settings Pages (permission filtered)
      results.settings = SETTINGS_PAGES.filter(
        (page) => !page.permission || hasPerm(perms, page.permission)
      )
        .map((page) => ({
          id: page.id,
          type: 'settings',
          title: page.title,
          subtitle: page.subtitle,
          path: page.path,
          score: Math.max(fuzzyScore(page.title, q), fuzzyScore(page.subtitle, q)),
        }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score);

      res.json({ query: q, results });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
