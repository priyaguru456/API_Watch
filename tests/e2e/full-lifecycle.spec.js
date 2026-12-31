import { test, expect } from '@playwright/test';

const API_BASE = process.env.E2E_API_URL || 'http://127.0.0.1:5050/api/v1';
const TARGET_URL = process.env.E2E_TARGET_URL || 'http://127.0.0.1:19101';
const WEBHOOK_URL = process.env.E2E_WEBHOOK_URL || 'http://127.0.0.1:19102';

test.describe('Full-Stack Lifecycle E2E (Postgres + Redis 6380 + API + Worker + Web)', () => {
  test('complete monitoring, incident, webhook, recovery, SSE, RBAC VIEWER, and multi-tenant isolation lifecycle', async ({
    browser,
    page,
  }) => {
    test.setTimeout(240_000);
    page.setDefaultTimeout(15_000);

    // Ensure controllable target starts healthy
    await fetch(`${TARGET_URL}/__control/recover`, { method: 'POST' });

    const logStep = (msg) => {
      console.info(`[E2E] ${new Date().toISOString()} ${msg}`);
    };

    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ownerEmail = `owner-${unique}@apiwatch.local`;
    const viewerEmail = `viewer-${unique}@apiwatch.local`;
    const orgBEmail = `orgb-${unique}@apiwatch.local`;
    const password = 'LifecyclePassword123!';
    const serviceName = `E2E Target ${unique}`;

    // 1. Register Owner + Org A via UI
    logStep('Step 1: Register Owner + Org A');
    await page.goto('/register');
    await page.getByPlaceholder('Jane Doe').fill('Owner User');
    await page.getByPlaceholder('Acme Observability').fill(`Org A ${unique}`);
    await page.getByPlaceholder('engineer@company.com').fill(ownerEmail);
    await page.getByPlaceholder('At least 8 characters').fill(password);
    await page.getByRole('button', { name: /Create Workspace/i }).click();
    await page.waitForURL('**/dashboard', { timeout: 15_000 });

    // 2. Create a second Organization via OrgSwitcher UI, then switch back to Org A
    logStep('Step 2: Create second Org');
    await page.getByRole('button', { name: new RegExp(`Org A ${unique}`) }).click();
    await page.getByRole('button', { name: /Create Organization/i }).click();
    await page.getByPlaceholder('New org name...').fill(`Org Secondary ${unique}`);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/orgs') && r.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Create', exact: true }).click(),
    ]);
    await expect(
      page.getByRole('button', { name: new RegExp(`Org Secondary ${unique}`) })
    ).toBeVisible({
      timeout: 10_000,
    });
    // Switch back to Org A
    await page.getByRole('button', { name: new RegExp(`Org Secondary ${unique}`) }).click();
    await page.getByRole('button', { name: new RegExp(`Org A ${unique}`) }).click();

    // 3. Configure Webhook Alert Channel & Rule in /alerting
    logStep('Step 3: Configure Webhook Alert Channel & Rule');
    await page.goto('/alerting');
    await page.getByRole('button', { name: /Add Notification Channel/i }).click();
    await page.getByPlaceholder('e.g. #ops-critical-alerts').fill(`E2E Webhook ${unique}`);
    await page.locator('select').selectOption('WEBHOOK');
    await page
      .getByPlaceholder('https://hooks.slack.com/services/...')
      .fill(`${WEBHOOK_URL}/webhook`);
    await page.locator('form').getByRole('button', { name: 'Add Channel', exact: true }).click();
    await expect(page.getByText(`E2E Webhook ${unique}`)).toBeVisible({ timeout: 10_000 });

    // Switch to Rules tab and create an alert rule
    await page.getByRole('button', { name: /Alert Rules/i }).click();
    await page.getByRole('button', { name: /Create Alert Rule/i }).click();
    await page
      .getByPlaceholder('e.g. Page On-Call on Production Outage')
      .fill(`E2E Rule ${unique}`);
    await page.locator('form').getByRole('button', { name: 'SEV3' }).click();
    await page.locator('form').getByRole('button', { name: 'Create Rule', exact: true }).click();
    await expect(page.getByText(`E2E Rule ${unique}`)).toBeVisible({ timeout: 10_000 });

    // 4. Create Service pointing at controllable local target (using SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST=true)
    logStep('Step 4: Create Service');
    await page.goto('/services');
    await page.getByRole('button', { name: /Add Service/i }).click();
    await page.getByPlaceholder('e.g. Payments Gateway API').fill(serviceName);
    await page.getByPlaceholder('https://api.example.com/health').fill(`${TARGET_URL}/health`);
    // Set failureThreshold=1 and successThreshold=1 so 1 fail opens incident and 1 pass resolves it
    await page.locator('input[min="1"][max="10"]').nth(0).fill('1');
    await page.locator('input[min="1"][max="10"]').nth(1).fill('1');
    await page.getByRole('button', { name: /Create Service|Save Service/i }).click();
    await expect(page.getByText(serviceName)).toBeVisible({ timeout: 10_000 });

    // Grab serviceId from API for later cross-tenant check
    const ownerToken = await page.evaluate(() => localStorage.getItem('apiwatch_auth_token'));
    const orgAId = await page.evaluate(() => localStorage.getItem('apiwatch_active_org_id'));
    const svcListRes = await fetch(`${API_BASE}/services`, {
      headers: { Authorization: `Bearer ${ownerToken}`, 'X-Organization-Id': orgAId },
    });
    const svcListJson = await svcListRes.json();
    const createdService = svcListJson.services.find((s) => s.name === serviceName);
    expect(createdService).toBeTruthy();
    const serviceId = createdService.id;

    // Wait for initial healthy check to complete (~2-10s)
    await expect
      .poll(
        async () => {
          const r = await fetch(`${API_BASE}/services/${serviceId}/checks`, {
            headers: { Authorization: `Bearer ${ownerToken}`, 'X-Organization-Id': orgAId },
          });
          const j = await r.json();
          return j.checks?.length || 0;
        },
        { timeout: 30_000, intervals: [3000] }
      )
      .toBeGreaterThan(0);

    // 5. Navigate to /dashboard, watch SSE refetch without page reload when target fails
    logStep('Step 5: Dashboard SSE + Fail Target');
    await page.goto('/dashboard');
    let sseTriggeredServicesRefetch = false;
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/services') && req.method() === 'GET') {
        sseTriggeredServicesRefetch = true;
      }
    });

    // Make controllable target fail!
    await fetch(`${TARGET_URL}/__control/fail`, { method: 'POST' });

    // Wait for worker to detect failure (next 60s bucket), open incident, deliver webhook, and emit SSE
    await expect
      .poll(
        async () => {
          const r = await fetch(`${API_BASE}/incidents`, {
            headers: { Authorization: `Bearer ${ownerToken}`, 'X-Organization-Id': orgAId },
          });
          const j = await r.json();
          return (j.incidents || []).find(
            (i) => i.serviceId === serviceId && i.status !== 'RESOLVED'
          );
        },
        { timeout: 85_000, intervals: [4000] }
      )
      .toBeTruthy();

    // Verify SSE updated dashboard (triggered automatic query invalidation without reload)
    expect(sseTriggeredServicesRefetch).toBe(true);

    // Verify local webhook receiver received at least 1 webhook
    await expect
      .poll(
        async () => {
          const r = await fetch(`${WEBHOOK_URL}/__received`);
          const j = await r.json();
          return j.count;
        },
        { timeout: 20_000, intervals: [1000] }
      )
      .toBeGreaterThan(0);

    // 6. Open /incidents in UI, see incident open, and Acknowledge it
    logStep('Step 6: Acknowledge incident in UI');
    await page.goto('/incidents');
    const incidentRow = page.locator('tr', { hasText: serviceName }).first();
    await expect(incidentRow).toBeVisible({ timeout: 10_000 });
    await expect(incidentRow.getByText('DETECTED')).toBeVisible();
    const incidentLinkHref = await incidentRow.locator('a').first().getAttribute('href');
    const incidentId = incidentLinkHref.split('/').pop();

    await incidentRow.getByRole('button', { name: /Acknowledge/i }).click();
    await expect(incidentRow.getByText('ACKNOWLEDGED')).toBeVisible({ timeout: 10_000 });

    // 7. Restore target -> wait for worker recovery & incident resolution
    logStep('Step 7: Restore Target + Wait for Resolution');
    await fetch(`${TARGET_URL}/__control/recover`, { method: 'POST' });

    await expect
      .poll(
        async () => {
          const r = await fetch(`${API_BASE}/incidents/${incidentId}`, {
            headers: { Authorization: `Bearer ${ownerToken}`, 'X-Organization-Id': orgAId },
          });
          const j = await r.json();
          return j.incident?.status;
        },
        { timeout: 85_000, intervals: [4000] }
      )
      .toBe('RESOLVED');

    await page.reload();
    await expect(
      page.locator('tr', { hasText: serviceName }).first().getByText('RESOLVED')
    ).toBeVisible({
      timeout: 10_000,
    });

    // 8. View Analytics
    logStep('Step 8: Analytics & Status Page');
    await page.goto('/analytics');
    await expect(
      page.getByRole('heading', { name: /Analytics|Availability/i }).first()
    ).toBeVisible({
      timeout: 10_000,
    });

    // 9. Create and view Status Page (internal + public)
    const statusSlug = `e2e-status-${Date.now().toString(36)}`;
    await page.goto('/status-pages');
    await page
      .getByRole('button', { name: /Create Status Page|Create Your First Status Page/i })
      .first()
      .click();
    await page.getByPlaceholder('e.g. Acme Corp Service Health').fill(`E2E Status ${unique}`);
    await page.getByPlaceholder('acme', { exact: true }).fill(statusSlug);
    await page.locator('form').getByRole('button', { name: 'Create Status Page' }).click();
    await expect(page.getByText(`E2E Status ${unique}`)).toBeVisible({ timeout: 10_000 });

    await page.goto(`/status/${statusSlug}`);
    await expect(page.getByText(`E2E Status ${unique}`)).toBeVisible({ timeout: 10_000 });

    // 10. RBAC VIEWER check: invite VIEWER, accept invite, verify NO mutate buttons in UI & API returns 403
    logStep('Step 10: RBAC VIEWER check');
    const inviteRes = await fetch(`${API_BASE}/orgs/invites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'X-Organization-Id': orgAId,
      },
      body: JSON.stringify({ email: viewerEmail, role: 'VIEWER' }),
    });
    const inviteJson = await inviteRes.json();
    expect(inviteRes.ok).toBe(true);
    const inviteToken = inviteJson.invitation?.token;

    const viewerCtx = await browser.newContext();
    const viewerPage = await viewerCtx.newPage();
    viewerPage.setDefaultTimeout(15_000);
    try {
      // Register viewer user via API, accept invite, then log in via UI
      const regViewerRes = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: viewerEmail,
          password,
          name: 'Viewer User',
          organizationName: `Viewer Personal ${unique}`,
        }),
      });
      const regViewerJson = await regViewerRes.json();
      const viewerToken = regViewerJson.accessToken;

      const acceptRes = await fetch(`${API_BASE}/invites/${inviteToken}/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${viewerToken}`,
        },
      });
      expect(acceptRes.ok).toBe(true);

      // Direct API mutate call as VIEWER in Org A MUST be rejected with 403
      const viewerApiMutate = await fetch(`${API_BASE}/services`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${viewerToken}`,
          'X-Organization-Id': orgAId,
        },
        body: JSON.stringify({
          name: 'Forbidden Viewer Service',
          url: `${TARGET_URL}/health`,
          method: 'GET',
        }),
      });
      expect(viewerApiMutate.status).toBe(403);

      // Log in as VIEWER in UI and switch to Org A
      await viewerPage.goto('/login');
      await viewerPage.getByPlaceholder('engineer@company.com').fill(viewerEmail);
      await viewerPage.getByPlaceholder('••••••••').fill(password);
      await viewerPage.getByRole('button', { name: /Sign In/i }).click();
      await viewerPage.waitForURL('**/dashboard', { timeout: 15_000 });

      await viewerPage.evaluate((id) => {
        localStorage.setItem('apiwatch_active_org_id', id);
      }, orgAId);
      await viewerPage.goto('/services');
      await expect(viewerPage.getByText(serviceName)).toBeVisible({ timeout: 10_000 });
      await expect(viewerPage.getByRole('button', { name: /Add Service/i })).toHaveCount(0);
      await expect(viewerPage.locator('button[title="Delete service"]')).toHaveCount(0);

      await viewerPage.goto('/incidents');
      await expect(viewerPage.getByRole('button', { name: /Acknowledge/i })).toHaveCount(0);
      await expect(viewerPage.getByRole('button', { name: /Resolve/i })).toHaveCount(0);
    } finally {
      await viewerCtx.close();
    }

    // 11. Multi-tenant isolation: Org B cannot open Org A links
    logStep('Step 11: Multi-tenant isolation');
    const orgBCtx = await browser.newContext();
    const orgBPage = await orgBCtx.newPage();
    orgBPage.setDefaultTimeout(15_000);
    try {
      await orgBPage.goto('/register');
      await orgBPage.getByPlaceholder('Jane Doe').fill('Org B User');
      await orgBPage.getByPlaceholder('Acme Observability').fill(`Org B ${unique}`);
      await orgBPage.getByPlaceholder('engineer@company.com').fill(orgBEmail);
      await orgBPage.getByPlaceholder('At least 8 characters').fill(password);
      await orgBPage.getByRole('button', { name: /Create Workspace/i }).click();
      await orgBPage.waitForURL('**/dashboard', { timeout: 15_000 });

      // Attempt to open Org A service link -> must NOT render Org A's service name
      await orgBPage.goto(`/services/${serviceId}`);
      await expect(orgBPage.getByText(serviceName)).toHaveCount(0);

      // Attempt to open Org A incident link -> must NOT render Org A's incident
      await orgBPage.goto(`/incidents/${incidentId}`);
      await expect(orgBPage.getByText(serviceName)).toHaveCount(0);
    } finally {
      await orgBCtx.close();
    }
  });
});
