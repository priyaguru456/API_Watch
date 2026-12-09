import crypto from 'node:crypto';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import {
  parseAndCompileQuery,
  QuerySyntaxError,
  clusterLogPatterns,
  buildTraceWaterfall,
  deriveDependencyEdgesFromSpans,
} from '@apiwatch/shared';
import { createApp } from '../app.js';
import { generateAccessToken } from '../utils/tokens.js';
import { buildDemoTelemetryBatch } from '../../../otel-demo/src/index.js';

describe('Telemetry Explorer, AST Query Fuzzing, Tenant Isolation & Incident Correlation', () => {
  let db;
  let orgA;
  let orgB;
  let tokenA;
  let tokenB;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    orgA = await db.organization.create({ data: { name: 'Tenant A', slug: 'tenant-a' } });
    orgB = await db.organization.create({ data: { name: 'Tenant B', slug: 'tenant-b' } });

    const userA = await db.user.create({
      data: { email: 'a@example.com', name: 'User A', passwordHash: 'hash' },
    });
    const userB = await db.user.create({
      data: { email: 'b@example.com', name: 'User B', passwordHash: 'hash' },
    });

    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    await db.membership.create({
      data: { organizationId: orgB.id, userId: userB.id, role: 'OWNER' },
    });

    tokenA = generateAccessToken({ id: userA.id, email: userA.email });
    tokenB = generateAccessToken({ id: userB.id, email: userB.email });
  });

  describe('AST Query Parser Fuzz Tests (SQL Injection Proof)', () => {
    const sqliPayloads = [
      "service='payment'; DROP TABLE logs; --",
      "service=payment' OR '1'='1",
      "text:'timeout' UNION SELECT * FROM users --",
      'attr.http.status_code=500; DELETE FROM spans WHERE 1=1;--',
      "service=payment AND text:'a\\'; SELECT pg_sleep(10);--'",
      'attr.bad$key=123',
      "attr.http.status_code';DROP TABLE logs;--=500",
      'unknown_col=123',
      'service=payment AND (level>=ERROR',
      "text:'unterminated",
      'level>=INVALID_LVL',
      'duration>notaduration',
      '   ',
      "service=payment AND level>=ERROR AND attr.http.status_code=500 AND text:'timeout'",
    ];

    it('never concatenates user input into SQL and rejects invalid syntax/identifiers', () => {
      for (const payload of sqliPayloads) {
        try {
          const { sql, params } = parseAndCompileQuery(payload, { table: 'logs' });
          // Compiled SQL must NEVER contain raw SQLi keywords or unparameterized user strings
          expect(sql).not.toMatch(/DROP\s+TABLE/i);
          expect(sql).not.toMatch(/UNION\s+SELECT/i);
          expect(sql).not.toMatch(/pg_sleep/i);
          expect(sql).not.toContain(';');
          // Every value must be bound via $1, $2, ...
          if (payload.trim()) {
            expect(params.length).toBeGreaterThan(0);
            expect(sql).toMatch(/\$\d+/);
          }
        } catch (err) {
          expect(err).toBeInstanceOf(QuerySyntaxError);
        }
      }
    });
  });

  describe('Logs Search, Pattern Clustering, Saved Searches, Export & Tenant Isolation', () => {
    it('searches logs with query language, clusters patterns, exports CSV, and isolates tenants', async () => {
      const app = createApp({ db });
      const now = new Date();

      await db.logEntry.createMany({
        data: [
          {
            organizationId: orgA.id,
            ts: now,
            serviceName: 'payment',
            environment: 'prod',
            level: 'ERROR',
            message:
              'Gateway timeout charging order 11111111-1111-1111-1111-111111111111 after 850ms',
            attributes: { 'http.status_code': 500 },
            traceId: 'trace-a-1',
          },
          {
            organizationId: orgA.id,
            ts: now,
            serviceName: 'payment',
            environment: 'prod',
            level: 'FATAL',
            message:
              'Gateway timeout charging order 22222222-2222-2222-2222-222222222222 after 920ms',
            attributes: { 'http.status_code': 500 },
            traceId: 'trace-a-2',
          },
          {
            organizationId: orgA.id,
            ts: now,
            serviceName: 'payment',
            environment: 'prod',
            level: 'INFO',
            message: 'Health check ok',
            attributes: { 'http.status_code': 200 },
          },
          {
            organizationId: orgB.id,
            ts: now,
            serviceName: 'payment',
            environment: 'prod',
            level: 'ERROR',
            message: 'Tenant B secret timeout',
            attributes: { 'http.status_code': 500 },
            traceId: 'trace-b-1',
          },
        ],
      });

      const q = "service=payment AND level>=ERROR AND attr.http.status_code=500 AND text:'timeout'";
      const resA = await request(app)
        .get('/api/v1/telemetry/logs')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .query({ q });

      expect(resA.status).toBe(200);
      expect(resA.body.total).toBe(2);
      expect(resA.body.logs.every((l) => l.organizationId === orgA.id)).toBe(true);

      // Tenant B cannot see Tenant A's logs
      const resB = await request(app)
        .get('/api/v1/telemetry/logs')
        .set('Authorization', `Bearer ${tokenB}`)
        .set('X-Organization-Id', orgB.id)
        .query({ q });
      expect(resB.status).toBe(200);
      expect(resB.body.total).toBe(1);
      expect(resB.body.logs[0].message).toContain('Tenant B');

      // Pattern clustering groups the 2 UUID/number-varying timeout messages into 1 template
      const patRes = await request(app)
        .get('/api/v1/telemetry/logs/patterns')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .query({ q });
      expect(patRes.status).toBe(200);
      expect(patRes.body.patterns).toHaveLength(1);
      expect(patRes.body.patterns[0].count).toBe(2);
      expect(patRes.body.patterns[0].template).toContain('<UUID>');
      expect(patRes.body.patterns[0].template).toContain('<NUM>ms');

      // Export CSV
      const csvRes = await request(app)
        .get('/api/v1/telemetry/logs/export')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .query({ q, format: 'csv' });
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text).toContain('Gateway timeout charging order');

      // Saved search CRUD
      const saveRes = await request(app)
        .post('/api/v1/telemetry/saved-searches')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({ name: 'Payment 500 Timeouts', type: 'logs', query: q });
      expect(saveRes.status).toBe(201);
    });
  });

  describe('Trace Waterfall, Dependency Derivation (D2) & Incident Correlation (Done When)', () => {
    it('reaches the sample app failing trace from its incident and derives D2 dependency edges', async () => {
      const app = createApp({ db });

      // Create Services in Org A for D2 dependency sync
      const gwSvc = await db.service.create({
        data: { organizationId: orgA.id, name: 'api-gateway', slug: 'api-gateway' },
      });
      const paySvc = await db.service.create({
        data: { organizationId: orgA.id, name: 'payment', slug: 'payment' },
      });

      // Emit failing trace & log from sample app
      const demo = buildDemoTelemetryBatch({ failing: true });
      const t0 = new Date();

      await db.traceSpan.createMany({
        data: [
          {
            organizationId: orgA.id,
            traceId: demo.traceId,
            spanId: 'gw-1',
            name: 'POST /checkout',
            kind: 'SERVER',
            serviceName: 'api-gateway',
            environment: 'prod',
            startTs: t0,
            durationNs: 1_285_000_000n,
            statusCode: 'ERROR',
            statusMessage: 'Upstream payment timeout',
            attributes: { 'http.status_code': 500 },
          },
          {
            organizationId: orgA.id,
            traceId: demo.traceId,
            spanId: 'gw-client-1',
            parentSpanId: 'gw-1',
            name: 'HTTP POST payment/charge',
            kind: 'CLIENT',
            serviceName: 'api-gateway',
            environment: 'prod',
            startTs: new Date(t0.getTime() + 5),
            durationNs: 1_270_000_000n,
            statusCode: 'ERROR',
            attributes: { 'peer.service': 'payment' },
          },
          {
            organizationId: orgA.id,
            traceId: demo.traceId,
            spanId: 'pay-srv-1',
            parentSpanId: 'gw-client-1',
            name: 'PaymentService.charge',
            kind: 'SERVER',
            serviceName: 'payment',
            environment: 'prod',
            startTs: new Date(t0.getTime() + 8),
            durationNs: 1_260_000_000n,
            statusCode: 'ERROR',
            statusMessage: 'Gateway timeout charging card',
            attributes: { 'http.status_code': 500 },
          },
          {
            organizationId: orgA.id,
            traceId: demo.traceId,
            spanId: 'pay-db-1',
            parentSpanId: 'pay-srv-1',
            name: 'SELECT ledger_accounts',
            kind: 'CLIENT',
            serviceName: 'payment',
            environment: 'prod',
            startTs: new Date(t0.getTime() + 12),
            durationNs: 420_000_000n,
            statusCode: 'OK',
            attributes: { 'db.system': 'postgresql' },
          },
          {
            organizationId: orgA.id,
            traceId: demo.traceId,
            spanId: 'pay-ext-1',
            parentSpanId: 'pay-srv-1',
            name: 'POST https://psp.example.com/v1/charges',
            kind: 'CLIENT',
            serviceName: 'payment',
            environment: 'prod',
            startTs: new Date(t0.getTime() + 435),
            durationNs: 830_000_000n,
            statusCode: 'ERROR',
            statusMessage: 'PSP upstream timeout',
            attributes: { 'http.url': 'https://psp.example.com/v1/charges' },
          },
        ],
      });

      await db.logEntry.create({
        data: {
          organizationId: orgA.id,
          ts: new Date(t0.getTime() + 440),
          serviceName: 'payment',
          environment: 'prod',
          level: 'ERROR',
          message: 'Payment charge failed: upstream timeout after 830ms',
          attributes: { 'http.status_code': 500 },
          traceId: demo.traceId,
          spanId: 'pay-srv-1',
        },
      });

      // Create an Incident for payment service
      const incident = await db.incident.create({
        data: {
          organizationId: orgA.id,
          serviceId: paySvc.id,
          title: 'Payment service upstream timeout spike',
          severity: 'SEV1',
          status: 'OPEN',
          startedAt: t0,
        },
      });

      // 1. Incident correlation endpoint returns the failing trace & error log
      const corrRes = await request(app)
        .get(`/api/v1/incidents/${incident.id}/telemetry`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id);

      expect(corrRes.status).toBe(200);
      expect(corrRes.body.correlatedTraces.some((t) => t.traceId === demo.traceId)).toBe(true);
      expect(corrRes.body.correlatedLogs.length).toBeGreaterThanOrEqual(1);

      // 2. Trace waterfall endpoint returns critical path, slowest span, DB & external spans, latency breakdown
      const wfRes = await request(app)
        .get(`/api/v1/telemetry/traces/${demo.traceId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id);

      expect(wfRes.status).toBe(200);
      expect(wfRes.body.trace.criticalPath).toContain('gw-1');
      expect(wfRes.body.trace.criticalPath).toContain('pay-ext-1');
      expect(wfRes.body.trace.dbSpans).toHaveLength(1);
      expect(wfRes.body.trace.externalSpans.length).toBeGreaterThanOrEqual(1);
      expect(wfRes.body.trace.errorSpans.length).toBeGreaterThanOrEqual(3);
      expect(wfRes.body.trace.serviceLatencyBreakdown.length).toBe(2);
      expect(wfRes.body.logs).toHaveLength(1);

      // 3. Tenant B cannot access Tenant A's trace waterfall
      const wfResB = await request(app)
        .get(`/api/v1/telemetry/traces/${demo.traceId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .set('X-Organization-Id', orgB.id);
      expect(wfResB.status).toBe(404);

      // 4. Derive dependency edges from client/server span pairs -> feeds D2 ServiceDependency
      const depRes = await request(app)
        .post('/api/v1/telemetry/traces/derive-dependencies')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id);

      expect(depRes.status).toBe(200);
      expect(depRes.body.syncedToServiceDependencies).toBe(1);
      const edge = depRes.body.edges.find(
        (e) => e.fromServiceName === 'api-gateway' && e.toServiceName === 'payment'
      );
      expect(edge).toBeDefined();
      expect(edge.confidence).toBeGreaterThanOrEqual(0.95);

      const d2Deps = await db.serviceDependency.findMany({ where: { organizationId: orgA.id } });
      expect(d2Deps).toHaveLength(1);
      expect(d2Deps[0].fromServiceId).toBe(gwSvc.id);
      expect(d2Deps[0].toServiceId).toBe(paySvc.id);
    });
  });
});
