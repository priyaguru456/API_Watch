import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import { LocalDiskObjectStore } from '@apiwatch/shared';
import { postToInternalProbe } from '@apiwatch/ssrf-guard';
import { createBrowserProbeApp } from '../../../browser-probe/src/server.js';
import { executeBrowserMonitorRun } from '../browser/browser-processor.js';

describe('DONE WHEN: Failing login flow opens incident naming step + screenshot & all traffic passes egress policy', () => {
  let targetServer;
  let targetPort;
  let probeServer;
  let probePort;
  let tempDir;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apiwatch-e2e-bm-'));

    targetServer = http.createServer((req, res) => {
      if (req.url === '/auth-redirect') {
        res.writeHead(302, { Location: `http://127.0.0.1:${targetPort}/login` });
        res.end();
        return;
      }
      if (req.url === '/login.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end('window.__loginScriptLoaded = true;');
        return;
      }
      if (req.url === '/login') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!doctype html>
          <html>
            <body>
              <h1>Acme Sign In</h1>
              <form id="f">
                <input id="email" type="text" />
                <input id="pw" type="password" />
                <button id="btn" type="submit">Sign In</button>
              </form>
              <div id="msg"></div>
              <script src="/login.js"></script>
              <script>
                document.getElementById('f').addEventListener('submit', function(e) {
                  e.preventDefault();
                  var pw = document.getElementById('pw').value;
                  if (pw === 'expected-valid-pw') {
                    document.getElementById('msg').innerHTML = '<h2 class="welcome">Welcome!</h2>';
                  } else {
                    document.getElementById('msg').innerHTML = '<p class="err">Invalid credentials</p>';
                  }
                });
              </script>
            </body>
          </html>`);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body>OK</body></html>');
    });

    await new Promise((resolve) => targetServer.listen(0, '127.0.0.1', resolve));
    targetPort = targetServer.address().port;

    const probeApp = createBrowserProbeApp({ allowLoopbackInTest: true });
    probeServer = await new Promise((resolve) => {
      const s = probeApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    probePort = probeServer.address().port;
  });

  afterAll(async () => {
    await new Promise((resolve) => probeServer?.close(() => resolve()));
    await new Promise((resolve) => targetServer?.close(() => resolve()));
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('opens an incident naming step 5 with PNG screenshot and audits all browser requests through egress proxy', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const vault = createVaultService({ db });
    const objectStore = new LocalDiskObjectStore({ rootDir: tempDir, signingSecret: 'e2e-secret' });

    const org = await db.organization.create({
      data: { name: 'E2E Org', slug: `e2e-org-${Date.now()}`, planCode: 'PRO' },
    });
    await db.domainVerification.create({
      data: {
        organizationId: org.id,
        domain: '127.0.0.1',
        verificationMethod: 'DNS_TXT',
        verificationToken: 'tok',
        status: 'VERIFIED',
      },
    });

    const encPw = await vault.encrypt(org.id, 'wrong-password-for-test');
    await db.orgSecret.create({
      data: { organizationId: org.id, name: 'LOGIN_PW', encryptedValue: encPw },
    });

    const baseUrl = `http://127.0.0.1:${targetPort}`;
    const monitor = await db.browserMonitor.create({
      data: {
        organizationId: org.id,
        name: 'Customer Login Flow',
        targetUrl: `${baseUrl}/auth-redirect`,
        failureThreshold: 1,
        secretRefs: ['LOGIN_PW'],
        steps: [
          { action: 'goto', url: `${baseUrl}/auth-redirect`, name: 'Open login via redirect' },
          { action: 'fill', selector: '#email', value: 'user@acme.test', name: 'Enter email' },
          { action: 'fill', selector: '#pw', value: '{{secret.LOGIN_PW}}', name: 'Enter password' },
          { action: 'click', selector: '#btn', name: 'Submit login form' },
          {
            action: 'expectText',
            selector: '.welcome',
            expectedText: 'Welcome!',
            timeoutMs: 1500,
            name: 'Verify dashboard welcome',
          },
        ],
      },
    });

    const result = await executeBrowserMonitorRun(monitor, {
      db,
      vault,
      objectStore,
      probeClient: async (payload) => {
        const res = await postToInternalProbe(`http://127.0.0.1:${probePort}/run`, payload, {
          token: process.env.BROWSER_PROBE_TOKEN || 'apiwatch-dev-browser-probe-token',
          timeoutMs: 30_000,
        });
        expect(res.status).toBe(200);
        return res.body.result;
      },
    });

    // 1. Failing login flow detected at step 5
    expect(result.isSuccess).toBe(false);
    expect(result.failingStep).toBe(5);
    expect(result.failingStepName).toBe('Verify dashboard welcome');

    // 2. Incident opened naming step 5 and linking screenshot
    expect(result.incident).toBeTruthy();
    expect(result.incident.title).toContain('step 5');
    expect(result.incident.title).toContain('Verify dashboard welcome');
    expect(result.incident.metadata.screenshotArtifactId).toBe(result.primaryScreenshotArtifact.id);
    expect(result.incident.metadata.screenshotUrl).toContain(
      `/api/v1/browser-monitors/artifacts/${result.primaryScreenshotArtifact.id}/download`
    );

    // 3. Screenshot stored on disk is a real PNG
    const shotBuf = await objectStore.getObject(result.primaryScreenshotArtifact.storageKey);
    expect(shotBuf.subarray(0, 4).toString('hex')).toBe('89504e47'); // PNG magic bytes

    // 4. Every network request (redirect + /login + /login.js) passed through egress proxy
    expect(result.egressAudit.totalRequests).toBeGreaterThanOrEqual(3);
    expect(result.egressAudit.blockedRequests).toBe(0);
    expect(result.egressAudit.entries.every((e) => e.allowed === true && e.pinnedIp)).toBe(true);
  }, 30_000);
});
