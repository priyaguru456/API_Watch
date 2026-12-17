import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { runParityCheck } from '../../../../scripts/check-api-parity.mjs';

describe('API Parity & OpenAPI 3.1 Documentation', () => {
  it('ensures every frontend API call has a matching Express route and OpenAPI 3.1 operation', async () => {
    const result = await runParityCheck({ checkOpenApi: true });
    expect(result.error).toBeUndefined();
    expect(result.missingInExpress).toEqual([]);
    expect(result.missingInOpenApi).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.frontendCalls.length).toBeGreaterThan(100);
  });

  it('serves full OpenAPI 3.1.0 spec at /openapi.json and interactive docs at /docs', async () => {
    const app = createApp();

    const specRes = await request(app).get('/openapi.json').expect(200);
    expect(specRes.body.openapi).toBe('3.1.0');
    expect(specRes.body.paths['/api/v1/services']).toBeDefined();
    expect(specRes.body.paths['/api/v1/auth/login']).toBeDefined();
    expect(specRes.body.paths['/health']).toBeDefined();
    expect(specRes.body.paths['/v1/services']).toBeDefined();

    const docsRes = await request(app).get('/docs').expect(200);
    expect(docsRes.headers['content-type']).toContain('text/html');
    expect(docsRes.text).toContain('OpenAPI 3.1.0');
    expect(docsRes.text).toContain('/openapi.json');
  });
});
