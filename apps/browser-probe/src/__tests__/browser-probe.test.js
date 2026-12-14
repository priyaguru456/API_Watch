import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createEgressProxy } from '../egress-proxy.js';
import { runDeclarativeBrowserJourney } from '../runner.js';

describe('Browser Probe Egress Proxy & Declarative Runner', () => {
  let targetServer;
  let targetPort;

  beforeAll(async () => {
    targetServer = http.createServer((req, res) => {
      if (req.url === '/app.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end('console.error("simulated-console-err"); window.__appReady = true;');
        return;
      }
      if (req.url === '/redirect-to-metadata') {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
        return;
      }
      if (req.url === '/slow') {
        setTimeout(() => {
          if (!res.destroyed) {
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end('<html><body>Finally loaded</body></html>');
          }
        }, 5000);
        return;
      }
      if (req.url === '/login' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Set-Cookie': 'session=super-secret-cookie; HttpOnly',
        });
        res.end(`<!doctype html>
          <html>
            <head><title>Login</title></head>
            <body>
              <h1>Sign In</h1>
              <form id="login-form">
                <input id="email" type="text" />
                <input id="password" type="password" />
                <button id="submit" type="submit">Log In</button>
              </form>
              <div id="status"></div>
              <script src="/app.js"></script>
              <script>
                document.getElementById('login-form').addEventListener('submit', function(e) {
                  e.preventDefault();
                  var pw = document.getElementById('password').value;
                  if (pw === 'correct-horse-battery') {
                    history.pushState({}, '', '/dashboard');
                    document.getElementById('status').innerHTML = '<h2 class="welcome">Welcome back</h2>';
                  } else {
                    document.getElementById('status').innerHTML = '<div class="error">Invalid credentials</div>';
                  }
                });
              </script>
            </body>
          </html>`);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body><h1>Home</h1></body></html>');
    });

    await new Promise((resolve) => targetServer.listen(0, '127.0.0.1', resolve));
    targetPort = targetServer.address().port;
  });

  afterAll(async () => {
    await new Promise((resolve) => targetServer?.close(() => resolve()));
  });

  it('egress proxy blocks private, loopback, and metadata addresses for HTTP and CONNECT', async () => {
    const proxy = await createEgressProxy({ allowLoopbackInTest: false });
    try {
      // HTTP request to metadata IP
      const metaRes = await new Promise((resolve, reject) => {
        const req = http.request(
          {
            host: '127.0.0.1',
            port: proxy.port,
            method: 'GET',
            path: 'http://169.254.169.254/latest/meta-data/',
          },
          (res) => {
            let body = '';
            res.on('data', (c) => (body += c));
            res.on('end', () => resolve({ status: res.statusCode, body }));
          }
        );
        req.on('error', reject);
        req.end();
      });
      expect(metaRes.status).toBe(403);
      expect(metaRes.body).toContain('SSRF/Egress Blocked');

      // CONNECT tunnel to 127.0.0.1:5432 (postgres)
      const connectRes = await new Promise((resolve, reject) => {
        const req = http.request({
          host: '127.0.0.1',
          port: proxy.port,
          method: 'CONNECT',
          path: '127.0.0.1:5432',
        });
        req.on('connect', (res, socket) => {
          socket.destroy();
          resolve({ status: res.statusCode });
        });
        req.on('response', (res) => {
          resolve({ status: res.statusCode });
        });
        req.on('error', reject);
        req.end();
      });
      expect(connectRes.status).toBe(403);
      expect(proxy.getAudit().blockedRequests).toBe(2);
    } finally {
      await proxy.close();
    }
  });

  it('executes a passing declarative login journey with Web Vitals, trace, redacted HAR, and egress audit', async () => {
    const baseUrl = `http://127.0.0.1:${targetPort}`;
    const result = await runDeclarativeBrowserJourney(
      {
        targetUrl: `${baseUrl}/login`,
        variables: { email: 'alice@example.com' },
        secrets: { LOGIN_PW: 'correct-horse-battery' },
        screenshotOnSuccess: false,
        steps: [
          { action: 'goto', url: `${baseUrl}/login`, name: 'Open login page' },
          { action: 'fill', selector: '#email', value: '{{email}}', name: 'Enter email' },
          {
            action: 'fill',
            selector: '#password',
            value: '{{secret.LOGIN_PW}}',
            name: 'Enter password',
          },
          { action: 'click', selector: '#submit', name: 'Click submit' },
          {
            action: 'expectText',
            selector: '.welcome',
            expectedText: 'Welcome back',
            name: 'Verify welcome',
          },
          { action: 'expectUrl', expectedUrl: '/dashboard', name: 'Verify dashboard URL' },
        ],
      },
      { allowLoopbackInTest: true }
    );

    expect(result.isSuccess).toBe(true);
    expect(result.status).toBe('SUCCESS');
    expect(result.stepResults).toHaveLength(6);
    expect(result.egressAudit.totalRequests).toBeGreaterThanOrEqual(2); // /login + /app.js
    expect(result.egressAudit.blockedRequests).toBe(0);
    expect(result.consoleErrors.some((e) => e.text.includes('simulated-console-err'))).toBe(true);
    expect(result.webVitals.ttfbMs).toBeTypeOf('number');
    expect(result.traceBase64).toBeTruthy();
    expect(result.harBase64).toBeTruthy();

    // Verify HAR redacts Set-Cookie and secret values
    const harStr = Buffer.from(result.harBase64, 'base64').toString('utf8');
    expect(harStr).not.toContain('super-secret-cookie');
    expect(harStr).not.toContain('correct-horse-battery');
  }, 30_000);

  it('captures failure screenshot and failing step details on failed login assertion', async () => {
    const baseUrl = `http://127.0.0.1:${targetPort}`;
    const result = await runDeclarativeBrowserJourney(
      {
        targetUrl: `${baseUrl}/login`,
        secrets: { LOGIN_PW: 'wrong-password-123' },
        steps: [
          { action: 'goto', url: `${baseUrl}/login`, name: 'Open login page' },
          { action: 'fill', selector: '#email', value: 'alice@example.com', name: 'Enter email' },
          {
            action: 'fill',
            selector: '#password',
            value: '{{secret.LOGIN_PW}}',
            name: 'Enter password',
          },
          { action: 'click', selector: '#submit', name: 'Submit login' },
          {
            action: 'expectText',
            selector: '.welcome',
            expectedText: 'Welcome back',
            timeoutMs: 1500,
            name: 'Verify dashboard welcome',
          },
        ],
      },
      { allowLoopbackInTest: true }
    );

    expect(result.isSuccess).toBe(false);
    expect(result.status).toBe('FAILED');
    expect(result.failingStep).toBe(5);
    expect(result.failingStepName).toBe('Verify dashboard welcome');
    const step5 = result.stepResults[4];
    expect(step5.selector).toBe('.welcome');
    expect(step5.expectedText).toBe('Welcome back');
    expect(step5.screenshotBase64).toBeTruthy();
    expect(result.errorMessage).not.toContain('wrong-password-123');
  }, 30_000);

  it('blocks redirect to cloud metadata IP via egress proxy', async () => {
    const baseUrl = `http://127.0.0.1:${targetPort}`;
    const result = await runDeclarativeBrowserJourney(
      {
        targetUrl: `${baseUrl}/redirect-to-metadata`,
        steps: [
          { action: 'goto', url: `${baseUrl}/redirect-to-metadata`, name: 'Follow redirect' },
        ],
      },
      { allowLoopbackInTest: true }
    );

    expect(result.isSuccess).toBe(false);
    expect(result.egressAudit.blockedRequests).toBeGreaterThanOrEqual(1);
    expect(
      result.egressAudit.entries.some((e) => !e.allowed && e.target.includes('169.254.169.254'))
    ).toBe(true);
  }, 30_000);

  it('enforces per-run kill timer when maxDurationMs is exceeded', async () => {
    const baseUrl = `http://127.0.0.1:${targetPort}`;
    const result = await runDeclarativeBrowserJourney(
      {
        targetUrl: `${baseUrl}/slow`,
        limits: { maxDurationMs: 2000 },
        steps: [{ action: 'goto', url: `${baseUrl}/slow`, name: 'Load slow page' }],
      },
      { allowLoopbackInTest: true }
    );

    expect(result.isSuccess).toBe(false);
    expect(result.status).toBe('TIMED_OUT');
  }, 30_000);
});
