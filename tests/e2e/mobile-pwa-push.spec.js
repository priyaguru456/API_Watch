import { test, expect } from '@playwright/test';

test.describe('Mobile PWA, Offline Read-Only Cache & One-Handed Incident View', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('serves valid PWA manifest, icons, and service worker', async ({ page }) => {
    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    for (const icon of manifest.icons) {
      const iconRes = await page.request.get(icon.src);
      expect(iconRes.status()).toBe(200);
    }

    const swRes = await page.request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    const swText = await swRes.text();
    expect(swText).toContain('apiwatch-shell-v1');
    expect(swText).toContain('apiwatch-data-v1');
    expect(swText).toContain('SKIP_WAITING');
    expect(swText).toContain('notificationclick');
  });

  test('renders one-handed mobile incident view with large touch targets, quick actions, runbook link, and offline banner', async ({
    page,
    context,
  }) => {
    const incidentId = 'inc-mobile-001';
    let incidentState = {
      id: incidentId,
      title: 'SEV1 Payment Gateway Timeout',
      severity: 'SEV1',
      status: 'DETECTED',
      assignedTo: null,
      detectedAt: new Date().toISOString(),
      service: { id: 'svc-1', name: 'Payment Gateway' },
      events: [],
      comments: [],
    };

    await page.addInitScript(() => {
      localStorage.setItem('apiwatch_auth_token', 'mock-jwt-token');
      localStorage.setItem('apiwatch_active_org_id', 'org-1');
    });

    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const method = route.request().method();

      if (path.endsWith('/auth/me')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            user: { id: 'usr-1', email: 'oncall@apiwatch.local', name: 'On-Call Eng' },
            organizations: [{ id: 'org-1', name: 'APIWatch Ops', role: 'ENGINEER' }],
          }),
        });
      }

      if (path.endsWith('/preferences')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ preferences: { theme: 'dark', density: 'comfortable' } }),
        });
      }

      if (path.includes('/runbooks/match')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            runbooks: [{ id: 'rb-1', title: 'Restart Payment Pool' }],
          }),
        });
      }

      if (path.endsWith(`/incidents/${incidentId}`) && method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ incident: incidentState }),
        });
      }

      if (path.endsWith(`/incidents/${incidentId}/status`) && method === 'PATCH') {
        const body = route.request().postDataJSON();
        incidentState = {
          ...incidentState,
          status: body.status,
          acknowledgedAt:
            body.status === 'ACKNOWLEDGED'
              ? new Date().toISOString()
              : incidentState.acknowledgedAt,
        };
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ incident: incidentState }),
        });
      }

      if (path.endsWith(`/incidents/${incidentId}/assign`) && method === 'POST') {
        const body = route.request().postDataJSON();
        incidentState = { ...incidentState, assignedTo: body.assignedTo };
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ incident: incidentState }),
        });
      }

      if (path.endsWith(`/incidents/${incidentId}/comments`) && method === 'POST') {
        const body = route.request().postDataJSON();
        const comment = {
          id: `c-${Date.now()}`,
          content: body.content,
          user: { email: 'oncall@apiwatch.local' },
          createdAt: new Date().toISOString(),
        };
        incidentState = {
          ...incidentState,
          comments: [...incidentState.comments, comment],
        };
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ comment }),
        });
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [], notifications: [], unreadCount: 0 }),
      });
    });

    await page.goto(`/incidents/${incidentId}`, { waitUntil: 'domcontentloaded' });

    const mobileView = page.getByTestId('mobile-incident-view');
    await expect(mobileView).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('incident-status-stepper')).toBeVisible();

    // Verify large touch targets (>= 44px)
    for (const testId of [
      'mobile-ack-button',
      'mobile-assign-me-button',
      'mobile-note-submit',
      'mobile-runbook-link',
    ]) {
      const box = await page.getByTestId(testId).boundingBox();
      expect(box).not.toBeNull();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    // Verify Runbook link text
    await expect(page.getByTestId('mobile-runbook-link')).toContainText('Restart Payment Pool');

    // Quick action: Assign to me
    await page.getByTestId('mobile-assign-me-button').click();
    await expect(page.getByTestId('mobile-assign-me-button')).toContainText('Assigned to me');

    // Quick action: Add note
    await page.getByTestId('mobile-note-input').fill('Investigating connection pool');
    await page.getByTestId('mobile-note-submit').click();
    await expect(page.getByTestId('mobile-note-input')).toHaveValue('');

    // Quick action: Acknowledge
    await page.getByTestId('mobile-ack-button').click();
    await expect(page.getByTestId('mobile-ack-button')).toContainText('Acknowledged');

    // Offline behavior
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.getByTestId('pwa-offline-banner')).toBeVisible();
    await expect(page.getByTestId('mobile-live-indicator')).toContainText('Offline');
    await expect(page.getByTestId('mobile-ack-button')).toBeDisabled();
  });
});
