import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';
import { createAuditService } from '../services/audit.service.js';
import { IncidentEngine } from '../../../../apps/worker/src/incidents/incident-engine.js';

describe('Dependency Map, Health Propagation, Blast Radius & Tenant Isolation', () => {
  let db;
  let app;

  let userA;
  let orgA;
  let tokenA;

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
    const vault = createVaultService({ masterKeyProvider, keyStore: new MemoryKeyStore(), db });
    const auditService = createAuditService({ db });

    app = createApp({ db, vault, auditService });

    userA = await db.user.create({
      data: { email: 'alice@org-a.com', passwordHash: 'hash', name: 'Alice' },
    });
    orgA = await db.organization.create({
      data: { name: 'Org A', slug: 'org-a' },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    tokenA = generateAccessToken({ id: userA.id, email: userA.email });

    userB = await db.user.create({
      data: { email: 'bob@org-b.com', passwordHash: 'hash', name: 'Bob' },
    });
    orgB = await db.organization.create({
      data: { name: 'Org B', slug: 'org-b' },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
    });
    tokenB = generateAccessToken({ id: userB.id, email: userB.email });
  });

  async function seedService(organizationId, name, overrides = {}) {
    return db.service.create({
      data: {
        organizationId,
        name,
        url: `https://example.com/${name}`,
        environment: overrides.environment || 'prod',
        criticality: overrides.criticality || 'MEDIUM',
        serviceGroupId: overrides.serviceGroupId || null,
        status: overrides.status || 'OPERATIONAL',
        failureThreshold: overrides.failureThreshold || 1,
        successThreshold: overrides.successThreshold || 1,
      },
    });
  }

  it('enforces tenant isolation: a dependency cannot point to another org service', async () => {
    const svcA = await seedService(orgA.id, 'gateway-a');
    const svcB = await seedService(orgB.id, 'db-b');

    const crossOrgRes = await request(app)
      .post(`/api/v1/orgs/${orgA.id}/dependencies`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        fromServiceId: svcA.id,
        toServiceId: svcB.id,
        type: 'DATABASE',
        strength: 'HARD',
      });

    expect(crossOrgRes.status).toBe(404);

    // Also cannot read Org B dependencies
    const svcB2 = await seedService(orgB.id, 'api-b');
    const depB = await db.serviceDependency.create({
      data: {
        organizationId: orgB.id,
        fromServiceId: svcB2.id,
        toServiceId: svcB.id,
        type: 'DATABASE',
        strength: 'HARD',
      },
    });

    const delRes = await request(app)
      .delete(`/api/v1/orgs/${orgA.id}/dependencies/${depB.id}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(delRes.status).toBe(404);
  });

  it('supports bulk import from CSV and JSON, graph filtering, blast radius, and path queries', async () => {
    const grp = await db.serviceGroup.create({
      data: { organizationId: orgA.id, name: 'Core Platform' },
    });
    const gw = await seedService(orgA.id, 'api-gateway', {
      serviceGroupId: grp.id,
      criticality: 'CRITICAL',
    });
    const auth = await seedService(orgA.id, 'auth-service', {
      serviceGroupId: grp.id,
      criticality: 'HIGH',
    });
    const usersDb = await seedService(orgA.id, 'users-db', {
      serviceGroupId: grp.id,
      criticality: 'CRITICAL',
    });
    await seedService(orgA.id, 'staging-worker', { environment: 'staging' });

    // CSV bulk import
    const csvRes = await request(app)
      .post(`/api/v1/orgs/${orgA.id}/dependencies/import`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        format: 'csv',
        data: 'fromServiceName,toServiceName,type,strength\napi-gateway,auth-service,SYNC,HARD\nauth-service,users-db,DATABASE,HARD',
      });

    expect(csvRes.status).toBe(200);
    expect(csvRes.body.importedCount).toBe(2);

    // Filter graph by environment=prod
    const graphRes = await request(app)
      .get(`/api/v1/orgs/${orgA.id}/dependencies/graph?environment=prod`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(graphRes.status).toBe(200);
    expect(graphRes.body.nodes.length).toBe(3);
    expect(graphRes.body.edges.length).toBe(2);

    // Blast radius query for leaf users-db
    const blastRes = await request(app)
      .get(`/api/v1/orgs/${orgA.id}/dependencies/blast-radius/${usersDb.id}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(blastRes.status).toBe(200);
    expect(blastRes.body.totalImpacted).toBe(2);
    expect(blastRes.body.impacted.map((i) => i.name)).toEqual(['auth-service', 'api-gateway']);

    // Path query
    const pathRes = await request(app)
      .get(`/api/v1/orgs/${orgA.id}/dependencies/paths?from=${gw.id}&to=${usersDb.id}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(pathRes.status).toBe(200);
    expect(pathRes.body.shortestPath.length).toBe(2);
  });

  it('DONE WHEN: failing a leaf service highlights affected upstream services, lists them in the incident, and replays at incident time', async () => {
    const web = await seedService(orgA.id, 'web-frontend', { criticality: 'HIGH' });
    const gw = await seedService(orgA.id, 'api-gateway', { criticality: 'CRITICAL' });
    const auth = await seedService(orgA.id, 'auth-service', { criticality: 'HIGH' });
    const leafDb = await seedService(orgA.id, 'users-db', {
      criticality: 'MEDIUM',
      failureThreshold: 1,
    });

    // Build chain: web -> gw -> auth -> leafDb
    await request(app)
      .post(`/api/v1/orgs/${orgA.id}/dependencies`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fromServiceId: web.id, toServiceId: gw.id, type: 'SYNC', strength: 'HARD' });
    await request(app)
      .post(`/api/v1/orgs/${orgA.id}/dependencies`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fromServiceId: gw.id, toServiceId: auth.id, type: 'SYNC', strength: 'HARD' });
    await request(app)
      .post(`/api/v1/orgs/${orgA.id}/dependencies`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fromServiceId: auth.id, toServiceId: leafDb.id, type: 'DATABASE', strength: 'HARD' });

    const beforeFailureTime = new Date(Date.now() - 5000).toISOString();

    // Fail the leaf service via IncidentEngine
    const engine = new IncidentEngine({ db });
    const checkResult = await db.checkResult.create({
      data: {
        organizationId: orgA.id,
        serviceId: leafDb.id,
        statusCode: 503,
        responseTimeMs: 1200,
        isSuccess: false,
        errorMessage: 'Connection refused',
        region: 'us-east-1',
      },
    });

    const outcome = await engine.processCheckResult(leafDb, checkResult);
    expect(outcome.serviceStatus).toBe('DOWN');
    expect(outcome.action).toBe('opened');
    expect(outcome.incident).not.toBeNull();

    // 1. Incident lists all 3 impacted upstream services + probable origin + escalated severity (MEDIUM -> HIGH/SEV2 due to CRITICAL impacted)
    expect(outcome.incident.impactCount).toBe(3);
    expect(outcome.incident.impactedServices.map((s) => s.serviceId)).toEqual(
      expect.arrayContaining([auth.id, gw.id, web.id])
    );
    expect(outcome.incident.probableOriginId).toBe(leafDb.id);
    expect(outcome.incident.severity).toBe('SEV2'); // escalated from SEV3 because CRITICAL gw is impacted

    const incidentTime = new Date(Date.now() + 100).toISOString();

    // 2. Live graph shows propagated DEGRADED on all upstream services
    const liveGraph = await request(app)
      .get(`/api/v1/orgs/${orgA.id}/dependencies/graph`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(liveGraph.status).toBe(200);
    const byId = new Map(liveGraph.body.nodes.map((n) => [n.id, n]));
    expect(byId.get(leafDb.id).effectiveStatus).toBe('DOWN');
    expect(byId.get(auth.id).effectiveStatus).toBe('DEGRADED');
    expect(byId.get(gw.id).effectiveStatus).toBe('DEGRADED');
    expect(byId.get(web.id).effectiveStatus).toBe('DEGRADED');
    expect(liveGraph.body.analysis.originRanking.probableOrigin.serviceId).toBe(leafDb.id);

    // 3. Time-travel before failure shows all OPERATIONAL
    const beforeGraph = await request(app)
      .get(`/api/v1/orgs/${orgA.id}/dependencies/graph?at=${encodeURIComponent(beforeFailureTime)}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(beforeGraph.status).toBe(200);
    for (const node of beforeGraph.body.nodes) {
      expect(node.effectiveStatus).toBe('OPERATIONAL');
    }

    // 4. Time-travel at incident time replays the outage state
    const atIncidentGraph = await request(app)
      .get(`/api/v1/orgs/${orgA.id}/dependencies/graph?at=${encodeURIComponent(incidentTime)}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(atIncidentGraph.status).toBe(200);
    const replayById = new Map(atIncidentGraph.body.nodes.map((n) => [n.id, n]));
    expect(replayById.get(leafDb.id).effectiveStatus).toBe('DOWN');
    expect(replayById.get(auth.id).effectiveStatus).toBe('DEGRADED');
    expect(replayById.get(gw.id).effectiveStatus).toBe('DEGRADED');
    expect(replayById.get(web.id).effectiveStatus).toBe('DEGRADED');
  });
});
