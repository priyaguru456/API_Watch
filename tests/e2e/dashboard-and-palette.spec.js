import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const MOCK_ORG = { id: 'org-1', name: 'Acme Corp', slug: 'acme' };
const MOCK_USER = { id: 'user-1', name: 'Alex SRE', email: 'alex@acme.io' };

async function setupMockApi(page) {
  const dashboards = [
    {
      id: 'dash-1',
      name: 'SRE Reliability Command',
      visibility: 'PRIVATE',
      version: 1,
      timeRange: '24h',
      refreshInterval: 0,
      variables: { environment: '', group: '', tag: '', service: '' },
      layout: [
        {
          i: 'w-kpi-1',
          x: 0,
          y: 0,
          w: 3,
          h: 2,
          widgetType: 'kpi',
          title: 'Fleet Availability',
          config: { metric: 'uptime', unit: '%', showSparkline: true },
        },
      ],
    },
  ];
  const shareTokens = [];

  await page.addInitScript(
    ({ org, user }) => {
      localStorage.setItem('apiwatch_auth_token', 'mock-jwt-token');
      localStorage.setItem('apiwatch_user', JSON.stringify(user));
      localStorage.setItem('apiwatch_active_org_id', org.id);
    },
    { org: MOCK_ORG, user: MOCK_USER }
  );

  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();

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
    if (url.includes('/notifications/mute-rules')) {
      return route.fulfill({ json: { muteRules: [] } });
    }
    if (url.includes('/notifications')) {
      return route.fulfill({ json: { notifications: [], unreadCount: 0 } });
    }
    if (url.includes('/services')) {
      return route.fulfill({
        json: {
          services: [
            {
              id: 'svc-1',
              name: 'Payments API',
              environment: 'prod',
              status: 'OPERATIONAL',
              tags: ['core'],
            },
          ],
        },
      });
    }
    if (url.includes('/incidents')) {
      return route.fulfill({ json: { incidents: [], total: 0 } });
    }
    if (url.includes('/dashboards/templates')) {
      return route.fulfill({
        json: {
          templates: [
            {
              id: 'sre',
              name: 'SRE Reliability Command',
              timeRange: '24h',
              refreshInterval: 30,
              layout: dashboards[0].layout,
            },
            {
              id: 'executive',
              name: 'Executive Reliability Summary',
              timeRange: '30d',
              refreshInterval: 60,
              layout: dashboards[0].layout,
            },
            {
              id: 'developer',
              name: 'Developer Service & Deploy View',
              timeRange: '24h',
              refreshInterval: 30,
              layout: dashboards[0].layout,
            },
          ],
        },
      });
    }
    if (url.includes('/dashboards/query')) {
      const body = route.request().postDataJSON();
      const results = (body?.widgets || []).map((w) => ({
        id: w.id,
        widgetType: w.widgetType,
        ok: true,
        data:
          w.widgetType === 'markdown_note'
            ? { content: w.config?.content || 'Note', tone: 'neutral' }
            : { value: 99.98, unit: '%', label: 'Availability', sparkline: [] },
      }));
      return route.fulfill({ json: { results } });
    }
    if (url.includes('/share-tokens') && method === 'POST') {
      const token = 'dsh_playwright_test_token_123';
      shareTokens.push({
        id: 'tok-1',
        label: 'External viewer link',
        tokenPrefix: 'dsh_playwrig',
        isRevoked: false,
      });
      return route.fulfill({ status: 201, json: { token, shareToken: shareTokens[0] } });
    }
    if (url.includes('/share-tokens') && method === 'GET') {
      return route.fulfill({ json: { tokens: shareTokens } });
    }
    if (url.match(/\/dashboards\/dash-\d+$/) && method === 'PATCH') {
      const patch = route.request().postDataJSON();
      const idx = dashboards.findIndex((d) => url.endsWith(d.id));
      if (idx >= 0) {
        dashboards[idx] = { ...dashboards[idx], ...patch, version: dashboards[idx].version + 1 };
        return route.fulfill({ json: { dashboard: dashboards[idx] } });
      }
    }
    if (url.endsWith('/dashboards') && method === 'POST') {
      const body = route.request().postDataJSON();
      const created = {
        id: `dash-${dashboards.length + 1}`,
        name: body.name,
        visibility: body.visibility || 'PRIVATE',
        version: 1,
        timeRange: '24h',
        refreshInterval: 0,
        variables: { environment: '', group: '', tag: '', service: '' },
        layout: dashboards[0].layout,
      };
      dashboards.unshift(created);
      return route.fulfill({ status: 201, json: { dashboard: created } });
    }
    if (url.endsWith('/dashboards') && method === 'GET') {
      return route.fulfill({ json: { dashboards } });
    }
    if (url.includes('/public/dashboards/')) {
      if (url.endsWith('/query')) {
        return route.fulfill({
          json: {
            results: [
              {
                id: 'w-kpi-1',
                widgetType: 'kpi',
                ok: true,
                data: { value: 99.98, unit: '%', label: 'Availability' },
              },
            ],
          },
        });
      }
      return route.fulfill({ json: { dashboard: { ...dashboards[0], readOnly: true } } });
    }
    if (url.includes('/search')) {
      return route.fulfill({
        json: {
          results: {
            services: [
              {
                id: 'svc-1',
                type: 'service',
                title: 'Payments API',
                subtitle: 'prod • OPERATIONAL',
                path: '/services/svc-1',
              },
            ],
            incidents: [],
            dashboards: dashboards.map((d) => ({
              id: d.id,
              type: 'dashboard',
              title: d.name,
              subtitle: `${d.visibility} • v${d.version}`,
              path: `/dashboard?id=${d.id}`,
            })),
            runbooks: [],
            settings: [
              {
                id: 'settings-preferences',
                type: 'settings',
                title: 'User Preferences',
                subtitle: 'Theme, density, timezone',
                path: '/settings?tab=preferences',
              },
            ],
          },
        },
      });
    }
    return route.fulfill({ json: {} });
  });
}

