import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import { generateAccessToken } from '../utils/tokens.js';

describe('Customers, Correlation Settings, Explainability, Reports & Status Page Drafts API', () => {
  let db;
  let app;
  let org;
  let user;
  let token;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    app = createApp({ db });

    org = await db.organization.create({
      data: { name: 'APIWatch Test Org', slug: 'test-org' },
    });

    user = await db.user.create({
      data: {
        email: 'admin@test.local',
        name: 'Admin',
        passwordHash: 'hash',
      },
    });

    await db.membership.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        role: 'OWNER',
      },
    });

    token = generateAccessToken({
      id: user.id,
      email: user.email,
    });
  });

  it('supports Customer CRUD, JSON/CSV import, impact computation, explainability, and monthly reports', async () => {
    const svcDb = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'payments-db',
        url: 'https://db.internal',
        criticality: 'CRITICAL',
      },
    });
    const svcApi = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'checkout-api',
        url: 'https://checkout.internal',
        criticality: 'HIGH',
      },
    });
    await db.serviceDependency.create({
      data: {
        organizationId: org.id,
        fromServiceId: svcApi.id,
        toServiceId: svcDb.id,
        strength: 'HARD',
      },
    });

    // 1. CSV Import
    const csv = [
      'name,tier,external_id,notes,services',
      'Acme Corp,ENTERPRISE,ext-1,Primary VIP,checkout-api:2.5',
      'Beta Inc,PRO,ext-2,Standard SLA,payments-db:1.0',
    ].join('\n');

    const csvRes = await request(app)
      .post(`/api/v1/orgs/${org.id}/customers/import-csv`)
      .set('Authorization', `Bearer ${token}`)
      .send({ csv });
    expect(csvRes.status).toBe(200);
    expect(csvRes.body.importedCount).toBe(2);
    expect(csvRes.body.linkedServicesCount).toBe(2);

    // 2. JSON Bulk Import
    const jsonRes = await request(app)
      .post(`/api/v1/orgs/${org.id}/customers/import`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        customers: [
          {
            name: 'Gamma Ltd',
            tier: 'STANDARD',
            externalId: 'ext-3',
            services: [{ serviceId: svcApi.id, weight: 1.0 }],
          },
        ],
      });
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.importedCount).toBe(1);

    // 3. Update Correlation Settings
    const settingsRes = await request(app)
      .patch(`/api/v1/orgs/${org.id}/incidents/correlation-settings`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        correlationMode: 'GROUP',
        correlationWindowMinutes: 45,
        raiseSeverityForTopTierCustomers: true,
      });
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.settings.correlationMode).toBe('GROUP');
    expect(settingsRes.body.settings.correlationWindowMinutes).toBe(45);

    // 4. Create incident on payments-db -> computes customer impact & raises severity
    const incRes = await request(app)
      .post(`/api/v1/orgs/${org.id}/incidents`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        serviceId: svcDb.id,
        title: 'payments-db down',
        severity: 'SEV2',
      });
    expect(incRes.status).toBe(201);
    const incident = incRes.body.incident;
    expect(incident.severity).toBe('SEV1');
    expect(incident.affectedCustomerCount).toBe(3);
    expect(incident.affectedCustomers[0].name).toBe('Acme Corp');
    expect(incident.impactScore).toBeGreaterThan(0);

    // Record a correlation decision and check explainability endpoints
    await db.incident.update({
      where: { id: incident.id },
      data: {
        suppressedAlertCount: 2,
        correlationDecisions: [
          {
            serviceId: svcApi.id,
            serviceName: 'checkout-api',
            upstreamServiceId: svcDb.id,
            upstreamServiceName: 'payments-db',
            upstreamIncidentId: incident.id,
            decision: 'suppressed because payments-db is DOWN, incident INC-142',
          },
        ],
      },
    });

    const explainRes = await request(app)
      .get(`/api/v1/orgs/${org.id}/incidents/${incident.id}/explain`)
      .set('Authorization', `Bearer ${token}`);
    expect(explainRes.status).toBe(200);
    expect(explainRes.body.explain.decisions[0].decision).toBe(
      'suppressed because payments-db is DOWN, incident INC-142'
    );
    expect(explainRes.body.explain.affectedCustomerCount).toBe(3);

    // Metrics endpoint includes alertsAvoided
    const metricsRes = await request(app)
      .get(`/api/v1/orgs/${org.id}/incidents/metrics`)
      .set('Authorization', `Bearer ${token}`);
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body.metrics.alertsAvoided).toBe(2);

    // 5. Status page draft pre-fill (never auto-publishes)
    const sp = await db.statusPage.create({
      data: { organizationId: org.id, title: 'Status', slug: 'org-status' },
    });
    const comp = await db.statusPageComponent.create({
      data: {
        organizationId: org.id,
        statusPageId: sp.id,
        serviceId: svcApi.id,
        name: 'Checkout',
      },
    });

    const draftRes = await request(app)
      .post(`/api/v1/orgs/${org.id}/incidents/${incident.id}/status-page-draft`)
      .set('Authorization', `Bearer ${token}`);
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.published).toBe(false);
    expect(draftRes.body.drafts[0].status).toBe('DRAFT');
    expect(draftRes.body.drafts[0].affectedComponentIds).toContain(comp.id);

    // Public status page must NOT include DRAFT announcements
    const pubRes = await request(app).get('/api/v1/public/status/org-status');
    expect(pubRes.status).toBe(200);
    const pubAnnouncements =
      pubRes.body.activeAnnouncements ?? pubRes.body.data?.activeAnnouncements ?? [];
    expect(pubAnnouncements).toHaveLength(0);

    // 6. Customer impact report (per-incident, per-month, minutes of impact per customer)
    const reportRes = await request(app)
      .get(`/api/v1/orgs/${org.id}/customers/reports/impact`)
      .set('Authorization', `Bearer ${token}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.report.summary.uniqueCustomersImpacted).toBe(3);
    expect(reportRes.body.report.summary.alertsAvoided).toBe(2);
    expect(reportRes.body.report.perIncident).toHaveLength(1);
    expect(reportRes.body.report.perMonth).toHaveLength(1);
    expect(reportRes.body.report.perCustomer).toHaveLength(3);
  });
});
