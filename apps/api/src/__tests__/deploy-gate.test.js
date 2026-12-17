import crypto from 'node:crypto';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { verifyGateProof } from '../services/deploy-gate.service.js';
import { runCli } from '../../../../packages/cli/src/cli.js';

function createMemoryStreams() {
  let out = '';
  let err = '';
  return {
    stdout: { write: (s) => (out += s) },
    stderr: { write: (s) => (err += s) },
    getOut: () => out,
    getErr: () => err,
  };
}

describe('Deploy Gate (CI/CD Safety Gate, Policies, Overrides & Signed Proof)', () => {
  let db;
  let app;
  let org;
  let ownerUser;
  let engineerUser;
  let ownerToken;
  let engineerToken;
  let gateApiKey;
  let readOnlyServicesKey;
  let service;
  let hardDepService;
  let serviceGroup;

  beforeEach(async () => {
    db = createMockPrisma();
    app = createApp({ db });

    ownerUser = await db.user.create({
      data: { email: 'owner@acme.io', passwordHash: 'hash', name: 'Owner' },
    });
    engineerUser = await db.user.create({
      data: { email: 'eng@acme.io', passwordHash: 'hash', name: 'Engineer' },
    });
    org = await db.organization.create({
      data: { name: 'Acme Corp', slug: 'acme-gate' },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: ownerUser.id, role: 'OWNER' },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: engineerUser.id, role: 'ENGINEER' },
    });

    ownerToken = generateAccessToken({ id: ownerUser.id, email: ownerUser.email });
    engineerToken = generateAccessToken({ id: engineerUser.id, email: engineerUser.email });

    const rawGateKey = 'ak_live_gate_read_test_key_12345';
    await db.apiKey.create({
      data: {
        organizationId: org.id,
        userId: ownerUser.id,
        name: 'CI Gate Key',
        keyHash: crypto.createHash('sha256').update(rawGateKey).digest('hex'),
        keyPrefix: 'ak_live_gate',
        scopes: ['gate:read', 'deployments:write'],
      },
    });
    gateApiKey = rawGateKey;

    const rawNoGateKey = 'ak_live_nogate_test_key_67890';
    await db.apiKey.create({
      data: {
        organizationId: org.id,
        userId: ownerUser.id,
        name: 'Services Only Key',
        keyHash: crypto.createHash('sha256').update(rawNoGateKey).digest('hex'),
        keyPrefix: 'ak_live_noga',
        scopes: ['services:read'],
      },
    });
    readOnlyServicesKey = rawNoGateKey;

    serviceGroup = await db.serviceGroup.create({
      data: {
        organizationId: org.id,
        name: 'Core Payments',
      },
    });

    service = await db.service.create({
      data: {
        organizationId: org.id,
        serviceGroupId: serviceGroup.id,
        name: 'payments-api',
        url: 'https://api.acme.io/payments',
        environment: 'prod',
      },
    });

    hardDepService = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'ledger-db',
        url: 'https://api.acme.io/ledger',
        environment: 'prod',
      },
    });

    await db.serviceDependency.create({
      data: {
        organizationId: org.id,
        fromServiceId: service.id,
        toServiceId: hardDepService.id,
        type: 'SYNC',
        strength: 'HARD',
      },
    });
  });

  it('enforces gate:read API key scope and returns ALLOW with HMAC-signed proof when healthy', async () => {
    // Missing gate:read scope -> 403
    await request(app)
      .get('/v1/deploy-gate?service=payments-api&environment=prod')
      .set('X-API-Key', readOnlyServicesKey)
      .expect(403);

    const res = await request(app)
      .get('/v1/deploy-gate?service=payments-api&environment=prod')
      .set('X-API-Key', gateApiKey)
      .expect(200);

    const verdict = res.body.data;
    expect(verdict.decision).toBe('ALLOW');
    expect(verdict.rawDecision).toBe('ALLOW');
    expect(verdict.reasons).toEqual([]);
    expect(verdict.proof.algorithm).toBe('HMAC-SHA256');
    expect(verdict.proof.signature).toMatch(/^[a-f0-9]{64}$/);

    const verification = verifyGateProof(verdict.proof);
    expect(verification.valid).toBe(true);
    expect(verification.expired).toBe(false);

    // Tampered proof fails verification
    const tampered = {
      ...verdict.proof,
      payload: { ...verdict.proof.payload, decision: 'BLOCK' },
    };
    expect(verifyGateProof(tampered).valid).toBe(false);
  });

  it('returns BLOCK with LOW_ERROR_BUDGET and CLI exits with code 20 when test SLO budget is exhausted', async () => {
    // Create 99.9% availability SLO (allowed error rate = 0.1%)
    await db.slo.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        name: 'Payments Availability 99.9%',
        sliType: 'availability',
        target: 99.9,
        windowDays: 30,
      },
    });

    // Seed failing checks to exhaust 100% of error budget (e.g. 5 failures out of 100 checks = 5% error rate >> 0.1%)
    const now = Date.now();
    for (let i = 0; i < 100; i++) {
      await db.checkResult.create({
        data: {
          organizationId: org.id,
          serviceId: service.id,
          isSuccess: i >= 5,
          statusCode: i >= 5 ? 200 : 500,
          responseTimeMs: 40,
          checkedAt: new Date(now - i * 1000),
        },
      });
    }

    const res = await request(app)
      .get('/v1/deploy-gate?service=payments-api&environment=prod')
      .set('X-API-Key', gateApiKey)
      .expect(200);

    expect(res.body.data.decision).toBe('BLOCK');
    expect(res.body.data.reasons.map((r) => r.code)).toContain('LOW_ERROR_BUDGET');

    // Run CLI `apiwatch gate payments-api --env prod --json` wired to the Express app
    const io = createMemoryStreams();
    const fetchViaSupertest = async (url, init = {}) => {
      const parsed = new URL(url);
      const reqMethod = String(init.method || 'GET').toLowerCase();
      const req = request(app)[reqMethod](`${parsed.pathname}${parsed.search}`);
      if (init.headers) {
        for (const [k, v] of Object.entries(init.headers)) {
          req.set(k, v);
        }
      }
      const r = await req;
      return {
        ok: r.status >= 200 && r.status < 300,
        status: r.status,
        headers: { get: (name) => r.headers[name.toLowerCase()] || '' },
        json: async () => r.body,
        text: async () => JSON.stringify(r.body),
      };
    };

    const exitCode = await runCli(['gate', 'payments-api', '--env', 'prod', '--json'], {
      ...io,
      fetchFn: fetchViaSupertest,
      env: { APIWATCH_API_KEY: gateApiKey, APIWATCH_API_URL: 'http://localhost:3000/v1' },
    });

    expect(exitCode).toBe(20);
    const cliJson = JSON.parse(io.getOut());
    expect(cliJson.decision).toBe('BLOCK');
    expect(cliJson.reasons.map((r) => r.code)).toContain('LOW_ERROR_BUDGET');
  });

  it('blocks on open SEV1/SEV2 incident on service or hard dependencies, freeze, and warns on maintenance & CFR', async () => {
    // Open SEV2 incident on hard dependency
    await db.incident.create({
      data: {
        organizationId: org.id,
        serviceId: hardDepService.id,
        status: 'DETECTED',
        severity: 'SEV2',
        title: 'Ledger DB connection saturation',
      },
    });

    // Deployment freeze
    await db.deploymentFreeze.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        environment: 'prod',
        isFrozen: true,
        reason: 'Holiday change freeze',
        source: 'MANUAL',
      },
    });

    // Active maintenance window
    await db.maintenanceWindow.create({
      data: {
        organizationId: org.id,
        name: 'DB Index Maintenance',
        serviceIds: [service.id],
        startTime: new Date(Date.now() - 60_000),
        endTime: new Date(Date.now() + 600_000),
      },
    });

    // High recent change failure rate (2 failed out of 2)
    await db.deployment.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        environment: 'prod',
        version: 'v1.0.1',
        status: 'FAILED',
      },
    });
    await db.deployment.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        environment: 'prod',
        version: 'v1.0.2',
        status: 'SUCCEEDED',
        isRollback: true,
      },
    });

    const res = await request(app)
      .get('/v1/deploy-gate?service=payments-api&environment=prod')
      .set('X-API-Key', gateApiKey)
      .expect(200);

    const codes = res.body.data.reasons.map((r) => r.code);
    expect(res.body.data.decision).toBe('BLOCK');
    expect(codes).toContain('OPEN_INCIDENT');
    expect(codes).toContain('DEPLOYMENT_FREEZE');
    expect(codes).toContain('MAINTENANCE_WINDOW');
    expect(codes).toContain('HIGH_CHANGE_FAILURE_RATE');
  });

  it('supports per-group/service policies and dry-run mode that never blocks', async () => {
    // Group-level policy with dryRun: true
    await request(app)
      .post('/api/v1/deploy-gate/policies')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        name: 'Payments Group Dry-Run',
        serviceGroupId: serviceGroup.id,
        dryRun: true,
      })
      .expect(201);

    await db.deploymentFreeze.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        environment: 'prod',
        isFrozen: true,
        reason: 'Freeze under dry-run',
      },
    });

    const res = await request(app)
      .get('/v1/deploy-gate?service=payments-api&environment=prod')
      .set('X-API-Key', gateApiKey)
      .expect(200);

    expect(res.body.data.rawDecision).toBe('BLOCK');
    expect(res.body.data.decision).toBe('WARN');
    expect(res.body.data.dryRun).toBe(true);
  });

  it('restricts overrides to defined roles with mandatory reason/expiry, audits them, and attaches proof to deployments', async () => {
    await db.deploymentFreeze.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        environment: 'prod',
        isFrozen: true,
        reason: 'Release freeze',
      },
    });

    // Engineer cannot create override -> 403
    await request(app)
      .post('/api/v1/deploy-gate/overrides')
      .set('Authorization', `Bearer ${engineerToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        serviceId: service.id,
        environment: 'prod',
        reason: 'Trying to bypass freeze',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      })
      .expect(403);

    // Owner creates override with reason & expiry -> 201
    const ovrRes = await request(app)
      .post('/api/v1/deploy-gate/overrides')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        serviceId: service.id,
        environment: 'prod',
        reason: 'Emergency security patch approved by SRE lead',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      })
      .expect(201);

    expect(ovrRes.body.data.reason).toBe('Emergency security patch approved by SRE lead');

    // Gate now returns ALLOW with overridden: true
    const gateRes = await request(app)
      .get('/v1/deploy-gate?service=payments-api&environment=prod')
      .set('X-API-Key', gateApiKey)
      .expect(200);

    const verdict = gateRes.body.data;
    expect(verdict.decision).toBe('ALLOW');
    expect(verdict.rawDecision).toBe('BLOCK');
    expect(verdict.overridden).toBe(true);
    expect(verdict.override.reason).toBe('Emergency security patch approved by SRE lead');

    // Attach signed proof to a deployment record
    const depRes = await request(app)
      .post('/api/v1/deployments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        serviceId: service.id,
        environment: 'prod',
        version: 'v2.0.1',
        status: 'SUCCEEDED',
        gateProof: verdict.proof,
      })
      .expect(201);

    const deploymentId = depRes.body.deployment.id;
    const detailRes = await request(app)
      .get(`/api/v1/deployments/${deploymentId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Organization-Id', org.id)
      .expect(200);

    expect(detailRes.body.deployment.gateProof.verified).toBe(true);
    expect(detailRes.body.gateDecisions).toHaveLength(1);
    expect(detailRes.body.gateDecisions[0].overridden).toBe(true);
    expect(detailRes.body.gateOverrides).toHaveLength(1);
  });
});
