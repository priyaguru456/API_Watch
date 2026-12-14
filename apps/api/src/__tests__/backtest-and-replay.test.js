import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import { BacktestJobManager } from '../services/backtest-job.service.js';

describe('Backtest & Incident Replay API', () => {
  let db;
  let app;
  let token;
  let orgId;
  let service;
  let alertRule;
  let backtestJobManager;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    backtestJobManager = new BacktestJobManager({ maxConcurrentPerOrg: 2 });
    app = createApp({ db, backtestJobManager });

    const regRes = await request(app).post('/api/v1/auth/register').send({
      email: 'backtest@example.com',
      password: 'Password123!',
      name: 'Backtest Tester',
      organizationName: 'Backtest Org',
    });

    token = regRes.body.accessToken || regRes.body.token;
    orgId = regRes.body.organization?.id || regRes.body.user?.organizationId;

    service = await db.service.create({
      data: {
        organizationId: orgId,
        name: 'Orders API',
        url: 'https://orders.example.com/health',
        criticality: 'HIGH',
        environment: 'prod',
        interval: 60,
        failureThreshold: 3,
        successThreshold: 2,
        quorumCount: 1,
        tags: ['core', 'payments'],
        status: 'OPERATIONAL',
      },
    });

    const channel = await db.alertChannel.create({
      data: {
        organizationId: orgId,
        name: 'Ops Slack',
        type: 'SLACK',
        config: { webhookUrl: 'https://hooks.slack.com/services/T00/B00/XXX' },
        isEnabled: true,
      },
    });

    alertRule = await db.alertRule.create({
      data: {
        organizationId: orgId,
        name: 'Prod Sev1-3 Rule',
        isEnabled: true,
        serviceIds: [service.id],
        environments: ['prod'],
        severities: ['SEV1', 'SEV2', 'SEV3'],
        channelIds: [channel.id],
      },
    });

    // Seed 30 days of historical checks:
    // - Incident burst A (20 days ago): 4 consecutive failures -> opens under threshold=3, NOT under threshold=5!
    // - Incident burst B (5 days ago): 6 consecutive failures -> opens under both 3 and 5!
    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const minMs = 60 * 1000;

    const checks = [];
    // Burst A: 4 failures (20 days ago)
    const burstA = nowMs - 20 * dayMs;
    for (let i = 0; i < 4; i++) {
      checks.push({
        organizationId: orgId,
        serviceId: service.id,
        statusCode: 500,
        responseTimeMs: 120,
        isSuccess: false,
        errorMessage: '500 Internal Server Error',
        region: 'us-east-1',
        checkedAt: new Date(burstA + i * minMs),
      });
    }
    for (let i = 4; i < 6; i++) {
      checks.push({
        organizationId: orgId,
        serviceId: service.id,
        statusCode: 200,
        responseTimeMs: 45,
        isSuccess: true,
        region: 'us-east-1',
        checkedAt: new Date(burstA + i * minMs),
      });
    }

    // Burst B: 6 failures (5 days ago)
    const burstB = nowMs - 5 * dayMs;
    for (let i = 0; i < 6; i++) {
      checks.push({
        organizationId: orgId,
        serviceId: service.id,
        statusCode: 503,
        responseTimeMs: 250,
        isSuccess: false,
        errorMessage: '503 Service Unavailable',
        region: 'us-east-1',
        checkedAt: new Date(burstB + i * minMs),
      });
    }
    for (let i = 6; i < 8; i++) {
      checks.push({
        organizationId: orgId,
        serviceId: service.id,
        statusCode: 200,
        responseTimeMs: 50,
        isSuccess: true,
        region: 'us-east-1',
        checkedAt: new Date(burstB + i * minMs),
      });
    }

    for (const chk of checks) {
      await db.checkResult.create({ data: chk });
    }
  });

  it('DONE WHEN: changing failure threshold from 3 to 5 over 30 days shows exact incident & notification delta', async () => {
    // Run 30-day backtest (triggers background job because > 7 days)
    const startRes = await request(app)
      .post('/api/v1/incident-config/backtest')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({
        rangeDays: 30,
        scope: { serviceId: service.id },
        proposed: { failureThreshold: 5, successThreshold: 2 },
      });

    expect(startRes.status).toBe(202);
    expect(startRes.body.async).toBe(true);
    const jobId = startRes.body.job.id;

    // Poll until completed
    let pollRes;
    for (let i = 0; i < 20; i++) {
      pollRes = await request(app)
        .get(`/api/v1/incident-config/backtest/${jobId}`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-Organization-Id', orgId);
      if (pollRes.body.job.status === 'COMPLETED') break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    expect(pollRes.status).toBe(200);
    expect(pollRes.body.job.status).toBe('COMPLETED');
    const { result } = pollRes.body;

    // Current (threshold=3) opens 2 incidents (Burst A + Burst B)
    // Proposed (threshold=5) opens 1 incident (Burst B only)
    expect(result.comparison.current.incidentCount).toBe(2);
    expect(result.comparison.proposed.incidentCount).toBe(1);
    expect(result.comparison.delta.incidentsDelta).toBe(-1);

    // Each opened+resolved incident sends 1 opened + 1 resolved notification = 2 per incident
    expect(result.comparison.current.notificationCount).toBe(4);
    expect(result.comparison.proposed.notificationCount).toBe(2);
    expect(result.comparison.delta.notificationsDelta).toBe(-2);

    // Short-lived noise estimate (both bursts <= 5m)
    expect(result.comparison.current.shortLivedCount).toBe(2);
    expect(result.comparison.proposed.shortLivedCount).toBe(1);
    expect(result.timeline.length).toBeGreaterThan(0);
  });

  it('supports synchronous backtest on alert-rules/:id/backtest for <= 7 days with maintenance window suppression', async () => {
    const burstB = Date.now() - 5 * 24 * 60 * 60 * 1000;
    const res = await request(app)
      .post(`/api/v1/alert-rules/${alertRule.id}/backtest`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({
        rangeDays: 7,
        proposed: {
          failureThreshold: 3,
          maintenanceWindows: [
            {
              name: 'Planned Deploy Window',
              startTime: new Date(burstB - 60_000).toISOString(),
              endTime: new Date(burstB + 15 * 60_000).toISOString(),
              suppressAlerts: true,
            },
          ],
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.async).toBe(false);
    expect(res.body.result.comparison.current.incidentCount).toBe(1);
    expect(res.body.result.comparison.current.notificationCount).toBe(2);
    expect(res.body.result.comparison.proposed.notificationCount).toBe(0);
    expect(res.body.result.comparison.proposed.suppressedNotificationCount).toBe(2);
  });

  it('enforces per-org concurrency limits and allows job cancellation', async () => {
    // Simulate 2 active jobs already running for org
    backtestJobManager._markActive(orgId, 'fake-job-1');
    backtestJobManager._markActive(orgId, 'fake-job-2');

    const limitRes = await request(app)
      .post('/api/v1/incident-config/backtest')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({ rangeDays: 7, scope: { serviceId: service.id }, proposed: { failureThreshold: 4 } });

    expect(limitRes.status).toBe(429);
    backtestJobManager._unmarkActive(orgId, 'fake-job-1');
    backtestJobManager._unmarkActive(orgId, 'fake-job-2');

    // Slow down checkResult.findMany briefly so cancellation arrives while RUNNING
    const origFindMany = db.checkResult.findMany.bind(db.checkResult);
    db.checkResult.findMany = async (args) => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return origFindMany(args);
    };

    // Start async job and cancel it
    const startRes = await request(app)
      .post('/api/v1/incident-config/backtest')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({ rangeDays: 30, scope: { serviceId: service.id }, proposed: { failureThreshold: 4 } });

    const jobId = startRes.body.job.id;
    const cancelRes = await request(app)
      .delete(`/api/v1/incident-config/backtest/${jobId}`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId);

    db.checkResult.findMany = origFindMany;
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.job.status).toBe('CANCELLED');
  });

  it('replays a past incident window with alternative thresholds and returns check timeline with decision points', async () => {
    const burstB = Date.now() - 5 * 24 * 60 * 60 * 1000;
    const incident = await db.incident.create({
      data: {
        organizationId: orgId,
        serviceId: service.id,
        status: 'RESOLVED',
        severity: 'SEV3',
        title: 'Orders API Outage',
        startedAt: new Date(burstB),
        detectedAt: new Date(burstB + 2 * 60 * 1000),
        resolvedAt: new Date(burstB + 7 * 60 * 1000),
        mttdSeconds: 120,
        mttrSeconds: 300,
      },
    });

    const replayRes = await request(app)
      .post(`/api/v1/incidents/${incident.id}/replay`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({
        paddingMinutes: 5,
        proposed: { failureThreshold: 5, successThreshold: 2 },
      });

    expect(replayRes.status).toBe(200);
    expect(replayRes.body.success).toBe(true);
    expect(replayRes.body.window.checksCount).toBe(8);
    expect(replayRes.body.current.incidentCount).toBe(1);
    expect(replayRes.body.proposed.incidentCount).toBe(1);
    // Detection delay increases from 3*60=180s to 5*60=300s (+120s)
    expect(replayRes.body.comparison.avgDetectionDelayDeltaSeconds).toBe(120);

    const openIdxCur = replayRes.body.checkTimeline.findIndex(
      (pt) => pt.currentDecision === 'INCIDENT_OPENED'
    );
    const openIdxProp = replayRes.body.checkTimeline.findIndex(
      (pt) => pt.proposedDecision === 'INCIDENT_OPENED'
    );
    expect(openIdxCur).toBe(2); // 3rd failure
    expect(openIdxProp).toBe(4); // 5th failure
  });
});
