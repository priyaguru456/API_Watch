import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  deliverWebhook,
  verifyWebhookSignature,
} from '../../apps/api/src/services/webhook.service.js';
import { createIntegrationContext } from './harness.js';

describe('Notifier Webhooks, Retries, Circuit Breaker & Signed Payloads (Real HTTP + Postgres)', () => {
  let ctx;
  let server;
  let baseUrl;
  let responseMode = 'ok';
  let requestLog = [];
  let attemptCounter = 0;
  let prevSsrfFlag;

  beforeAll(async () => {
    prevSsrfFlag = process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST;
    process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST = 'true';

    ctx = await createIntegrationContext({ name: 'notifier' });

    server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        attemptCounter++;
        requestLog.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          rawBody,
        });

        if (responseMode === 'always-500') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'downstream down' }));
          return;
        }
        if (responseMode === 'fail-twice-then-ok' && attemptCounter <= 2) {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'temporary unavailable' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ received: true }));
      });
    });

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await ctx.truncateAll();
    requestLog = [];
    attemptCounter = 0;
    responseMode = 'ok';
  });

  afterAll(async () => {
    if (prevSsrfFlag === undefined) {
      delete process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST;
    } else {
      process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST = prevSsrfFlag;
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (ctx) await ctx.cleanup();
  });

  async function seedEndpointAndDelivery() {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Webhook Org', slug: `wh-org-${Date.now().toString(36)}` },
    });
    const endpoint = await ctx.adminDb.webhookEndpoint.create({
      data: {
        organizationId: org.id,
        name: 'Local Mock Receiver',
        url: `${baseUrl}/webhooks/apiwatch`,
        primarySecret: 'whsec_test_primary_secret_12345',
        eventTypes: ['incident.created'],
      },
    });
    const delivery = await ctx.adminDb.webhookDelivery.create({
      data: {
        organizationId: org.id,
        endpointId: endpoint.id,
        eventId: `evt_${Date.now().toString(36)}`,
        eventType: 'incident.created',
        payload: { incidentId: 'inc-123', severity: 'SEV1' },
      },
    });
    return { org, endpoint, delivery };
  }

  it('delivers signed webhooks to a local mock receiver and verifies HMAC signature', async () => {
    const { endpoint, delivery } = await seedEndpointAndDelivery();

    const updated = await deliverWebhook({
      db: ctx.adminDb,
      delivery,
      endpoint,
    });

    expect(updated.status).toBe('DELIVERED');
    expect(updated.responseStatus).toBe(200);
    expect(requestLog).toHaveLength(1);

    const req = requestLog[0];
    const sigHeader = req.headers['x-apiwatch-signature'];
    expect(sigHeader).toBeDefined();
    expect(verifyWebhookSignature(req.rawBody, sigHeader, endpoint.primarySecret)).toBe(true);
    expect(verifyWebhookSignature(req.rawBody, sigHeader, 'wrong_secret')).toBe(false);
  });

  it('retries failed deliveries with backoff and succeeds on recovery', async () => {
    responseMode = 'fail-twice-then-ok';
    const { endpoint, delivery } = await seedEndpointAndDelivery();

    // Attempt 1 -> 503 -> FAILED with nextRetryAt
    const d1 = await deliverWebhook({ db: ctx.adminDb, delivery, endpoint });
    expect(d1.status).toBe('FAILED');
    expect(d1.attemptCount).toBe(1);
    expect(d1.nextRetryAt).not.toBeNull();

    // Attempt 2 -> 503 -> FAILED
    const ep2 = await ctx.adminDb.webhookEndpoint.findUnique({ where: { id: endpoint.id } });
    const d2 = await deliverWebhook({ db: ctx.adminDb, delivery: d1, endpoint: ep2 });
    expect(d2.status).toBe('FAILED');
    expect(d2.attemptCount).toBe(2);
    expect(ep2.consecutiveFailures).toBe(1);

    // Attempt 3 -> 200 -> DELIVERED and resets consecutiveFailures to 0
    const ep3 = await ctx.adminDb.webhookEndpoint.findUnique({ where: { id: endpoint.id } });
    const d3 = await deliverWebhook({ db: ctx.adminDb, delivery: d2, endpoint: ep3 });
    expect(d3.status).toBe('DELIVERED');
    expect(d3.nextRetryAt).toBeNull();

    const epFinal = await ctx.adminDb.webhookEndpoint.findUnique({ where: { id: endpoint.id } });
    expect(epFinal.consecutiveFailures).toBe(0);
    expect(epFinal.isActive).toBe(true);
  });

  it('trips the circuit breaker and disables endpoint after maxConsecutiveFailures', async () => {
    responseMode = 'always-500';
    const { endpoint, delivery } = await seedEndpointAndDelivery();

    let currentDelivery = delivery;
    let currentEndpoint = endpoint;

    for (let i = 0; i < 3; i++) {
      currentDelivery = await deliverWebhook({
        db: ctx.adminDb,
        delivery: currentDelivery,
        endpoint: currentEndpoint,
        maxConsecutiveFailures: 3,
      });
      currentEndpoint = await ctx.adminDb.webhookEndpoint.findUnique({
        where: { id: endpoint.id },
      });
    }

    expect(currentEndpoint.consecutiveFailures).toBe(3);
    expect(currentEndpoint.isActive).toBe(false);
    expect(currentEndpoint.disabledReason).toContain('3 consecutive delivery failures');
  });
});
