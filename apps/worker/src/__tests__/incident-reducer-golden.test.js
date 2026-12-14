import { describe, it, expect } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { createInitialIncidentState, reduceIncidentState } from '@apiwatch/shared';
import { IncidentEngine } from '../incidents/incident-engine.js';

describe('Pure Incident Reducer & Golden Live-vs-Replay Equivalence', () => {
  it('is 100% deterministic for identical inputs and clock', () => {
    const config = {
      serviceId: 'svc-1',
      serviceName: 'Payments API',
      environment: 'prod',
      criticality: 'CRITICAL',
      interval: 60,
      regions: ['us-east-1'],
      failureThreshold: 3,
      successThreshold: 2,
      quorumCount: 1,
      latencyThresholdMs: 500,
    };

    const checks = [
      {
        id: 'c1',
        isSuccess: true,
        responseTimeMs: 120,
        region: 'us-east-1',
        checkedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'c2',
        isSuccess: true,
        responseTimeMs: 650,
        region: 'us-east-1',
        checkedAt: '2026-12-01T00:01:00Z',
      }, // latency breach
      {
        id: 'c3',
        isSuccess: false,
        responseTimeMs: 0,
        region: 'us-east-1',
        errorMessage: '500',
        checkedAt: '2026-12-01T00:02:00Z',
      },
      {
        id: 'c4',
        isSuccess: false,
        responseTimeMs: 0,
        region: 'us-east-1',
        errorMessage: '500',
        checkedAt: '2026-12-01T00:03:00Z',
      },
      {
        id: 'c5',
        isSuccess: true,
        responseTimeMs: 90,
        region: 'us-east-1',
        checkedAt: '2026-12-01T00:04:00Z',
      },
      {
        id: 'c6',
        isSuccess: true,
        responseTimeMs: 85,
        region: 'us-east-1',
        checkedAt: '2026-12-01T00:05:00Z',
      },
    ];

    const runOnce = () => {
      let state = createInitialIncidentState({ status: 'OPERATIONAL' });
      const allDecisions = [];
      for (const c of checks) {
        const step = reduceIncidentState(state, c, config, () => new Date(c.checkedAt));
        state = step.newState;
        allDecisions.push(step.decisions);
      }
      return { state, allDecisions };
    };

    const runA = runOnce();
    const runB = runOnce();

    expect(runA).toEqual(runB);
    expect(runA.allDecisions[3].some((d) => d.type === 'INCIDENT_OPENED')).toBe(true);
    expect(runA.allDecisions[5].some((d) => d.type === 'INCIDENT_RESOLVED')).toBe(true);
  });

  it('GOLDEN TEST: replaying recorded data with CURRENT settings reproduces exact live pipeline incidents', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const incidentEngine = new IncidentEngine({ db });

    const org = await db.organization.create({
      data: { name: 'Golden Test Org', slug: 'golden-test-org' },
    });

    const service = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Checkout Gateway',
        url: 'https://checkout.example.com/health',
        criticality: 'CRITICAL',
        environment: 'prod',
        interval: 60,
        regions: ['us-east-1', 'eu-west-1'],
        failureThreshold: 3,
        successThreshold: 2,
        quorumCount: 2,
        status: 'OPERATIONAL',
      },
    });

    const t0 = new Date('2026-12-10T10:00:00.000Z').getTime();
    const mkTime = (min) => new Date(t0 + min * 60 * 1000);

    // Recorded check stream:
    // - min 0: ok
    // - min 1..2: single region fails (no quorum yet)
    // - min 3: second region fails (3 consecutive failures + quorum=2 -> Incident #1 opens)
    // - min 4: continues failing (deduplicated)
    // - min 5..6: 2 consecutive successes -> Incident #1 resolves
    // - min 10..11: 2 failures (below threshold 3) then recovery -> NO incident
    // - min 15..17: 3 failures across both regions -> Incident #2 opens
    // - min 18..19: 2 successes -> Incident #2 resolves
    const recordedChecks = [
      {
        id: 'chk-00',
        region: 'us-east-1',
        isSuccess: true,
        statusCode: 200,
        responseTimeMs: 45,
        checkedAt: mkTime(0),
      },
      {
        id: 'chk-01',
        region: 'us-east-1',
        isSuccess: false,
        statusCode: 500,
        responseTimeMs: 120,
        errorMessage: '500',
        checkedAt: mkTime(1),
      },
      {
        id: 'chk-02',
        region: 'us-east-1',
        isSuccess: false,
        statusCode: 500,
        responseTimeMs: 130,
        errorMessage: '500',
        checkedAt: mkTime(2),
      },
      {
        id: 'chk-03',
        region: 'eu-west-1',
        isSuccess: false,
        statusCode: 503,
        responseTimeMs: 140,
        errorMessage: '503',
        checkedAt: mkTime(3),
      },
      {
        id: 'chk-04',
        region: 'us-east-1',
        isSuccess: false,
        statusCode: 500,
        responseTimeMs: 150,
        errorMessage: '500',
        checkedAt: mkTime(4),
      },
      {
        id: 'chk-05',
        region: 'us-east-1',
        isSuccess: true,
        statusCode: 200,
        responseTimeMs: 50,
        checkedAt: mkTime(5),
      },
      {
        id: 'chk-06',
        region: 'eu-west-1',
        isSuccess: true,
        statusCode: 200,
        responseTimeMs: 55,
        checkedAt: mkTime(6),
      },
      {
        id: 'chk-10',
        region: 'us-east-1',
        isSuccess: false,
        statusCode: 502,
        responseTimeMs: 90,
        errorMessage: '502',
        checkedAt: mkTime(10),
      },
      {
        id: 'chk-11',
        region: 'eu-west-1',
        isSuccess: false,
        statusCode: 502,
        responseTimeMs: 95,
        errorMessage: '502',
        checkedAt: mkTime(11),
      },
      {
        id: 'chk-12',
        region: 'us-east-1',
        isSuccess: true,
        statusCode: 200,
        responseTimeMs: 40,
        checkedAt: mkTime(12),
      },
      {
        id: 'chk-15',
        region: 'us-east-1',
        isSuccess: false,
        statusCode: 500,
        responseTimeMs: 110,
        errorMessage: '500',
        checkedAt: mkTime(15),
      },
      {
        id: 'chk-16',
        region: 'eu-west-1',
        isSuccess: false,
        statusCode: 500,
        responseTimeMs: 115,
        errorMessage: '500',
        checkedAt: mkTime(16),
      },
      {
        id: 'chk-17',
        region: 'us-east-1',
        isSuccess: false,
        statusCode: 500,
        responseTimeMs: 120,
        errorMessage: '500',
        checkedAt: mkTime(17),
      },
      {
        id: 'chk-18',
        region: 'us-east-1',
        isSuccess: true,
        statusCode: 200,
        responseTimeMs: 42,
        checkedAt: mkTime(18),
      },
      {
        id: 'chk-19',
        region: 'eu-west-1',
        isSuccess: true,
        statusCode: 200,
        responseTimeMs: 44,
        checkedAt: mkTime(19),
      },
    ];

    // 1. Run through LIVE IncidentEngine pipeline
    for (const chk of recordedChecks) {
      await db.checkResult.create({
        data: {
          ...chk,
          organizationId: org.id,
          serviceId: service.id,
        },
      });
      const currentService = await db.service.findUnique({ where: { id: service.id } });
      await incidentEngine.processCheckResult(currentService, chk);
    }

    const liveIncidents = (
      await db.incident.findMany({
        where: { organizationId: org.id, serviceId: service.id },
        orderBy: { detectedAt: 'asc' },
      })
    ).map((inc) => ({
      severity: inc.severity,
      startedAt: new Date(inc.startedAt).toISOString(),
      detectedAt: new Date(inc.detectedAt).toISOString(),
      resolvedAt: inc.resolvedAt ? new Date(inc.resolvedAt).toISOString() : null,
      mttdSeconds: inc.mttdSeconds,
      mttrSeconds: inc.mttrSeconds,
    }));

    expect(liveIncidents).toHaveLength(2);

    // 2. Replay the exact same recorded checks through pure reducer with CURRENT settings
    const config = {
      serviceId: service.id,
      serviceName: service.name,
      environment: service.environment,
      criticality: service.criticality,
      interval: service.interval,
      regions: service.regions,
      failureThreshold: service.failureThreshold,
      successThreshold: service.successThreshold,
      quorumCount: service.quorumCount,
    };

    let simState = createInitialIncidentState({ status: 'OPERATIONAL' });
    const simIncidents = [];

    for (const chk of recordedChecks) {
      const { newState, decisions } = reduceIncidentState(
        simState,
        chk,
        config,
        () => new Date(chk.checkedAt)
      );
      simState = newState;

      for (const dec of decisions) {
        if (dec.type === 'INCIDENT_OPENED') {
          simIncidents.push({
            severity: dec.incident.severity,
            startedAt: dec.incident.startedAt.toISOString(),
            detectedAt: dec.incident.detectedAt.toISOString(),
            resolvedAt: null,
            mttdSeconds: null,
            mttrSeconds: null,
          });
        } else if (dec.type === 'INCIDENT_RESOLVED') {
          const last = simIncidents[simIncidents.length - 1];
          last.resolvedAt = dec.incident.resolvedAt.toISOString();
          last.mttdSeconds = dec.mttdSeconds;
          last.mttrSeconds = dec.mttrSeconds;
        }
      }
    }

    // Exact 1-to-1 match between live pipeline and pure replay!
    expect(simIncidents).toEqual(liveIncidents);
  });
});
