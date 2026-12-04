import request from 'supertest';
import { describe, it, expect, beforeEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { generateProbeToken, verifyProbeToken } from '@apiwatch/shared';
import { createApp } from '../app.js';
import { generateAccessToken } from '../utils/tokens.js';

describe('Probes, ProbeRegions, Domain Ownership & Security Events API', () => {
  let db;
  let app;
  let orgA;
  let orgB;
  let userA;
  let userB;
  let tokenA;
  let tokenB;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: true });
    app = createApp({ db });

    // Org A & User A
    orgA = await db.organization.create({
      data: { name: 'Acme Cloud', slug: 'acme-cloud' },
    });
    userA = await db.user.create({
      data: { email: 'alice@acme.com', passwordHash: 'hash', emailVerified: true },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    tokenA = generateAccessToken(userA);

    // Org B & User B (For tenant isolation verification)
    orgB = await db.organization.create({
      data: { name: 'Beta Systems', slug: 'beta-systems' },
    });
    userB = await db.user.create({
      data: { email: 'bob@beta.com', passwordHash: 'hash', emailVerified: true },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
    });
    tokenB = generateAccessToken(userB);
  });

  // ==========================================
  // 1. PROBE REGIONS & REGION HEALTH VIEW API
  // ==========================================
  describe('GET /api/v1/probe-regions & GET /api/v1/analytics/region-health', () => {
    it('lists available probe regions with geo coordinates', async () => {
      const res = await request(app)
        .get('/api/v1/probe-regions/regions')
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.regions)).toBe(true);
      expect(res.body.regions.length).toBeGreaterThanOrEqual(5);

      const usEast = res.body.regions.find((r) => r.code === 'us-east-1');
      expect(usEast).toBeDefined();
      expect(usEast.latitude).toBeCloseTo(38.13);
      expect(usEast.longitude).toBeCloseTo(-78.45);
    });

    it('returns map-style region health analytics with status and active probes', async () => {
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/region-health?range=24h`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.regions)).toBe(true);
      expect(res.body.summary).toBeDefined();
      expect(res.body.summary.totalRegions).toBeGreaterThanOrEqual(5);
    });
  });

  // ==========================================
  // 2. PROBE REGISTRATION & SIGNED TOKEN HEARTBEAT
  // ==========================================
  describe('Probe Registration & Signed Token Heartbeat', () => {
    it('registers a probe, generates signed HMAC token, and accepts authenticated heartbeats', async () => {
      // 1. Register probe
      const regRes = await request(app)
        .post('/api/v1/probes/register')
        .send({
          name: 'EU West Worker Node 01',
          regionCode: 'eu-west-1',
          version: '1.2.0',
        })
        .expect(201);

      expect(regRes.body.success).toBe(true);
      expect(regRes.body.probe.regionCode).toBe('eu-west-1');
      expect(regRes.body.token).toBeDefined();

      const signedToken = regRes.body.token;
      const decoded = verifyProbeToken(signedToken);
      expect(decoded.regionCode).toBe('eu-west-1');

      // 2. Send heartbeat authenticated with the signed probe token
      const hbRes = await request(app)
        .post('/api/v1/probes/heartbeat')
        .set('Authorization', `Bearer ${signedToken}`)
        .send({
          probeId: regRes.body.probe.id,
          regionCode: 'eu-west-1',
          status: 'ONLINE',
          uptimeSeconds: 3600,
          activeJobs: 2,
          completedJobs: 150,
          failedJobs: 1,
        })
        .expect(200);

      expect(hbRes.body.success).toBe(true);
      expect(hbRes.body.status).toBe('ONLINE');
    });

    it('rejects probe heartbeat with invalid or missing signed token', async () => {
      await request(app)
        .post('/api/v1/probes/heartbeat')
        .send({
          probeId: 'probe-fake',
          regionCode: 'us-east-1',
        })
        .expect(401);

      await request(app)
        .post('/api/v1/probes/heartbeat')
        .set('Authorization', 'Bearer invalid-probe-token')
        .send({
          probeId: 'probe-fake',
          regionCode: 'us-east-1',
        })
        .expect(401);
    });
  });

  // ==========================================
  // 3. DOMAIN OWNERSHIP VERIFICATION API
  // ==========================================
  describe('Domain Ownership Verification Flow', () => {
    it('requests ownership challenge, generates token instructions, and checks ownership', async () => {
      const domain = 'api.acmepayments.com';

      // 1. Request verification
      const reqRes = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/domains/verify-request`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          domain,
          verificationMethod: 'DNS_TXT',
        })
        .expect(201);

      expect(reqRes.body.success).toBe(true);
      expect(reqRes.body.verification.domain).toBe(domain);
      expect(reqRes.body.verification.status).toBe('PENDING');
      expect(reqRes.body.verification.instructions.recordName).toBe(`_apiwatch-challenge.${domain}`);

      // 2. Verify with mock resolver
      const challengeToken = reqRes.body.verification.instructions.recordValue;

      // Create app with injected DNS resolver for test verification
      const testApp = createApp({
        db,
        dnsResolver: async () => [`apiwatch-token=${challengeToken}`],
      });

      const verifyRes = await request(testApp)
        .post(`/api/v1/orgs/${orgA.id}/domains/verify`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ domain })
        .expect(200);

      expect(verifyRes.body.success).toBe(true);
      expect(verifyRes.body.status).toBe('VERIFIED');

      // 3. List verified domains
      const listRes = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/domains`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(listRes.body.domains).toHaveLength(1);
      expect(listRes.body.domains[0].status).toBe('VERIFIED');
    });

    it('enforces multi-tenant isolation: Org B cannot see or manipulate Org A domains', async () => {
      await db.domainVerification.create({
        data: {
          organizationId: orgA.id,
          domain: 'secret.acme.com',
          verificationMethod: 'DNS_TXT',
          verificationToken: 'token-a',
          status: 'VERIFIED',
        },
      });

      // User B lists domains for Org B -> Must be empty
      const listRes = await request(app)
        .get(`/api/v1/orgs/${orgB.id}/domains`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);

      expect(listRes.body.domains).toHaveLength(0);

      // User B tries to read Org A's domain endpoint -> 403 Forbidden
      await request(app)
        .get(`/api/v1/orgs/${orgA.id}/domains`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(403);
    });
  });

  // ==========================================
  // 4. SECURITY EVENTS API
  // ==========================================
  describe('Security Events API', () => {
    beforeEach(async () => {
      await db.securityEvent.create({
        data: {
          organizationId: orgA.id,
          eventType: 'SSL_CERT_EXPIRING_3_DAYS',
          severity: 'CRITICAL',
          title: 'SSL Certificate Expiring in 2 days',
          description: 'Certificate expires on 2026-11-29',
          status: 'OPEN',
        },
      });

      await db.securityEvent.create({
        data: {
          organizationId: orgA.id,
          eventType: 'SECURITY_HEADERS_MISSING',
          severity: 'HIGH',
          title: 'Missing HSTS and CSP',
          description: 'HSTS header is absent',
          status: 'OPEN',
        },
      });
    });

    it('lists security events with summary breakdown', async () => {
      const listRes = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/security-events`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(listRes.body.success).toBe(true);
      expect(listRes.body.data).toHaveLength(2);

      const summaryRes = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/security-events/summary`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(summaryRes.body.summary.open).toBe(2);
      expect(summaryRes.body.summary.bySeverity.CRITICAL).toBe(1);
      expect(summaryRes.body.summary.bySeverity.HIGH).toBe(1);
    });

    it('acknowledges and resolves a security event', async () => {
      const events = await db.securityEvent.findMany({ where: { organizationId: orgA.id } });
      const targetId = events[0].id;

      const resolveRes = await request(app)
        .patch(`/api/v1/orgs/${orgA.id}/security-events/${targetId}/resolve`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status: 'RESOLVED', reason: 'Certificate successfully renewed' })
        .expect(200);

      expect(resolveRes.body.success).toBe(true);
      expect(resolveRes.body.event.status).toBe('RESOLVED');
    });

    it('enforces multi-tenant isolation: Org B cannot access Org A security events', async () => {
      const listB = await request(app)
        .get(`/api/v1/orgs/${orgB.id}/security-events`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);

      expect(listB.body.data).toHaveLength(0);

      await request(app)
        .get(`/api/v1/orgs/${orgA.id}/security-events`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(403);
    });
  });
});
