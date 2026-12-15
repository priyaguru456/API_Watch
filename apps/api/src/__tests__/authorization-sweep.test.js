import { describe, it, expect } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import {
  collectRouteAuthzSweep,
  findUnprotectedRoutes,
} from '../../../../scripts/generate-authz-sweep.mjs';

describe('Authorization & Validation Route Sweep', () => {
  it('ensures every registered API route declares auth, role, org scoping, validation, or explicit public status', () => {
    const db = createMockPrisma();
    const app = createApp({ db });

    const allRoutes = collectRouteAuthzSweep(app);
    expect(allRoutes.length).toBeGreaterThan(100);

    const unprotected = findUnprotectedRoutes(app);
    expect(unprotected).toEqual([]);
  });

  it('fails detection when a new route declares none of auth, role, org scoping, or validation', () => {
    const db = createMockPrisma();
    const app = createApp({ db });

    app.get('/api/v1/rogue-unprotected-endpoint', (_req, res) => {
      res.json({ ok: true });
    });

    const unprotected = findUnprotectedRoutes(app);
    expect(unprotected.map((r) => `${r.method} ${r.path}`)).toContain(
      'GET /api/v1/rogue-unprotected-endpoint'
    );
  });
});
