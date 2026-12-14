import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import { generateAccessToken } from '../utils/tokens.js';
import { buildIncidentSlackBlocks } from '../services/slack-blocks.service.js';

async function seedOrgAndUsers(db) {
  const org = await db.organization.create({
    data: { name: 'Runbook Org', slug: `rb-${crypto.randomBytes(4).toString('hex')}` },
  });

  const admin = await db.user.create({
    data: {
      email: `admin-${crypto.randomBytes(4).toString('hex')}@example.com`,
      name: 'Ada Admin',
      passwordHash: 'hashed',
    },
  });
  await db.membership.create({
    data: { organizationId: org.id, userId: admin.id, role: 'ADMIN' },
  });

  const engineer = await db.user.create({
    data: {
      email: `eng-${crypto.randomBytes(4).toString('hex')}@example.com`,
      name: 'Eli Engineer',
      passwordHash: 'hashed',
    },
  });
  await db.membership.create({
    data: { organizationId: org.id, userId: engineer.id, role: 'ENGINEER' },
  });

  const adminToken = generateAccessToken(admin);
  const engineerToken = generateAccessToken(engineer);

  return { org, admin, engineer, adminToken, engineerToken };
}

describe('Runbooks: Models, Matching, Execution, Safety & Analytics', () => {
  let db;

  beforeEach(() => {
    db = createMockPrisma();
  });

  it('SEV2 incident shows a matching runbook, responder completes it with recorded timeline, and analytics report usage', async () => {
    const { org, adminToken, engineerToken } = await seedOrgAndUsers(db);
    const app = createApp({ db });

    const service = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Checkout API',
        url: 'https://checkout.internal.example/health',
        tags: ['payments', 'sev2'],
      },
    });

    await db.logEntry.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        level: 'ERROR',
        message: '502 Bad Gateway from upstream payment processor',
        ts: new Date(),
      },
    });

    // 1. Create & publish a runbook matching the service + error signature
    const createRes = await request(app)
      .post('/api/v1/runbooks')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        title: 'Checkout 502 Triage',
        description: 'Investigate upstream 502 errors on Checkout API',
        markdownBody: '## Overview\nCheck upstream gateway logs and decide on failover.',
        tags: ['payments', '502'],
        serviceIds: [service.id],
        errorSignatures: ['502 Bad Gateway'],
        steps: [
          {
            stepKey: 'query-errors',
            title: 'Inspect ERROR logs for incident window',
            type: 'QUERY',
            config: { source: 'LOGS', query: 'level:ERROR', timeWindowMinutes: 30 },
          },
          {
            stepKey: 'decide-upstream',
            title: 'Is upstream gateway down?',
            type: 'DECISION',
            config: {
              prompt: 'Did logs show upstream 502s?',
              branches: [
                { label: 'Yes - Failover', nextStepKey: 'manual-verify' },
                { label: 'No - Local issue', nextStepKey: 'manual-verify' },
              ],
            },
          },
          {
            stepKey: 'manual-verify',
            title: 'Verify error rate drops below 1%',
            type: 'MANUAL',
            config: { checklistItems: ['Check dashboard'] },
          },
        ],
      })
      .expect(201);

    const runbookId = createRes.body.runbook.id;
    expect(createRes.body.runbook.status).toBe('DRAFT');

    await request(app)
      .post(`/api/v1/runbooks/${runbookId}/submit-review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .expect(200);

    const pubRes = await request(app)
      .post(`/api/v1/runbooks/${runbookId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({ approved: true, reviewNote: 'LGTM' })
      .expect(200);

    expect(pubRes.body.runbook.status).toBe('PUBLISHED');

    // 2. Create a SEV2 incident
    const incident = await db.incident.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        severity: 'SEV2',
        status: 'DETECTED',
        title: 'Checkout API returning 502 Bad Gateway',
        summary: '502 Bad Gateway spike detected',
      },
    });

    // 3. Incident detail shows matching runbook & Slack blocks include runbook link
    const incDetailRes = await request(app)
      .get(`/api/v1/incidents/${incident.id}`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .expect(200);

    expect(incDetailRes.body.suggestedRunbooks.length).toBeGreaterThan(0);
    expect(incDetailRes.body.suggestedRunbooks[0].runbook.id).toBe(runbookId);

    const slackPayload = buildIncidentSlackBlocks({
      incident,
      service,
      matchedRunbooks: incDetailRes.body.suggestedRunbooks,
    });
    expect(JSON.stringify(slackPayload.blocks)).toContain('Checkout 502 Triage');

    // 4. Start runbook session
    const sessionRes = await request(app)
      .post('/api/v1/runbooks/sessions')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ runbookId, incidentId: incident.id })
      .expect(201);

    const sessionId = sessionRes.body.session.id;
    const steps = sessionRes.body.session.stepStates;
    expect(steps).toHaveLength(3);

    // 5. Execute read-only QUERY step
    const queryRes = await request(app)
      .post(`/api/v1/runbooks/sessions/${sessionId}/steps/${steps[0].stepId}/query`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .expect(200);

    expect(queryRes.body.session.stepStates[0].status).toBe('COMPLETED');
    expect(queryRes.body.session.stepStates[0].queryResult.count).toBe(1);

    // 6. Record DECISION branch
    const decisionRes = await request(app)
      .patch(`/api/v1/runbooks/sessions/${sessionId}/steps/${steps[1].stepId}`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ status: 'COMPLETED', decisionChosen: 'Yes - Failover' })
      .expect(200);

    expect(decisionRes.body.session.stepStates[1].branchTargetStepKey).toBe('manual-verify');

    // 7. Tick MANUAL step with notes & evidence
    await request(app)
      .patch(`/api/v1/runbooks/sessions/${sessionId}/steps/${steps[2].stepId}`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        status: 'COMPLETED',
        notes: 'Error rate dropped to 0.1%',
        evidence: { errorRate: 0.1 },
      })
      .expect(200);

    // 8. Complete session & resolve incident
    const completeRes = await request(app)
      .post(`/api/v1/runbooks/sessions/${sessionId}/complete`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ outcome: 'MITIGATED', notes: 'Failover resolved 502s' })
      .expect(200);

    expect(completeRes.body.session.status).toBe('COMPLETED');
    expect(completeRes.body.session.outcome).toBe('MITIGATED');

    await db.incident.update({
      where: { id: incident.id },
      data: { status: 'RESOLVED', resolvedAt: new Date(), mttrSeconds: 180 },
    });

    // Verify incident timeline recorded runbook events
    const events = await db.incidentEvent.findMany({ where: { incidentId: incident.id } });
    const eventTypes = events.map((e) => e.type);
    expect(eventTypes).toContain('RUNBOOK_STARTED');
    expect(eventTypes).toContain('RUNBOOK_QUERY_EXECUTED');
    expect(eventTypes).toContain('RUNBOOK_STEP_UPDATED');
    expect(eventTypes).toContain('RUNBOOK_COMPLETED');

    // 9. Analytics report usage, completion rate, step durations, and recovery comparison
    const analyticsRes = await request(app)
      .get('/api/v1/runbooks/analytics')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .expect(200);

    const { analytics } = analyticsRes.body;
    expect(analytics.summary.totalSessions).toBe(1);
    expect(analytics.summary.completedSessions).toBe(1);
    expect(analytics.summary.completionRate).toBe(100);
    expect(analytics.recoveryComparison.withRunbook.incidentCount).toBe(1);
    expect(analytics.recoveryComparison.withRunbook.medianMttrSeconds).toBe(180);
    expect(analytics.recoveryComparison.note).toContain('no causal claim');
  });

  it('enforces ACTION step safety: off by default, ADMIN-only toggle, and human approval gate audited', async () => {
    const { org, adminToken, engineerToken } = await seedOrgAndUsers(db);
    const mockFetch = vi.fn(async () => ({ ok: true, status: 202 }));
    const app = createApp({ db, fetchFn: mockFetch });

    // 1. Off by default
    const settingsRes = await request(app)
      .get('/api/v1/runbooks/settings')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .expect(200);
    expect(settingsRes.body.settings.runbookActionsEnabled).toBe(false);

    // 2. ENGINEER cannot enable ACTION steps
    await request(app)
      .patch('/api/v1/runbooks/settings')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ runbookActionsEnabled: true })
      .expect(403);

    // 3. Create runbook with an ACTION step and start a session
    const rbRes = await request(app)
      .post('/api/v1/runbooks')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        title: 'Action Gated Runbook',
        steps: [
          {
            stepKey: 'rollback-hook',
            title: 'Trigger rollback webhook',
            type: 'ACTION',
            config: {
              actionType: 'WEBHOOK',
              webhookUrl: 'https://hooks.internal.example/rollback',
              method: 'POST',
            },
          },
        ],
      })
      .expect(201);

    const incident = await db.incident.create({
      data: { organizationId: org.id, title: 'Deploy regression', severity: 'SEV2' },
    });

    const sessRes = await request(app)
      .post('/api/v1/runbooks/sessions')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ runbookId: rbRes.body.runbook.id, incidentId: incident.id })
      .expect(201);

    const sessionId = sessRes.body.session.id;
    const stepId = sessRes.body.session.stepStates[0].stepId;

    // 4. Requesting approval fails while org setting is disabled
    await request(app)
      .post(`/api/v1/runbooks/sessions/${sessionId}/steps/${stepId}/request-approval`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ reason: 'Need rollback' })
      .expect(403);

    // 5. ADMIN enables runbookActionsEnabled
    const enableRes = await request(app)
      .patch('/api/v1/runbooks/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({ runbookActionsEnabled: true })
      .expect(200);
    expect(enableRes.body.settings.runbookActionsEnabled).toBe(true);

    // 6. Request approval & approve with reason
    const reqApprovalRes = await request(app)
      .post(`/api/v1/runbooks/sessions/${sessionId}/steps/${stepId}/request-approval`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ reason: 'Confirmed bad deploy v42' })
      .expect(201);

    const approvalId = reqApprovalRes.body.approval.id;
    expect(mockFetch).not.toHaveBeenCalled();

    const decideRes = await request(app)
      .post(`/api/v1/runbooks/approvals/${approvalId}/decide`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({ decision: 'APPROVED', reason: 'Verified rollback safe' })
      .expect(200);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(decideRes.body.approval.status).toBe('EXECUTED');
    expect(decideRes.body.approval.decisionReason).toBe('Verified rollback safe');

    const auditLogs = await db.auditLog.findMany({ where: { organizationId: org.id } });
    expect(auditLogs.some((l) => l.action === 'RUNBOOK_ACTION_EXECUTED')).toBe(true);
  });

  it('supports templates, Markdown import/export, and unreviewed AI draft from past postmortems', async () => {
    const { org, engineerToken } = await seedOrgAndUsers(db);
    const app = createApp({ db });

    // 1. From template
    const tplRes = await request(app)
      .post('/api/v1/runbooks/from-template/high-error-rate')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({})
      .expect(201);
    expect(tplRes.body.runbook.steps.length).toBeGreaterThan(2);

    // 2. Export & re-import Markdown
    const expRes = await request(app)
      .get(`/api/v1/runbooks/${tplRes.body.runbook.id}/export-markdown`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .expect(200);
    expect(expRes.body.markdown).toContain('## Steps');

    const impRes = await request(app)
      .post('/api/v1/runbooks/import-markdown')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ markdown: expRes.body.markdown, title: 'Reimported Runbook' })
      .expect(201);
    expect(impRes.body.runbook.title).toBe('Reimported Runbook');
    expect(impRes.body.runbook.steps.length).toBe(tplRes.body.runbook.steps.length);

    // 3. Draft from past postmortems (marked unreviewed)
    const pm = await db.postmortem.create({
      data: {
        organizationId: org.id,
        title: 'Redis OOM Outage',
        severity: 'SEV2',
        summary: 'Cache eviction caused latency spike',
        rootCauseFiveWhys: ['Missing maxmemory-policy', 'Unbounded session keys'],
        contributingFactors: ['OOM command not allowed'],
        lessons: ['Set volatile-lru policy and alert at 80% memory'],
      },
    });

    const draftRes = await request(app)
      .post('/api/v1/runbooks/draft-from-postmortems')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({ postmortemIds: [pm.id] })
      .expect(201);

    expect(draftRes.body.runbook.aiDrafted).toBe(true);
    expect(draftRes.body.runbook.aiReviewed).toBe(false);
    expect(draftRes.body.runbook.status).toBe('DRAFT');
    expect(draftRes.body.runbook.markdownBody).toContain('UNREVIEWED AI DRAFT');
  });
});
