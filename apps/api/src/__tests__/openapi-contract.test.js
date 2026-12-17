import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import request from 'supertest';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const openApiPath = path.resolve(__dirname, '../../../../packages/client/openapi.json');

function createOpenApiValidator(spec) {
  const ajv = new Ajv2020({
    allErrors: true,
    strict: false,
  });
  addFormats(ajv);

  // Register OpenAPI 3.1 document so $ref '#/components/schemas/...' resolves directly
  ajv.addSchema(spec, 'openapi.json');

  return {
    validate(openApiPathKey, method, statusCode, payload) {
      const pathObj = spec.paths?.[openApiPathKey];
      expect(pathObj, `OpenAPI path ${openApiPathKey} missing`).toBeDefined();
      const op = pathObj?.[method.toLowerCase()];
      expect(op, `OpenAPI method ${method.toUpperCase()} ${openApiPathKey} missing`).toBeDefined();

      const respDef = op.responses?.[String(statusCode)] || op.responses?.default;
      expect(
        respDef,
        `OpenAPI response ${statusCode} for ${method.toUpperCase()} ${openApiPathKey} missing`
      ).toBeDefined();

      const schema = respDef.content?.['application/json']?.schema;
      expect(
        schema,
        `JSON schema missing for ${statusCode} on ${method.toUpperCase()} ${openApiPathKey}`
      ).toBeDefined();

      const validateFn = ajv.compile({
        $ref: `openapi.json#/paths/${openApiPathKey.replace(/~/g, '~0').replace(/\//g, '~1')}/${method.toLowerCase()}/responses/${statusCode}/content/application~1json/schema`,
      });
      const valid = validateFn(payload);
      if (!valid) {
        const msg = ajv.errorsText(validateFn.errors, { separator: '\n' });
        throw new Error(
          `Contract mismatch for ${method.toUpperCase()} ${openApiPathKey} (${statusCode}):\n${msg}\nPayload: ${JSON.stringify(payload)}`
        );
      }
    },
  };
}

describe('OpenAPI 3.1 Contract Tests (UI Endpoints)', () => {
  let spec;
  let validator;
  let db;
  let app;
  let token;
  let orgId;
  let serviceId;
  let incidentId;

  beforeAll(async () => {
    const raw = await fs.readFile(openApiPath, 'utf8');
    spec = JSON.parse(raw);
    validator = createOpenApiValidator(spec);
    db = createMockPrisma();
    app = createApp({ db });
  });

  it('validates /health response against OpenAPI schema (including ISO date-time)', async () => {
    const res = await request(app).get('/health').expect(200);
    validator.validate('/health', 'get', 200, res.body);
  });

  it('validates Auth register, login, me, and error format against OpenAPI schemas', async () => {
    const email = `contract-${crypto.randomBytes(4).toString('hex')}@example.com`;
    const password = 'Str0ng!Password#2026';

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password, name: 'Contract Tester', organizationName: 'Contract Org' })
      .expect(201);
    validator.validate('/api/v1/auth/register', 'post', 201, regRes.body);

    token = regRes.body.accessToken;
    orgId = regRes.body.organization.id;

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    validator.validate('/api/v1/auth/login', 'post', 200, loginRes.body);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    validator.validate('/api/v1/auth/me', 'get', 200, meRes.body);

    // 401 Error Format
    const unauthRes = await request(app).get('/api/v1/auth/me').expect(401);
    validator.validate('/api/v1/auth/me', 'get', 401, unauthRes.body);

    // 400 Validation Error Format
    const badLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '' })
      .expect(400);
    validator.validate('/api/v1/auth/login', 'post', 400, badLoginRes.body);
  });

  it('validates Organizations endpoints and 403 error format', async () => {
    const membersRes = await request(app)
      .get('/api/v1/orgs/members')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/orgs/members', 'get', 200, membersRes.body);

    const createOrgRes = await request(app)
      .post('/api/v1/orgs')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Second Org' })
      .expect(201);
    validator.validate('/api/v1/orgs', 'post', 201, createOrgRes.body);

    // Cross-org access -> 403 StandardError
    const forbiddenRes = await request(app)
      .get('/api/v1/orgs/members')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', '00000000-0000-4000-8000-000000000000')
      .expect(403);
    validator.validate('/api/v1/orgs/members', 'get', 403, forbiddenRes.body);
  });

  it('validates Services CRUD, pagination shape, enum spellings, and 404 error format', async () => {
    const createRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({
        name: 'Contract Service',
        url: 'https://example.com/health',
        method: 'GET',
        environment: 'prod',
        intervalSeconds: 60,
        timeoutSeconds: 10,
      })
      .expect(201);
    validator.validate('/api/v1/services', 'post', 201, createRes.body);
    expect(createRes.body.service.status).toBe('ACTIVE');
    serviceId = createRes.body.service.id;

    const listRes = await request(app)
      .get('/api/v1/services?page=1&limit=10')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/services', 'get', 200, listRes.body);

    const getRes = await request(app)
      .get(`/api/v1/services/${serviceId}`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/services/{id}', 'get', 200, getRes.body);

    const patchRes = await request(app)
      .patch(`/api/v1/services/${serviceId}`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({ name: 'Contract Service Updated' })
      .expect(200);
    validator.validate('/api/v1/services/{id}', 'patch', 200, patchRes.body);

    const checksRes = await request(app)
      .get(`/api/v1/services/${serviceId}/checks`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/services/{id}/checks', 'get', 200, checksRes.body);

    // 404 Not Found error format
    const notFoundRes = await request(app)
      .get('/api/v1/services/00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(404);
    validator.validate('/api/v1/services/{id}', 'get', 404, notFoundRes.body);
  });

  it('validates Incidents CRUD, status enums, metrics, and pagination shape', async () => {
    const createRes = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({
        serviceId,
        title: 'High latency detected',
        severity: 'HIGH',
        description: 'p99 > 2000ms',
      })
      .expect(201);
    validator.validate('/api/v1/incidents', 'post', 201, createRes.body);
    incidentId = createRes.body.incident.id;

    const listRes = await request(app)
      .get('/api/v1/incidents?page=1&limit=10')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/incidents', 'get', 200, listRes.body);

    const getRes = await request(app)
      .get(`/api/v1/incidents/${incidentId}`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/incidents/{id}', 'get', 200, getRes.body);

    const ackRes = await request(app)
      .patch(`/api/v1/incidents/${incidentId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({ status: 'ACKNOWLEDGED' })
      .expect(200);
    validator.validate('/api/v1/incidents/{id}/status', 'patch', 200, ackRes.body);
    expect(ackRes.body.incident.status).toBe('ACKNOWLEDGED');

    const metricsRes = await request(app)
      .get('/api/v1/incidents/metrics')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/incidents/metrics', 'get', 200, metricsRes.body);
  });

  it('validates Analytics, Alerting, SLOs, Dashboards, and Status Pages endpoints', async () => {
    const availRes = await request(app)
      .get('/api/v1/analytics/availability?range=24h')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/analytics/availability', 'get', 200, availRes.body);

    const statusPagesRes = await request(app)
      .get('/api/v1/status-pages')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/status-pages', 'get', 200, statusPagesRes.body);

    const slosRes = await request(app)
      .get('/api/v1/slos')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/slos', 'get', 200, slosRes.body);

    const dashboardsRes = await request(app)
      .get('/api/v1/dashboards')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/dashboards', 'get', 200, dashboardsRes.body);

    const alertChannelsRes = await request(app)
      .get('/api/v1/alerts/channels')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    validator.validate('/api/v1/alerts/channels', 'get', 200, alertChannelsRes.body);
  });
});
