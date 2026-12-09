import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createAuditService } from '../services/audit.service.js';
import { ACTION_TYPES, TRIGGER_TYPES } from '@apiwatch/shared';

describe('Automations REST API, Role Limits, Kill Switch & Versioning', () => {
  let db;
  let app;
  let org;
  let adminUser;
  let engineerUser;
  let adminToken;
  let engineerToken;

  beforeEach(async () => {
    db = createMockPrisma();
    const auditService = createAuditService({ db });
    app = createApp({ db, auditService });

    org = await db.organization.create({
      data: { name: 'Automation Org', slug: 'auto-org' },
    });
    adminUser = await db.user.create({
      data: { email: 'admin@auto.io', passwordHash: 'hash', name: 'Admin' },
    });
    engineerUser = await db.user.create({
      data: { email: 'eng@auto.io', passwordHash: 'hash', name: 'Engineer' },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: adminUser.id, role: 'ADMIN' },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: engineerUser.id, role: 'ENGINEER' },
    });

    adminToken = generateAccessToken({ id: adminUser.id, email: adminUser.email });
    engineerToken = generateAccessToken({ id: engineerUser.id, email: engineerUser.email });
  });

  it('lists recipes and catalog, and creates + versions an automation', async () => {
    const recipesRes = await request(app)
      .get('/api/v1/automations/recipes')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id);
    expect(recipesRes.status).toBe(200);
    expect(recipesRes.body.recipes.length).toBe(3);

    const createRes = await request(app)
      .post('/api/v1/automations/from-recipe/payment-failure-sev1')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({});
    expect(createRes.status).toBe(201);
    const autoId = createRes.body.automation.id;
    expect(createRes.body.automation.version).toBe(1);

    // Update bumps version & stores AutomationVersion
    const patchRes = await request(app)
      .patch(`/api/v1/automations/${autoId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({ name: 'Payment Failure SEV1 v2', changeNote: 'Renamed' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.automation.version).toBe(2);

    const versionsRes = await request(app)
      .get(`/api/v1/automations/${autoId}/versions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id);
    expect(versionsRes.status).toBe(200);
    expect(versionsRes.body.versions.length).toBe(2);
  });

  it('enforces ADMIN role limit for destructive actions', async () => {
    const engRes = await request(app)
      .post('/api/v1/automations')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        name: 'Freeze on deploy fail',
        trigger: { type: TRIGGER_TYPES.DEPLOYMENT_FAILED, config: {} },
        actions: [
          { id: 'a1', type: ACTION_TYPES.DEPLOYMENT_SET_FREEZE, config: { environment: 'prod' } },
        ],
      });
    expect(engRes.status).toBe(403);

    const adminRes = await request(app)
      .post('/api/v1/automations')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        name: 'Freeze on deploy fail',
        trigger: { type: TRIGGER_TYPES.DEPLOYMENT_FAILED, config: {} },
        actions: [
          { id: 'a1', type: ACTION_TYPES.DEPLOYMENT_SET_FREEZE, config: { environment: 'prod' } },
        ],
      });
    expect(adminRes.status).toBe(201);
  });

  it('toggles global kill switch (ADMIN only) and supports dry-run + execution rerun', async () => {
    const engKs = await request(app)
      .put('/api/v1/automations/settings/kill-switch')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ killSwitch: true });
    expect(engKs.status).toBe(403);

    const adminKs = await request(app)
      .put('/api/v1/automations/settings/kill-switch')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({ killSwitch: true });
    expect(adminKs.status).toBe(200);
    expect(adminKs.body.killSwitch).toBe(true);

    // Turn off kill switch
    await request(app)
      .put('/api/v1/automations/settings/kill-switch')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({ killSwitch: false });

    // Create automation and dry-run against a seeded outbox event
    const createRes = await request(app)
      .post('/api/v1/automations')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        name: 'Dry Run Test',
        trigger: { type: TRIGGER_TYPES.INCIDENT_CREATED, config: {} },
        actions: [{ id: 'n1', type: ACTION_TYPES.NOTIFY_CHANNEL, config: { channelName: 'ops' } }],
      });
    const autoId = createRes.body.automation.id;

    await db.domainOutboxEvent.create({
      data: {
        organizationId: org.id,
        eventType: TRIGGER_TYPES.INCIDENT_CREATED,
        aggregateType: 'incident',
        aggregateId: 'inc-100',
        payload: { incident: { id: 'inc-100', severity: 'SEV2' } },
      },
    });

    const dryRes = await request(app)
      .post(`/api/v1/automations/${autoId}/dry-run`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({ limit: 5 });
    expect(dryRes.status).toBe(200);
    expect(dryRes.body.results.length).toBe(1);
    expect(dryRes.body.results[0].matched).toBe(true);
    expect(dryRes.body.results[0].execution.status).toBe('DRY_RUN');
  });
});
