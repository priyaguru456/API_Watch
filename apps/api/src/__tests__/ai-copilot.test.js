import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createAuditService } from '../services/audit.service.js';
import { executeCopilotTool } from '../services/ai-copilot-tools.service.js';
import { resetAiRateLimits } from '../services/ai-investigation.service.js';

describe('AI Investigation Copilot API, RBAC, Caching & Tenant Isolation', () => {
  let db;
  let auditService;
  let userA;
  let orgA;
  let tokenA;
  let serviceA;
  let incidentA;

  let userB;
  let orgB;
  let serviceB;
  let incidentB;

  beforeEach(async () => {
    resetAiRateLimits();
    db = createMockPrisma();
    auditService = createAuditService({ db });

    userA = await db.user.create({
      data: { email: 'alice@orga.io', passwordHash: 'hash', name: 'Alice' },
    });
    orgA = await db.organization.create({
      data: { name: 'Org A', slug: 'org-a', aiOptIn: false },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    tokenA = generateAccessToken({ id: userA.id, email: userA.email });

    serviceA = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'payments',
        url: 'https://api.orga.io/payments',
        environment: 'prod',
      },
    });

    incidentA = await db.incident.create({
      data: {
        organizationId: orgA.id,
        serviceId: serviceA.id,
        title: 'Payments 504 Gateway Timeout',
        severity: 'SEV1',
        status: 'OPEN',
      },
    });

    await db.deployment.create({
      data: {
        organizationId: orgA.id,
        serviceId: serviceA.id,
        version: 'v3.4.1',
        environment: 'PRODUCTION',
        status: 'SUCCESS',
        deployedAt: new Date(),
      },
    });

    await db.checkResult.create({
      data: {
        organizationId: orgA.id,
        serviceId: serviceA.id,
        monitorId: 'mon-a',
        status: 'DOWN',
        statusCode: 504,
        errorMessage: 'Upstream timeout',
        responseTimeMs: 5000,
        checkedAt: new Date(),
      },
    });

    await db.metricAggregate.create({
      data: {
        organizationId: orgA.id,
        serviceId: serviceA.id,
        bucketResolution: 'HOUR',
        bucketStart: new Date(Date.now() - 2 * 3600 * 1000),
        bucketEnd: new Date(Date.now() - 1 * 3600 * 1000),
        p95Ms: 420,
        p99Ms: 800,
        avgResponseTimeMs: 210,
        successRate: 94.5,
        totalChecks: 100,
      },
    });

    await db.metricAggregate.create({
      data: {
        organizationId: orgA.id,
        serviceId: serviceA.id,
        bucketResolution: 'HOUR',
        bucketStart: new Date(Date.now() - 30 * 3600 * 1000),
        bucketEnd: new Date(Date.now() - 29 * 3600 * 1000),
        p95Ms: 140,
        p99Ms: 220,
        avgResponseTimeMs: 85,
        successRate: 99.8,
        totalChecks: 100,
      },
    });

    // Org B (different tenant)
    userB = await db.user.create({
      data: { email: 'bob@orgb.io', passwordHash: 'hash', name: 'Bob' },
    });
    orgB = await db.organization.create({
      data: { name: 'Org B', slug: 'org-b', aiOptIn: true },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
    });

    serviceB = await db.service.create({
      data: {
        organizationId: orgB.id,
        name: 'secret-billing-b',
        url: 'https://api.orgb.io/billing',
        environment: 'prod',
      },
    });

    incidentB = await db.incident.create({
      data: {
        organizationId: orgB.id,
        serviceId: serviceB.id,
        title: 'Org B Confidential Outage',
        severity: 'SEV1',
        status: 'OPEN',
      },
    });

    await db.deployment.create({
      data: {
        organizationId: orgB.id,
        serviceId: serviceB.id,
        version: 'v9.9.9-secret',
        environment: 'PRODUCTION',
        status: 'SUCCESS',
        deployedAt: new Date(),
      },
    });

    await db.checkResult.create({
      data: {
        organizationId: orgB.id,
        serviceId: serviceB.id,
        monitorId: 'mon-b',
        status: 'DOWN',
        statusCode: 500,
        errorMessage: 'Org B secret DB crash',
        responseTimeMs: 1200,
        checkedAt: new Date(),
      },
    });
  });

  it('gracefully falls back to plain evidence view when org has not opted in or API is unavailable', async () => {
    const app = createApp({ db, auditService, apiKey: '' });

    // Plain evidence always works
    const evRes = await request(app)
      .get(`/api/v1/orgs/${orgA.id}/ai/incidents/${incidentA.id}/evidence`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(evRes.body.evidencePack.items.length).toBeGreaterThan(0);
    expect(evRes.body.dataUseNotice).toContain('redacted');

    // Investigate falls back when opted out
    const invRes = await request(app)
      .post(`/api/v1/orgs/${orgA.id}/ai/incidents/${incidentA.id}/investigate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mode: 'explain' })
      .expect(200);

    expect(invRes.body.fallback).toBe(true);
    expect(invRes.body.fallbackReason).toBe('AI_OPT_IN_REQUIRED');
    expect(invRes.body.evidencePack.items.length).toBeGreaterThan(0);
  });

  it('supports opt-in, Claude investigation, evidence-hash caching, and usage dashboard', async () => {
    let fetchCount = 0;
    const mockFetch = async () => {
      fetchCount++;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: 'msg-api-1',
          model: 'claude-sonnet-4-20250514',
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                summary: 'Payments API experiencing 504 timeouts after v3.4.1.',
                impact: 'Checkout payments degraded.',
                timeline: [
                  {
                    timestamp: '2026-12-04T10:00:00Z',
                    event: 'Deploy v3.4.1',
                    evidenceRefs: ['E1'],
                  },
                ],
                hypotheses: [
                  {
                    title: 'Deployment v3.4.1 regression',
                    confidence: 'HIGH',
                    evidenceRefs: ['E1', 'E2'],
                    reasoning: 'Deploy E1 preceded failing check E2.',
                    whatWouldConfirm: 'Check v3.4.1 diff.',
                  },
                ],
                nextSteps: [
                  {
                    action: 'Rollback v3.4.1',
                    rationale: 'Restore baseline',
                    risk: 'HIGH',
                    requiresApproval: true,
                  },
                ],
                customerUpdateDraft: 'Investigating payments latency.',
                openQuestions: [],
              }),
            },
          ],
          usage: { input_tokens: 300, output_tokens: 150 },
        }),
      };
    };

    const app = createApp({ db, auditService, apiKey: 'test-key', fetchImpl: mockFetch });

    // Opt in
    await request(app)
      .patch(`/api/v1/orgs/${orgA.id}/ai/settings`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ aiOptIn: true })
      .expect(200);

    // First call hits Claude API
    const first = await request(app)
      .post(`/api/v1/orgs/${orgA.id}/ai/incidents/${incidentA.id}/investigate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mode: 'explain' })
      .expect(200);

    expect(first.body.fallback).toBe(false);
    expect(first.body.cached).toBe(false);
    expect(first.body.result.isSuggestionOnly).toBe(true);
    expect(first.body.result.hypotheses[0].confidence).toBe('HIGH');
    expect(fetchCount).toBe(1);

    // Second call with identical evidenceHash hits cache
    const second = await request(app)
      .post(`/api/v1/orgs/${orgA.id}/ai/incidents/${incidentA.id}/investigate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mode: 'explain' })
      .expect(200);

    expect(second.body.cached).toBe(true);
    expect(fetchCount).toBe(1);

    // Usage dashboard reflects tokens and cache hit rate
    const usageRes = await request(app)
      .get(`/api/v1/orgs/${orgA.id}/ai/usage`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(usageRes.body.usage.monthlyTokensUsed).toBe(450);
    expect(usageRes.body.usage.cacheHits).toBe(1);
    expect(usageRes.body.usage.cacheHitRate).toBe(50);
  });

  it('executes natural-language analytics via parameterized metrics', async () => {
    const app = createApp({ db, auditService });

    const res = await request(app)
      .post(`/api/v1/orgs/${orgA.id}/ai/analytics/query`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ question: 'p95 of payments last 24 hours versus yesterday' })
      .expect(200);

    expect(res.body.parsedQuery.metric).toBe('p95');
    expect(res.body.parsedQuery.hours).toBe(24);
    expect(res.body.parsedQuery.comparePrevious).toBe(true);
    expect(res.body.result.currentValue).toBe(420);
    expect(res.body.result.previousValue).toBe(140);
    expect(res.body.result.deltaPct).toBe(200);
  });

  it('enforces tenant isolation for every copilot tool', async () => {
    // 1. get_incident: Org A cannot fetch Org B's incident
    const incRes = await executeCopilotTool({
      db,
      auditService,
      organizationId: orgA.id,
      userId: userA.id,
      permissions: ['*'],
      toolName: 'get_incident',
      rawArgs: { incidentId: incidentB.id },
    });
    expect(incRes.found).toBe(false);

    // 2. query_metrics: Org A cannot see Org B's service metrics
    const metRes = await executeCopilotTool({
      db,
      auditService,
      organizationId: orgA.id,
      userId: userA.id,
      permissions: ['*'],
      toolName: 'query_metrics',
      rawArgs: { serviceId: serviceB.id, metric: 'p95', hours: 24 },
    });
    expect(metRes.sampleCount).toBe(0);

    // 3. search_logs: Org A cannot see Org B's error logs
    const logRes = await executeCopilotTool({
      db,
      auditService,
      organizationId: orgA.id,
      userId: userA.id,
      permissions: ['*'],
      toolName: 'search_logs',
      rawArgs: { query: 'Org B secret' },
    });
    expect(logRes.count).toBe(0);

    // 4. get_deployments: Org A cannot see Org B's deployments
    const depRes = await executeCopilotTool({
      db,
      auditService,
      organizationId: orgA.id,
      userId: userA.id,
      permissions: ['*'],
      toolName: 'get_deployments',
      rawArgs: { serviceId: serviceB.id },
    });
    expect(depRes.count).toBe(0);

    // 5. get_dependencies: Org A cannot inspect Org B's service dependencies
    const graphRes = await executeCopilotTool({
      db,
      auditService,
      organizationId: orgA.id,
      userId: userA.id,
      permissions: ['*'],
      toolName: 'get_dependencies',
      rawArgs: { serviceId: serviceB.id },
    });
    expect(graphRes.found).toBe(false);
  });

  it('records action approval requests without ever executing them', async () => {
    const app = createApp({ db, auditService });

    const reqRes = await request(app)
      .post(`/api/v1/orgs/${orgA.id}/ai/incidents/${incidentA.id}/actions/request`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        actionType: 'rollback',
        actionText: 'Rollback payments to v3.4.0',
        rationale: 'Spike started after v3.4.1',
        risk: 'HIGH',
      })
      .expect(201);

    expect(reqRes.body.action.status).toBe('PENDING_APPROVAL');
    expect(reqRes.body.action.executed).toBe(false);

    const appRes = await request(app)
      .post(`/api/v1/orgs/${orgA.id}/ai/actions/${reqRes.body.action.id}/approve`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    expect(appRes.body.action.status).toBe('APPROVED');
    expect(appRes.body.action.executed).toBe(false);
  });

  it('defaults missing successRate to 100 when computing errorRate in query_metrics', async () => {
    const now = Date.now();
    const mockDb = {
      ...db,
      service: {
        findMany: async () => [{ id: serviceA.id, name: serviceA.name, organizationId: orgA.id }],
      },
      metricAggregate: {
        findMany: async () => [
          {
            organizationId: orgA.id,
            serviceId: serviceA.id,
            bucketStart: new Date(now - 5 * 60_000).toISOString(),
            successRate: undefined,
          },
          {
            organizationId: orgA.id,
            serviceId: serviceA.id,
            bucketStart: new Date(now - 10 * 60_000).toISOString(),
            successRate: null,
          },
          {
            organizationId: orgA.id,
            serviceId: serviceA.id,
            bucketStart: new Date(now - 15 * 60_000).toISOString(),
            successRate: 97,
          },
        ],
      },
    };

    const res = await executeCopilotTool({
      db: mockDb,
      auditService,
      organizationId: orgA.id,
      userId: userA.id,
      permissions: ['*'],
      toolName: 'query_metrics',
      rawArgs: {
        serviceId: serviceA.id,
        metric: 'errorRate',
        hours: 1,
        comparePrevious: false,
      },
    });

    // (0 + 0 + 3) / 3 = 1
    expect(res.currentValue).toBe(1);
    expect(Number.isNaN(res.currentValue)).toBe(false);
  });
});
