import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { validateUrl } from '@apiwatch/ssrf-guard';
import { createApp as createApiApp } from '../app.js';
import { createApp as createIngestApp } from '../../../ingest/src/server.js';
import { createApp as createStatusApp } from '../../../status/src/index.js';
import { createApp as createWorkerApp } from '../../../worker/src/index.js';

describe('Process /metrics Endpoints', () => {
  it('exposes prom-client metrics on API, Ingest, Status, and Worker processes', async () => {
    const db = createMockPrisma();
    const mockRedis = { status: 'ready', ping: async () => 'PONG' };

    const apiApp = createApiApp({ db, redis: mockRedis });
    const ingestApp = createIngestApp({ db, redis: mockRedis });
    const statusApp = createStatusApp({ db, redis: mockRedis });
    const workerServer = createWorkerApp({ db, connection: mockRedis });

    await request(apiApp).get('/health').expect(200);
    await expect(validateUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();

    const apiRes = await request(apiApp).get('/metrics').expect(200);
    expect(apiRes.text).toContain('apiwatch_http_request_duration_seconds');
    expect(apiRes.text).toContain('apiwatch_ssrf_blocks_total');
    expect(apiRes.text).toContain('service="apiwatch-api"');

    const ingestRes = await request(ingestApp).get('/metrics').expect(200);
    expect(ingestRes.text).toContain('apiwatch_ingest_queue_depth');
    expect(ingestRes.text).toContain('service="apiwatch-ingest"');

    const statusRes = await request(statusApp).get('/metrics').expect(200);
    expect(statusRes.text).toContain('apiwatch_db_up');
    expect(statusRes.text).toContain('service="apiwatch-status"');

    const workerRes = await request(workerServer).get('/metrics').expect(200);
    expect(workerRes.text).toContain('apiwatch_redis_up');
    expect(workerRes.text).toContain('service="apiwatch-worker"');
  });

  it('rejects unauthenticated /metrics scrapes when METRICS_TOKEN is configured', async () => {
    const prevToken = process.env.METRICS_TOKEN;
    process.env.METRICS_TOKEN = 'super-secret-scrape-token';
    try {
      const db = createMockPrisma();
      const apiApp = createApiApp({ db, redis: { status: 'ready', ping: async () => 'PONG' } });

      await request(apiApp).get('/metrics').expect(401);
      await request(apiApp)
        .get('/metrics')
        .set('Authorization', 'Bearer super-secret-scrape-token')
        .expect(200);
    } finally {
      if (prevToken === undefined) delete process.env.METRICS_TOKEN;
      else process.env.METRICS_TOKEN = prevToken;
    }
  });
});
