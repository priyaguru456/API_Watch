import http from 'node:http';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from '../../../../packages/db/src/mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { eventBus } from '../services/event-bus.service.js';

describe('Real-time Events (SSE), Live Test Request, and Alerting Endpoints', () => {
  let db;
  let app;
  let userA;
  let userB;
  let orgA;
  let orgB;
  let tokenA;
  let tokenB;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: true });
    app = createApp({ db });

    // Seed User A and Org A (OWNER)
    userA = await db.user.create({
      data: {
        id: 'user-a-uuid',
        email: 'alice@company.com',
        passwordHash: 'hash',
        name: 'Alice',
      },
    });

    orgA = await db.organization.create({
      data: {
        id: 'org-a-uuid',
        name: 'Acme Corp',
        slug: 'acme-corp',
      },
    });

    await db.membership.create({
      data: {
        organizationId: orgA.id,
        userId: userA.id,
        role: 'OWNER',
      },
    });

    // Seed User B and Org B (OWNER)
    userB = await db.user.create({
      data: {
        id: 'user-b-uuid',
        email: 'bob@competitor.com',
        passwordHash: 'hash',
        name: 'Bob',
      },
    });

    orgB = await db.organization.create({
      data: {
        id: 'org-b-uuid',
        name: 'Beta LLC',
        slug: 'beta-llc',
      },
    });

    await db.membership.create({
      data: {
        organizationId: orgB.id,
        userId: userB.id,
        role: 'OWNER',
      },
    });

    tokenA = generateAccessToken(userA);
    tokenB = generateAccessToken(userB);
  });

  describe('Server-Sent Events (SSE) & EventBus', () => {
    it('initializes SSE stream and dispatches connected event', async () => {
      const server = app.listen(0);
      const port = server.address().port;

      await new Promise((resolve) => {
        const req = http.get(
          `http://127.0.0.1:${port}/api/v1/events?token=${tokenA}&organizationId=${orgA.id}`,
          (res) => {
            expect(res.statusCode).toBe(200);
            expect(res.headers['content-type']).toContain('text/event-stream');
            res.on('data', (chunk) => {
              const data = chunk.toString();
              if (data.includes('event: connected')) {
                req.destroy();
                server.close(() => resolve());
              }
            });
          }
        );
        req.on('error', () => {
          server.close(() => resolve());
        });
      });
    });

    it('fans out broadcast events across tenant organization channel', async () => {
      let receivedEvent = null;
      const unsubscribe = eventBus.subscribeOrg(orgA.id, (evt) => {
        receivedEvent = evt;
      });

      await eventBus.broadcastEvent(orgA.id, 'service:status', {
        serviceId: 'service-1',
        status: 'DOWN',
      });

      expect(receivedEvent).not.toBeNull();
      expect(receivedEvent.type).toBe('service:status');
      expect(receivedEvent.data.status).toBe('DOWN');
      expect(receivedEvent.organizationId).toBe(orgA.id);

      unsubscribe();
    });
  });

  describe('Live Service Test Request with SSRF & Assertions', () => {
    it('blocks internal private IP test requests with SSRF guard', async () => {
      const res = await request(app)
        .post('/api/v1/services/test-request')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          url: 'http://169.254.169.254/latest/meta-data',
          method: 'GET',
        });

      // SSRF guard blocks request and returns result indicating SSRF_BLOCKED
      expect(res.status).toBe(200);
      expect(res.body.testResult.isSuccess).toBe(false);
      expect(res.body.testResult.errorType).toBe('SSRF_BLOCKED');
    });

    it('evaluates assertion rules during test probe', async () => {
      const res = await request(app)
        .post('/api/v1/services/test-request')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          url: 'https://1.1.1.1',
          method: 'GET',
          assertions: [{ type: 'statusCode', expected: 200 }],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.testResult).toBeDefined();
      expect(Array.isArray(res.body.testResult.assertionResults)).toBe(true);
    });
  });

  describe('Simulate Status Flip & Live Outage Flow', () => {
    it('flips seeded service to DOWN, creates incident, and broadcasts SSE event', async () => {
      const service = await db.service.create({
        data: {
          organizationId: orgA.id,
          name: 'Payment Gateway',
          url: 'https://api.payment.example/health',
          status: 'OPERATIONAL',
          interval: 60,
          timeout: 10,
        },
      });

      let broadcasted = null;
      const unsubscribe = eventBus.subscribeOrg(orgA.id, (evt) => {
        if (evt.type === 'service:status') {
          broadcasted = evt;
        }
      });

      const res = await request(app)
        .post(`/api/v1/services/${service.id}/simulate-flip`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({ status: 'DOWN' });

      expect(res.status).toBe(200);
      expect(res.body.service.status).toBe('DOWN');
      expect(res.body.incident).toBeDefined();
      expect(res.body.incident.status).toBe('DETECTED');
      expect(res.body.checkResult.statusCode).toBe(503);

      expect(broadcasted).not.toBeNull();
      expect(broadcasted.data.status).toBe('DOWN');
      expect(broadcasted.data.serviceId).toBe(service.id);

      unsubscribe();
    });

    it('fetches service check history', async () => {
      const service = await db.service.create({
        data: {
          organizationId: orgA.id,
          name: 'Order API',
          url: 'https://api.order.example/health',
          status: 'OPERATIONAL',
        },
      });

      await db.checkResult.create({
        data: {
          organizationId: orgA.id,
          serviceId: service.id,
          statusCode: 200,
          responseTimeMs: 95,
          isSuccess: true,
          region: 'us-east-1',
          assertionResults: [{ type: 'statusCode', passed: true }],
          checkedAt: new Date(),
        },
      });

      const res = await request(app)
        .get(`/api/v1/services/${service.id}/checks`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.checks).toHaveLength(1);
      expect(res.body.checks[0].statusCode).toBe(200);
    });

    it('executes bulk actions on services', async () => {
      const s1 = await db.service.create({
        data: {
          organizationId: orgA.id,
          name: 'S1',
          url: 'https://s1.example.com',
          status: 'OPERATIONAL',
        },
      });
      const s2 = await db.service.create({
        data: {
          organizationId: orgA.id,
          name: 'S2',
          url: 'https://s2.example.com',
          status: 'OPERATIONAL',
        },
      });

      const res = await request(app)
        .post('/api/v1/services/bulk-actions')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          action: 'pause',
          serviceIds: [s1.id, s2.id],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBe(2);

      const checkS1 = await db.service.findUnique({ where: { id: s1.id } });
      expect(checkS1.status).toBe('PAUSED');
    });
  });

  describe('Alert Channels & Alert Rules Management', () => {
    it('creates alert channel with encrypted secret and prevents secret leaks', async () => {
      const res = await request(app)
        .post('/api/v1/alerts/channels')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          name: 'Slack Alerts',
          type: 'SLACK',
          config: { webhookUrl: 'https://hooks.slack.com/services/T00/B00/X00' },
          secret: 'secret-token-1234',
          isEnabled: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.channel.name).toBe('Slack Alerts');
      // Raw secret must never be returned
      expect(res.body.channel.secret).toBeUndefined();
      expect(res.body.channel.encryptedSecret).toBeUndefined();

      // List channels
      const listRes = await request(app)
        .get('/api/v1/alerts/channels')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id);

      expect(listRes.status).toBe(200);
      expect(listRes.body.channels).toHaveLength(1);
      expect(listRes.body.channels[0].encryptedSecret).toBeUndefined();
    });

    it('enforces tenant isolation: Org B cannot view or modify Org A channels', async () => {
      const channel = await db.alertChannel.create({
        data: {
          organizationId: orgA.id,
          name: 'Org A Channel',
          type: 'EMAIL',
          config: { recipients: ['ops@acme.com'] },
        },
      });

      // Org B tries to delete Org A's channel
      const resDelete = await request(app)
        .delete(`/api/v1/alerts/channels/${channel.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .set('X-Organization-Id', orgB.id);

      expect(resDelete.status).toBe(404);

      // Org B lists channels and sees nothing
      const resList = await request(app)
        .get('/api/v1/alerts/channels')
        .set('Authorization', `Bearer ${tokenB}`)
        .set('X-Organization-Id', orgB.id);

      expect(resList.status).toBe(200);
      expect(resList.body.channels).toHaveLength(0);
    });

    it('creates, updates, and deletes alert rules', async () => {
      const res = await request(app)
        .post('/api/v1/alerts/rules')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          name: 'Critical Services Alert Rule',
          description: 'Notify when critical service fails',
          isEnabled: true,
          severities: ['SEV1', 'SEV2'],
          environments: ['prod'],
        });

      expect(res.status).toBe(201);
      const ruleId = res.body.rule.id;

      // Toggle rule isEnabled
      const patchRes = await request(app)
        .patch(`/api/v1/alerts/rules/${ruleId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({ isEnabled: false });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.rule.isEnabled).toBe(false);

      // Delete rule
      const deleteRes = await request(app)
        .delete(`/api/v1/alerts/rules/${ruleId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id);

      expect(deleteRes.status).toBe(200);
    });
  });
});
