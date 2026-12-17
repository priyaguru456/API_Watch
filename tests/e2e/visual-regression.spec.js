import { test, expect } from '@playwright/test';

const API_BASE = process.env.E2E_API_URL || 'http://127.0.0.1:5050/api/v1';

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile', width: 390, height: 844 },
];

const THEMES = ['light', 'dark'];

const AUTH_PAGES = [
  { name: 'dashboard', path: '/dashboard' },
  { name: 'services', path: '/services' },
  { name: 'incidents', path: '/incidents' },
  { name: 'analytics', path: '/analytics' },
  { name: 'status-pages', path: '/status-pages' },
];

async function applyTheme(page, theme) {
  await page.evaluate((t) => {
    localStorage.setItem('apiwatch_theme', t);
    localStorage.setItem('theme', t);
    if (t === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, theme);
  await page.waitForTimeout(150);
}

test.describe('Visual Regression Screenshots (Light & Dark, Desktop & Mobile)', () => {
  test('captures and compares login page across themes and viewports', async ({ page }) => {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/login', { waitUntil: 'networkidle' });
      for (const theme of THEMES) {
        await applyTheme(page, theme);
        await expect(page).toHaveScreenshot(`login-${theme}-${vp.name}.png`, {
          maxDiffPixelRatio: 0.05,
          animations: 'disabled',
        });
      }
    }
  });

  test('captures and compares main authenticated pages across themes and viewports', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const email = `visual-${unique}@apiwatch.local`;
    const password = 'VisualPassword123!';

    // Register a deterministic user for visual snapshots
    const regRes = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        name: 'Visual Tester',
        organizationName: 'Visual Org',
      }),
    });
    expect(regRes.ok).toBe(true);

    await page.goto('/login');
    await page.getByPlaceholder('engineer@company.com').fill(email);
    await page.getByPlaceholder('••••••••').fill(password);
    await page.getByRole('button', { name: /Sign In/i }).click();
    await page.waitForURL('**/dashboard', { timeout: 15_000 });

    for (const pg of AUTH_PAGES) {
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(pg.path, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(800);
        for (const theme of THEMES) {
          await applyTheme(page, theme);
          await expect(page).toHaveScreenshot(`${pg.name}-${theme}-${vp.name}.png`, {
            maxDiffPixelRatio: 0.05,
            animations: 'disabled',
          });
        }
      }
    }
  });
});
