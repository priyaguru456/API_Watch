import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { dashboardLayoutSchema, DASHBOARD_TEMPLATES } from '@apiwatch/shared';
import { createApp } from '../app.js';
import { generateAccessToken } from '../utils/tokens.js';
import { clearWidgetQueryCache } from '../services/dashboard-query.service.js';

describe('Custom Dashboards, Batched Widget Query, Sharing & Permission-Filtered Search', () => {
  let db;
  let app;
  let org;
  let ownerUser;
  let viewerUser;
  let ownerToken;
  let viewerToken;

  beforeEach(async () => {
    clearWidgetQueryCache();
    db = createMockPrisma({ enforceRls: false });
    app = createApp({ db });

    org = await db.organization.create({
      data: { name: 'Acme Corp', slug: 'acme-corp' },
    });

    ownerUser = await db.user.create({
      data: { email: 'owner@acme.io', passwordHash: 'hash', name: 'Owner' },
    });
    viewerUser = await db.user.create({
      data: { email: 'viewer@acme.io', passwordHash: 'hash', name: 'Viewer' },
    });

    await db.membership.create({
      data: { organizationId: org.id, userId: ownerUser.id, role: 'OWNER' },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: viewerUser.id, role: 'VIEWER' },
    });

    ownerToken = generateAccessToken({ id: ownerUser.id, email: ownerUser.email });
    viewerToken = generateAccessToken({ id: viewerUser.id, email: viewerUser.email });

    // Seed service, metricAggregate, incident, deployment
    const svc = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Payments API',
        url: 'https://api.acme.io/payments',
        environment: 'prod',
        tags: ['critical', 'pci'],
        status: 'OPERATIONAL',
      },
    });

    await db.metricAggregate.create({
      data: {
        organizationId: org.id,
        serviceId: svc.id,
        resolution: '1h',
        bucketStart: new Date(),
        totalChecks: 100,
        failedChecks: 1,
        avgLatencyMs: 42,
        p95LatencyMs: 95,
      },
    });

    await db.incident.create({
      data: {
        organizationId: org.id,
        serviceId: svc.id,
        title: 'Payments latency spike',
        severity: 'HIGH',
        status: 'OPEN',
      },
    });
  });

  describe('Layout Schema Validation (Zod)', () => {
    it('validates all built-in templates (SRE, Executive, Developer)', () => {
      for (const tpl of Object.values(DASHBOARD_TEMPLATES)) {
        const parsed = dashboardLayoutSchema.safeParse(tpl.layout);
        expect(parsed.success).toBe(true);
      }
    });

    it('rejects invalid widgetType or out-of-bounds grid dimensions', () => {
      const invalid = dashboardLayoutSchema.safeParse([
        {
          i: 'bad-1',
          x: 0,
          y: 0,
          w: 25, // > 12 max
          h: 2,
          widgetType: 'nonexistent_widget',
          title: 'Bad',
          config: {},
        },
      ]);
      expect(invalid.success).toBe(false);
    });

    it('rejects invalid typed config for a valid widgetType', () => {
      const invalidCfg = dashboardLayoutSchema.safeParse([
        {
          i: 'kpi-1',
          x: 0,
          y: 0,
          w: 3,
          h: 2,
          widgetType: 'kpi',
          title: 'KPI',
          config: { metric: 'invalid_metric_name' },
        },
      ]);
      expect(invalidCfg.success).toBe(false);
    });
  });

  describe('Batched Widget Query & Per-Widget Error Isolation', () => {
    it('isolates a failing widget without failing the rest of the batch', async () => {
      const res = await request(app)
        .post('/api/v1/dashboards/query')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send({
          timeRange: '24h',
          variables: { environment: 'prod', group: '', tag: '', service: '' },
          widgets: [
            { id: 'w-good-kpi', widgetType: 'kpi', config: { metric: 'uptime' } },
            { id: 'w-bad-config', widgetType: 'kpi', config: { metric: 'not_a_real_metric' } },
            { id: 'w-good-note', widgetType: 'markdown_note', config: { content: 'Hello' } },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.results).toHaveLength(3);

      const goodKpi = res.body.results.find((r) => r.id === 'w-good-kpi');
      const bad = res.body.results.find((r) => r.id === 'w-bad-config');
      const goodNote = res.body.results.find((r) => r.id === 'w-good-note');

      expect(goodKpi.ok).toBe(true);
      expect(goodKpi.data.value).toBe(99);
      expect(bad.ok).toBe(false);
      expect(bad.error).toContain('Invalid widget config');
      expect(goodNote.ok).toBe(true);
      expect(goodNote.data.content).toBe('Hello');
    });

    it('serves cached results on repeated identical batch queries', async () => {
      const payload = {
        timeRange: '24h',
        variables: { environment: '', group: '', tag: '', service: '' },
        widgets: [{ id: 'w1', widgetType: 'kpi', config: { metric: 'total_services' } }],
      };
      const first = await request(app)
        .post('/api/v1/dashboards/query')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send(payload);
      expect(first.body.results[0].cached).toBe(false);

      const second = await request(app)
        .post('/api/v1/dashboards/query')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send(payload);
      expect(second.body.results[0].cached).toBe(true);
    });
  });

  describe('Dashboard CRUD, Versioning, Restore & Expiring Share Tokens', () => {
    it('creates, updates, versions, restores, and shares a dashboard with scope-filtered public query', async () => {
      // 1. Create from SRE template
      const createRes = await request(app)
        .post('/api/v1/dashboards')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send({ name: 'Prod SRE', templateId: 'sre', visibility: 'PRIVATE' });

      expect(createRes.status).toBe(201);
      const dashId = createRes.body.dashboard.id;
      expect(createRes.body.dashboard.version).toBe(1);

      // 2. Viewer cannot see PRIVATE dashboard
      const viewerList = await request(app)
        .get('/api/v1/dashboards')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set('X-Organization-Id', org.id);
      expect(viewerList.body.dashboards).toHaveLength(0);

      // 3. Update dashboard -> creates v2
      const updateRes = await request(app)
        .patch(`/api/v1/dashboards/${dashId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send({ name: 'Prod SRE v2', visibility: 'ORG', changeNote: 'Made org-visible' });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.dashboard.version).toBe(2);

      // 4. Version history & restore v1
      const versionsRes = await request(app)
        .get(`/api/v1/dashboards/${dashId}/versions`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id);
      expect(versionsRes.body.versions).toHaveLength(2);
      const v1 = versionsRes.body.versions.find((v) => v.version === 1);

      const restoreRes = await request(app)
        .post(`/api/v1/dashboards/${dashId}/versions/${v1.id}/restore`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id);
      expect(restoreRes.status).toBe(200);
      expect(restoreRes.body.dashboard.name).toBe('Prod SRE');
      expect(restoreRes.body.dashboard.version).toBe(3);

      // 5. Create expiring read-only share token with restricted scopes (only services:read, no incidents:read)
      const shareRes = await request(app)
        .post(`/api/v1/dashboards/${dashId}/share-tokens`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send({ label: 'Restricted Viewer', expiresInHours: 24, allowedScopes: ['services:read'] });
      expect(shareRes.status).toBe(201);
      const rawShareToken = shareRes.body.token;

      // 6. Public read-only query enforces allowedScopes
      const pubQuery = await request(app)
        .post(`/api/v1/public/dashboards/${rawShareToken}/query`)
        .send({
          timeRange: '24h',
          widgets: [
            { id: 'w-svc', widgetType: 'service_health_grid', config: {} },
            { id: 'w-inc', widgetType: 'incident_list', config: {} },
          ],
        });
      expect(pubQuery.status).toBe(200);
      expect(pubQuery.body.results.find((r) => r.id === 'w-svc').ok).toBe(true);
      expect(pubQuery.body.results.find((r) => r.id === 'w-inc').ok).toBe(false);
      expect(pubQuery.body.results.find((r) => r.id === 'w-inc').error).toContain(
        'Insufficient permission'
      );
    });
  });

  describe('Permission-Filtered Global Search (/search)', () => {
    it('filters dashboards and settings pages by RBAC permissions and visibility', async () => {
      await request(app)
        .post('/api/v1/dashboards')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send({ name: 'Secret Owner Board', visibility: 'PRIVATE' });

      await request(app)
        .post('/api/v1/dashboards')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send({ name: 'Public Org Board', visibility: 'ORG' });

      // Owner sees both boards and admin settings
      const ownerSearch = await request(app)
        .get('/api/v1/search?q=')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id);
      expect(ownerSearch.status).toBe(200);
      expect(ownerSearch.body.results.dashboards.map((d) => d.title)).toContain(
        'Secret Owner Board'
      );
      expect(ownerSearch.body.results.settings.some((s) => s.id === 'settings-apikeys')).toBe(true);
      expect(ownerSearch.body.results.services).toHaveLength(1);
      expect(ownerSearch.body.results.incidents).toHaveLength(1);

      // Viewer does NOT see PRIVATE dashboard or admin-only settings (API Keys, Roles)
      const viewerSearch = await request(app)
        .get('/api/v1/search?q=')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set('X-Organization-Id', org.id);
      expect(viewerSearch.status).toBe(200);
      expect(viewerSearch.body.results.dashboards.map((d) => d.title)).not.toContain(
        'Secret Owner Board'
      );
      expect(viewerSearch.body.results.dashboards.map((d) => d.title)).toContain(
        'Public Org Board'
      );
      expect(viewerSearch.body.results.settings.some((s) => s.id === 'settings-apikeys')).toBe(
        false
      );
      expect(viewerSearch.body.results.settings.some((s) => s.id === 'settings-preferences')).toBe(
        true
      );
    });
  });

  describe('Notifications & User Preferences', () => {
    it('supports notification read/unread, mute rules, and user preferences', async () => {
      const created = await request(app)
        .post('/api/v1/notifications')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id)
        .send({
          type: 'INCIDENT',
          severity: 'CRITICAL',
          title: 'DB Down',
          message: 'Primary unreachable',
        });
      expect(created.status).toBe(201);

      const list1 = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id);
      expect(list1.body.unreadCount).toBe(1);

      await request(app)
        .post('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id);

      const list2 = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Organization-Id', org.id);
      expect(list2.body.unreadCount).toBe(0);

      const prefRes = await request(app)
        .put('/api/v1/preferences')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          theme: 'light',
          density: 'compact',
          reducedMotion: 'reduce',
          defaultTimeRange: '7d',
        });
      expect(prefRes.status).toBe(200);
      expect(prefRes.body.preferences.density).toBe('compact');
      expect(prefRes.body.preferences.reducedMotion).toBe('reduce');
    });
  });
});
