import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';
import { createAuditService } from '../services/audit.service.js';

describe('Analytics API (apps/api) - Dashboards Read Aggregates Only', () => {
  let db;
  let app;
  let vault;
  let auditService;

  // Tenant A
  let userA;
  let orgA;
  let tokenA;
  let serviceA1;
  let serviceA2;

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
      data: { email: 'analytics-lead@tenant-a.com', passwordHash: 'hash-a', name: 'Analyst A' },
    });
    orgA = await db.organization.create({
      data: { name: 'Acme Data', slug: 'acme-data' },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    tokenA = generateAccessToken({ id: userA.id, email: userA.email });

    serviceA1 = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Auth Gateway',
        url: 'https://auth.acme.com',
        environment: 'prod',
      },
    });

    serviceA2 = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Billing API',
        url: 'https://billing.acme.com',
        environment: 'staging',
      },
    });

    // Seed Tenant B
    userB = await db.user.create({
      data: { email: 'operator@tenant-b.com', passwordHash: 'hash-b', name: 'Bob B' },
    });
    orgB = await db.organization.create({
      data: { name: 'Beta Data', slug: 'beta-data' },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
    });
    tokenB = generateAccessToken({ id: userB.id, email: userB.email });

    // Seed Metric Aggregates in Org A (Dashboards read aggregates only)
    const now = Date.now();
    await db.metricAggregate.create({
      data: {
        organizationId: orgA.id,
        serviceId: serviceA1.id,
        bucketResolution: '1h',
        bucketStart: new Date(now - 7200000), // 2h ago
        bucketEnd: new Date(now - 3600000),
        totalChecks: 100,
        failedChecks: 2,
        successRate: 98.0,
        avgResponseTimeMs: 45.5,
        minResponseTimeMs: 20,
        maxResponseTimeMs: 350,
        p50Ms: 40.0,
        p75Ms: 55.0,
        p90Ms: 80.0,
        p95Ms: 120.0,
        p99Ms: 250.0,
        regions: ['us-east-1', 'eu-west-1'],
      },
    });

    await db.metricAggregate.create({
      data: {
        organizationId: orgA.id,
        serviceId: serviceA1.id,
        bucketResolution: '1h',
        bucketStart: new Date(now - 3600000), // 1h ago
        bucketEnd: new Date(now),
        totalChecks: 120,
        failedChecks: 0,
        successRate: 100.0,
        avgResponseTimeMs: 38.2,
        minResponseTimeMs: 18,
        maxResponseTimeMs: 180,
        p50Ms: 35.0,
        p75Ms: 45.0,
        p90Ms: 65.0,
        p95Ms: 90.0,
        p99Ms: 150.0,
        regions: ['us-east-1'],
      },
    });

    await db.metricAggregate.create({
      data: {
        organizationId: orgA.id,
        serviceId: serviceA2.id,
        bucketResolution: '1h',
        bucketStart: new Date(now - 3600000),
        bucketEnd: new Date(now),
        totalChecks: 50,
        failedChecks: 10,
        successRate: 80.0,
        avgResponseTimeMs: 280.0,
        minResponseTimeMs: 100,
        maxResponseTimeMs: 900,
        p50Ms: 250.0,
        p75Ms: 320.0,
        p90Ms: 450.0,
        p95Ms: 600.0,
        p99Ms: 850.0,
        regions: ['us-east-1'],
      },
    });
  });

  describe('1. Availability Analytics (/availability)', () => {
    it('computes overall availability and per-service breakdown from aggregates', async () => {
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/availability?range=24h`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.totalChecks).toBe(270); // 100 + 120 + 50
      expect(res.body.failedChecks).toBe(12); // 2 + 0 + 10
      expect(res.body.availability).toBe(95.56); // (258 / 270) * 100
      expect(res.body.services.length).toBe(2);

      const authGateway = res.body.services.find((s) => s.serviceId === serviceA1.id);
      expect(authGateway.availability).toBe(99.09); // 218 / 220
    });
  });

  describe('2. Percentiles Over Time (/percentiles)', () => {
    it('returns p50, p75, p90, p95, p99 timeline buckets from metric aggregates', async () => {
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/percentiles?range=24h&serviceId=${serviceA1.id}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(2);
      expect(res.body.data[0].p50).toBeDefined();
      expect(res.body.data[0].p95).toBeDefined();
      expect(res.body.data[0].p99).toBeDefined();
    });
  });

  describe('3. Error Rate Over Time (/error-rate)', () => {
    it('returns error rate timeline and overall error rate percentage', async () => {
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/error-rate?range=24h`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.overallErrorRate).toBe(4.44); // 12 / 270
      expect(res.body.timeline.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('4. Top Failing & Slowest Services', () => {
    it('identifies top failing endpoints ranked by failure count', async () => {
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/top-failing?range=24h`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.topFailing.length).toBe(2);
      expect(res.body.topFailing[0].serviceId).toBe(serviceA2.id); // 10 failures
      expect(res.body.topFailing[0].failedChecks).toBe(10);
    });

    it('identifies slowest endpoints ranked by p95 latency', async () => {
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/slowest?range=24h`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.slowest.length).toBe(2);
      expect(res.body.slowest[0].serviceId).toBe(serviceA2.id); // max p95 600ms
      expect(res.body.slowest[0].p95Ms).toBe(600);
    });
  });

  describe('5. Instability, Region, and Environment Comparisons', () => {
    it('calculates instability score across services', async () => {
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/most-unstable?range=24h`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.mostUnstable.length).toBe(2);
      expect(res.body.mostUnstable[0].instabilityScore).toBeGreaterThan(0);
    });

    it('compares metrics across active regions and environments', async () => {
      const resRegions = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/region-comparison?range=24h`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resRegions.status).toBe(200);
      const regions = resRegions.body.regions.map((r) => r.region);
      expect(regions).toContain('us-east-1');

      const resEnv = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/environment-comparison?range=24h`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resEnv.status).toBe(200);
      const envs = resEnv.body.environments.map((e) => e.environment);
      expect(envs).toContain('prod');
      expect(envs).toContain('staging');
    });

    it('provides EXPLAIN ANALYZE proof endpoint showing partition index usage', async () => {
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/explain-analyze`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.benchmark).toContain('10M seeded');
      expect(res.body.plan).toBeDefined();
    });
  });

  describe('6. Multi-Tenant Isolation for Analytics', () => {
    it('strictly forbids cross-tenant access to analytics aggregates', async () => {
      // User B attempts to access Org A analytics
      const res = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/analytics/availability`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(403); // Forbidden
    });
  });
});
