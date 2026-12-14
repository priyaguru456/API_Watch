import { test, expect } from '@playwright/test';

const API_BASE = process.env.VITE_API_BASE_URL || 'http://127.0.0.1:5000/api/v1';

const AUTHENTICATED_STATIC_ROUTES = [
  '/dashboard',
  '/services',
  '/monitoring',
  '/deployments',
  '/dependencies',
  '/logs',
  '/traces',
  '/workflows',
  '/workflows/builder',
  '/automations',
  '/automations/builder',
  '/studio',
  '/slos',
  '/anomalies',
  '/status-pages',
  '/incidents',
  '/postmortems',
  '/insights',
  '/analytics',
  '/ai-usage',
  '/alerting',
  '/usage',
  '/settings',
  '/403',
];

test.describe('Authenticated Routes Smoke Test (Real Stack)', () => {
  test('registers/logs in on real API and visits every authenticated route with zero console or request errors', async ({
    page,
  }) => {
    const consoleErrors = [];
    const pageErrors = [];
    const failedResponses = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err));
    });
    page.on('response', (res) => {
      const status = res.status();
      const url = res.url();
      if (status >= 400 && !url.includes('/non-existent-smoke-404')) {
        failedResponses.push(`${status} ${res.request().method()} ${url}`);
      }
    });

    // 1. Register a fresh test user on the real backend via /register
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const email = `smoke-${unique}@apiwatch.local`;
    const password = 'SmokeTestPassword123!';

    await page.goto('/register');
    await page.fill('#name', 'Smoke Tester');
    await page.fill('#organizationName', `Smoke Org ${unique}`);
    await page.fill('#email', email);
    await page.fill('#password', password);
    await page.click('button[type="submit"]');

    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await expect(page.locator('main')).toBeVisible();

    // 2. Visit every authenticated route and wait for network settle
    for (const routePath of AUTHENTICATED_STATIC_ROUTES) {
      await page.goto(routePath, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(400);
      await expect(page.locator('main')).toBeVisible();
      // Ensure error boundary did not trigger
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    }

    // 3. Verify unknown path renders 404 NotFoundPage
    await page.goto('/non-existent-smoke-404', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('404 Not Found')).toBeVisible();

    // 4. Verify responsive 390px viewport on /monitoring
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/monitoring', { waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('Open navigation menu')).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(failedResponses, `Failed HTTP responses: ${failedResponses.join('\n')}`).toEqual([]);

    // Keep API_BASE referenced cleanly
    expect(API_BASE).toContain('http');
  });
});
