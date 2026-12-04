import { describe, it, expect, beforeEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import {
  EscalationEngine,
  processAlertNotification,
  checkMaintenanceWindowSuppression,
  checkQuietHoursSuppression,
  resolveOnCallUser,
  buildAckUrl,
  generateWebhookSignature,
} from '../index.js';

describe('Alerting, Escalation Engine & Maintenance Window Suppression (apps/worker)', () => {
  let db;
  let escalationEngine;
  const orgId = 'org-alert-1111';

  beforeEach(() => {
    db = createMockPrisma({ enforceRls: false });
    escalationEngine = new EscalationEngine({ db });
  });

  describe('On-Call Schedule & Override Resolution', () => {
    it('resolves on-call engineer from weekly rotation and applies active overrides', () => {
      const schedule = {
        id: 'sched-1',
        name: 'SRE Primary',
        rotations: [
          {
            name: 'Weekly Rotation',
            type: 'WEEKLY',
            userIds: ['user-alice', 'user-bob', 'user-charlie'],
            startDate: new Date('2026-01-01T00:00:00Z'),
          },
        ],
      };

      // 1. Base rotation at start date
      const resStart = resolveOnCallUser(schedule, [], new Date('2026-01-02T00:00:00Z'));
      expect(resStart.userId).toBe('user-alice');
      expect(resStart.isOverride).toBe(false);

      // 2. Base rotation 1 week later
      const resWeek1 = resolveOnCallUser(schedule, [], new Date('2026-01-09T00:00:00Z'));
      expect(resWeek1.userId).toBe('user-bob');

      // 3. Temporary override takes precedence
      const overrides = [
        {
          id: 'ov-1',
          scheduleId: 'sched-1',
          userId: 'user-charlie',
          startTime: new Date('2026-01-08T12:00:00Z'),
          endTime: new Date('2026-01-10T12:00:00Z'),
        },
      ];

      const resOverride = resolveOnCallUser(schedule, overrides, new Date('2026-01-09T00:00:00Z'));
      expect(resOverride.userId).toBe('user-charlie');
      expect(resOverride.isOverride).toBe(true);
      expect(resOverride.overrideId).toBe('ov-1');
    });
  });

  describe('Maintenance Window Alert Suppression', () => {
    it('suppresses alerts when an active maintenance window covers the service or organization', async () => {
      const now = new Date();
      const startTime = new Date(now.getTime() - 1800000); // 30m ago
      const endTime = new Date(now.getTime() + 1800000); // in 30m

      // Create active maintenance window
      await db.maintenanceWindow.create({
        data: {
          organizationId: orgId,
          name: 'Scheduled Database Upgrade',
          startTime,
          endTime,
          suppressAlerts: true,
          serviceIds: ['service-payment-api'],
        },
      });

      // 1. Check suppression for covered service
      const checkCovered = await checkMaintenanceWindowSuppression({
        db,
        organizationId: orgId,
        serviceId: 'service-payment-api',
        atTime: now,
      });
      expect(checkCovered.isSuppressed).toBe(true);
      expect(checkCovered.maintenanceWindow.name).toBe('Scheduled Database Upgrade');

      // 2. Check service not covered by specific window
      const checkOther = await checkMaintenanceWindowSuppression({
        db,
        organizationId: orgId,
        serviceId: 'service-auth-api',
        atTime: now,
      });
      expect(checkOther.isSuppressed).toBe(false);

      // 3. Process alert job during maintenance window -> marks SUPPRESSED
      const jobResult = await processAlertNotification(
        {
          data: {
            organizationId: orgId,
            serviceId: 'service-payment-api',
            incidentId: 'incident-mw-test',
            channelId: null,
            dedupeKey: 'mw-test-dedupe-key',
          },
        },
        { db }
      );

      expect(jobResult.status).toBe('suppressed');
      expect(jobResult.reason).toBe('MAINTENANCE_WINDOW');

      // Verify tracked NotificationDelivery
      const delivery = await db.notificationDelivery.findUnique({
        where: { id: jobResult.deliveryId },
      });
      expect(delivery.status).toBe('SUPPRESSED');
      expect(delivery.reason).toBe('MAINTENANCE_WINDOW');
    });
  });

  describe('Quiet Hours Alert Suppression', () => {
    it('suppresses non-critical alerts during quiet hours while SEV1 bypasses', () => {
      const quietHours = {
        enabled: true,
        timezone: 'UTC',
        start: '22:00',
        end: '08:00',
        days: [0, 1, 2, 3, 4, 5, 6],
        bypassSeverities: ['SEV1'],
      };

      // 23:30 UTC -> inside quiet hours
      const nightTime = new Date('2026-05-10T23:30:00Z');

      // SEV2 is suppressed
      const isSev2Quiet = checkQuietHoursSuppression(quietHours, 'SEV2', nightTime);
      expect(isSev2Quiet).toBe(true);

      // SEV1 bypasses quiet hours
      const isSev1Quiet = checkQuietHoursSuppression(quietHours, 'SEV1', nightTime);
      expect(isSev1Quiet).toBe(false);

      // 14:00 UTC -> daytime (outside quiet hours)
      const dayTime = new Date('2026-05-10T14:00:00Z');
      expect(checkQuietHoursSuppression(quietHours, 'SEV2', dayTime)).toBe(false);
    });
  });

  describe('Incident Escalation & Scheduled Stepping', () => {
    it('escalates unacknowledged incidents on schedule through configured escalation steps', async () => {
      // 1. Create alert channel
      const channel = await db.alertChannel.create({
        data: {
          organizationId: orgId,
          name: '#sre-oncall',
          type: 'SLACK',
          config: { webhookUrl: 'https://example.com/slack' },
        },
      });

      // 2. Create Escalation Policy with Step 1 (0 min) and Step 2 (10 min)
      const policy = await db.escalationPolicy.create({
        data: {
          organizationId: orgId,
          name: 'P1 Outage Policy',
          repeatCount: 1,
          steps: {
            create: [
              { stepOrder: 1, delayMinutes: 0, targetType: 'CHANNEL', targetId: channel.id },
              { stepOrder: 2, delayMinutes: 10, targetType: 'CHANNEL', targetId: channel.id },
            ],
          },
        },
        include: { steps: true },
      });

      // 3. Create incident with escalation policy assigned
      const incident = await db.incident.create({
        data: {
          organizationId: orgId,
          title: 'Database replica lag exceeding threshold',
          severity: 'SEV1',
          status: 'DETECTED',
          escalationPolicyId: policy.id,
          currentEscalationStep: 1,
          detectedAt: new Date('2026-05-10T10:00:00Z'),
          lastEscalatedAt: new Date('2026-05-10T10:00:00Z'),
        },
      });

      // At 10:05 (5 mins later), Step 2 is not yet due (requires 10 mins)
      const res5m = await escalationEngine.processPendingEscalations(
        new Date('2026-05-10T10:05:00Z')
      );
      expect(res5m.escalatedCount).toBe(0);

      // At 10:11 (11 mins later), Step 2 is due -> escalates!
      const res11m = await escalationEngine.processPendingEscalations(
        new Date('2026-05-10T10:11:00Z')
      );
      expect(res11m.escalatedCount).toBe(1);

      // Verify incident state updated
      const updatedInc = await db.incident.findUnique({ where: { id: incident.id } });
      expect(updatedInc.currentEscalationStep).toBe(2);

      // Verify timeline event recorded
      const events = await db.incidentEvent.findMany({ where: { incidentId: incident.id } });
      const escalationEvent = events.find((e) => e.description.includes('escalated to step 2'));
      expect(escalationEvent).toBeDefined();
    });

    it('sends recovery notification when incident auto-resolves', async () => {
      const channel = await db.alertChannel.create({
        data: {
          organizationId: orgId,
          name: 'DevOps Webhook',
          type: 'WEBHOOK',
          config: { webhookUrl: 'https://example.com/webhook' },
        },
      });

      // Seed resolved incident
      const incident = await db.incident.create({
        data: {
          organizationId: orgId,
          title: 'High CPU utilization on auth nodes',
          severity: 'SEV2',
          status: 'RESOLVED',
          resolvedAt: new Date(),
        },
      });

      // Record past delivery
      await db.notificationDelivery.create({
        data: {
          organizationId: orgId,
          incidentId: incident.id,
          channelId: channel.id,
          channelType: 'WEBHOOK',
          recipient: 'https://example.com/webhook',
          status: 'DELIVERED',
          dedupeKey: `initial-alert:${incident.id}`,
        },
      });

      // Trigger recovery alerts
      const res = await escalationEngine.triggerRecoveryAlerts(incident);
      expect(res.recoveryJobsEnqueued).toBe(1);

      // Verify recovery delivery recorded
      const recoveryDelivery = await db.notificationDelivery.findFirst({
        where: {
          incidentId: incident.id,
          dedupeKey: `incident:${incident.id}:channel:${channel.id}:resolved`,
        },
      });
      expect(recoveryDelivery).toBeDefined();
      expect(recoveryDelivery.status).toBe('DELIVERED');
    });
  });

  describe('Delivery Helpers & Webhook Signature', () => {
    it('generates HMAC-SHA256 signature and builds acknowledge-from-link URL', () => {
      const secret = 'my-webhook-secret';
      const timestamp = '1700000000';
      const payload = JSON.stringify({ event: 'incident.detected', id: 123 });

      const signature = generateWebhookSignature(payload, secret, timestamp);
      expect(signature).toMatch(/^sha256=[a-f0-9]{64}$/);

      const ackUrl = buildAckUrl('test-ack-token', 'https://api.apiwatch.dev');
      expect(ackUrl).toBe('https://api.apiwatch.dev/api/v1/incidents/ack/test-ack-token');
    });
  });
});
