import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import {
  computeServiceReliabilityScore,
  clusterRecurringIncidents,
  detectBlameLanguage,
} from '@apiwatch/shared';
import { createApp } from '../app.js';
import {
  assemblePostmortemTimeline,
  processOverdueActionItemReminders,
} from '../services/postmortem.service.js';
import { sendWeeklyInsightsDigest } from '../services/insights.service.js';
import { runOverdueActionItemRemindersJob } from '../../../worker/src/postmortems/postmortem-jobs.js';

async function seedOrgAndUser(db) {
  const org = await db.organization.create({
    data: { name: 'Reliability Org', slug: `rel-${crypto.randomBytes(4).toString('hex')}` },
  });
  const user = await db.user.create({
    data: {
      email: `eng-${crypto.randomBytes(4).toString('hex')}@example.com`,
      name: 'Alice Engineer',
      passwordHash: 'hashed',
    },
  });
  await db.membership.create({
    data: {
      organizationId: org.id,
      userId: user.id,
      role: 'OWNER',
    },
  });
  const rawKey = `ak_live_${crypto.randomBytes(16).toString('hex')}`;
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  await db.apiKey.create({
    data: {
      organizationId: org.id,
      name: 'Test Key',
      keyHash,
      keyPrefix: rawKey.slice(0, 12),
      scopes: [
        'incidents:read',
        'incidents:write',
        'analytics:read',
        'dashboards:read',
        'dashboards:write',
      ],
    },
  });
  return { org, user, rawKey };
}

