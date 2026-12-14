// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { RouterProvider, createMemoryRouter, matchRoutes } from 'react-router-dom';
import { ROUTES } from '../constants/routes.js';
import { routeConfig } from '../app/router.jsx';
import { AppProviders } from '../app/providers.jsx';

afterEach(() => {
  cleanup();
});

function collectPaths(routes) {
  const paths = [];
  for (const r of routes) {
    if (r.path) paths.push(r.path);
    if (r.children) paths.push(...collectPaths(r.children));
  }
  return paths;
}

describe('Route Integrity', () => {
  const mountedPaths = collectPaths(routeConfig);

  it('mounts every constant defined in ROUTES in the router', () => {
    for (const [key, routePath] of Object.entries(ROUTES)) {
      expect(mountedPaths, `ROUTES.${key} (${routePath}) must be mounted`).toContain(routePath);
    }
  });

  it('resolves every navigation item in DashboardLayout to a mounted route', () => {
    const layoutSource = fs.readFileSync(
      path.resolve(__dirname, '../layouts/DashboardLayout.jsx'),
      'utf8'
    );
    const matches = [...layoutSource.matchAll(/path:\s*ROUTES\.([A-Z0-9_]+)/g)];
    expect(matches.length).toBeGreaterThan(10);

    for (const m of matches) {
      const routeKey = m[1];
      const targetPath = ROUTES[routeKey];
      expect(targetPath, `ROUTES.${routeKey} must exist`).toBeTruthy();
      const matched = matchRoutes(routeConfig, targetPath);
      expect(matched && matched.length > 0, `Nav item ${targetPath} must resolve`).toBe(true);
    }
  });

  it('renders the 404 NotFoundPage for unknown paths', () => {
    const memRouter = createMemoryRouter(routeConfig, {
      initialEntries: ['/completely-unknown-route-xyz'],
    });

    render(
      <AppProviders>
        <RouterProvider router={memRouter} />
      </AppProviders>
    );

    expect(screen.getByText('404 Not Found')).toBeTruthy();
    expect(screen.getByText('Page not found')).toBeTruthy();
  });
});
