import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createStatusApp, StatusRateLimiter } from '../app.js';
import { StatusPageCache } from '../cache.js';
import {
  STATUS_UPDATE_TEMPLATES,
  verifyCustomDomainTxt,
  queueSubscriberNotification,
  flushSubscriberNotificationBatch,
} from '../../../api/src/services/status-page.service.js';

function createMockRedis() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.get(key) ?? null;
    },
    async set(key, value) {
      store.set(key, value);
      return 'OK';
    },
    async del(...keys) {
      for (const k of keys) store.delete(k);
      return 1;
    },
  };
}

describe('apps/status: Standalone Read-Only Status App', () => {
  let db;
  let redis;
  let cache;
  let app;
  let org;
  let service;
  let page;
  let component;

  beforeEach(async () => {
    db = createMockPrisma();
    redis = createMockRedis();
    cache = new StatusPageCache({ redis, ttlSeconds: 30 });
    app = createStatusApp({
      db,
      redis,
      cache,
      rateLimiter: new StatusRateLimiter({ windowMs: 60_000, maxRequests: 500 }),
      subscribeRateLimiter: new StatusRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
    });

    org = await db.organization.create({
      data: { name: 'Internal Secret Team Name', slug: 'internal-secret-team' },
    });

    service = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Internal Payment Core',
        slug: 'internal-payment-core',
        baseUrl: 'https://internal-vpc-secret.corp.local/v2/charge',
        headers: { 'X-Internal-Secret-Header': 'super-secret-header-token-999' },
        status: 'UP',
      },
    });

    // Seed UptimeDaily precomputed records
    const todayStr = new Date().toISOString().slice(0, 10);
    await db.uptimeDaily.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        date: todayStr,
        totalChecks: 1000,
        failedChecks: 2,
        uptimePercentage: 99.8,
        downtimeMinutes: 3,
        incidentCount: 1,
      },
    });

    page = await db.statusPage.create({
      data: {
        organizationId: org.id,
        title: 'Acme Public Status',
        slug: 'acme-public',
        description: 'Live service health for Acme customers',
        visibility: 'PUBLIC',
        timezone: 'America/New_York',
        customDomain: 'status.acme.test',
        domainVerified: true,
        domainVerifiedAt: new Date(),
        domainVerificationToken: 'secret-domain-verify-token-xyz',
        passwordHash: 'secret-password-hash-xyz',
        branding: {
          primaryColor: '#4f46e5',
          accentColor: '#10b981',
          headerText: 'Acme Cloud Reliability',
          footerText: 'Powered by Acme',
          theme: 'light',
        },
      },
    });

    const group = await db.statusPageComponentGroup.create({
      data: {
        organizationId: org.id,
        statusPageId: page.id,
        name: 'Core APIs',
        order: 1,
      },
    });

    component = await db.statusPageComponent.create({
      data: {
        organizationId: org.id,
        statusPageId: page.id,
        groupId: group.id,
        serviceId: service.id,
        name: 'Checkout API',
        description: 'Public checkout endpoint',
        status: 'OPERATIONAL',
        showUptime: true,
        order: 1,
      },
    });

    // Seed subscriber with sensitive email & tokens
    await db.statusPageSubscriber.create({
      data: {
        organizationId: org.id,
        statusPageId: page.id,
        type: 'EMAIL',
        destination: 'vip-subscriber@private-customer.com',
        verified: true,
        verificationToken: 'sub-verify-secret-token-111',
        unsubscribeToken: 'unsub-secret-token-222',
        webhookSecret: 'webhook-hmac-secret-333',
      },
    });

    // Seed public announcement
    const ann = await db.statusPageAnnouncement.create({
      data: {
        organizationId: org.id,
        statusPageId: page.id,
        type: 'INCIDENT',
        title: 'Brief Latency Spike',
        status: 'MONITORING',
        severity: 'MINOR',
        affectedComponentIds: [component.id],
      },
    });
    await db.statusPageAnnouncementUpdate.create({
      data: {
        organizationId: org.id,
        announcementId: ann.id,
        status: 'MONITORING',
        message: 'Traffic rerouted and latency normalized.',
      },
    });
  });

  describe('Leak Tests (JSON & SSR HTML)', () => {
    it('never leaks internal IDs, URLs, headers, team names, emails, or secrets in public JSON or HTML', async () => {
      const jsonRes = await request(app).get('/acme-public/status.json');
      expect(jsonRes.status).toBe(200);
      const jsonStr = JSON.stringify(jsonRes.body);

      const htmlRes = await request(app).get('/acme-public');
      expect(htmlRes.status).toBe(200);
      expect(htmlRes.headers['content-type']).toContain('text/html');
      const htmlStr = htmlRes.text;

      const forbiddenStrings = [
        org.id,
        'Internal Secret Team Name',
        'internal-secret-team',
        service.id,
        'https://internal-vpc-secret.corp.local/v2/charge',
        'X-Internal-Secret-Header',
        'super-secret-header-token-999',
        'secret-domain-verify-token-xyz',
        'secret-password-hash-xyz',
        'vip-subscriber@private-customer.com',
        'sub-verify-secret-token-111',
        'unsub-secret-token-222',
        'webhook-hmac-secret-333',
      ];

      for (const secret of forbiddenStrings) {
        expect(jsonStr).not.toContain(secret);
        expect(htmlStr).not.toContain(secret);
      }

      // Verify UptimeDaily data is reflected in 90-day bars
      expect(jsonRes.body.componentGroups[0].components[0].uptime.days).toHaveLength(90);
      expect(jsonRes.body.componentGroups[0].components[0].uptime.days[89].uptimePercentage).toBe(
        99.8
      );
    });
  });

  describe('Cache Behavior & Main API Stopped Resilience', () => {
    it('sets CDN s-maxage & stale-while-revalidate headers and serves from Redis/memory when DB fails', async () => {
      // 1. Cold miss -> populates L1 + Redis
      const missRes = await request(app).get('/acme-public/status.json');
      expect(missRes.status).toBe(200);
      expect(missRes.headers['x-cache']).toBe('MISS');
      expect(missRes.headers['cache-control']).toContain('s-maxage=60');
      expect(missRes.headers['cache-control']).toContain('stale-while-revalidate=300');
      expect(redis.store.has('status:page:slug:acme-public')).toBe(true);

      // 2. Warm hit from memory
      const hitRes = await request(app).get('/acme-public/status.json');
      expect(hitRes.status).toBe(200);
      expect(hitRes.headers['x-cache']).toBe('HIT');

      // 3. Clear L1 memory so it must hit Redis
      cache.l1.clear();
      const redisHitRes = await request(app).get('/acme-public/status.json');
      expect(redisHitRes.status).toBe(200);
      expect(redisHitRes.headers['x-cache']).toBe('HIT-REDIS');

      // 4. Simulate Main API stopped AND DB down -> still serves STALE from cache!
      cache.l1.clear();
      redis.store.delete('status:page:slug:acme-public'); // expire primary key, keep staleMemory/redis-stale
      db.statusPage.findFirst = async () => {
        throw new Error('ECONNREFUSED: Main DB/API is stopped');
      };

      const staleRes = await request(app).get('/acme-public/status.json');
      expect(staleRes.status).toBe(200);
      expect(staleRes.headers['x-cache']).toBe('STALE');
      expect(staleRes.body.title).toBe('Acme Public Status');
    });
  });

  describe('Features: Feeds, Badge, Widget, Themes, History', () => {
    it('renders RSS, Atom, SVG badge, JS widget, embed HTML, history, and dark/light themes', async () => {
      const rss = await request(app).get('/acme-public/rss.xml');
      expect(rss.status).toBe(200);
      expect(rss.headers['content-type']).toContain('application/rss+xml');
      expect(rss.text).toContain('<rss version="2.0">');
      expect(rss.text).toContain('Brief Latency Spike');

      const atom = await request(app).get('/acme-public/atom.xml');
      expect(atom.status).toBe(200);
      expect(atom.headers['content-type']).toContain('application/atom+xml');
      expect(atom.text).toContain('http://www.w3.org/2005/Atom');

      const badge = await request(app).get('/acme-public/badge.svg');
      expect(badge.status).toBe(200);
      expect(badge.headers['content-type']).toContain('image/svg+xml');
      const badgeSvg = badge.text || badge.body.toString('utf8');
      expect(badgeSvg).toContain('<svg');
      expect(badgeSvg).toContain('Operational');

      const widget = await request(app).get('/acme-public/widget.js');
      expect(widget.status).toBe(200);
      expect(widget.text).toContain('/acme-public/embed');

      const embed = await request(app).get('/acme-public/embed?theme=dark');
      expect(embed.status).toBe(200);
      expect(embed.text).toContain('Acme Public Status');

      const history = await request(app).get('/acme-public/history');
      expect(history.status).toBe(200);
      expect(history.text).toContain('Brief Latency Spike');

      const darkHtml = await request(app).get('/acme-public?theme=dark');
      expect(darkHtml.status).toBe(200);
      expect(darkHtml.text).toContain('data-theme="dark"');
    });
  });

  describe('Custom Domains & Caddy On-Demand TLS Ask Endpoint', () => {
    it('verifies DNS TXT record and only approves verified domains in /internal/caddy/ask', async () => {
      // Verified domain -> 200 OK
      const okAsk = await request(app).get('/internal/caddy/ask?domain=status.acme.test');
      expect(okAsk.status).toBe(200);

      // Unverified domain -> 403
      await db.statusPage.create({
        data: {
          organizationId: org.id,
          title: 'Unverified Domain Page',
          slug: 'unverified-page',
          customDomain: 'unverified.acme.test',
          domainVerified: false,
        },
      });
      const unverifiedAsk = await request(app).get(
        '/internal/caddy/ask?domain=unverified.acme.test'
      );
      expect(unverifiedAsk.status).toBe(403);

      // Unknown domain -> 403
      const unknownAsk = await request(app).get('/internal/caddy/ask?domain=evil.attacker.com');
      expect(unknownAsk.status).toBe(403);

      // Custom domain Host header routing
      const domainRes = await request(app).get('/?format=json').set('Host', 'status.acme.test');
      expect(domainRes.status).toBe(200);
      expect(domainRes.body.slug).toBe('acme-public');

      // DNS TXT verification helper
      const txtResult = await verifyCustomDomainTxt({
        domain: 'status.acme.test',
        expectedToken: 'secret-domain-verify-token-xyz',
        resolveTxt: async (host) =>
          host === '_apiwatch-verify.status.acme.test' ? [['secret-domain-verify-token-xyz']] : [],
      });
      expect(txtResult.verified).toBe(true);
    });
  });

  describe('Subscribe, Double Opt-In, Unsubscribe, Captcha & Batching', () => {
    it('completes double opt-in subscribe, component filter, unsubscribe, and captcha rejection', async () => {
      // 1. Subscribe with email & component filter
      const subRes = await request(app)
        .post('/acme-public/subscribe')
        .send({
          type: 'EMAIL',
          destination: 'new-user@example.com',
          componentIds: [component.id],
        });
      expect(subRes.status).toBe(201);
      expect(subRes.body.verified).toBe(false);
      expect(subRes.body.verificationToken).toBeDefined();
      expect(subRes.body.unsubscribeToken).toBeDefined();

      // 2. Confirm double opt-in
      const verifyRes = await request(app).get(
        `/acme-public/subscribers/verify/${subRes.body.verificationToken}`
      );
      expect(verifyRes.status).toBe(200);

      // 3. Test batched subscriber notification delivery through notifier
      const delivered = [];
      queueSubscriberNotification({
        db,
        statusPageId: page.id,
        announcement: {
          id: 'ann-1',
          title: 'API Degradation',
          type: 'INCIDENT',
          status: 'INVESTIGATING',
          severity: 'MAJOR',
          affectedComponentIds: [component.id],
        },
        notifier: async (msg) => delivered.push(msg),
        batchWindowMs: 0,
      });
      const batchResult = await flushSubscriberNotificationBatch(page.id);
      expect(batchResult.dispatchedCount).toBeGreaterThanOrEqual(2);
      expect(
        delivered.some(
          (m) =>
            m.to === 'new-user@example.com' &&
            m.unsubscribeUrl.includes(subRes.body.unsubscribeToken)
        )
      ).toBe(true);

      // 4. Unsubscribe using unsubscribeToken
      const unsubRes = await request(app)
        .post('/acme-public/subscribers/unsubscribe')
        .send({ token: subRes.body.unsubscribeToken });
      expect(unsubRes.status).toBe(200);

      // 5. Captcha hook enforcement
      const captchaApp = createStatusApp({
        db,
        captchaVerifier: async ({ token }) => token === 'valid-captcha',
      });
      const failCaptcha = await request(captchaApp)
        .post('/acme-public/subscribe')
        .send({ type: 'EMAIL', destination: 'bot@spam.com', captchaToken: 'bad' });
      expect(failCaptcha.status).toBe(400);
      expect(failCaptcha.body.error.code).toBe('CAPTCHA_FAILED');
    });
  });

  describe('Private & Password Protected Pages + Templates', () => {
    it('enforces PASSWORD and PRIVATE org-member access and exposes update templates', async () => {
      await db.statusPage.create({
        data: {
          organizationId: org.id,
          title: 'Password Page',
          slug: 'pwd-page',
          visibility: 'PASSWORD',
          passwordHash: 'my-secret-pass',
        },
      });

      const denied = await request(app).get('/pwd-page/status.json');
      expect(denied.status).toBe(401);

      const allowed = await request(app)
        .get('/pwd-page/status.json')
        .set('x-status-page-password', 'my-secret-pass');
      expect(allowed.status).toBe(200);
      expect(allowed.body.title).toBe('Password Page');

      // Private org-member page
      await db.statusPage.create({
        data: {
          organizationId: org.id,
          title: 'Org Only Page',
          slug: 'org-only',
          visibility: 'PRIVATE',
        },
      });
      const orgApp = createStatusApp({
        db,
        verifyOrgMember: async (req) => req.headers['x-org-member'] === 'true',
      });
      const orgDenied = await request(orgApp).get('/org-only/status.json');
      expect(orgDenied.status).toBe(401);
      const orgAllowed = await request(orgApp)
        .get('/org-only/status.json')
        .set('x-org-member', 'true');
      expect(orgAllowed.status).toBe(200);

      // Templates exist
      expect(STATUS_UPDATE_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('Load Test Under Concurrency While Main API is Stopped', () => {
    it('serves 100 concurrent requests rapidly while DB/Main API is completely stopped', async () => {
      // Warm cache
      const warm = await request(app).get('/acme-public/status.json');
      expect(warm.status).toBe(200);

      // Stop DB / Main API
      db.statusPage.findFirst = async () => {
        throw new Error('Main API & DB stopped');
      };

      const start = Date.now();
      const responses = await Promise.all(
        Array.from({ length: 100 }, () => request(app).get('/acme-public/status.json'))
      );
      const elapsedMs = Date.now() - start;

      for (const res of responses) {
        expect(res.status).toBe(200);
        expect(res.body.slug).toBe('acme-public');
        expect(res.body.systemStatus).toBe('OPERATIONAL');
      }
      expect(elapsedMs).toBeLessThan(2000);
    });
  });
});
