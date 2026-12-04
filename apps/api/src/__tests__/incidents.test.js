import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';
import { createAuditService } from '../services/audit.service.js';

describe('Incident Management API (Lifecycle, MTTD/MTTR, Merge, Timeline & Multi-Tenant)', () => {
  let db;
  let app;
  let vault;
  let auditService;

  // Tenant A
  let userA;
  let orgA;
  let tokenA;
  let serviceA;

  // Tenant B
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
    vault = createVaultService({ masterKeyProvider, keyStore: new MemoryKeyStore(), db });
    auditService = createAuditService({ db });

    app = createApp({
      db,
      vault,
      auditService,
    });

    // Seed Tenant A
    userA = await db.user.create({
      data: { email: 'commander@tenant-a.com', passwordHash: 'hash-a', name: 'Incident Commander' },
    });
    orgA = await db.organization.create({
      data: { name: 'Acme Observability', slug: 'acme-obs' },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    tokenA = generateAccessToken({ id: userA.id, email: userA.email });

    serviceA = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Payment Processing Service',
        url: 'https://example.com/pay',
        criticality: 'CRITICAL',
      },
    });

    // Seed Tenant B
    userB = await db.user.create({
      data: { email: 'operator@tenant-b.com', passwordHash: 'hash-b', name: 'Beta Operator' },
    });
    orgB = await db.organization.create({
      data: { name: 'Beta Ops', slug: 'beta-ops' },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
    });
    tokenB = generateAccessToken({ id: userB.id, email: userB.email });
  });

  describe('Incident Creation & Full Lifecycle Transitions', () => {
    it('creates, transitions through complete lifecycle, and computes MTTR', async () => {
      // 1. Manual Create
      const resCreate = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/incidents`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          title: 'Database connection pool exhaustion',
          serviceId: serviceA.id,
          severity: 'SEV1',
          summary: 'Payments failing due to exhausted pool connections',
        });

      expect(resCreate.status).toBe(201);
      expect(resCreate.body.success).toBe(true);
      const inc = resCreate.body.incident;
      expect(inc.status).toBe('DETECTED');
      expect(inc.severity).toBe('SEV1');
      const incidentId = inc.id;

      // 2. Transition: DETECTED -> ACKNOWLEDGED
      const resAck = await request(app)
        .patch(`/api/v1/orgs/${orgA.id}/incidents/${incidentId}/status`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          status: 'ACKNOWLEDGED',
          comment: 'On-call engineer acknowledged alert',
        });

      expect(resAck.status).toBe(200);
      expect(resAck.body.incident.status).toBe('ACKNOWLEDGED');
      expect(resAck.body.incident.acknowledgedAt).not.toBeNull();

      // 3. Transition: ACKNOWLEDGED -> INVESTIGATING -> IDENTIFIED -> MITIGATING -> MONITORING
      const transitions = ['INVESTIGATING', 'IDENTIFIED', 'MITIGATING', 'MONITORING'];
      for (const nextStatus of transitions) {
        const resTrans = await request(app)
          .patch(`/api/v1/orgs/${orgA.id}/incidents/${incidentId}/status`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send({ status: nextStatus });
        expect(resTrans.status).toBe(200);
        expect(resTrans.body.incident.status).toBe(nextStatus);
      }

      // 4. Transition: MONITORING -> RESOLVED
      const resResolve = await request(app)
        .patch(`/api/v1/orgs/${orgA.id}/incidents/${incidentId}/status`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          status: 'RESOLVED',
          rootCause: 'Connection pool maximum limit increased from 20 to 100',
        });

      expect(resResolve.status).toBe(200);
      expect(resResolve.body.incident.status).toBe('RESOLVED');
      expect(resResolve.body.incident.resolvedAt).not.toBeNull();
      expect(resResolve.body.incident.mttrSeconds).toBeDefined();
    });
  });

  describe('Incident Operations: Assign, Merge, Comments, Links & Timeline', () => {
    it('manages assignment, comments, links, and builds full chronological timeline', async () => {
      // Create incident
      const resCreate = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/incidents`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          title: 'High 5xx error rate on Auth Gateway',
          serviceId: serviceA.id,
          severity: 'SEV2',
        });
      const incidentId = resCreate.body.incident.id;

      // 1. Assign to engineer
      const resAssign = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/incidents/${incidentId}/assign`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ assignedTo: 'alice-sre' });

      expect(resAssign.status).toBe(200);
      expect(resAssign.body.incident.assignedTo).toBe('alice-sre');

      // 2. Add discussion comment
      const resComment = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/incidents/${incidentId}/comments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ content: 'Restarting auth gateway pods in cluster us-east-1.' });

      expect(resComment.status).toBe(201);
      expect(resComment.body.comment.content).toContain('Restarting auth gateway');

      // 3. Add runbook link
      const resLink = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/incidents/${incidentId}/links`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          title: 'Auth Gateway Runbook',
          url: 'https://wiki.internal/runbooks/auth-gateway',
          type: 'RUNBOOK',
        });

      expect(resLink.status).toBe(201);
      expect(resLink.body.link.type).toBe('RUNBOOK');

      // 4. Retrieve chronological timeline
      const resTimeline = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/incidents/${incidentId}/timeline`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resTimeline.status).toBe(200);
      expect(resTimeline.body.timeline.length).toBeGreaterThanOrEqual(3);
      const types = resTimeline.body.timeline.map((t) => t.type || t.kind);
      expect(types).toContain('MANUAL_CREATE');
      expect(types).toContain('ASSIGNED');
      expect(types).toContain('comment');
    });

    it('merges duplicate incidents', async () => {
      // Incident 1 (Parent)
      const res1 = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/incidents`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ title: 'Primary Outage: Network Partition', severity: 'SEV1' });
      const parentId = res1.body.incident.id;

      // Incident 2 (Duplicate to be merged)
      const res2 = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/incidents`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ title: 'Duplicate Outage Alert', severity: 'SEV2' });
      const duplicateId = res2.body.incident.id;

      // Merge duplicate into parent
      const resMerge = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/incidents/${duplicateId}/merge`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ targetIncidentId: parentId });

      expect(resMerge.status).toBe(200);
      expect(resMerge.body.sourceIncident.status).toBe('RESOLVED');
      expect(resMerge.body.sourceIncident.mergedIntoId).toBe(parentId);
    });
  });

  describe('Incident Metrics API (MTTD / MTTR Computation)', () => {
    it('computes MTTD, MTTR, and counts grouped by severity and status', async () => {
      // Seed resolved incident with known MTTD & MTTR
      await db.incident.create({
        data: {
          organizationId: orgA.id,
          title: 'Past SEV1 Outage',
          status: 'RESOLVED',
          severity: 'SEV1',
          mttdSeconds: 45,
          mttrSeconds: 600,
        },
      });

      await db.incident.create({
        data: {
          organizationId: orgA.id,
          title: 'Past SEV2 Outage',
          status: 'RESOLVED',
          severity: 'SEV2',
          mttdSeconds: 15,
          mttrSeconds: 300,
        },
      });

      // Active incident
      await db.incident.create({
        data: {
          organizationId: orgA.id,
          title: 'Active SEV3 Bug',
          status: 'INVESTIGATING',
          severity: 'SEV3',
        },
      });

      const resMetrics = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/incidents/metrics`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resMetrics.status).toBe(200);
      const { metrics } = resMetrics.body;
      expect(metrics.total).toBe(3);
      expect(metrics.openCount).toBe(1);
      expect(metrics.resolvedCount).toBe(2);
      expect(metrics.meanMttdSeconds).toBe(30); // (45 + 15) / 2
      expect(metrics.meanMttrSeconds).toBe(450); // (600 + 300) / 2
      expect(metrics.bySeverity.SEV1).toBe(1);
      expect(metrics.bySeverity.SEV2).toBe(1);
      expect(metrics.bySeverity.SEV3).toBe(1);
    });
  });

  describe('Multi-Tenant Isolation for Incidents', () => {
    it('prevents cross-tenant access to incidents', async () => {
      // Seed incident in Tenant B
      const incB = await db.incident.create({
        data: {
          organizationId: orgB.id,
          title: 'Tenant B Confidential Security Incident',
          severity: 'SEV1',
        },
      });

      // User A attempts to view Tenant B incident
      const resGet = await request(app)
        .get(`/api/v1/orgs/${orgB.id}/incidents/${incB.id}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(resGet.status).toBe(403); // Forbidden

      // User A attempts to update status of Tenant B incident
      const resPatch = await request(app)
        .patch(`/api/v1/orgs/${orgA.id}/incidents/${incB.id}/status`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status: 'RESOLVED' });
      expect(resPatch.status).toBe(404); // Not found in Org A
    });
  });
});
