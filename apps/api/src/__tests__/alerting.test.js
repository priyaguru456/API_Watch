import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';
import { createAuditService } from '../services/audit.service.js';

describe('Alerting & Escalation API (apps/api)', () => {
  let db;
  let app;
  let vault;
  let auditService;

  // Tenant A
  let userA;
  let orgA;
  let tokenA;

  // Tenant B
  let userB;
  let orgB;
  let tokenB;

  const RAW_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  beforeEach(async () => {
    db = createMockPrisma();

    const masterKeyProvider = new EnvMasterKeyProvider({
      keys: { v1: RAW_MASTER_KEY },
      activeKeyId: 'v1',
    });
    vault = createVaultService({ masterKeyProvider, keyStore: new MemoryKeyStore(), db });
    auditService = createAuditService({ db });

    app = createApp({
      db,
      vault,
      auditService,
    });

    // Seed Tenant A
    userA = await db.user.create({
      data: { email: 'alice@tenant-a.com', passwordHash: 'hash-a', name: 'Alice SRE' },
    });
    orgA = await db.organization.create({
      data: { name: 'Acme Corp', slug: 'acme-corp' },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    tokenA = generateAccessToken({ id: userA.id, email: userA.email });

    // Seed Tenant B
    userB = await db.user.create({
      data: { email: 'bob@tenant-b.com', passwordHash: 'hash-b', name: 'Bob Ops' },
    });
    orgB = await db.organization.create({
      data: { name: 'Beta Systems', slug: 'beta-systems' },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
    });
    tokenB = generateAccessToken({ id: userB.id, email: userB.email });
  });

  describe('Alert Channels Management & Test-Notification Button Endpoint', () => {
    it('creates, lists, and secures alert channels with vault encryption', async () => {
      // Create Slack channel
      const resSlack = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/channels`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: '#critical-alerts',
          type: 'SLACK',
          config: { webhookUrl: 'https://example.com/slack/webhook' },
        });

      expect(resSlack.status).toBe(201);
      expect(resSlack.body.success).toBe(true);
      expect(resSlack.body.channel.name).toBe('#critical-alerts');
      expect(resSlack.body.channel.type).toBe('SLACK');
      expect(resSlack.body.channel.encryptedSecret).toBeUndefined(); // Never leaked

      // Create Webhook channel with secret
      const resWebhook = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/channels`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Partner Paging Webhook',
          type: 'WEBHOOK',
          config: { webhookUrl: 'https://example.com/apiwatch/webhook' },
          secret: 'super-secret-signing-key',
        });

      expect(resWebhook.status).toBe(201);
      const webhookId = resWebhook.body.channel.id;

      // Verify stored secret is encrypted in database
      const stored = await db.alertChannel.findUnique({ where: { id: webhookId } });
      expect(stored.encryptedSecret).toBeDefined();
      expect(stored.encryptedSecret).toContain('vault:v');

      // List channels
      const resList = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/alerting/channels`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resList.status).toBe(200);
      expect(resList.body.channels.length).toBe(2);
      expect(resList.body.channels[0].encryptedSecret).toBeUndefined();
    });

    it('triggers test notification via test-notification button endpoint', async () => {
      // Create Email channel
      const resChannel = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/channels`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Primary SRE Email',
          type: 'EMAIL',
          config: { email: 'sre-team@acme.com' },
        });

      const channelId = resChannel.body.channel.id;

      // Test notification button endpoint
      const resTest = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/channels/${channelId}/test`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ message: 'Manual test from dashboard button' });

      expect(resTest.status).toBe(200);
      expect(resTest.body.success).toBe(true);
      expect(resTest.body.recipient).toBe('sre-team@acme.com');

      // Verify delivery record was tracked
      const deliveries = await db.notificationDelivery.findMany({
        where: { organizationId: orgA.id, channelId },
      });
      expect(deliveries.length).toBe(1);
      expect(deliveries[0].status).toBe('DELIVERED');
    });

    it('enforces multi-tenant isolation on alert channels', async () => {
      // Org A creates a channel
      const resChannel = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/channels`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Org A Secret Channel',
          type: 'SLACK',
          config: { webhookUrl: 'https://example.com/orgA' },
        });
      const channelId = resChannel.body.channel.id;

      // Org B user attempts to access Org A channel
      const resGet = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/alerting/channels/${channelId}`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(resGet.status).toBe(403); // Forbidden cross-tenant

      // Org B user attempts to delete Org A channel within Org B path
      const resDel = await request(app)
        .delete(`/api/v1/orgs/${orgB.id}/alerting/channels/${channelId}`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(resDel.status).toBe(404);
    });
  });

  describe('Alert Rules & Routing', () => {
    it('creates alert rule with severity and quiet hours configuration', async () => {
      const resRule = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/rules`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Production SEV1/SEV2 Paging Rule',
          description: 'Pages on-call team for high-impact production outages',
          severities: ['SEV1', 'SEV2'],
          environments: ['prod'],
          quietHours: {
            enabled: true,
            timezone: 'UTC',
            start: '23:00',
            end: '07:00',
            days: [1, 2, 3, 4, 5],
            bypassSeverities: ['SEV1'],
          },
        });

      expect(resRule.status).toBe(201);
      expect(resRule.body.rule.severities).toEqual(['SEV1', 'SEV2']);
      expect(resRule.body.rule.quietHours.start).toBe('23:00');
    });
  });

  describe('Escalation Policies & On-Call Schedules', () => {
    it('creates multi-step escalation policy and on-call schedule with overrides', async () => {
      // 1. Create on-call schedule
      const resSched = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/schedules`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Primary Tier 1 On-Call',
          timezone: 'America/New_York',
          rotations: [
            {
              name: 'Weekly Rotation',
              type: 'WEEKLY',
              userIds: [userA.id],
              handoffTime: '09:00',
            },
          ],
        });

      expect(resSched.status).toBe(201);
      const scheduleId = resSched.body.schedule.id;

      // 2. Add temporary override
      const resOverride = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/schedules/${scheduleId}/overrides`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          userId: userA.id,
          startTime: new Date().toISOString(),
          endTime: new Date(Date.now() + 86400000).toISOString(),
        });

      expect(resOverride.status).toBe(201);

      // 3. Create Escalation Policy
      const resPolicy = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/escalation-policies`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Critical Escalation Matrix',
          repeatCount: 1,
          steps: [
            { stepOrder: 1, delayMinutes: 0, targetType: 'SCHEDULE', targetId: scheduleId },
            { stepOrder: 2, delayMinutes: 15, targetType: 'USER', targetId: userA.id },
          ],
        });

      expect(resPolicy.status).toBe(201);
      expect(resPolicy.body.policy.steps.length).toBe(2);
    });
  });

  describe('Maintenance Windows Management', () => {
    it('creates and lists maintenance windows with alert suppression', async () => {
      const startTime = new Date(Date.now() - 3600000).toISOString();
      const endTime = new Date(Date.now() + 3600000).toISOString();

      const resWindow = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/alerting/maintenance-windows`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Database Migration Window',
          startTime,
          endTime,
          suppressAlerts: true,
        });

      expect(resWindow.status).toBe(201);
      expect(resWindow.body.maintenanceWindow.suppressAlerts).toBe(true);
    });
  });

  describe('Acknowledge-From-Link Endpoint', () => {
    it('acknowledges an incident via one-click link token without interactive login', async () => {
      // Seed open incident with ackToken
      const ackToken = 'secure-ack-token-12345';
      const incident = await db.incident.create({
        data: {
          organizationId: orgA.id,
          title: 'Kafka broker disconnect',
          severity: 'SEV1',
          status: 'DETECTED',
          ackToken,
        },
      });

      // Acknowledge via GET /api/v1/incidents/ack/:token
      const resAck = await request(app).get(`/api/v1/incidents/ack/${ackToken}`);

      expect(resAck.status).toBe(200);
      expect(resAck.body.success).toBe(true);
      expect(resAck.body.incident.status).toBe('ACKNOWLEDGED');
      expect(resAck.body.incident.acknowledgedAt).toBeDefined();

      // Second attempt is idempotent
      const resAckAgain = await request(app).get(`/api/v1/incidents/ack/${ackToken}`);
      expect(resAckAgain.status).toBe(200);
      expect(resAckAgain.body.message).toContain('already been acknowledged');
    });

    it('returns 404 for invalid acknowledgment token', async () => {
      const res = await request(app).get(`/api/v1/incidents/ack/invalid-token-xyz`);
      expect(res.status).toBe(404);
    });
  });
});