test.describe('Custom Dashboards & Keyboard Navigation', () => {
  test('build, save, share and reopen a dashboard + axe accessibility + perf budget', async ({
    page,
  }) => {
    await setupMockApi(page);

    const start = Date.now();
    await page.goto('/dashboard');
    await expect(page.getByTestId('dashboard-widget-w-kpi-1')).toBeVisible();
    const loadMs = Date.now() - start;
    expect(loadMs).toBeLessThan(10_000);

    // Build: Enter edit mode, add Markdown Note widget, Save
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Add Widget' }).click();
    await page.getByRole('button', { name: /Markdown Note/i }).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Dashboard saved')).toBeVisible();

    // Share: Open Share modal, set ORG visibility, create expiring link
    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByRole('button', { name: 'ORG', exact: true }).click();
    await page.getByRole('button', { name: 'Create Link' }).click();
    const shareUrlInput = page.getByLabel('Generated share link');
    await expect(shareUrlInput).toBeVisible();
    const shareUrl = await shareUrlInput.inputValue();

    // Reopen shared link
    const token = shareUrl.split('/').pop();
    await page.goto(`/share/dashboard/${token}`);
    await expect(page.getByText(/Read-only shared view/i)).toBeVisible();

    // Accessibility check (axe)
    await page.goto('/dashboard');
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .disableRules(['color-contrast']) // Theme colors may vary in headless mode
      .analyze();
    const critical = axeResults.violations.filter((v) => v.impact === 'critical');
    expect(critical).toEqual([]);
  });

  test('command palette navigation by keyboard only', async ({ page }) => {
    await setupMockApi(page);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'SRE Reliability Command' })).toBeVisible();

    // Open Command Palette with Ctrl+K
    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder(/Search services, incidents/i);
    await expect(input).toBeFocused();

    // Type "Services" and navigate with Enter
    await page.keyboard.type('Go to Services');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/services/);

    // Open Shortcuts Help Overlay with '?'
    await page.keyboard.press('Shift+/');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
    await page.keyboard.press('Escape');
  });
});
