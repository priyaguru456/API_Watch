import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';
import { createAuditService } from '../services/audit.service.js';

describe('Service & ServiceGroup Management (CRUD, Limits, SSRF, & Multi-Tenant)', () => {
  let db;
  let app;
  let vault;
  let auditService;

  // Tenant A
  let userA;
  let orgA;
  let tokenA;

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
    const keyStore = new MemoryKeyStore();
    vault = createVaultService({ masterKeyProvider, keyStore, db });
    auditService = createAuditService({ db });

    app = createApp({
      db,
      vault,
      auditService,
    });

    // Seed Tenant A
    userA = await db.user.create({
      data: { email: 'alice@tenant-a.com', passwordHash: 'hash-a', name: 'Alice Admin' },
    });
    orgA = await db.organization.create({
      data: { name: 'Acme Corp', slug: 'acme-corp' },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    tokenA = generateAccessToken({ id: userA.id, email: userA.email });

    // Seed Tenant B
    userB = await db.user.create({
      data: { email: 'bob@tenant-b.com', passwordHash: 'hash-b', name: 'Bob Admin' },
    });
    orgB = await db.organization.create({
      data: { name: 'Beta Systems', slug: 'beta-systems' },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
    });
    tokenB = generateAccessToken({ id: userB.id, email: userB.email });
  });

  describe('Service Group CRUD', () => {
    it('creates, lists, and manages service groups within organization', async () => {
      // 1. Create group
      const resCreate = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/service-groups`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Core Payment APIs',
          description: 'Payment gateway and settlement microservices',
        });

      expect(resCreate.status).toBe(201);
      expect(resCreate.body.success).toBe(true);
      expect(resCreate.body.serviceGroup.name).toBe('Core Payment APIs');
      const groupId = resCreate.body.serviceGroup.id;

      // 2. List groups
      const resList = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/service-groups`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resList.status).toBe(200);
      expect(resList.body.serviceGroups).toHaveLength(1);
      expect(resList.body.serviceGroups[0].id).toBe(groupId);

      // 3. Update group
      const resUpdate = await request(app)
        .put(`/api/v1/orgs/${orgA.id}/service-groups/${groupId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          description: 'Updated description',
        });

      expect(resUpdate.status).toBe(200);
      expect(resUpdate.body.serviceGroup.description).toBe('Updated description');

      // 4. Delete group
      const resDelete = await request(app)
        .delete(`/api/v1/orgs/${orgA.id}/service-groups/${groupId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resDelete.status).toBe(200);
      expect(resDelete.body.success).toBe(true);
    });
  });

  describe('Service CRUD with Zod, Pagination, Filtering, and Tags', () => {
    it('creates a service with all required fields and safely encrypts credentials', async () => {
      const RAW_CREDENTIALS = 'sk_live_super_secret_token_12345';

      const res = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Stripe Webhook Service',
          url: 'https://example.com/api/v1/webhooks',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          query: { live: 'true' },
          body: { ping: true },
          authType: 'bearer',
          credentials: RAW_CREDENTIALS,
          expectedStatus: 200,
          timeout: 15,
          interval: 60,
          retries: 2,
          tags: ['billing', 'critical', 'payments'],
          owner: 'payment-sre',
          team: 'FinTech Core',
          criticality: 'CRITICAL',
          environment: 'prod',
          regions: ['us-east-1', 'eu-west-1'],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const svc = res.body.service;
      expect(svc.name).toBe('Stripe Webhook Service');
      expect(svc.environment).toBe('prod');
      expect(svc.criticality).toBe('CRITICAL');
      expect(svc.tags).toEqual(['billing', 'critical', 'payments']);
      expect(svc.hasCredentials).toBe(true);

      // ZERO SECRET LEAKAGE: Never return encrypted credentials or raw secrets!
      expect(svc.encryptedCredentials).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain(RAW_CREDENTIALS);

      // Confirm encrypted in database
      const stored = await db.service.findUnique({ where: { id: svc.id } });
      expect(stored.encryptedCredentials).toBeDefined();
      expect(stored.encryptedCredentials).toMatch(/^vault:v1:/);
      expect(stored.encryptedCredentials).not.toContain(RAW_CREDENTIALS);

      // Verify decryptable by Vault
      const decrypted = await vault.decrypt(orgA.id, stored.encryptedCredentials);
      expect(decrypted).toBe(RAW_CREDENTIALS);
    });

    it('paginates and filters services by environment, status, tag, and search', async () => {
      // Seed services
      await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Auth Gateway',
          url: 'https://example.com/auth',
          environment: 'prod',
          tags: ['security', 'gateway'],
          criticality: 'HIGH',
        });

      await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Billing API Dev',
          url: 'https://example.com/dev/billing',
          environment: 'dev',
          tags: ['billing'],
          criticality: 'LOW',
        });

      await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Billing API Prod',
          url: 'https://example.com/prod/billing',
          environment: 'prod',
          tags: ['billing', 'core'],
          criticality: 'CRITICAL',
        });

      // Filter by environment = prod
      const resProd = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/services?environment=prod`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resProd.status).toBe(200);
      expect(resProd.body.services).toHaveLength(2);
      expect(resProd.body.services.every((s) => s.environment === 'prod')).toBe(true);

      // Filter by tag = 'billing'
      const resTag = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/services?tag=billing`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resTag.status).toBe(200);
      expect(resTag.body.services).toHaveLength(2);

      // Search = 'Auth'
      const resSearch = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/services?search=Auth`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resSearch.status).toBe(200);
      expect(resSearch.body.services).toHaveLength(1);
      expect(resSearch.body.services[0].name).toBe('Auth Gateway');

      // Pagination
      const resPage = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/services?page=1&limit=2`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resPage.status).toBe(200);
      expect(resPage.body.services).toHaveLength(2);
      expect(resPage.body.pagination.total).toBe(3);
      expect(resPage.body.pagination.totalPages).toBe(2);
    });
  });

  describe('SSRF Protection via ssrf-guard', () => {
    it('blocks creation of services targeting private IP, loopback, or metadata endpoints', async () => {
      const privateTargets = [
        'http://127.0.0.1:8080/admin',
        'http://localhost:3000/internal',
        'http://169.254.169.254/latest/meta-data/',
        'http://10.0.0.5:9000/keys',
        'http://192.168.1.100/status',
      ];

      for (const targetUrl of privateTargets) {
        const res = await request(app)
          .post(`/api/v1/orgs/${orgA.id}/services`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send({
            name: 'Exploit Attempt',
            url: targetUrl,
            environment: 'prod',
          });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.message).toMatch(/private|reserved|loopback|forbidden|SSRF/i);
      }
    });

    it('blocks updating an existing service URL to a private IP', async () => {
      const resCreate = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Safe Service',
          url: 'https://example.com/api',
        });
      expect(resCreate.status).toBe(201);
      const svcId = resCreate.body.service.id;

      const resUpdate = await request(app)
        .put(`/api/v1/orgs/${orgA.id}/services/${svcId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          url: 'http://127.0.0.1:9090',
        });

      expect(resUpdate.status).toBe(400);
      expect(resUpdate.body.message).toMatch(/private|reserved|loopback/i);
    });
  });

  describe('Plan Limits Enforcement (min interval, max services)', () => {
    it('enforces min interval limit for organization plan', async () => {
      // Under plan with minInterval = 30s
      const res = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('x-plan-min-interval', '30')
        .send({
          name: 'Fast Service',
          url: 'https://example.com/fast',
          interval: 10, // Attempt 10s when min is 30s
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Plan limit exceeded');
      expect(res.body.message).toContain('Minimum check interval is 30 seconds');
    });

    it('enforces maximum services limit for organization plan', async () => {
      // Set plan maxServices = 2
      const headers = {
        Authorization: `Bearer ${tokenA}`,
        'x-plan-max-services': '2',
      };

      // Service 1
      const res1 = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set(headers)
        .send({ name: 'S1', url: 'https://example.com/s1' });
      expect(res1.status).toBe(201);

      // Service 2
      const res2 = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set(headers)
        .send({ name: 'S2', url: 'https://example.com/s2' });
      expect(res2.status).toBe(201);

      // Service 3 should be rejected by plan limit
      const res3 = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set(headers)
        .send({ name: 'S3', url: 'https://example.com/s3' });

      expect(res3.status).toBe(403);
      expect(res3.body.success).toBe(false);
      expect(res3.body.message).toContain('Plan limit exceeded');
      expect(res3.body.message).toContain('Maximum services reached');
    });
  });

  describe('Pause, Resume, Clone, and Audit Entries', () => {
    it('pauses, resumes, and clones services with full audit trails', async () => {
      const resCreate = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Order Service',
          url: 'https://example.com/orders',
          environment: 'staging',
          interval: 60,
        });

      const svcId = resCreate.body.service.id;

      // 1. Pause
      const resPause = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services/${svcId}/pause`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resPause.status).toBe(200);
      expect(resPause.body.service.status).toBe('PAUSED');

      // 2. Resume
      const resResume = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services/${svcId}/resume`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resResume.status).toBe(200);
      expect(resResume.body.service.status).toBe('ACTIVE');

      // 3. Clone
      const resClone = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services/${svcId}/clone`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Order Service Prod Clone',
          environment: 'prod',
        });

      expect(resClone.status).toBe(201);
      expect(resClone.body.service.name).toBe('Order Service Prod Clone');
      expect(resClone.body.service.environment).toBe('prod');
      expect(resClone.body.service.id).not.toBe(svcId);

      // 4. Verify Audit Logs recorded
      const resAudit = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/audit-logs`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(resAudit.status).toBe(200);
      const actions = resAudit.body.logs.map((l) => l.action);
      expect(actions).toContain('service.create');
      expect(actions).toContain('service.pause');
      expect(actions).toContain('service.resume');
      expect(actions).toContain('service.clone');
    });
  });

  describe('Bulk Import via CSV', () => {
    it('bulk imports valid services from CSV with SSRF check and audit entry', async () => {
      const csv = `name,url,method,environment,interval,timeout,expectedStatus,tags,criticality
