import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import { createApp } from '../app.js';
import {
  signWebhookPayload,
  verifyWebhookSignature,
  dispatchWebhookEvent,
  processDueWebhookRetries,
  MAX_CONSECUTIVE_FAILURES,
} from '../services/webhook.service.js';

async function seedOrgAndKey(db, scopes) {
  const org = await db.organization.create({
    data: { name: 'Webhook Org', slug: `wh-${crypto.randomBytes(4).toString('hex')}` },
  });
  const rawKey = `ak_live_${crypto.randomBytes(16).toString('hex')}`;
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  await db.apiKey.create({
    data: {
      organizationId: org.id,
      name: 'Platform Key',
      keyHash,
      keyPrefix: rawKey.slice(0, 12),
      scopes,
    },
  });
  return { org, rawKey };
}

describe('Outgoing Webhooks & Integrations Hub', () => {
  let db;
  let vault;
  let fetchCalls;
  let nextFetchStatus;

  beforeEach(() => {
    db = createMockPrisma();
    vault = createVaultService({ db });
    fetchCalls = [];
    nextFetchStatus = 200;
  });

  const mockFetch = async (url, init) => {
    fetchCalls.push({ url, init });
    return {
      ok: nextFetchStatus >= 200 && nextFetchStatus < 300,
      status: nextFetchStatus,
      text: async () => JSON.stringify({ ok: nextFetchStatus < 300 }),
      json: async () => ({ ok: nextFetchStatus < 300 }),
    };
  };

  it('blocks private/SSRF webhook URLs via ssrf-guard', async () => {
    const app = createApp({ db, vault, fetchFn: mockFetch });
    const { rawKey } = await seedOrgAndKey(db, ['webhooks:read', 'webhooks:write']);

    const res = await request(app)
      .post('/v1/webhooks')
      .set('X-API-Key', rawKey)
      .send({
        name: 'Localhost Trap',
        url: 'http://127.0.0.1:8080/hook',
        eventTypes: ['service.created'],
      })
      .expect(400);

    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.detail.toLowerCase()).toContain('private');
  });

  it('verifies HMAC-SHA256 signatures and supports two active secrets during rotation', async () => {
    const app = createApp({ db, vault, fetchFn: mockFetch });
    const { rawKey } = await seedOrgAndKey(db, ['webhooks:read', 'webhooks:write']);

    const createRes = await request(app)
      .post('/v1/webhooks')
      .set('X-API-Key', rawKey)
      .send({
        name: 'Prod Webhook',
        url: 'https://hooks.example.com/apiwatch',
        eventTypes: ['incident.resolved'],
      })
      .expect(201);

    const oldSecret = createRes.body.signingSecret;
    const endpointId = createRes.body.data.id;

    // Rotate secret -> now both oldSecret and newSecret are active
    const rotateRes = await request(app)
      .post(`/v1/webhooks/${endpointId}/rotate-secret`)
      .set('X-API-Key', rawKey)
      .send({})
      .expect(200);

    const newSecret = rotateRes.body.data.primarySecret;
    expect(rotateRes.body.data.hasTwoActiveSecrets).toBe(true);

    // Sign & verify with both secrets
    const payload = JSON.stringify({ event: 'incident.resolved' });
    const ts = Math.floor(Date.now() / 1000);
    const sigHeader = signWebhookPayload(payload, ts, [newSecret, oldSecret]);

    expect(verifyWebhookSignature(payload, sigHeader, oldSecret)).toBe(true);
    expect(verifyWebhookSignature(payload, sigHeader, newSecret)).toBe(true);
    expect(verifyWebhookSignature(payload, sigHeader, 'whsec_wrong')).toBe(false);
  });

  it('retries failed webhooks with exponential backoff, auto-disables after repeated failures, and supports manual replay', async () => {
    const app = createApp({ db, vault, fetchFn: mockFetch });
    const { org, rawKey } = await seedOrgAndKey(db, ['webhooks:read', 'webhooks:write']);

    const createRes = await request(app)
      .post('/v1/webhooks')
      .set('X-API-Key', rawKey)
      .send({
        name: 'Flaky Receiver',
        url: 'https://hooks.example.com/flaky',
        eventTypes: ['service.created'],
      })
      .expect(201);

    const endpointId = createRes.body.data.id;

    // Simulate failing receiver
    nextFetchStatus = 502;
    const deliveries = await dispatchWebhookEvent({
      db,
      organizationId: org.id,
      eventType: 'service.created',
      payload: { id: 'svc-1' },
      fetchFn: mockFetch,
    });

    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].status).toBe('FAILED');
    expect(deliveries[0].nextRetryAt).toBeTruthy();
    expect(deliveries[0].requestSummary.method).toBe('POST');
    expect(deliveries[0].responseSummary.status).toBe(502);

    // Trigger automatic retry when due -> succeeds when receiver recovers
    await db.webhookDelivery.update({
      where: { id: deliveries[0].id },
      data: { nextRetryAt: new Date(Date.now() - 1000) },
    });
    nextFetchStatus = 200;
    const retried = await processDueWebhookRetries({ db, fetchFn: mockFetch });
    expect(retried).toHaveLength(1);
    expect(retried[0].status).toBe('DELIVERED');

    // Now simulate repeated consecutive failures -> auto-disables endpoint
    nextFetchStatus = 500;
    let lastDeliveryId = deliveries[0].id;
    for (let i = 0; i < MAX_CONSECUTIVE_FAILURES; i++) {
      const res = await dispatchWebhookEvent({
        db,
        organizationId: org.id,
        eventType: 'service.created',
        payload: { attempt: i },
        fetchFn: mockFetch,
      });
      if (res[0]) lastDeliveryId = res[0].id;
    }

    const epRes = await request(app)
      .get(`/v1/webhooks/${endpointId}`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(epRes.body.data.isActive).toBe(false);
    expect(epRes.body.data.disabledReason).toContain('consecutive delivery failures');

    // Manual replay after receiver recovers
    nextFetchStatus = 200;
    const replayRes = await request(app)
      .post(`/v1/webhooks/${endpointId}/deliveries/${lastDeliveryId}/replay`)
      .set('X-API-Key', rawKey)
      .expect(200);

    expect(replayRes.body.data.status).toBe('DELIVERED');
  });

  it('manages Slack OAuth, PagerDuty, GitHub, Jira, health checks, and disconnect token revocation', async () => {
    const app = createApp({ db, vault, fetchFn: mockFetch });
    const { rawKey } = await seedOrgAndKey(db, ['integrations:read', 'integrations:write']);

    // Slack OAuth start & connect
    const oauthStart = await request(app)
      .get('/v1/integrations/slack/oauth/start')
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(oauthStart.body.data.url).toContain('slack.com/oauth/v2/authorize');

    const slackRes = await request(app)
      .post('/v1/integrations/slack/connect')
      .set('X-API-Key', rawKey)
      .send({ code: 'test_slack_code_123', workspaceName: 'Acme Corp' })
      .expect(201);
    expect(slackRes.body.data.provider).toBe('SLACK');
    expect(slackRes.body.data.hasTokens).toBe(true);
    expect(slackRes.body.data.encryptedTokens).toBeUndefined();

    // PagerDuty Events API v2
    const pdRes = await request(app)
      .post('/v1/integrations/pagerduty')
      .set('X-API-Key', rawKey)
      .send({ routingKey: 'pd_routing_secret_1234', serviceName: 'Checkout' })
      .expect(201);

    await request(app)
      .post(`/v1/integrations/${pdRes.body.data.id}/events`)
      .set('X-API-Key', rawKey)
      .send({ eventType: 'incident.triggered', payload: { summary: 'API Down' } })
      .expect(200);

    // GitHub + Jira
    await request(app)
      .post('/v1/integrations/github')
      .set('X-API-Key', rawKey)
      .send({ owner: 'acme', repo: 'api', accessToken: 'ghp_secret' })
      .expect(201);

    await request(app)
      .post('/v1/integrations/jira')
      .set('X-API-Key', rawKey)
      .send({ baseUrl: 'https://jira.example.com', projectKey: 'OPS', apiToken: 'jira_tok' })
      .expect(201);

    // Health check & Disconnect
    const hcRes = await request(app)
      .post(`/v1/integrations/${slackRes.body.data.id}/health-check`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(hcRes.body.data.healthStatus).toBe('HEALTHY');

    const disconnectRes = await request(app)
      .delete(`/v1/integrations/${slackRes.body.data.id}`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(disconnectRes.body.data.tokenRevoked).toBe(true);
    expect(disconnectRes.body.data.integration.status).toBe('DISCONNECTED');
    expect(disconnectRes.body.data.integration.hasTokens).toBe(false);
  });
});
