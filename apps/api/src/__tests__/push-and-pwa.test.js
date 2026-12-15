import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import {
  generatePushActionToken,
  verifyPushActionToken,
  buildSafePushPayload,
} from '@apiwatch/shared';
import { createApp } from '../app.js';
import { generateAccessToken } from '../utils/tokens.js';
import { deliverPushNotifications } from '../../../../apps/worker/src/alerting/push-delivery.js';
import { EscalationEngine } from '../../../../apps/worker/src/alerting/escalation-engine.js';

describe('Web Push, VAPID, Signed Action Tokens & Escalation Integration', () => {
  let db;
  let app;
  let orgA;
  let orgB;
  let engineerA;
  let viewerA;
  let adminB;
  let tokenEngineerA;
  let tokenViewerA;
  let tokenAdminB;

  beforeEach(async () => {
    db = createMockPrisma();
    app = createApp({ db });

    orgA = await db.organization.create({
      data: { name: 'Org Alpha', slug: 'org-alpha' },
    });
    orgB = await db.organization.create({
      data: { name: 'Org Beta', slug: 'org-beta' },
    });

    engineerA = await db.user.create({
      data: { email: 'eng-a@alpha.test', passwordHash: 'hashed-secret-pw', name: 'Eng A' },
    });
    viewerA = await db.user.create({
      data: { email: 'viewer-a@alpha.test', passwordHash: 'hashed-secret-pw', name: 'Viewer A' },
    });
    adminB = await db.user.create({
      data: { email: 'admin-b@beta.test', passwordHash: 'hashed-secret-pw', name: 'Admin B' },
    });

    await db.membership.create({
      data: { organizationId: orgA.id, userId: engineerA.id, role: 'ENGINEER' },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: viewerA.id, role: 'VIEWER' },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: adminB.id, role: 'ADMIN' },
    });

    tokenEngineerA = generateAccessToken(engineerA);
    tokenViewerA = generateAccessToken(viewerA);
    tokenAdminB = generateAccessToken(adminB);
  });

  it('registers, lists (masked), and revokes push subscriptions with tenant & user isolation', async () => {
    const keyRes = await request(app)
      .get('/api/v1/push/vapid-public-key')
      .set('Authorization', `Bearer ${tokenEngineerA}`)
      .expect(200);

    expect(keyRes.body.publicKey).toBeTruthy();
    expect(keyRes.body.privateKey).toBeUndefined();

    const subRes = await request(app)
      .post('/api/v1/push/subscriptions')
      .set('Authorization', `Bearer ${tokenEngineerA}`)
      .set('x-organization-id', orgA.id)
      .send({
        endpoint: 'https://fcm.googleapis.com/fcm/send/secret-device-token-123456',
        keys: {
          p256dh:
            'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
          auth: 'tBHItJI5svbpez7KI4CCXg',
        },
        deviceLabel: 'Pixel 9 Pro',
      })
      .expect(201);

    const subId = subRes.body.subscription.id;
    expect(subRes.body.subscription.deviceLabel).toBe('Pixel 9 Pro');
    expect(subRes.body.subscription.endpointPreview).not.toContain('secret-device-token');

    // Viewer A cannot revoke Engineer A's subscription
    await request(app)
      .delete(`/api/v1/push/subscriptions/${subId}`)
      .set('Authorization', `Bearer ${tokenViewerA}`)
      .set('x-organization-id', orgA.id)
      .expect(403);

    // Admin B (different org) cannot see or revoke Org A's subscription
    await request(app)
      .delete(`/api/v1/push/subscriptions/${subId}`)
      .set('Authorization', `Bearer ${tokenAdminB}`)
      .set('x-organization-id', orgB.id)
      .expect(404);

    // Engineer A revokes own subscription
    await request(app)
      .delete(`/api/v1/push/subscriptions/${subId}`)
      .set('Authorization', `Bearer ${tokenEngineerA}`)
      .set('x-organization-id', orgA.id)
      .expect(200);

    const listRes = await request(app)
      .get('/api/v1/push/subscriptions')
      .set('Authorization', `Bearer ${tokenEngineerA}`)
      .set('x-organization-id', orgA.id)
      .expect(200);

    expect(listRes.body.subscriptions[0].isActive).toBe(false);
    expect(listRes.body.subscriptions[0].revokedAt).toBeTruthy();
  });

  it('builds sanitized push payloads without secrets and verifies short-lived signed tokens', () => {
    const incident = {
      id: '11111111-1111-1111-1111-111111111111',
      organizationId: orgA.id,
      title: 'Checkout API 500 spike',
      severity: 'SEV1',
      status: 'DETECTED',
      ackToken: 'legacy-static-ack-token-should-not-leak',
    };

    const nowMs = 1_700_000_000_000;
    const ackToken = generatePushActionToken({
      incidentId: incident.id,
      organizationId: orgA.id,
      userId: engineerA.id,
      action: 'acknowledge',
      expiresInSeconds: 60,
      nowMs,
    });

    const payload = buildSafePushPayload({
      incident,
      service: { name: 'Checkout API' },
      ackToken,
      apiBaseUrl: 'http://localhost:5000',
      appBaseUrl: 'http://localhost:5173',
    });

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('legacy-static-ack-token');
    expect(serialized).not.toContain('hashed-secret-pw');
    expect(payload.actions).toEqual([
      { action: 'acknowledge', title: 'Acknowledge' },
      { action: 'open', title: 'Open' },
    ]);
    expect(payload.requireInteraction).toBe(true);

    // Valid before expiry
    const verified = verifyPushActionToken(ackToken, {
      nowMs: nowMs + 30_000,
      expectedAction: 'acknowledge',
    });
    expect(verified.incidentId).toBe(incident.id);
    expect(verified.organizationId).toBe(orgA.id);

    // Expired after TTL
    expect(() =>
      verifyPushActionToken(ackToken, {
        nowMs: nowMs + 61_000,
        expectedAction: 'acknowledge',
      })
    ).toThrow(/expired/i);

    // Tampered signature rejected
    const tampered = `${ackToken.slice(0, -4)}AAAA`;
    expect(() => verifyPushActionToken(tampered)).toThrow(/signature/i);
  });

  it('enforces token expiry, permission, and tenant checks on POST /api/v1/incidents/push-ack', async () => {
    const incident = await db.incident.create({
      data: {
        organizationId: orgA.id,
        title: 'DB Pool Exhausted',
        severity: 'SEV1',
        status: 'DETECTED',
      },
    });

    // 1. Expired token -> 401
    const expiredToken = generatePushActionToken({
      incidentId: incident.id,
      organizationId: orgA.id,
      userId: engineerA.id,
      expiresInSeconds: 10,
      nowMs: Date.now() - 60_000,
    });
    await request(app).post('/api/v1/incidents/push-ack').send({ token: expiredToken }).expect(401);

    // 2. VIEWER role -> 403 Forbidden
    const viewerToken = generatePushActionToken({
      incidentId: incident.id,
      organizationId: orgA.id,
      userId: viewerA.id,
    });
    await request(app).post('/api/v1/incidents/push-ack').send({ token: viewerToken }).expect(403);

    // 3. Cross-tenant mismatch -> 404
    const crossTenantToken = generatePushActionToken({
      incidentId: incident.id,
      organizationId: orgB.id,
      userId: adminB.id,
    });
    await request(app)
      .post('/api/v1/incidents/push-ack')
      .send({ token: crossTenantToken })
      .expect(404);
  });

  it('respects quiet hours for SEV2 while allowing SEV1 override, retries transient failures, and cleans up 410 expired subscriptions', async () => {
    await db.pushSubscription.upsert({
      where: {
        organizationId_userId_endpoint: {
          organizationId: orgA.id,
          userId: engineerA.id,
          endpoint: 'https://push.example.test/sub-active',
        },
      },
      create: {
        organizationId: orgA.id,
        userId: engineerA.id,
        endpoint: 'https://push.example.test/sub-active',
        p256dh:
          'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
        auth: 'tBHItJI5svbpez7KI4CCXg',
        deviceLabel: 'Active Phone',
      },
      update: {},
    });

    const expiredSub = await db.pushSubscription.upsert({
      where: {
        organizationId_userId_endpoint: {
          organizationId: orgA.id,
          userId: engineerA.id,
          endpoint: 'https://push.example.test/sub-gone',
        },
      },
      create: {
        organizationId: orgA.id,
        userId: engineerA.id,
        endpoint: 'https://push.example.test/sub-gone',
        p256dh:
          'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
        auth: 'tBHItJI5svbpez7KI4CCXg',
        deviceLabel: 'Old Phone',
      },
      update: {},
    });

    await db.pushPreference.upsert({
      where: { organizationId_userId: { organizationId: orgA.id, userId: engineerA.id } },
      create: {
        organizationId: orgA.id,
        userId: engineerA.id,
        enabled: true,
        severities: ['SEV1', 'SEV2'],
        quietHours: {
          enabled: true,
          timezone: 'UTC',
          start: '22:00',
          end: '08:00',
          days: [0, 1, 2, 3, 4, 5, 6],
          bypassSev1: true,
        },
      },
      update: {},
    });

    const quietTime = new Date('2026-12-15T23:30:00Z');
    const calls = [];
    const mockPushSender = async (sub) => {
      calls.push(sub.endpoint);
      if (sub.endpoint.endsWith('sub-gone')) {
        const err = new Error('Subscription expired');
        err.statusCode = 410;
        throw err;
      }
      if (calls.filter((e) => e.endsWith('sub-active')).length === 1) {
        const err = new Error('Transient 503');
        err.statusCode = 503;
        throw err;
      }
      return { statusCode: 201 };
    };

    // SEV2 is suppressed during quiet hours
    const sev2Result = await deliverPushNotifications({
      db,
      organizationId: orgA.id,
      userId: engineerA.id,
      incident: { id: 'inc-sev2', severity: 'SEV2', title: 'High latency', status: 'DETECTED' },
      pushSender: mockPushSender,
      atTime: quietTime,
    });
    expect(sev2Result.suppressed).toBe(true);
    expect(sev2Result.reason).toBe('QUIET_HOURS');
    expect(calls).toHaveLength(0);

    // SEV1 overrides quiet hours, retries 503 -> 201, and cleans up 410 subscription
    const sev1Result = await deliverPushNotifications({
      db,
      organizationId: orgA.id,
      userId: engineerA.id,
      incident: { id: 'inc-sev1', severity: 'SEV1', title: 'API Down', status: 'DETECTED' },
      pushSender: mockPushSender,
      atTime: quietTime,
    });
    expect(sev1Result.success).toBe(true);
    expect(sev1Result.sent).toBe(1);
    expect(sev1Result.expired).toBe(1);

    const reloadedExpired = await db.pushSubscription.findUnique({ where: { id: expiredSub.id } });
    expect(reloadedExpired.isActive).toBe(false);
    expect(reloadedExpired.revokedAt).toBeTruthy();
  });

  it('DONE WHEN: SEV1 incident sends push first, tapping Acknowledge acknowledges it, and escalation timer stops', async () => {
    await db.pushSubscription.upsert({
      where: {
        organizationId_userId_endpoint: {
          organizationId: orgA.id,
          userId: engineerA.id,
          endpoint: 'https://push.example.test/oncall-phone',
        },
      },
      create: {
        organizationId: orgA.id,
        userId: engineerA.id,
        endpoint: 'https://push.example.test/oncall-phone',
        p256dh:
          'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
        auth: 'tBHItJI5svbpez7KI4CCXg',
        deviceLabel: 'On-Call Phone',
      },
      update: {},
    });

    const policy = await db.escalationPolicy.create({
      data: {
        organizationId: orgA.id,
        name: 'SEV1 Push-First Policy',
      },
    });
    await db.escalationStep.create({
      data: {
        escalationPolicyId: policy.id,
        stepOrder: 1,
        delayMinutes: 0,
        targetType: 'USER',
        targetId: engineerA.id,
      },
    });
    const fallbackChannel = await db.alertChannel.create({
      data: {
        organizationId: orgA.id,
        name: 'Fallback Email',
        type: 'EMAIL',
        config: { email: 'team@alpha.test' },
      },
    });
    await db.escalationStep.create({
      data: {
        escalationPolicyId: policy.id,
        stepOrder: 2,
        delayMinutes: 5,
        targetType: 'CHANNEL',
        targetId: fallbackChannel.id,
      },
    });

    await db.alertRule.create({
      data: {
        organizationId: orgA.id,
        name: 'SEV1 Rule',
        isEnabled: true,
        severities: ['SEV1'],
        channelIds: [],
        escalationPolicyId: policy.id,
      },
    });

    const incident = await db.incident.create({
      data: {
        organizationId: orgA.id,
        title: 'SEV1 Total Outage',
        severity: 'SEV1',
        status: 'DETECTED',
      },
    });

    const sentPushes = [];
    const mockPushSender = async (sub, body, opts) => {
      sentPushes.push({ sub, payload: JSON.parse(body), opts });
      return { statusCode: 201 };
    };

    const engine = new EscalationEngine({ db, pushSender: mockPushSender });
    await engine.triggerIncidentAlerts(incident);

    // 1. Push was sent first
    expect(sentPushes).toHaveLength(1);
    const pushPayload = sentPushes[0].payload;
    expect(pushPayload.severity).toBe('SEV1');
    expect(pushPayload.ackToken).toBeTruthy();

    const deliveries = await db.notificationDelivery.findMany({
      where: { organizationId: orgA.id, incidentId: incident.id },
    });
    expect(deliveries.some((d) => d.channelType === 'PUSH' && d.status === 'DELIVERED')).toBe(true);

    // 2. User taps Acknowledge -> calls /api/v1/incidents/push-ack with short-lived token
    const ackRes = await request(app)
      .post('/api/v1/incidents/push-ack')
      .send({ token: pushPayload.ackToken })
      .expect(200);

    expect(ackRes.body.incident.status).toBe('ACKNOWLEDGED');
    expect(ackRes.body.incident.acknowledgedAt).toBeTruthy();

    // 3. Escalation timer stops: advancing time past step 2 delay does NOT escalate
    const futureTime = new Date(Date.now() + 30 * 60 * 1000);
    const escResult = await engine.processPendingEscalations(futureTime);
    expect(escResult.escalatedCount).toBe(0);

    const updatedIncident = await db.incident.findUnique({ where: { id: incident.id } });
    expect(updatedIncident.currentEscalationStep).toBe(1);
  });
});
