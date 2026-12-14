import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { describe, it, expect, afterEach } from 'vitest';
import {
  createBrowserMonitorSchema,
  redactHar,
  redactBrowserSecrets,
  collectBrowserTargetUrls,
  LocalDiskObjectStore,
  sanitizeObjectKey,
} from '../index.js';

describe('Browser Monitor Shared Schemas & Helpers', () => {
  it('accepts valid declarative browser monitor steps', () => {
    const parsed = createBrowserMonitorSchema.parse({
      name: 'Login Journey',
      targetUrl: 'https://app.example.com/login',
      steps: [
        { action: 'goto', url: 'https://app.example.com/login' },
        { action: 'fill', selector: '#email', value: '{{email}}' },
        { action: 'fill', selector: '#password', value: '{{secret.LOGIN_PASSWORD}}' },
        { action: 'click', selector: 'button[type="submit"]' },
        { action: 'waitForSelector', selector: '.dashboard' },
        { action: 'expectText', selector: 'h1', expectedText: 'Welcome' },
        { action: 'expectVisible', selector: '.nav' },
        { action: 'expectUrl', expectedUrl: '/dashboard' },
        { action: 'screenshot', fullPage: true },
      ],
      secretRefs: ['LOGIN_PASSWORD'],
    });

    expect(parsed.steps).toHaveLength(9);
    expect(parsed.limits.maxSteps).toBe(20);
  });

  it('rejects arbitrary JavaScript / unsupported actions', () => {
    expect(() =>
      createBrowserMonitorSchema.parse({
        name: 'Bad Script',
        targetUrl: 'https://app.example.com',
        steps: [{ action: 'evaluate', script: 'alert(1)' }],
      })
    ).toThrow();
  });

  it('enforces maxSteps limit', () => {
    const steps = Array.from({ length: 6 }, () => ({
      action: 'expectVisible',
      selector: 'body',
    }));
    expect(() =>
      createBrowserMonitorSchema.parse({
        name: 'Too Many Steps',
        targetUrl: 'https://app.example.com',
        steps,
        limits: { maxSteps: 5 },
      })
    ).toThrow();
  });

  it('redacts secrets and auth headers from HAR and text', () => {
    const har = {
      log: {
        version: '1.2',
        entries: [
          {
            request: {
              method: 'POST',
              url: 'https://app.example.com/login?token=abc123&next=/home',
              headers: [
                { name: 'Authorization', value: 'Bearer top-secret-jwt' },
                { name: 'Cookie', value: 'sid=xyz' },
                { name: 'Content-Type', value: 'application/json' },
              ],
              cookies: [{ name: 'sid', value: 'xyz' }],
              queryString: [
                { name: 'token', value: 'abc123' },
                { name: 'next', value: '/home' },
              ],
              postData: {
                mimeType: 'application/json',
                text: '{"password":"my-super-secret-password"}',
              },
            },
            response: {
              status: 200,
              headers: [{ name: 'Set-Cookie', value: 'sid=new' }],
              cookies: [{ name: 'sid', value: 'new' }],
              content: { text: 'Welcome user my-super-secret-password' },
            },
          },
        ],
      },
    };

    const redacted = redactHar(har, ['my-super-secret-password']);
    const entry = redacted.log.entries[0];
    expect(entry.request.url).toContain('token=%5BREDACTED%5D');
    expect(entry.request.headers.find((h) => h.name === 'Authorization').value).toBe('[REDACTED]');
    expect(entry.request.headers.find((h) => h.name === 'Cookie').value).toBe('[REDACTED]');
    expect(entry.request.postData.text).toBe('[REDACTED]');
    expect(entry.response.headers.find((h) => h.name === 'Set-Cookie').value).toBe('[REDACTED]');
    expect(entry.response.content.text).toBe('Welcome user [REDACTED]');
    expect(
      redactBrowserSecrets('pass=my-super-secret-password', ['my-super-secret-password'])
    ).toBe('pass=[REDACTED]');
  });

  it('collects target URLs from monitor and goto steps', () => {
    const urls = collectBrowserTargetUrls('https://app.example.com', [
      { action: 'goto', url: 'https://auth.example.com/login' },
      { action: 'click', selector: '#btn' },
    ]);
    expect(urls).toEqual(['https://app.example.com', 'https://auth.example.com/login']);
  });
});

describe('LocalDiskObjectStore', () => {
  const tempDirs = [];

  afterEach(async () => {
    for (const d of tempDirs.splice(0)) {
      await fs.rm(d, { recursive: true, force: true });
    }
  });

  it('stores, reads, deletes, and rejects path traversal and oversized objects', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apiwatch-store-'));
    tempDirs.push(dir);
    const store = new LocalDiskObjectStore({
      rootDir: dir,
      maxObjectBytes: 100,
      signingSecret: 'test-signing-secret',
    });

    const put = await store.putObject('org-1/run-1/fail.png', Buffer.from('hello-png'));
    expect(put.sizeBytes).toBe(9);
    const read = await store.getObject('org-1/run-1/fail.png');
    expect(read.toString('utf8')).toBe('hello-png');

    await expect(store.putObject('org-1/run-1/big.bin', Buffer.alloc(200))).rejects.toThrow(
      /exceeds maximum allowed/
    );
    expect(() => sanitizeObjectKey('../etc/passwd')).toThrow();

    const deleted = await store.deleteObject('org-1/run-1/fail.png');
    expect(deleted).toBe(true);
    expect(await store.getObject('org-1/run-1/fail.png')).toBeNull();
  });

  it('generates and verifies HMAC signed download URLs', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apiwatch-store-'));
    tempDirs.push(dir);
    const store = new LocalDiskObjectStore({
      rootDir: dir,
      signingSecret: 'test-signing-secret',
    });

    const signed = store.signDownloadUrl({
      artifactId: 'art-1',
      organizationId: 'org-1',
      expiresInSeconds: 120,
    });
    expect(signed.url).toContain('/api/v1/browser-monitors/artifacts/art-1/download');

    const ok = store.verifyDownloadSignature({
      artifactId: 'art-1',
      organizationId: 'org-1',
      expiresAt: signed.expiresAt,
      signature: signed.signature,
    });
    expect(ok.valid).toBe(true);

    const wrongOrg = store.verifyDownloadSignature({
      artifactId: 'art-1',
      organizationId: 'org-2',
      expiresAt: signed.expiresAt,
      signature: signed.signature,
    });
    expect(wrongOrg.valid).toBe(false);

    const expired = store.verifyDownloadSignature({
      artifactId: 'art-1',
      organizationId: 'org-1',
      expiresAt: Math.floor(Date.now() / 1000) - 10,
      signature: signed.signature,
    });
    expect(expired.valid).toBe(false);
  });
});
