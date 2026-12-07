import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import { APIWatchClient } from '../../../../packages/client/src/index.js';

async function seedOrgAndKey(db, scopes) {
  const org = await db.organization.create({
    data: { name: 'Platform Org', slug: `plat-${crypto.randomBytes(4).toString('hex')}` },
  });
  const rawKey = `ak_live_${crypto.randomBytes(16).toString('hex')}`;
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  await db.apiKey.create({
    data: {
      organizationId: org.id,
      name: 'Test Key',
      keyHash,
      keyPrefix: rawKey.slice(0, 12),
      scopes,
    },
  });
  return { org, rawKey };
}

describe('Public REST API (/v1)', () => {
  let db;
  let app;

  beforeEach(() => {
    db = createMockPrisma();
    app = createApp({ db, rateLimit: 50 });
  });

  it('publishes OpenAPI 3.1.0 spec and interactive docs page', async () => {
    const specRes = await request(app).get('/v1/openapi.json').expect(200);
    expect(specRes.body.openapi).toBe('3.1.0');
    expect(specRes.body.paths['/services']).toBeDefined();
    expect(specRes.body.components.securitySchemes.ApiKeyAuth).toBeDefined();

    const docsRes = await request(app).get('/v1/docs').expect(200);
    expect(docsRes.headers['content-type']).toContain('text/html');
    expect(docsRes.text).toContain('OpenAPI 3.1.0');
  });

  it('enforces API-key scopes per endpoint and returns RFC 7807 Problem Details on 403', async () => {
    const { rawKey: readOnlyKey } = await seedOrgAndKey(db, ['services:read']);
    const { rawKey: writeOnlyKey } = await seedOrgAndKey(db, ['services:write']);

    // services:read can GET /v1/services
    await request(app).get('/v1/services').set('X-API-Key', readOnlyKey).expect(200);

    // services:read CANNOT POST /v1/services (requires services:write)
    const forbiddenCreate = await request(app)
      .post('/v1/services')
      .set('X-API-Key', readOnlyKey)
      .send({ name: 'Test', url: 'https://example.com/health' })
      .expect(403);

    expect(forbiddenCreate.headers['content-type']).toContain('application/problem+json');
    expect(forbiddenCreate.body.status).toBe(403);
    expect(forbiddenCreate.body.title).toBe('Forbidden');
    expect(forbiddenCreate.body.detail).toContain('services:write');

    // services:read CANNOT POST /v1/deployments (requires deployments:write)
    await request(app)
      .post('/v1/deployments')
      .set('X-API-Key', readOnlyKey)
      .send({ version: '1.0.0' })
      .expect(403);

    // services:write can POST /v1/services, but CANNOT GET /v1/services
    await request(app)
      .post('/v1/services')
      .set('X-API-Key', writeOnlyKey)
      .send({ name: 'Svc 1', url: 'https://example.com/health' })
      .expect(201);

    await request(app).get('/v1/services').set('X-API-Key', writeOnlyKey).expect(403);
  });

  it('supports Idempotency-Key replay and rejects mismatched payload reuse', async () => {
    const { rawKey } = await seedOrgAndKey(db, ['services:read', 'services:write']);
    const payload = {
      name: 'Idempotent Service',
      url: 'https://example.com/v1/health',
      environment: 'prod',
    };

    const first = await request(app)
      .post('/v1/services')
      .set('X-API-Key', rawKey)
      .set('Idempotency-Key', 'idem-key-123')
      .send(payload)
      .expect(201);

    const second = await request(app)
      .post('/v1/services')
      .set('X-API-Key', rawKey)
      .set('Idempotency-Key', 'idem-key-123')
      .send(payload)
      .expect(201);

    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body.data.id).toBe(first.body.data.id);

    // Verify only 1 service was created
    const list = await request(app).get('/v1/services').set('X-API-Key', rawKey).expect(200);
    expect(list.body.data).toHaveLength(1);

    // Reusing same key with different payload returns 422 Problem Details
    const mismatch = await request(app)
      .post('/v1/services')
      .set('X-API-Key', rawKey)
      .set('Idempotency-Key', 'idem-key-123')
      .send({ name: 'Different Name', url: 'https://example.com/v1/health' })
      .expect(422);

    expect(mismatch.headers['content-type']).toContain('application/problem+json');
  });

  it('supports cursor pagination, ETags (304 & 412), and rate-limit headers', async () => {
    const { rawKey } = await seedOrgAndKey(db, ['services:read', 'services:write']);

    for (let i = 1; i <= 3; i++) {
      await request(app)
        .post('/v1/services')
        .set('X-API-Key', rawKey)
        .send({ name: `Svc ${i}`, url: `https://example.com/s${i}` })
        .expect(201);
    }

    const page1 = await request(app)
      .get('/v1/services?limit=2')
      .set('X-API-Key', rawKey)
      .expect(200);

    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.pagination.hasMore).toBe(true);
    expect(page1.body.pagination.nextCursor).toBeTruthy();
    expect(page1.headers['x-ratelimit-limit']).toBeDefined();
    expect(page1.headers['x-ratelimit-remaining']).toBeDefined();
    expect(page1.headers['x-ratelimit-reset']).toBeDefined();
    expect(page1.headers['etag']).toBeDefined();

    // ETag 304 Not Modified
    await request(app)
      .get('/v1/services?limit=2')
      .set('X-API-Key', rawKey)
      .set('If-None-Match', page1.headers['etag'])
      .expect(304);

    // Page 2
    const page2 = await request(app)
      .get(`/v1/services?limit=2&cursor=${page1.body.pagination.nextCursor}`)
      .set('X-API-Key', rawKey)
      .expect(200);

    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.pagination.hasMore).toBe(false);

    // If-Match 412 Precondition Failed
    const svcId = page1.body.data[0].id;
    await request(app)
      .patch(`/v1/services/${svcId}`)
      .set('X-API-Key', rawKey)
      .set('If-Match', '"stale-etag"')
      .send({ name: 'Updated' })
      .expect(412);
  });

  it('allows an external script using the generated @apiwatch/client to manage services', async () => {
    const { rawKey } = await seedOrgAndKey(db, ['services:read', 'services:write']);
    const server = app.listen(0);
    const { port } = server.address();

    try {
      const client = new APIWatchClient({
        baseUrl: `http://127.0.0.1:${port}/v1`,
        apiKey: rawKey,
      });

      const created = await client.createService(
        { name: 'External Script Svc', url: 'https://example.com/api' },
        { idempotencyKey: 'ext-1' }
      );
      expect(created.data.name).toBe('External Script Svc');

      const listed = await client.listServices({ limit: 10 });
      expect(listed.data.some((s) => s.id === created.data.id)).toBe(true);

      const updated = await client.updateService(created.data.id, { intervalSeconds: 30 });
      expect(updated.data.intervalSeconds).toBe(30);

      const deleted = await client.deleteService(created.data.id);
      expect(deleted.deleted).toBe(true);
    } finally {
      server.close();
    }
  });
});
