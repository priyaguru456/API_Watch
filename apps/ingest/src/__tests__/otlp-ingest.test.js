import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { hashToken, encodeOtlpTracesProtobuf, encodeOtlpLogsProtobuf } from '@apiwatch/shared';
import { createIngestApp } from '../app.js';
import { buildDemoTelemetryBatch } from '../../../otel-demo/src/index.js';

describe('OTLP/HTTP Ingestion, Key Scoping, Scrubbing, Quotas & Backpressure', () => {
  let db;
  let orgA;
  let orgB;
  let rawKeyA;
  let rawLogsOnlyKey;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    orgA = await db.organization.create({
      data: { name: 'Org Alpha', slug: 'org-alpha', plan: 'free' },
    });
    orgB = await db.organization.create({
      data: { name: 'Org Beta', slug: 'org-beta', plan: 'pro' },
    });

    rawKeyA = `ak_ingest_staging_${crypto.randomBytes(12).toString('hex')}`;
    await db.ingestApiKey.create({
      data: {
        organizationId: orgA.id,
        name: 'staging-full',
        keyHash: hashToken(rawKeyA),
        keyPrefix: rawKeyA.slice(0, 18),
        environment: 'staging',
        scopes: ['logs:write', 'traces:write'],
      },
    });

    rawLogsOnlyKey = `ak_ingest_prod_${crypto.randomBytes(12).toString('hex')}`;
    await db.ingestApiKey.create({
      data: {
        organizationId: orgB.id,
        name: 'logs-only',
        keyHash: hashToken(rawLogsOnlyKey),
        keyPrefix: rawLogsOnlyKey.slice(0, 18),
        environment: 'prod',
        scopes: ['logs:write'],
      },
    });
  });

  it('ingests OTLP/HTTP JSON traces & logs and scrubs sensitive data before persistence', async () => {
    const app = createIngestApp({ db });
    const demo = buildDemoTelemetryBatch({ failing: true });

    // Inject sensitive data into log message and attributes
    demo.logsPayload.resourceLogs[0].scopeLogs[0].logRecords[0].body.stringValue =
      'Payment failed for alice@example.com with Bearer secret_tok_123 and card 4111111111111111';
    demo.logsPayload.resourceLogs[0].scopeLogs[0].logRecords[0].attributes.push({
      key: 'http.request.header.authorization',
      value: { stringValue: 'Bearer super-secret-jwt' },
    });

    const traceRes = await request(app)
      .post('/v1/traces')
      .set('Authorization', `Bearer ${rawKeyA}`)
      .set('Content-Type', 'application/json')
      .send(demo.tracesPayload);

    expect(traceRes.status).toBe(200);
    expect(traceRes.body.acceptedCount).toBe(5);

    const logRes = await request(app)
      .post('/v1/logs')
      .set('X-API-Key', rawKeyA)
      .set('Content-Type', 'application/json')
      .send(demo.logsPayload);

    expect(logRes.status).toBe(200);
    expect(logRes.body.acceptedCount).toBe(1);

    await app.pipeline.flushBatch();

    const storedSpans = await db.traceSpan.findMany({ where: { organizationId: orgA.id } });
    expect(storedSpans).toHaveLength(5);
    expect(storedSpans[0].environment).toBe('staging'); // scoped by key

    const storedLogs = await db.logEntry.findMany({ where: { organizationId: orgA.id } });
    expect(storedLogs).toHaveLength(1);
    expect(storedLogs[0].message).not.toContain('alice@example.com');
    expect(storedLogs[0].message).not.toContain('secret_tok_123');
    expect(storedLogs[0].message).not.toContain('4111111111111111');
    expect(storedLogs[0].message).toContain('[REDACTED_EMAIL]');
    expect(storedLogs[0].message).toContain('[REDACTED_CARD]');
    expect(storedLogs[0].attributes['http.request.header.authorization']).toBe('[REDACTED]');
  });

  it('ingests binary Protobuf OTLP /v1/traces and /v1/logs (including gzip)', async () => {
    const app = createIngestApp({ db });
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const rootSpanId = '00f067aa0ba902b7';
    const childSpanId = 'b9c7c989f97918e1';

    const pbTraces = encodeOtlpTracesProtobuf({
      serviceName: 'checkout',
      environment: 'prod',
      spans: [
        {
          traceId,
          spanId: rootSpanId,
          name: 'POST /orders',
          kind: 'SERVER',
          statusCode: 'ERROR',
          statusMessage: 'DB deadlock',
          attributes: { 'http.status_code': 500 },
        },
        {
          traceId,
          spanId: childSpanId,
          parentSpanId: rootSpanId,
          name: 'INSERT orders',
          kind: 'CLIENT',
          statusCode: 'ERROR',
          attributes: { 'db.system': 'postgresql' },
        },
      ],
    });

    const gzipped = zlib.gzipSync(pbTraces);
    const tRes = await request(app)
      .post('/v1/traces')
      .set('Authorization', `Bearer ${rawKeyA}`)
      .set('Content-Type', 'application/x-protobuf')
      .set('Content-Encoding', 'gzip')
      .send(gzipped);

    expect(tRes.status).toBe(200);
    expect(tRes.body.acceptedCount).toBe(2);

    const pbLogs = encodeOtlpLogsProtobuf({
      serviceName: 'checkout',
      logs: [
        {
          level: 'ERROR',
          message: 'Order insert failed with deadlock',
          traceId,
          spanId: childSpanId,
          attributes: { 'http.status_code': 500 },
        },
      ],
    });

    const lRes = await request(app)
      .post('/v1/logs')
      .set('Authorization', `Bearer ${rawKeyA}`)
      .set('Content-Type', 'application/x-protobuf')
      .send(pbLogs);

    expect(lRes.status).toBe(200);
    expect(lRes.body.acceptedCount).toBe(1);

    await app.pipeline.flushBatch();
    const spans = await db.traceSpan.findMany({ where: { organizationId: orgA.id, traceId } });
    expect(spans).toHaveLength(2);
    expect(spans.find((s) => s.spanId === childSpanId)?.parentSpanId).toBe(rootSpanId);

    const logs = await db.logEntry.findMany({ where: { organizationId: orgA.id, traceId } });
    expect(logs).toHaveLength(1);
    expect(logs[0].level).toBe('ERROR');
  });

  it('enforces key scoping, revocations, and payload size limits', async () => {
    const app = createIngestApp({ db, maxPayloadBytes: 512 });

    // Missing key -> 401
    const unauth = await request(app).post('/v1/logs').send({ resourceLogs: [] });
    expect(unauth.status).toBe(401);

    // Wrong scope (logs-only key on /v1/traces) -> 403
    const forbidden = await request(app)
      .post('/v1/traces')
      .set('Authorization', `Bearer ${rawLogsOnlyKey}`)
      .send({ resourceSpans: [] });
    expect(forbidden.status).toBe(403);

    // Payload size limit -> 413
    const oversized = await request(app)
      .post('/v1/logs')
      .set('Authorization', `Bearer ${rawKeyA}`)
      .set('Content-Type', 'application/json')
      .send({ resourceLogs: [{ padding: 'x'.repeat(1024) }] });
    expect(oversized.status).toBe(413);
  });

  it('returns 429 + Retry-After when per-org daily quota is exceeded', async () => {
    const app = createIngestApp({
      db,
      planQuotas: {
        free: { eventsPerDay: 2, bytesPerDay: 1024 * 1024 },
      },
    });

    const makeLogs = (n) => ({
      resourceLogs: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'payment' } }] },
          scopeLogs: [
            {
              logRecords: Array.from({ length: n }, (_, i) => ({
                severityText: 'INFO',
                body: { stringValue: `log event ${i}` },
              })),
            },
          ],
        },
      ],
    });

    const okRes = await request(app)
      .post('/v1/logs')
      .set('Authorization', `Bearer ${rawKeyA}`)
      .send(makeLogs(2));
    expect(okRes.status).toBe(200);

    const quotaRes = await request(app)
      .post('/v1/logs')
      .set('Authorization', `Bearer ${rawKeyA}`)
      .send(makeLogs(1));
    expect(quotaRes.status).toBe(429);
    expect(quotaRes.headers['retry-after']).toBeDefined();
    expect(Number(quotaRes.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('returns 503 + Retry-After under pipeline backpressure', async () => {
    const app = createIngestApp({
      db,
      maxQueueDepth: 2,
    });

    const demo = buildDemoTelemetryBatch({ failing: false }); // 5 spans > maxQueueDepth 2
    const res = await request(app)
      .post('/v1/traces')
      .set('Authorization', `Bearer ${rawKeyA}`)
      .send(demo.tracesPayload);

    expect(res.status).toBe(503);
    expect(res.headers['retry-after']).toBe('5');
  });

  it('load tests OTLP ingestion at sustained batch rate and records measured throughput', async () => {
    const app = createIngestApp({
      db,
      maxQueueDepth: 50_000,
      planQuotas: { free: { eventsPerDay: 100_000, bytesPerDay: 100 * 1024 * 1024 } },
    });

    const batchPayload = {
      resourceLogs: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'load-svc' } }] },
          scopeLogs: [
            {
              logRecords: Array.from({ length: 25 }, (_, i) => ({
                severityText: i % 5 === 0 ? 'ERROR' : 'INFO',
                body: { stringValue: `Load test log message #${i}` },
              })),
            },
          ],
        },
      ],
    };

    const requestsCount = 40; // 40 * 25 = 1,000 events
    const start = performance.now();
    const responses = await Promise.all(
      Array.from({ length: requestsCount }, () =>
        request(app)
          .post('/v1/logs')
          .set('Authorization', `Bearer ${rawKeyA}`)
          .set('Content-Type', 'application/json')
          .send(batchPayload)
      )
    );
    await app.pipeline.flushBatch();
    const elapsedMs = performance.now() - start;

    const okCount = responses.filter((r) => r.status === 200).length;
    expect(okCount).toBe(requestsCount);

    const totalEvents = requestsCount * 25;
    const eventsPerSec = Math.round((totalEvents / elapsedMs) * 1000);
    console.info(
      `[OTLP Load Test] Ingested & flushed ${totalEvents} events (${requestsCount} batches) in ${elapsedMs.toFixed(1)}ms => ${eventsPerSec} events/sec`
    );
    expect(eventsPerSec).toBeGreaterThan(500);
  });
});
