import { test, expect } from '@playwright/test';
import { ROUTES } from '../../apps/web/src/constants/routes.js';

const API_BASE = process.env.PLAYWRIGHT_API_URL || 'http://127.0.0.1:5000/api/v1';

// Static authenticated routes (excluding parameterized detail routes and public/auth routes)
const AUTHENTICATED_ROUTES = [
  ROUTES.DASHBOARD,
  ROUTES.SERVICES,
  ROUTES.DEPENDENCIES,
  ROUTES.WORKFLOWS,
  ROUTES.WORKFLOW_BUILDER,
  ROUTES.AUTOMATIONS,
  ROUTES.AUTOMATION_BUILDER,
  ROUTES.STUDIO,
  ROUTES.MONITORING,
  ROUTES.INCIDENTS,
  ROUTES.POSTMORTEMS,
  ROUTES.INSIGHTS,
  ROUTES.ANALYTICS,
  ROUTES.AI_USAGE,
  ROUTES.SLOS,
  ROUTES.ANOMALIES,
  ROUTES.STATUS_PAGES,
  ROUTES.ALERTING,
  ROUTES.LOGS,
  ROUTES.TRACES,
  ROUTES.DEPLOYMENTS,
  ROUTES.USAGE,
  ROUTES.SETTINGS,
  ROUTES.FORBIDDEN,
];

test.describe('Authenticated Routes Real-Stack Smoke Test', () => {
  test('registers a real user, visits every authenticated route, and verifies zero console/request errors', async ({
    page,
    request,
  }) => {
    const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const email = `smoke-${uniqueId}@apiwatch.local`;
    const password = 'SmokeTestPassword123!';

    // Verify API is reachable and register a fresh user + org on the real stack
    const regRes = await request.post(`${API_BASE}/auth/register`, {
      data: {
        email,
        password,
        name: 'Smoke Test User',
        organizationName: `Smoke Org ${uniqueId}`,
      },
    });
    expect(regRes.ok(), `Expected /auth/register to succeed, got ${regRes.status()}`).toBe(true);
    const regBody = await regRes.json();
    const accessToken = regBody.accessToken;
    const user = regBody.user;
    const orgId = regBody.organization?.id || user?.organizations?.[0]?.id;
    expect(accessToken).toBeTruthy();

    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(`[${page.url()}] ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(`[${page.url()}] ${err.message}`);
    });
    page.on('requestfailed', (req) => {
      // Ignore SSE streams and in-flight requests aborted by rapid route navigation
      const url = req.url();
      const errorText = req.failure()?.errorText || '';
      if (
        url.includes('/events/stream') ||
        url.includes('/api/v1/events') ||
        errorText === 'net::ERR_ABORTED'
      ) {
        return;
      }
      failedRequests.push(`[${page.url()}] FAILED ${req.method()} ${url}: ${errorText}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 500) {
        failedRequests.push(`[${page.url()}] HTTP ${res.status()} ${res.url()}`);
      }
    });

    // Seed auth session in localStorage before navigating
    await page.addInitScript(
      ({ token, authUser, activeOrgId }) => {
        localStorage.setItem('apiwatch_auth_token', token);
        localStorage.setItem('apiwatch_user', JSON.stringify(authUser));
        if (activeOrgId) {
          localStorage.setItem('apiwatch_active_org_id', activeOrgId);
        }
      },
      { token: accessToken, authUser: user, activeOrgId: orgId }
    );

    // Visit every authenticated route
    for (const routePath of AUTHENTICATED_ROUTES) {
      await page.goto(routePath, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(250);

      const bodyText = await page.locator('body').innerText();
      expect(bodyText.trim().length, `Route ${routePath} rendered empty body`).toBeGreaterThan(0);
      expect(bodyText, `Route ${routePath} triggered AppErrorBoundary`).not.toContain(
        'Something went wrong'
      );
    }

    // Verify 404 route renders NotFoundPage
    await page.goto('/non-existent-route-smoke-check', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('404 Not Found')).toBeVisible();

    // Verify 390px mobile viewport on Dashboard & Monitoring
    await page.setViewportSize({ width: 390, height: 844 });
    for (const mobileRoute of [ROUTES.DASHBOARD, ROUTES.MONITORING, ROUTES.SERVICES]) {
      await page.goto(mobileRoute, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 4
      );
      expect(overflow, `Horizontal overflow detected at 390px on ${mobileRoute}`).toBe(false);
    }

    expect(pageErrors, `Page errors:\n${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Console errors:\n${consoleErrors.join('\n')}`).toEqual([]);
    expect(failedRequests, `Failed requests:\n${failedRequests.join('\n')}`).toEqual([]);
  });
});
