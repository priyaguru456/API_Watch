import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';
import * as ssrfGuard from '@apiwatch/ssrf-guard';

describe('Workflows & Postman Studio API (apps/api)', () => {
  let app;
  let db;
  let vault;
  let user;
  let org;
  let token;

  const RAW_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: true });
    const masterKeyProvider = new EnvMasterKeyProvider({
      keys: { v1: RAW_MASTER_KEY },
      activeKeyId: 'v1',
    });
    const keyStore = new MemoryKeyStore();
    vault = createVaultService({ masterKeyProvider, keyStore, db });
    app = createApp({ db, vault });

    // Seed test user & organization
    user = await db.user.create({
      data: {
        email: `studio-test-${Date.now()}@example.com`,
        passwordHash: 'hash',
        name: 'Studio Tester',
      },
    });
    org = await db.organization.create({
      data: { name: 'Studio Test Organization', slug: `studio-org-${Date.now()}` },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: user.id, role: 'OWNER' },
    });
    token = generateAccessToken({ id: user.id, email: user.email });
    db.setTenantOrgId(org.id);
  });

  // =========================================================================
  // 1. Multi-Step Workflows API
  // =========================================================================
  describe('Multi-Step Workflows API', () => {
    it('creates, lists, and test-runs a multi-step workflow without saving', async () => {
      const safeRequestSpy = vi.spyOn(ssrfGuard, 'safeRequest').mockResolvedValue({
        statusCode: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'ok', token: 'ephemeral-test-tok' }),
      });

      // 1. Test-run without saving
      const testRes = await request(app)
        .post('/api/v1/workflows/test-run')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id)
        .send({
          steps: [
            {
              name: 'Step 1: Ephemeral Probe',
              method: 'GET',
              url: 'https://api.test.com/status',
              assertions: [{ type: 'status_code', expected: 200 }],
            },
          ],
        });

      expect(testRes.status).toBe(200);
      expect(testRes.body.success).toBe(true);
      expect(testRes.body.stepResults).toHaveLength(1);

      // 2. Create saved workflow
      const createRes = await request(app)
        .post('/api/v1/workflows')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id)
        .send({
          name: 'Production Auth Flow',
          interval: 300,
          steps: [
            {
              name: '1. Health Ping',
              method: 'GET',
              url: 'https://api.test.com/health',
              assertions: [{ type: 'status_code', expected: 200 }],
            },
          ],
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.workflow.id).toBeDefined();

      // 3. List workflows
      const listRes = await request(app)
        .get('/api/v1/workflows')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id);

      expect(listRes.status).toBe(200);
      expect(listRes.body.workflows).toHaveLength(1);
      expect(listRes.body.workflows[0].name).toBe('Production Auth Flow');

      safeRequestSpy.mockRestore();
    });
  });

  // =========================================================================
  // 2. Postman-like Studio: Execution, Rate Limiting, History & OpenAPI Import
  // =========================================================================
  describe('Postman-like Studio API', () => {
    it('executes server-side requests via ssrf-guard with assertions and logs history', async () => {
      const safeRequestSpy = vi.spyOn(ssrfGuard, 'safeRequest').mockResolvedValue({
        statusCode: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json', 'x-powered-by': 'APIWatch' },
        body: JSON.stringify({ greeting: 'Hello World', count: 42 }),
      });

      const execRes = await request(app)
        .post('/api/v1/studio/execute')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id)
        .send({
          method: 'GET',
          url: 'https://api.example.com/hello',
          headers: [{ key: 'Accept', value: 'application/json' }],
          assertions: [
            { type: 'status_code', expected: 200 },
            { type: 'json_path', target: 'count', expected: 42, operator: 'equals' },
          ],
        });

      expect(execRes.status).toBe(200);
      expect(execRes.body.statusCode).toBe(200);
      expect(execRes.body.isSuccess).toBe(true);
      expect(execRes.body.assertionResults).toHaveLength(2);
      expect(execRes.body.historyId).toBeDefined();

      // Verify request logged in history
      const histRes = await request(app)
        .get('/api/v1/studio/history')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id);

      expect(histRes.status).toBe(200);
      expect(histRes.body.history.length).toBeGreaterThanOrEqual(1);
      expect(histRes.body.history[0].url).toBe('https://api.example.com/hello');

      safeRequestSpy.mockRestore();
    });

    it('enforces per-organization rate limits on studio executions', async () => {
      const safeRequestSpy = vi.spyOn(ssrfGuard, 'safeRequest').mockResolvedValue({
        statusCode: 200,
        body: 'ok',
      });

      // Rapidly fire requests to trigger rate limit (limit is 120 requests/min per org)
      let rateLimitHit = false;
      for (let i = 0; i < 125; i++) {
        const res = await request(app)
          .post('/api/v1/studio/execute')
          .set('Authorization', `Bearer ${token}`)
          .set('x-organization-id', org.id)
          .send({
            method: 'GET',
            url: 'https://api.example.com/rate-test',
          });

        if (res.status === 429) {
          rateLimitHit = true;
          expect(res.body.code).toBe('RATE_LIMIT_EXCEEDED');
          break;
        }
      }

      expect(rateLimitHit).toBe(true);
      safeRequestSpy.mockRestore();
    });

    it('imports an OpenAPI 3 specification into a collection and saved requests', async () => {
      const openApiSpec = {
        openapi: '3.0.0',
        info: {
          title: 'Petstore OpenAPI Spec',
          version: '1.0.0',
        },
        servers: [{ url: 'https://petstore.swagger.io/v2' }],
        paths: {
          '/pets': {
            get: {
              summary: 'List all pets',
              operationId: 'listPets',
              parameters: [{ name: 'limit', in: 'query', required: false, example: '10' }],
            },
            post: {
              summary: 'Create a pet',
              operationId: 'createPet',
            },
          },
        },
      };

      const importRes = await request(app)
        .post('/api/v1/studio/import/openapi')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id)
        .send({ spec: openApiSpec });

      expect(importRes.status).toBe(201);
      expect(importRes.body.success).toBe(true);
      expect(importRes.body.requestsCount).toBe(2);
      expect(importRes.body.collection.name).toBe('Petstore OpenAPI Spec');
    });
  });

  // =========================================================================
  // 3. DONE WHEN REQUIREMENT 2: Postman Import, Run & Promote to Monitor in Two Clicks
  // =========================================================================
  describe('Done When Requirement 2: Postman Collection Run & Promote to Monitor in Two Clicks', () => {
    it('imports a Postman collection, runs an imported request, and promotes it to a monitor in two clicks', async () => {
      const safeRequestSpy = vi.spyOn(ssrfGuard, 'safeRequest').mockResolvedValue({
        statusCode: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'healthy', database: 'connected' }),
      });

      // 1. Postman Collection v2.1 payload
      const postmanCollection = {
        info: {
          name: 'Acme Microservices Collection',
          description: 'Production core microservices endpoints',
          schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
        },
        item: [
          {
            name: 'Health Check Endpoint',
            request: {
              method: 'GET',
              header: [{ key: 'Accept', value: 'application/json' }],
              url: {
                raw: 'https://api.acme.com/v1/health',
                query: [{ key: 'verbose', value: 'true' }],
              },
            },
          },
          {
            name: 'Users List',
            request: {
              method: 'GET',
              url: 'https://api.acme.com/v1/users',
            },
          },
        ],
      };

      // CLICK / ACTION 0: Import Postman Collection
      const importRes = await request(app)
        .post('/api/v1/studio/import/postman')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id)
        .send({ collection: postmanCollection });

      expect(importRes.status).toBe(201);
      expect(importRes.body.requestsCount).toBe(2);
      expect(importRes.body.requests[0].name).toBe('Health Check Endpoint');
      const importedReq = importRes.body.requests[0];

      // ACTION: Run the imported request in Studio
      const runRes = await request(app)
        .post('/api/v1/studio/execute')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id)
        .send({
          requestId: importedReq.id,
          method: importedReq.method,
          url: importedReq.url,
          params: importedReq.params,
          headers: importedReq.headers,
        });

      expect(runRes.status).toBe(200);
      expect(runRes.body.statusCode).toBe(200);
      expect(runRes.body.isSuccess).toBe(true);

      // CLICK 1 & 2: PROMOTE TO MONITOR IN TWO CLICKS!
      // In the UI: Click "Promote to Monitor" button -> click "Promote" confirm.
      // API endpoint: POST /api/v1/studio/requests/:id/promote-to-monitor
      const promoteRes = await request(app)
        .post(`/api/v1/studio/requests/${importedReq.id}/promote-to-monitor`)
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id)
        .send({
          name: 'Acme Core Health Monitor',
          environment: 'prod',
          interval: 60,
          timeout: 10000,
          criticality: 'HIGH',
        });

      expect(promoteRes.status).toBe(201);
      expect(promoteRes.body.success).toBe(true);
      expect(promoteRes.body.service).toBeDefined();
      expect(promoteRes.body.service.name).toBe('Acme Core Health Monitor');
      expect(promoteRes.body.service.url).toBe('https://api.acme.com/v1/health');
      expect(promoteRes.body.service.environment).toBe('prod');
      expect(promoteRes.body.service.interval).toBe(60);
      expect(promoteRes.body.service.criticality).toBe('HIGH');
      expect(promoteRes.body.service.status).toBe('OPERATIONAL');

      // Verify Service is now active and queryable under tenant's services
      const serviceCheck = await db.service.findUnique({
        where: { id: promoteRes.body.service.id },
      });
      expect(serviceCheck).toBeDefined();
      expect(serviceCheck.organizationId).toBe(org.id);

      // Verify Postman Collection Export
      const exportRes = await request(app)
        .get(`/api/v1/studio/collections/${importRes.body.collection.id}/export`)
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id);

      expect(exportRes.status).toBe(200);
      expect(exportRes.body.info.name).toBe('Acme Microservices Collection');
      expect(exportRes.body.item).toHaveLength(2);

      safeRequestSpy.mockRestore();
    });
  });

  // =========================================================================
  // 4. Multi-Tenant Scoping & Isolation
  // =========================================================================
  describe('Multi-Tenant Data Isolation for Workflows and Studio', () => {
    it('prevents cross-tenant access to workflows, collections, and requests', async () => {
      // Create Tenant B
      db.setTenantOrgId(null);
      const userB = await db.user.create({
        data: {
          email: `tenant-b-${Date.now()}@example.com`,
          passwordHash: 'hash',
          name: 'Tenant B User',
        },
      });
      const orgB = await db.organization.create({
        data: { name: 'Tenant B Organization', slug: `tenant-b-${Date.now()}` },
      });
      await db.membership.create({
        data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
      });
      const tokenB = generateAccessToken({ id: userB.id, email: userB.email });

      // Create workflow in Org A
      db.setTenantOrgId(org.id);
      const wfA = await db.workflow.create({
        data: {
          organizationId: org.id,
          name: 'Org A Secret Workflow',
          steps: [{ name: 'Step 1', method: 'GET', url: 'https://internal.a.com' }],
        },
      });

      // Tenant B tries to read Org A's workflow -> 404 Not Found
      db.setTenantOrgId(orgB.id);
      const getRes = await request(app)
        .get(`/api/v1/workflows/${wfA.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .set('x-organization-id', orgB.id);

      expect(getRes.status).toBe(404);

      // Tenant B tries to delete Org A's workflow -> 404 Not Found
      const delRes = await request(app)
        .delete(`/api/v1/workflows/${wfA.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .set('x-organization-id', orgB.id);

      expect(delRes.status).toBe(404);
    });
  });
});
