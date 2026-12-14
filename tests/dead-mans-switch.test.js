import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createDeadMansSwitch } from '../apps/dead-mans-switch/server.mjs';

describe("Dead Man's Switch Checker", () => {
  it('fires an alert after consecutive failures and resolves on recovery', async () => {
    const webhookCalls = [];
    let targetHealthy = false;

    const fetchMock = vi.fn(async (url, opts) => {
      if (url.includes('/health')) {
        return targetHealthy ? { ok: true, status: 200 } : { ok: false, status: 503 };
      }
      if (url.includes('/webhook')) {
        webhookCalls.push(JSON.parse(opts.body));
        return { ok: true, status: 200 };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const dms = createDeadMansSwitch({
      targetUrl: 'http://localhost:5000/health',
      alertWebhookUrl: 'http://localhost:9095/webhook',
      failureThreshold: 2,
      fetchImpl: fetchMock,
    });

    // First failure: below threshold -> no alert yet
    const r1 = await dms.checkOnce();
    expect(r1.healthy).toBe(false);
    expect(r1.consecutiveFailures).toBe(1);
    expect(webhookCalls).toHaveLength(0);

    // Second failure: reaches threshold -> fires alert
    const r2 = await dms.checkOnce();
    expect(r2.alertActive).toBe(true);
    expect(webhookCalls).toHaveLength(1);
    expect(webhookCalls[0].status).toBe('firing');
    expect(webhookCalls[0].alerts[0].labels.alertname).toBe('ApiWatchDeadMansSwitch');

    // Recovery -> resolves alert
    targetHealthy = true;
    const r3 = await dms.checkOnce();
    expect(r3.healthy).toBe(true);
    expect(r3.alertActive).toBe(false);
    expect(webhookCalls).toHaveLength(2);
    expect(webhookCalls[1].status).toBe('resolved');

    // Exposes /health and /metrics
    const app = dms.createHttpServer();
    const healthRes = await request(app).get('/health').expect(200);
    expect(healthRes.body.up).toBe(1);

    const metricsRes = await request(app).get('/metrics').expect(200);
    expect(metricsRes.text).toContain('apiwatch_dms_up');
    expect(metricsRes.text).toContain('apiwatch_dms_alerts_sent_total');
  });
});
