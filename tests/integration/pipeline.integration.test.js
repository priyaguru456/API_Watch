import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { IncidentEngine } from '../../apps/worker/src/incidents/incident-engine.js';
import { createIntegrationContext } from './harness.js';

describe('Check Pipeline & Incident Engine Integration (Real PostgreSQL)', () => {
  let ctx;
  let engine;

  beforeAll(async () => {
    ctx = await createIntegrationContext({ name: 'pipeline' });
    engine = new IncidentEngine({ db: ctx.adminDb });
  });

  beforeEach(async () => {
    await ctx.truncateAll();
  });

  afterAll(async () => {
    if (ctx) await ctx.cleanup();
  });

  async function seedOrgAndService(overrides = {}) {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Pipeline Org', slug: `pipe-org-${Date.now().toString(36)}` },
    });
    const service = await ctx.adminDb.service.create({
      data: {
        organizationId: org.id,
        name: 'Checkout API',
        url: 'https://checkout.example.com/health',
        failureThreshold: 3,
        successThreshold: 2,
        quorumCount: 1,
        regions: ['us-east-1'],
        ...overrides,
      },
    });
    return { org, service };
  }

  it('processes ordered checks per service and deduplicates flapping into one incident', async () => {
    const { service } = await seedOrgAndService({ failureThreshold: 2, successThreshold: 2 });

    let current = service;
    const runCheck = async (isSuccess, region = 'us-east-1') => {
      await ctx.adminDb.checkResult.create({
        data: {
          organizationId: current.organizationId,
          serviceId: current.id,
          region,
          isSuccess,
          statusCode: isSuccess ? 200 : 503,
          responseTimeMs: isSuccess ? 40 : 1200,
          errorMessage: isSuccess ? null : 'Service Unavailable',
          checkedAt: new Date(),
        },
      });
      const res = await engine.processCheckResult(current, {
        isSuccess,
        statusCode: isSuccess ? 200 : 503,
        responseTimeMs: isSuccess ? 40 : 1200,
        errorMessage: isSuccess ? null : 'Service Unavailable',
        region,
      });
      current = await ctx.adminDb.service.findUnique({ where: { id: current.id } });
      return res;
    };

    // 1. Fail -> DEGRADED (below threshold)
    const r1 = await runCheck(false);
    expect(r1.serviceStatus).toBe('DEGRADED');
    expect(r1.incident).toBeNull();

    // 2. Fail -> DOWN, opens incident #1
    const r2 = await runCheck(false);
    expect(r2.serviceStatus).toBe('DOWN');
    expect(r2.action).toBe('opened');
    expect(r2.incident).not.toBeNull();
    const incidentId = r2.incident.id;

    // 3. Flapping: 1 success (below successThreshold=2) -> DEGRADED, incident stays open
    const r3 = await runCheck(true);
    expect(r3.serviceStatus).toBe('DEGRADED');
    expect(r3.action).toBe('none');

    // 4. Flapping: fail again -> still deduplicated into the SAME incident
    const r4 = await runCheck(false);
    expect(r4.serviceStatus).toBe('DEGRADED');

    const r5 = await runCheck(false);
    expect(r5.serviceStatus).toBe('DOWN');
    expect(r5.action).toBe('deduplicated');
    expect(r5.incident.id).toBe(incidentId);

    const openIncidents = await ctx.adminDb.incident.findMany({
      where: { serviceId: current.id },
    });
    expect(openIncidents).toHaveLength(1);

    // 5. Recovery: 2 consecutive successes -> OPERATIONAL & incident RESOLVED
    const r6 = await runCheck(true);
    expect(r6.serviceStatus).toBe('DEGRADED');
    const r7 = await runCheck(true);
    expect(r7.serviceStatus).toBe('OPERATIONAL');
    expect(r7.action).toBe('resolved');
    expect(r7.incident.id).toBe(incidentId);
    expect(r7.incident.status).toBe('RESOLVED');

    // 6. Outage after resolution opens a new incident
    await runCheck(false);
    const r9 = await runCheck(false);
    expect(r9.action).toBe('opened');
    expect(r9.incident.id).not.toBe(incidentId);

    const allIncidents = await ctx.adminDb.incident.findMany({
      where: { serviceId: current.id },
    });
    expect(allIncidents).toHaveLength(2);
  });

  it('enforces multi-region quorum before opening an incident', async () => {
    const { service } = await seedOrgAndService({
      failureThreshold: 1,
      quorumCount: 2,
      regions: ['us-east-1', 'eu-west-1', 'ap-south-1'],
    });

    // Region 1 fails, but quorumCount is 2 -> no incident yet
    await ctx.adminDb.checkResult.create({
      data: {
        organizationId: service.organizationId,
        serviceId: service.id,
        region: 'us-east-1',
        isSuccess: false,
        statusCode: 502,
        responseTimeMs: 500,
        checkedAt: new Date(),
      },
    });
    const res1 = await engine.processCheckResult(service, {
      isSuccess: false,
      statusCode: 502,
      responseTimeMs: 500,
      region: 'us-east-1',
    });
    expect(res1.serviceStatus).toBe('DEGRADED');
    expect(res1.incident).toBeNull();

    // Region 2 also fails within window -> quorumCount=2 met -> incident created
    const updatedSvc = await ctx.adminDb.service.findUnique({ where: { id: service.id } });
    await ctx.adminDb.checkResult.create({
      data: {
        organizationId: service.organizationId,
        serviceId: service.id,
        region: 'eu-west-1',
        isSuccess: false,
        statusCode: 502,
        responseTimeMs: 600,
        checkedAt: new Date(),
      },
    });
    const res2 = await engine.processCheckResult(updatedSvc, {
      isSuccess: false,
      statusCode: 502,
      responseTimeMs: 600,
      region: 'eu-west-1',
    });
    expect(res2.serviceStatus).toBe('DOWN');
    expect(res2.action).toBe('opened');
    expect(res2.incident).not.toBeNull();
  });

  it('handles concurrent check processing safely across multiple services', async () => {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Concurrent Org', slug: 'concurrent-org' },
    });

    const services = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        ctx.adminDb.service.create({
          data: {
            organizationId: org.id,
            name: `Service ${i}`,
            url: `https://svc-${i}.example.com/health`,
            failureThreshold: 1,
            successThreshold: 1,
          },
        })
      )
    );

    const results = await Promise.all(
      services.map((svc) =>
        engine.processCheckResult(svc, {
          isSuccess: false,
          statusCode: 500,
          responseTimeMs: 800,
          errorMessage: 'Internal Server Error',
          region: 'us-east-1',
        })
      )
    );

    expect(results).toHaveLength(5);
    for (const r of results) {
      expect(r.serviceStatus).toBe('DOWN');
      expect(r.action).toBe('opened');
    }

    const incidents = await ctx.adminDb.incident.findMany({
      where: { organizationId: org.id },
    });
    expect(incidents).toHaveLength(5);
  });
});