User API,https://example.com/users,GET,prod,60,10,200,users;identity,HIGH
Product API,https://example.com/products,GET,prod,30,15,200,catalog,MEDIUM
Search API,https://example.com/search,POST,test,60,20,200,search,LOW`;

      const res = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services/bulk-import`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('x-plan', 'pro')
        .send({ csv });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBe(3);
      expect(res.body.services).toHaveLength(3);

      const names = res.body.services.map((s) => s.name);
      expect(names).toContain('User API');
      expect(names).toContain('Product API');
      expect(names).toContain('Search API');
    });

    it('rejects bulk import if any row attempts SSRF', async () => {
      const evilCsv = `name,url,method,environment,interval
Good API,https://example.com/good,GET,prod,60
Evil Internal,http://169.254.169.254/latest/meta-data,GET,prod,60`;

      const res = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services/bulk-import`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ csv: evilCsv });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/private|reserved|loopback|forbidden/i);
    });
  });

  describe('Tenant Isolation Verification', () => {
    it('proves User A cannot read, update, pause, or delete Tenant B services', async () => {
      // Seed service in Tenant B
      const resB = await request(app)
        .post(`/api/v1/orgs/${orgB.id}/services`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          name: 'Tenant B Secret API',
          url: 'https://example.com/beta',
          environment: 'prod',
        });
      expect(resB.status).toBe(201);
      const svcBId = resB.body.service.id;

      // 1. User A tries to GET Tenant B service
      const resGet = await request(app)
        .get(`/api/v1/orgs/${orgB.id}/services/${svcBId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(resGet.status).toBe(403); // Not a member of Org B

      // 2. User A tries to pass Org A param with Tenant B service id
      const resGetSpoofed = await request(app)
        .get(`/api/v1/orgs/${orgA.id}/services/${svcBId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(resGetSpoofed.status).toBe(404); // Scoped to Org A -> not found

      // 3. User A tries to PAUSE Tenant B service
      const resPause = await request(app)
        .post(`/api/v1/orgs/${orgA.id}/services/${svcBId}/pause`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(resPause.status).toBe(404);

      // 4. User A tries to DELETE Tenant B service
      const resDelete = await request(app)
        .delete(`/api/v1/orgs/${orgA.id}/services/${svcBId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(resDelete.status).toBe(404);

      // Verify Tenant B's service is still ACTIVE and intact
      const checkB = await db.service.findUnique({ where: { id: svcBId } });
      expect(checkB).not.toBeNull();
      expect(checkB.status).toBe('ACTIVE');
    });
  });
});