describe('Postmortems, Action Items, Clustering & Reliability Insights', () => {
  let db;

  beforeEach(() => {
    db = createMockPrisma();
  });

  it('assembles timeline matching real incident events, notifications, deployments, and anomalies in exact chronological order', async () => {
    const { org, user } = await seedOrgAndUser(db);
    const svc = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Checkout API',
        url: 'https://checkout.example.com/health',
        environment: 'prod',
      },
    });

    const nowMs = Date.now();
    const t0 = new Date(nowMs - 20 * 60 * 1000);
    const t1 = new Date(nowMs - 15 * 60 * 1000);
    const t2 = new Date(nowMs - 14 * 60 * 1000);
    const t3 = new Date(nowMs - 13 * 60 * 1000);
    const t4 = new Date(nowMs - 1 * 60 * 1000);

    const inc = await db.incident.create({
      data: {
        organizationId: org.id,
        serviceId: svc.id,
        title: 'Checkout 502 Bad Gateway',
        severity: 'SEV1',
        status: 'RESOLVED',
        createdAt: t1,
        resolvedAt: t4,
      },
    });

    const dep = await db.deployment.create({
      data: {
        organizationId: org.id,
        serviceId: svc.id,
        environment: 'prod',
        version: 'v2.4.1',
        status: 'SUCCEEDED',
        actor: 'ci-bot',
        startedAt: t0,
        deployedAt: t0,
      },
    });

    const anom = await db.anomalyEvent.create({
      data: {
        organizationId: org.id,
        serviceId: svc.id,
        type: 'ERROR_SPIKE',
        metric: '5xx_rate',
        severity: 'CRITICAL',
        score: 9.4,
        message: '5xx rate jumped to 42%',
        detectedAt: t1,
      },
    });

    const ev1 = await db.incidentEvent.create({
      data: {
        organizationId: org.id,
        incidentId: inc.id,
        eventType: 'CREATED',
        title: 'Incident opened',
        description: 'Checkout returning 502',
        createdAt: t2,
      },
    });

    const notif = await db.notification.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        type: 'INCIDENT_ALERT',
        title: 'Paged on-call engineer',
        message: 'SEV1 Checkout 502 Bad Gateway',
        entityType: 'incident',
        entityId: inc.id,
        createdAt: t3,
      },
    });

    const ev2 = await db.incidentEvent.create({
      data: {
        organizationId: org.id,
        incidentId: inc.id,
        eventType: 'RESOLVED',
        title: 'Incident resolved after rollback',
        description: 'Rolled back to v2.4.0',
        createdAt: t4,
      },
    });

    const timeline = await assemblePostmortemTimeline({
      db,
      organizationId: org.id,
      incidentIds: [inc.id],
    });

    expect(timeline.map((e) => e.refId)).toEqual([
      dep.id,
      anom.id,
      ev1.id,
      notif.id,
      ev2.id,
    ]);
    expect(timeline.map((e) => e.source)).toEqual([
      'DEPLOYMENT',
      'ANOMALY',
      'INCIDENT_EVENT',
      'NOTIFICATION',
      'INCIDENT_EVENT',
    ]);
  });

  it('unit tests the documented reliability score formula and factor bounds', () => {
    const perfect = computeServiceReliabilityScore({
      sloCompliancePct: 100,
      weightedIncidentCount: 0,
      avgMttrSeconds: 0,
      maxErrorBudgetBurnRate: 0,
      openCriticalActionItemsCount: 0,
    });
    expect(perfect.score).toBe(100);
    expect(perfect.grade).toBe('A');

    // Specific weighted calculation:
    // sloCompliance: 90 * 0.30 = 27
    // incidentFrequency: (100 - 2*15=70) * 0.25 = 17.5
    // mttr: 7200s = 120m -> 100 - (120/240)*100 = 50 * 0.20 = 10
    // burn: 2x -> 100 - 50 = 50 * 0.15 = 7.5
    // openCriticalActions: 1 -> 75 * 0.10 = 7.5
    // Total = 27 + 17.5 + 10 + 7.5 + 7.5 = 69.5 (Grade D)
    const degraded = computeServiceReliabilityScore({
      sloCompliancePct: 90,
      weightedIncidentCount: 2,
      avgMttrSeconds: 7200,
      maxErrorBudgetBurnRate: 2,
      openCriticalActionItemsCount: 1,
    });
    expect(degraded.score).toBe(69.5);
    expect(degraded.grade).toBe('D');
    expect(degraded.factors.sloCompliance.score).toBe(90);
    expect(degraded.factors.incidentFrequency.score).toBe(70);
    expect(degraded.factors.mttr.score).toBe(50);
    expect(degraded.factors.errorBudgetBurn.score).toBe(50);
    expect(degraded.factors.openCriticalActions.score).toBe(75);
  });

  it('clusters seeded similar incidents together and separates unrelated incidents', () => {
    const baseTime = new Date('2026-11-10T14:00:00.000Z');
    const incidents = [
      // Cluster A: 3 similar DB pool exhaustion incidents on svc-auth around 14:00 UTC
      {
        id: 'inc-a1',
        serviceId: 'svc-auth',
        title: 'Postgres connection pool exhausted on auth-db 101',
        severity: 'SEV1',
        createdAt: baseTime,
      },
      {
        id: 'inc-a2',
        serviceId: 'svc-auth',
        title: 'Postgres connection pool exhausted on auth-db 204',
        severity: 'SEV2',
        createdAt: new Date(baseTime.getTime() + 24 * 60 * 60 * 1000 + 15 * 60 * 1000),
      },
      {
        id: 'inc-a3',
        serviceId: 'svc-auth',
        title: 'Postgres connection pool exhausted on auth-db 309',
        severity: 'SEV2',
        createdAt: new Date(baseTime.getTime() + 48 * 60 * 60 * 1000),
      },
      // Unrelated incident B: DNS resolution timeout on svc-billing at 03:00 UTC
      {
        id: 'inc-b1',
        serviceId: 'svc-billing',
        title: 'Stripe webhook TLS handshake timeout',
        severity: 'SEV3',
        createdAt: new Date('2026-11-11T03:00:00.000Z'),
      },
      // Unrelated incident C: Redis OOM on svc-cache at 21:00 UTC
      {
        id: 'inc-c1',
        serviceId: 'svc-cache',
        title: 'Redis cluster eviction memory limit reached',
        severity: 'SEV2',
        createdAt: new Date('2026-11-12T21:00:00.000Z'),
      },
    ];

    const result = clusterRecurringIncidents(incidents, []);
    expect(result.clusters.length).toBe(3);
    expect(result.repeatOffenders.length).toBe(1);
    expect(result.repeatOffenders[0].incidentCount).toBe(3);
    expect(result.repeatOffenders[0].supportingIncidents.map((i) => i.id).sort()).toEqual([
      'inc-a1',
      'inc-a2',
      'inc-a3',
    ]);
  });

  it('supports full postmortem workflow, blameless check, AI draft, public status page, action items, digest, and Markdown/PDF export', async () => {
    const app = createApp({ db });
    const { org, user, rawKey } = await seedOrgAndUser(db);

    const svc = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Payments API',
        url: 'https://payments.example.com/health',
        environment: 'prod',
      },
    });

    const statusPage = await db.statusPage.create({
      data: {
        organizationId: org.id,
        name: 'Public Status',
        slug: 'payments-status',
        visibility: 'PUBLIC',
      },
    });

    const inc = await db.incident.create({
      data: {
        organizationId: org.id,
        serviceId: svc.id,
        title: 'Payments gateway timeout',
        severity: 'SEV1',
        status: 'RESOLVED',
        mttrSeconds: 1800,
      },
    });

    // 1. Create postmortem with AI draft
    const createRes = await request(app)
      .post('/api/v1/postmortems')
      .set('X-API-Key', rawKey)
      .send({
        incidentIds: [inc.id],
        autoAssembleTimeline: true,
        generateAiDraft: true,
      })
      .expect(201);

    const pm = createRes.body.postmortem;
    expect(pm.status).toBe('DRAFT');
    expect(pm.aiDrafted).toBe(true);
    expect(pm.aiDraftNotice).toContain('Draft');

    // 2. Update with blaming language -> verify blamelessWarnings returned
    const updateRes = await request(app)
      .patch(`/api/v1/postmortems/${pm.id}`)
      .set('X-API-Key', rawKey)
      .send({
        summary: 'Outage caused by human error during deploy.',
        rootCauseFiveWhys: ['Timeout was low', 'Retries amplified load'],
        lessons: ['Add circuit breaker'],
      })
      .expect(200);

    expect(updateRes.body.postmortem.blamelessWarnings.length).toBeGreaterThan(0);
    expect(detectBlameLanguage('human error').length).toBe(1);

    // 3. Request review -> Approve -> Publish
    await request(app)
      .post(`/api/v1/postmortems/${pm.id}/request-review`)
      .set('X-API-Key', rawKey)
      .send({ reviewerIds: [{ userId: user.id, userName: user.name }] })
      .expect(200);

    await request(app)
      .post(`/api/v1/postmortems/${pm.id}/review`)
      .set('X-API-Key', rawKey)
      .send({ status: 'APPROVED', decisionNote: 'LGTM' })
      .expect(200);

    const pubRes = await request(app)
      .post(`/api/v1/postmortems/${pm.id}/publish`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(pubRes.body.postmortem.status).toBe('PUBLISHED');

    // 4. Sanitized public status page version
    await request(app)
      .put(`/api/v1/postmortems/${pm.id}/public`)
      .set('X-API-Key', rawKey)
      .send({
        statusPageId: statusPage.id,
        publicEnabled: true,
        publicApproved: true,
        publicTitle: 'Payments Latency Incident Summary',
        publicSummary: 'We resolved an upstream gateway timeout.',
        publicImpact: 'Elevated errors for 30 minutes.',
      })
      .expect(200);

    const publicRes = await request(app)
      .get('/api/v1/public/status/payments-status/postmortems')
      .expect(200);
    expect(publicRes.body.postmortems.length).toBe(1);
    expect(publicRes.body.postmortems[0].title).toBe('Payments Latency Incident Summary');

    // 5. Action item + owner notification + overdue reminder + dashboard widget
    const pastDue = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const aiRes = await request(app)
      .post('/api/v1/postmortems/action-items')
      .set('X-API-Key', rawKey)
      .send({
        postmortemId: pm.id,
        serviceId: svc.id,
        title: 'Add circuit breaker to Payments client',
        ownerId: user.id,
        ownerName: user.name,
        team: 'payments',
        priority: 'CRITICAL',
        dueDate: pastDue,
        externalTicketLink: 'https://jira.example.com/browse/PAY-101',
      })
      .expect(201);
    expect(aiRes.body.actionItem.notifiedAt).toBeTruthy();

    const reminderRes = await runOverdueActionItemRemindersJob({ db });
    expect(reminderRes.remindedCount).toBe(1);

    const statsRes = await request(app)
      .get('/api/v1/postmortems/action-items/stats')
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(statsRes.body.stats.overdue).toBe(1);
    expect(statsRes.body.stats.byTeam[0].team).toBe('payments');

    // 6. Export Markdown and PDF
    const mdRes = await request(app)
      .get(`/api/v1/postmortems/${pm.id}/export?format=markdown`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(mdRes.text).toContain('# Postmortem:');
    expect(mdRes.text).toContain('Add circuit breaker to Payments client');

    const pdfRes = await request(app)
      .get(`/api/v1/postmortems/${pm.id}/export?format=pdf`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.toString('utf8').startsWith('%PDF-1.4')).toBe(true);

    // 7. Weekly digest (Email & Slack)
    await db.alertChannel.create({
      data: {
        organizationId: org.id,
        name: 'Ops Email',
        type: 'EMAIL',
        config: { to: 'ops@example.com' },
      },
    });
    await db.alertChannel.create({
      data: {
        organizationId: org.id,
        name: 'Ops Slack',
        type: 'SLACK',
        config: { webhookUrl: 'https://hooks.slack.com/services/T00/B00/XXX' },
      },
    });

    const deliveredEmails = [];
    const deliveredSlacks = [];
    const digestRun = await sendWeeklyInsightsDigest({
      db,
      organizationId: org.id,
      deliverEmail: async (ch, payload) => deliveredEmails.push({ ch, payload }),
      deliverSlack: async (ch, payload) => deliveredSlacks.push({ ch, payload }),
    });
    expect(digestRun.emailSentCount).toBe(1);
    expect(digestRun.slackSentCount).toBe(1);
    expect(deliveredEmails[0].payload.subject).toContain('Weekly Reliability Insights Digest');
    expect(deliveredSlacks[0].payload.blocks.length).toBeGreaterThan(0);
  });
});
