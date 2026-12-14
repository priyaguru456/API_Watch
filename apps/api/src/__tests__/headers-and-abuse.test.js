import request from 'supertest';
import { describe, it, expect, beforeEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import { startServer } from '../server.js';

describe('Security Headers, CORS, Cookies, Rate Limits, Timeouts & Error Hygiene', () => {
  let db;
  let app;

  beforeEach(() => {
    db = createMockPrisma();
    app = createApp({ db, authRateLimitMax: 3 });
  });

  it('emits Helmet security headers and strict CSP directives', async () => {
    const res = await request(app).get('/health').expect(200);

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['content-security-policy']).toContain("object-src 'none'");
  });

  it('enforces CORS allowlist for allowed vs disallowed origins', async () => {
    const allowedOrigin = process.env.CORS_ORIGIN?.split(',')[0]?.trim() || 'http://localhost:5173';
    const allowedRes = await request(app).get('/health').set('Origin', allowedOrigin).expect(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe(allowedOrigin);
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const deniedRes = await request(app)
      .get('/health')
      .set('Origin', 'https://evil-attacker.example.com')
      .expect(200);
    expect(deniedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets HttpOnly and SameSite=Lax on refresh_token cookie (and Secure in production)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'cookie-check@example.com',
        password: 'StrongPassword123!',
        name: 'Cookie Checker',
      })
      .expect(201);

    const setCookies = res.headers['set-cookie'] || [];
    const refreshCookie = setCookies.find((c) => c.startsWith('refresh_token='));
    expect(refreshCookie).toBeDefined();
    expect(refreshCookie).toContain('HttpOnly');
    expect(refreshCookie).toContain('SameSite=Lax');

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prodApp = createApp({ db });
      const prodRes = await request(prodApp)
        .post('/api/v1/auth/login')
        .send({
          email: 'cookie-check@example.com',
          password: 'StrongPassword123!',
        })
        .expect(200);
      const prodRefresh = (prodRes.headers['set-cookie'] || []).find((c) =>
        c.startsWith('refresh_token=')
      );
      expect(prodRefresh).toContain('Secure');
      expect(prodRefresh).toContain('HttpOnly');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('enforces 1MB JSON body size limit and returns 413 without stack traces', async () => {
    const oversized = { data: 'A'.repeat(1_200_000) };
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send(oversized)
      .expect(413);

    expect(res.body.success).toBe(false);
    expect(res.body.stack).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/at\s+\w+\s+\(/);
  });

  it('rate limits sensitive auth endpoints (/register, /password-reset/request)', async () => {
    for (let i = 0; i < 3; i += 1) {
      await request(app)
        .post('/api/v1/auth/password-reset/request')
        .send({ email: `user${i}@example.com` });
    }
    const blocked = await request(app)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: 'user4@example.com' })
      .expect(429);

    expect(blocked.body.success).toBe(false);
    expect(blocked.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('configures HTTP server requestTimeout, headersTimeout, and keepAliveTimeout', async () => {
    const instance = await startServer({
      db,
      port: 0,
      host: '127.0.0.1',
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DATABASE_URL: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/apiwatch_test',
        REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6380',
        JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || 'test-access-secret-value-at-least-32-chars',
        JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-value-at-least-32-chars',
      },
    });
    try {
      expect(instance.server.requestTimeout).toBe(30_000);
      expect(instance.server.headersTimeout).toBe(15_000);
      expect(instance.server.keepAliveTimeout).toBe(5_000);
    } finally {
      await instance.stop();
    }
  });

  it('never leaks stack traces on 400, 404, or 500 error responses', async () => {
    const res400 = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: '123' })
      .expect(400);
    expect(res400.body.stack).toBeUndefined();
    expect(JSON.stringify(res400.body)).not.toContain('apps/api/src');

    const res404 = await request(app).get('/api/v1/nonexistent-endpoint').expect(404);
    expect(res404.body.stack).toBeUndefined();
    expect(JSON.stringify(res404.body)).not.toContain('apps/api/src');

    // Trigger 500 via db throwing unexpected error
    const brokenDb = createMockPrisma();
    brokenDb.user.findUnique = async () => {
      throw new Error('Simulated internal database crash at /secret/internal/path.js:42');
    };
    const brokenApp = createApp({ db: brokenDb });
    const res500 = await request(brokenApp)
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: 'Password123!' })
      .expect(500);
    expect(res500.body.stack).toBeUndefined();
    expect(res500.body.error).toBe('Internal Server Error');
    expect(JSON.stringify(res500.body)).not.toContain('/secret/internal/path.js');
  });
});
