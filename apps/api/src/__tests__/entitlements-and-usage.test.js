import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import { checkEntitlement, resolveOrgEntitlements } from '../services/entitlements.service.js';
import {
  incrementUsage,
  flushUsageToPostgres,
  getOrgMonthlyUsage,
  clearMemoryUsageBuffer,
} from '../services/usage-metering.service.js';
import { isFeatureEnabled, computeRolloutBucket } from '../services/feature-flags.service.js';
import { clearRateLimitMemory } from '../middleware/entitlements.js';

describe('Multi-Tenant Entitlements, Usage Metering, Feature Flags & Platform Admin', () => {
  let db;
  let app;
  let userToken;
  let adminToken;
  let orgId;

  beforeEach(async () => {
    clearMemoryUsageBuffer();
    clearRateLimitMemory();
    db = createMockPrisma({ enforceRls: false });
    app = createApp({ db });

    // Register normal org owner
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'owner@acme.io',
      password: 'Password123!',
      name: 'Acme Owner',
      organizationName: 'Acme Corp',
    });
    userToken = reg.body.accessToken;
    orgId = reg.body.organization.id;

    // Register platform admin user
    const adminReg = await request(app).post('/api/v1/auth/register').send({
      email: 'platform@apiwatch.io',
      password: 'Password123!',
      name: 'Platform Admin',
      organizationName: 'APIWatch Internal',
    });
    adminToken = adminReg.body.accessToken;
    await db.user.update({
      where: { id: adminReg.body.user.id },
      data: { isPlatformAdmin: true },
    });
  });

  describe('1. Data-driven Plans & Immediate DB Plan Changes', () => {
    it('enforces FREE plan entitlements and updates immediately when plan changes in DB', async () => {
      // FREE plan has minIntervalSeconds = 60
      const deniedRes = await request(app)
        .post(`/api/v1/orgs/${orgId}/services`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId)
        .send({
          name: 'Fast Check',
          url: 'https://example.com/health',
          interval: 10,
        });
      expect(deniedRes.status).toBe(403);
      expect(deniedRes.body.code).toBe('PLAN_LIMIT_EXCEEDED');

      // Change plan in DB to TEAM (minIntervalSeconds = 10)
      await db.organization.update({
        where: { id: orgId },
        data: { planCode: 'TEAM' },
      });

      const allowedRes = await request(app)
        .post(`/api/v1/orgs/${orgId}/services`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId)
        .send({
          name: 'Fast Check',
          url: 'https://example.com/health',
          interval: 10,
        });
      expect(allowedRes.status).toBe(201);
      expect(allowedRes.headers['x-plan-code']).toBe('TEAM');
      expect(allowedRes.headers['ratelimit-limit']).toBeDefined();
      expect(allowedRes.headers['x-quota-limit']).toBeDefined();
    });

    it('enforces limits per entitlement (regions, workflows, statusPages, members, customDomains, sso)', async () => {
      const checks = await Promise.all([
        checkEntitlement({ db, organizationId: orgId, resource: 'regions', requestedValue: 5 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'workflows', currentCount: 2 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'statusPages', currentCount: 1 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'members', currentCount: 3 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'customDomains', currentCount: 0 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'sso' }),
      ]);

      for (const c of checks) {
        expect(c.allowed).toBe(false);
        expect(c.code).toBe('PLAN_LIMIT_EXCEEDED');
      }

      // Upgrade to ENTERPRISE in DB -> all should be allowed
      await db.organization.update({
        where: { id: orgId },
        data: { planCode: 'ENTERPRISE' },
      });

      const entChecks = await Promise.all([
        checkEntitlement({ db, organizationId: orgId, resource: 'regions', requestedValue: 5 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'workflows', currentCount: 2 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'statusPages', currentCount: 1 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'members', currentCount: 3 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'customDomains', currentCount: 0 }),
        checkEntitlement({ db, organizationId: orgId, resource: 'sso' }),
      ]);

      for (const c of entChecks) {
        expect(c.allowed).toBe(true);
      }
    });

    it('enforces per-org API rate limits and emits RateLimit headers', async () => {
      // Override apiRateLimitPerMin to 2 for test
      await db.orgEntitlementOverride.upsert({
        where: {
          organizationId_entitlementKey: {
            organizationId: orgId,
            entitlementKey: 'apiRateLimitPerMin',
          },
        },
        create: { organizationId: orgId, entitlementKey: 'apiRateLimitPerMin', value: 2 },
        update: { value: 2 },
      });

      const r1 = await request(app)
        .get(`/api/v1/orgs/${orgId}/entitlements`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId);
      expect(r1.status).toBe(200);
      expect(r1.headers['ratelimit-limit']).toBe('2');
      expect(r1.headers['ratelimit-remaining']).toBe('1');

      const r2 = await request(app)
        .get(`/api/v1/orgs/${orgId}/entitlements`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId);
      expect(r2.status).toBe(200);
      expect(r2.headers['ratelimit-remaining']).toBe('0');

      const r3 = await request(app)
        .get(`/api/v1/orgs/${orgId}/entitlements`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId);
      expect(r3.status).toBe(429);
      expect(r3.body.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('2. Soft Warnings (80% & 100%) & Grace Period Degradation', () => {
    it('emits 80% and 100% soft warnings and degrades gracefully during grace period', async () => {
      // FREE plan has aiTokensPerMonth = 50000
      await incrementUsage(orgId, 'aiTokens', 42000); // 84%
      const warn80 = await checkEntitlement({
        db,
        organizationId: orgId,
        resource: 'aiTokens',
        requestedValue: 0,
      });
      expect(warn80.allowed).toBe(true);
      expect(warn80.warningLevel).toBe('80%');

      await incrementUsage(orgId, 'aiTokens', 10000); // 52000 = 104%
      const blocked = await checkEntitlement({
        db,
        organizationId: orgId,
        resource: 'aiTokens',
        requestedValue: 0,
      });
      expect(blocked.allowed).toBe(false);
      expect(blocked.warningLevel).toBe('100%');
      expect(blocked.code).toBe('QUOTA_EXCEEDED');

      // Activate grace period -> existing ingestion/AI continues with 100% warning,
      // while creating NEW services is paused!
      await db.organization.update({
        where: { id: orgId },
        data: { gracePeriodEndsAt: new Date(Date.now() + 3600_000) },
      });

      const duringGraceAi = await checkEntitlement({
        db,
        organizationId: orgId,
        resource: 'aiTokens',
        requestedValue: 0,
      });
      expect(duringGraceAi.allowed).toBe(true);
      expect(duringGraceAi.gracePeriodActive).toBe(true);
      expect(duringGraceAi.warningLevel).toBe('100%');

      const newServiceRes = await request(app)
        .post(`/api/v1/orgs/${orgId}/services`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId)
        .send({
          name: 'Blocked During Grace',
          url: 'https://example.com/health',
          interval: 60,
        });
      expect(newServiceRes.status).toBe(403);
      expect(newServiceRes.body.code).toBe('GRACE_PERIOD_RESTRICTED');
    });
  });

  describe('3. Usage Metering & Idempotent Daily Flush Ledger', () => {
    it('flushes counters to Postgres idempotently without double counting', async () => {
      const date = '2026-12-07';
      await incrementUsage(orgId, 'checksExecuted', 250, { date });
      await incrementUsage(orgId, 'notificationsSent', 12, { date });
      await incrementUsage(orgId, 'ingestBytes', 4096, { date });
      await incrementUsage(orgId, 'aiTokens', 1500, { date });
      await incrementUsage(orgId, 'apiCalls', 40, { date });
      await incrementUsage(orgId, 'reportGenerations', 3, { date });

      const firstFlush = await flushUsageToPostgres({
        db,
        date,
        flushId: 'daily-batch-001',
        organizationId: orgId,
      });
      expect(firstFlush[0].flushed).toBe(true);

      // Re-add same amounts and attempt flush with the SAME flushId -> must be skipped by ledger
      await incrementUsage(orgId, 'checksExecuted', 250, { date });
      const secondFlush = await flushUsageToPostgres({
        db,
        date,
        flushId: 'daily-batch-001',
        organizationId: orgId,
      });
      expect(secondFlush[0].flushed).toBe(false);
      expect(secondFlush[0].skipped).toBe(true);

      const row = await db.usageDaily.findUnique({
        where: { organizationId_date: { organizationId: orgId, date } },
      });
      expect(Number(row.checksExecuted)).toBe(250);
      expect(Number(row.notificationsSent)).toBe(12);
      expect(Number(row.ingestBytes)).toBe(4096);
      expect(Number(row.aiTokens)).toBe(1500);
      expect(Number(row.reportGenerations)).toBe(3);

      const monthly = await getOrgMonthlyUsage(db, orgId, {
        now: new Date('2026-12-07T12:00:00Z'),
      });
      expect(monthly.totals.checksExecuted).toBeGreaterThanOrEqual(250);
    });
  });

  describe('4. Feature Flags: Rollout Stability, Overrides & Gated Routes', () => {
    it('produces deterministic percentage rollout buckets and respects per-org overrides', async () => {
      const b1 = computeRolloutBucket('advanced_anomaly_clustering', orgId);
      const b2 = computeRolloutBucket('advanced_anomaly_clustering', orgId);
      expect(b1).toBe(b2);
      expect(b1).toBeGreaterThanOrEqual(0);
      expect(b1).toBeLessThan(100);

      // billing_portal_v2 is disabled by default -> route returns 403 FEATURE_NOT_AVAILABLE
      const gatedRes = await request(app)
        .get(`/api/v1/orgs/${orgId}/billing-portal`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId);
      expect(gatedRes.status).toBe(403);
      expect(gatedRes.body.code).toBe('FEATURE_NOT_AVAILABLE');

      // Platform admin adds per-org override -> enabled immediately
      const overrideRes = await request(app)
        .put('/api/v1/feature-flags/billing_portal_v2/overrides')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ organizationId: orgId, enabled: true, reason: 'Beta tester' });
      expect(overrideRes.status).toBe(200);

      expect(await isFeatureEnabled(db, 'billing_portal_v2', orgId)).toBe(true);

      const unlockedRes = await request(app)
        .get(`/api/v1/orgs/${orgId}/billing-portal`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId);
      expect(unlockedRes.status).toBe(200);
    });
  });

  describe('5. Trials, Audited Overrides & Platform Admin Console', () => {
    it('supports trials with expiry and audited entitlement overrides', async () => {
      const trialRes = await request(app)
        .post(`/api/v1/orgs/${orgId}/trial`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId)
        .send({ trialPlanCode: 'PRO', days: 14 });
      expect(trialRes.status).toBe(200);

      const resolved = await resolveOrgEntitlements(db, orgId);
      expect(resolved.isTrial).toBe(true);
      expect(resolved.effectivePlanCode).toBe('PRO');

      // Expired trial falls back to base plan (FREE)
      const future = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
      const expired = await resolveOrgEntitlements(db, orgId, { now: future });
      expect(expired.isTrial).toBe(false);
      expect(expired.effectivePlanCode).toBe('FREE');

      // Audited override
      const ovRes = await request(app)
        .put(`/api/v1/orgs/${orgId}/overrides`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId)
        .send({ entitlementKey: 'maxServices', value: 77, reason: 'VIP customer' });
      expect(ovRes.status).toBe(200);
      expect(ovRes.body.entitlements.maxServices).toBe(77);

      const audits = await db.auditLog.findMany({ where: { organizationId: orgId } });
      expect(audits.some((a) => a.action === 'entitlement.override.upsert')).toBe(true);
    });

    it('lists tenants, abuse signals, and suspends/unsuspends tenants', async () => {
      // Seed abuse signals: SSRF attempt + check spike
      await db.securityEvent.create({
        data: {
          organizationId: orgId,
          eventType: 'SSRF_BLOCKED',
          severity: 'HIGH',
          title: 'Blocked SSRF attempt to 169.254.169.254',
        },
      });
      await db.usageDaily.upsert({
        where: { organizationId_date: { organizationId: orgId, date: '2026-12-01' } },
        create: { organizationId: orgId, date: '2026-12-01', checksExecuted: BigInt(10) },
        update: {},
      });
      await db.usageDaily.upsert({
        where: { organizationId_date: { organizationId: orgId, date: '2026-12-07' } },
        create: { organizationId: orgId, date: '2026-12-07', checksExecuted: BigInt(500) },
        update: {},
      });

      const signalsRes = await request(app)
        .get('/api/v1/admin/abuse-signals')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(signalsRes.status).toBe(200);
      expect(signalsRes.body.signals.some((s) => s.type === 'SSRF_BLOCKED')).toBe(true);

      // Suspend tenant -> org requests are blocked with 403 ORG_SUSPENDED
      const suspRes = await request(app)
        .post(`/api/v1/admin/tenants/${orgId}/suspend`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Repeated SSRF attempts' });
      expect(suspRes.status).toBe(200);

      const blockedOrgReq = await request(app)
        .get(`/api/v1/orgs/${orgId}/usage`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId);
      expect(blockedOrgReq.status).toBe(403);
      expect(blockedOrgReq.body.code).toBe('ORG_SUSPENDED');

      // Unsuspend tenant -> org requests succeed again
      const unsuspRes = await request(app)
        .post(`/api/v1/admin/tenants/${orgId}/unsuspend`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(unsuspRes.status).toBe(200);

      const restoredReq = await request(app)
        .get(`/api/v1/orgs/${orgId}/usage`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('X-Organization-Id', orgId);
      expect(restoredReq.status).toBe(200);
    });
  });
});
