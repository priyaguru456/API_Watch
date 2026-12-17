import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';

function parseCookies(setCookieHeaders = []) {
  const cookies = {};
  for (const header of setCookieHeaders) {
    const parts = header.split(';').map((p) => p.trim());
    const [nameVal, ...attrs] = parts;
    const eqIdx = nameVal.indexOf('=');
    const name = nameVal.slice(0, eqIdx);
    const value = nameVal.slice(eqIdx + 1);
    cookies[name] = {
      value,
      raw: header,
      httpOnly: attrs.some((a) => a.toLowerCase() === 'httponly'),
      secure: attrs.some((a) => a.toLowerCase() === 'secure'),
      sameSite: attrs
        .find((a) => a.toLowerCase().startsWith('samesite='))
        ?.split('=')[1]
        ?.toLowerCase(),
      path: attrs.find((a) => a.toLowerCase().startsWith('path='))?.split('=')[1],
    };
  }
  return cookies;
}

describe('Auth Cookies, CSRF Flow, CORS & Token Refresh', () => {
  let db;
  let app;

  beforeEach(() => {
    db = createMockPrisma();
    app = createApp({ db });
  });

  it('sets httpOnly, SameSite=Lax cookies on register/login, and Secure outside dev', async () => {
    const email = `cookie-${crypto.randomBytes(4).toString('hex')}@example.com`;
    const password = 'Str0ng!Password#2026';

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password, name: 'Cookie Tester' })
      .expect(201);

    const devCookies = parseCookies(regRes.headers['set-cookie']);
    expect(devCookies.refresh_token).toBeDefined();
    expect(devCookies.refresh_token.httpOnly).toBe(true);
    expect(devCookies.refresh_token.sameSite).toBe('lax');
    expect(devCookies.refresh_token.path).toBe('/');
    expect(devCookies.refresh_token.secure).toBe(false);

    expect(devCookies.csrf_token).toBeDefined();
    expect(devCookies.csrf_token.httpOnly).toBe(false);
    expect(devCookies.csrf_token.sameSite).toBe('lax');
    expect(devCookies.csrf_token.secure).toBe(false);

    // Simulate production environment -> Secure flag MUST be set
    const origNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);
      const prodCookies = parseCookies(loginRes.headers['set-cookie']);
      expect(prodCookies.refresh_token.httpOnly).toBe(true);
      expect(prodCookies.refresh_token.secure).toBe(true);
      expect(prodCookies.refresh_token.sameSite).toBe('lax');
      expect(prodCookies.csrf_token.secure).toBe(true);
    } finally {
      process.env.NODE_ENV = origNodeEnv;
    }
  });

  it('enforces CSRF double-submit cookie on refresh & logout, and rotates refresh tokens', async () => {
    const email = `csrf-${crypto.randomBytes(4).toString('hex')}@example.com`;
    const password = 'Str0ng!Password#2026';

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password, name: 'CSRF Tester' })
      .expect(201);

    const cookies = parseCookies(regRes.headers['set-cookie']);
    const refresh1 = cookies.refresh_token.value;
    const csrf1 = cookies.csrf_token.value;

    // 1. Missing CSRF header -> 403
    const missingCsrf = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${refresh1}`, `csrf_token=${csrf1}`])
      .expect(403);
    expect(missingCsrf.body.error).toContain('CSRF');

    // 2. Mismatched CSRF header -> 403
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${refresh1}`, `csrf_token=${csrf1}`])
      .set('x-csrf-token', 'wrong-token')
      .expect(403);

    // 3. Valid CSRF -> 200 + rotated tokens
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${refresh1}`, `csrf_token=${csrf1}`])
      .set('x-csrf-token', csrf1)
      .expect(200);

    expect(refreshRes.body.accessToken).toBeTruthy();
    expect(refreshRes.body.csrfToken).toBeTruthy();
    const rotatedCookies = parseCookies(refreshRes.headers['set-cookie']);
    const refresh2 = rotatedCookies.refresh_token.value;
    const csrf2 = rotatedCookies.csrf_token.value;
    expect(refresh2).not.toBe(refresh1);

    // 4. New access token works
    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshRes.body.accessToken}`)
      .expect(200);

    // 5. Reusing old refresh token is rejected (401)
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${refresh1}`, `csrf_token=${csrf1}`])
      .set('x-csrf-token', csrf1)
      .expect(401);

    // 6. Logout with valid CSRF succeeds (using fresh login)
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    const loginCookies = parseCookies(loginRes.headers['set-cookie']);
    await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', [
        `refresh_token=${loginCookies.refresh_token.value}`,
        `csrf_token=${loginCookies.csrf_token.value}`,
      ])
      .set('x-csrf-token', loginCookies.csrf_token.value)
      .expect(200);
  });

  it('handles CORS preflight & credentials between Vite dev server (localhost:5173) and API', async () => {
    const preflight = await request(app)
      .options('/api/v1/services')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set(
        'Access-Control-Request-Headers',
        'Content-Type, Authorization, X-Organization-Id, X-CSRF-Token'
      )
      .expect(204);

    expect(preflight.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');
    expect(preflight.headers['access-control-allow-headers']).toContain('X-CSRF-Token');
    expect(preflight.headers['access-control-allow-headers']).toContain('X-Organization-Id');

    const res = await request(app)
      .get('/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');

    // Disallowed origin does not receive matching ACAO
    const evilRes = await request(app)
      .get('/health')
      .set('Origin', 'https://evil.example.com')
      .expect(200);
    expect(evilRes.headers['access-control-allow-origin']).not.toBe('https://evil.example.com');
  });
});
