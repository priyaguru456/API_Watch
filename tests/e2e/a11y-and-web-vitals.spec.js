import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const MOCK_ORG = { id: 'org-1', name: 'Acme Corp', slug: 'acme' };
const MOCK_USER = { id: 'user-1', name: 'Alex SRE', email: 'alex@acme.io', role: 'OWNER' };

const MAIN_PAGES = [
  '/dashboard',
  '/services',
  '/monitoring',
  '/incidents',
  '/slos',
  '/analytics',
  '/status-pages',
  '/alerting',
  '/settings',
];

async function setupMockApi(page) {
  await page.addInitScript(
    ({ org, user }) => {
      localStorage.setItem('apiwatch_access_token', 'mock-jwt-token');
      localStorage.setItem('apiwatch_user', JSON.stringify(user));
      localStorage.setItem('apiwatch_org', JSON.stringify(org));
    },
    { org: MOCK_ORG, user: MOCK_USER }
  );

  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/me')) {
      return route.fulfill({ json: { user: MOCK_USER, organizations: [MOCK_ORG] } });
    }
    if (url.includes('/preferences')) {
      return route.fulfill({
        json: {
          preferences: {
            theme: 'dark',
            density: 'comfortable',
            timezone: 'UTC',
            defaultTimeRange: '24h',
            reducedMotion: 'system',
          },
        },
      });
    }
    if (url.includes('/services')) {
      return route.fulfill({ json: { services: [], total: 0 } });
    }
    if (url.includes('/incidents')) {
      return route.fulfill({ json: { incidents: [], total: 0 } });
    }
    if (url.includes('/slos')) {
      return route.fulfill({ json: { slos: [] } });
    }
    if (url.includes('/status-pages')) {
      return route.fulfill({ json: { statusPages: [] } });
    }
    if (url.includes('/alerting')) {
      return route.fulfill({ json: { channels: [], rules: [], policies: [] } });
    }
    if (url.includes('/dashboards/templates')) {
      return route.fulfill({ json: { templates: [] } });
    }
    if (url.includes('/dashboards')) {
      return route.fulfill({ json: { dashboards: [] } });
    }
    if (url.includes('/notifications')) {
      return route.fulfill({ json: { notifications: [], unreadCount: 0, muteRules: [] } });
    }
    return route.fulfill({ json: {} });
  });
}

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
  await page.waitForTimeout(100);
}

test.use({ serviceWorkers: 'block' });

test.describe('Frontend Accessibility (Axe) & Web Vitals Budget', () => {
  test('passes axe WCAG 2A/2AA checks on /login in both light and dark themes', async ({
    page,
  }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Welcome back/i }).waitFor({ state: 'visible' });
    for (const theme of ['light', 'dark']) {
      await applyTheme(page, theme);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .disableRules(['color-contrast'])
        .analyze();
      const severe = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      );
      if (severe.length > 0) {
        console.warn(
          `[axe] /login (${theme}) severe violations:`,
          JSON.stringify(
            severe.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length }))
          )
        );
      }
      expect(severe, `Axe violations on /login (${theme})`).toEqual([]);
    }
  });

  for (const routePath of MAIN_PAGES) {
    test(`passes axe WCAG 2A/2AA checks on ${routePath} in both light and dark themes`, async ({
      page,
    }) => {
      await setupMockApi(page);
      await page.goto(routePath, { waitUntil: 'domcontentloaded' });
      await page
        .locator('main')
        .first()
        .waitFor({ state: 'visible', timeout: 10000 })
        .catch(() => {});
      await page.waitForTimeout(300);
      for (const theme of ['light', 'dark']) {
        await applyTheme(page, theme);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa'])
          .disableRules(['color-contrast'])
          .analyze();
        const severe = results.violations.filter(
          (v) => v.impact === 'critical' || v.impact === 'serious'
        );
        if (severe.length > 0) {
          console.warn(
            `[axe] ${routePath} (${theme}) severe violations:`,
            JSON.stringify(
              severe.map((v) => ({
                id: v.id,
                impact: v.impact,
                help: v.help,
                nodes: v.nodes.length,
              }))
            )
          );
        }
        expect(severe, `Axe violations on ${routePath} (${theme})`).toEqual([]);
      }
    });
  }

  test('meets Web Vitals budget on /dashboard (TTFB, FCP, CLS)', async ({ page }) => {
    await setupMockApi(page);
    await page.addInitScript(() => {
      window.__webVitals = { cls: 0, lcp: 0 };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__webVitals.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        if (entries.length) {
          window.__webVitals.lcp = entries[entries.length - 1].startTime;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    });

    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    const vitals = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const fcpEntry = performance.getEntriesByName('first-contentful-paint')[0];
      return {
        ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
        fcpMs: fcpEntry ? Math.round(fcpEntry.startTime) : 0,
        lcpMs: Math.round(window.__webVitals?.lcp || 0),
        cls: Number((window.__webVitals?.cls || 0).toFixed(4)),
      };
    });

    console.info('[web-vitals] /dashboard:', JSON.stringify(vitals));
    expect(vitals.ttfbMs).toBeLessThan(1500);
    expect(vitals.fcpMs).toBeLessThan(3500);
    expect(vitals.lcpMs).toBeLessThan(4500);
    expect(vitals.cls).toBeLessThan(0.1);
  });
});
