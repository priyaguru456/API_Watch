import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import request from 'supertest';
import { describe, it, expect, afterEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { LocalDiskObjectStore } from '@apiwatch/shared';
import { createApp } from '../app.js';
import { generateAccessToken } from '../utils/tokens.js';

describe('Browser Monitors API & Signed Artifacts', () => {
  const tempDirs = [];

  afterEach(async () => {
    for (const d of tempDirs.splice(0)) {
      await fs.rm(d, { recursive: true, force: true });
    }
  });

  async function seedTenant(db, { planCode = 'FREE', verifiedDomain = 'app.acme.test' } = {}) {
    const org = await db.organization.create({
      data: { name: 'Acme Browser Org', slug: `acme-bm-${Date.now()}-${Math.random()}`, planCode },
    });
    const user = await db.user.create({
      data: {
        email: `owner-${Date.now()}-${Math.random()}@acme.test`,
        passwordHash: 'hash',
        name: 'Owner',
      },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: user.id, role: 'OWNER' },
    });
    if (verifiedDomain) {
      await db.domainVerification.create({
        data: {
          organizationId: org.id,
          domain: verifiedDomain,
          verificationMethod: 'DNS_TXT',
          verificationToken: 'tok',
          status: 'VERIFIED',
        },
      });
    }
    const token = generateAccessToken({ id: user.id, email: user.email });
    return { org, user, token };
  }

  it('enforces domain verification, declarative-only Zod validation, and plan limits', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const app = createApp({ db });
    const { org, token } = await seedTenant(db, { planCode: 'FREE' });

    // 1. Unverified domain rejected
    const unverifiedRes = await request(app)
      .post('/api/v1/browser-monitors')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', org.id)
      .send({
        name: 'Evil Monitor',
        targetUrl: 'https://unverified.example.com/login',
        steps: [{ action: 'goto', url: 'https://unverified.example.com/login' }],
      });
    expect(unverifiedRes.status).toBe(403);

    // 2. Arbitrary JS step rejected
    const badJsRes = await request(app)
      .post('/api/v1/browser-monitors')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', org.id)
      .send({
        name: 'JS Monitor',
        targetUrl: 'https://app.acme.test/login',
        steps: [{ action: 'evaluate', script: 'fetch("http://169.254.169.254")' }],
      });
    expect(badJsRes.status).toBe(400);

    // 3. Create 2 monitors (FREE limit = 2), 3rd blocked
    for (let i = 1; i <= 2; i++) {
      const okRes = await request(app)
        .post('/api/v1/browser-monitors')
        .set('Authorization', `Bearer ${token}`)
        .set('x-organization-id', org.id)
        .send({
          name: `Journey ${i}`,
          targetUrl: 'https://app.acme.test/login',
          steps: [{ action: 'goto', url: 'https://app.acme.test/login' }],
        });
      expect(okRes.status).toBe(201);
      expect(okRes.body.sensitiveWarning).toContain('sensitive content');
    }

    const limitRes = await request(app)
      .post('/api/v1/browser-monitors')
      .set('Authorization', `Bearer ${token}`)
      .set('x-organization-id', org.id)
      .send({
        name: 'Journey 3',
        targetUrl: 'https://app.acme.test/login',
        steps: [{ action: 'goto', url: 'https://app.acme.test/login' }],
      });
    expect(limitRes.status).toBe(403);
  });

  it('serves signed artifacts only to authenticated org members with valid HMAC signature', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apiwatch-api-art-'));
    tempDirs.push(dir);
    const objectStore = new LocalDiskObjectStore({
      rootDir: dir,
      signingSecret: 'api-test-secret',
    });

    const app = createApp({ db });
    app.locals.browserObjectStore = objectStore;
    app.locals.browserProbeClient = async () => ({
      status: 'FAILED',
      isSuccess: false,
      failingStep: 2,
      failingStepName: 'Verify welcome',
      errorMessage: 'Expected ".welcome" to contain "Welcome"',
      totalDurationMs: 850,
      navigationsCount: 1,
      requestsCount: 3,
      webVitals: { lcpMs: 700, cls: 0.02, inpMs: 20, ttfbMs: 95 },
      consoleErrors: [
        {
          type: 'console.error',
          text: 'Boom',
          location: null,
          timestamp: new Date().toISOString(),
        },
      ],
      stepResults: [
        { stepIndex: 1, stepName: 'Open login', action: 'goto', durationMs: 400, isSuccess: true },
        {
          stepIndex: 2,
          stepName: 'Verify welcome',
          action: 'expectText',
          selector: '.welcome',
          expectedText: 'Welcome',
          durationMs: 450,
          isSuccess: false,
          errorMessage: 'Expected ".welcome" to contain "Welcome"',
          screenshotBase64: Buffer.from('png-failure-bytes').toString('base64'),
        },
      ],
      traceBase64: Buffer.from('trace-zip-bytes').toString('base64'),
      harBase64: Buffer.from(
        JSON.stringify({
          log: {
            entries: [
              {
                request: { method: 'GET', url: 'https://app.acme.test/login' },
                response: { status: 200, content: { size: 120, mimeType: 'text/html' } },
                time: 45,
              },
            ],
          },
        })
      ).toString('base64'),
    });

    const tenantA = await seedTenant(db, { planCode: 'PRO' });
    const tenantB = await seedTenant(db, { planCode: 'PRO' });

    const createRes = await request(app)
      .post('/api/v1/browser-monitors')
      .set('Authorization', `Bearer ${tenantA.token}`)
      .set('x-organization-id', tenantA.org.id)
      .send({
        name: 'Login Check',
        targetUrl: 'https://app.acme.test/login',
        failureThreshold: 1,
        steps: [
          { action: 'goto', url: 'https://app.acme.test/login', name: 'Open login' },
          {
            action: 'expectText',
            selector: '.welcome',
            expectedText: 'Welcome',
            name: 'Verify welcome',
          },
        ],
      })
      .expect(201);

    const monitorId = createRes.body.browserMonitor.id;
    const runRes = await request(app)
      .post(`/api/v1/browser-monitors/${monitorId}/run`)
      .set('Authorization', `Bearer ${tenantA.token}`)
      .set('x-organization-id', tenantA.org.id)
      .send({})
      .expect(200);

    expect(runRes.body.success).toBe(false);
    expect(runRes.body.incident).toBeTruthy();
    expect(runRes.body.incident.title).toContain('step 2');

    const shotArt = runRes.body.artifacts.find((a) => a.kind === 'SCREENSHOT');
    expect(shotArt.downloadUrl).toContain('sig=');

    // 1. Unauthenticated request with valid signed URL MUST fail (always check auth!)
    await request(app).get(shotArt.downloadUrl).expect(401);

    // 2. Cross-tenant authenticated request with valid signed URL MUST fail
    await request(app)
      .get(shotArt.downloadUrl)
      .set('Authorization', `Bearer ${tenantB.token}`)
      .set('x-organization-id', tenantB.org.id)
      .expect(404);

    // 3. Tampered signature MUST fail
    const tamperedUrl = shotArt.downloadUrl.replace(/sig=[a-f0-9]+/, 'sig=deadbeef');
    await request(app)
      .get(tamperedUrl)
      .set('Authorization', `Bearer ${tenantA.token}`)
      .set('x-organization-id', tenantA.org.id)
      .expect(403);

    // 4. Valid auth + valid signature succeeds
    const dlRes = await request(app)
      .get(shotArt.downloadUrl)
      .set('Authorization', `Bearer ${tenantA.token}`)
      .set('x-organization-id', tenantA.org.id)
      .expect(200);
    expect(dlRes.headers['x-sensitive-screenshot-warning']).toContain('sensitive content');
    expect(Buffer.from(dlRes.body).toString('utf8')).toBe('png-failure-bytes');

    // 5. Run detail includes HAR entries and Web Vitals
    const detailRes = await request(app)
      .get(`/api/v1/browser-monitors/${monitorId}/runs/${runRes.body.run.id}`)
      .set('Authorization', `Bearer ${tenantA.token}`)
      .set('x-organization-id', tenantA.org.id)
      .expect(200);
    expect(detailRes.body.harEntries).toHaveLength(1);
    expect(detailRes.body.run.webVitals.lcpMs).toBe(700);
  });
});
