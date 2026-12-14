import { describe, it, expect } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import {
  INTERNAL_ORG_SLUG,
  INTERNAL_STATUS_PAGE_SLUG,
  seedInternalTenant,
} from '../packages/db/src/seed-internal-tenant.js';

describe('Internal Self-Monitoring Tenant Seed', () => {
  it('idempotently seeds org, health monitors, synthetic login workflow, and status page', async () => {
    const db = createMockPrisma();

    const first = await seedInternalTenant(db);
    expect(first.organization.slug).toBe(INTERNAL_ORG_SLUG);
    expect(first.services).toHaveLength(5);
    expect(first.workflow.name).toBe('APIWatch Synthetic Login Workflow');
    expect(first.statusPage.slug).toBe(INTERNAL_STATUS_PAGE_SLUG);

    const componentsFirst = await db.statusPageComponent.findMany({
      where: { statusPageId: first.statusPage.id },
    });
    expect(componentsFirst).toHaveLength(6);

    // Running a second time must not duplicate records
    const second = await seedInternalTenant(db);
    expect(second.organization.id).toBe(first.organization.id);
    const servicesAfter = await db.service.findMany({
      where: { organizationId: first.organization.id },
    });
    expect(servicesAfter).toHaveLength(5);
    const componentsSecond = await db.statusPageComponent.findMany({
      where: { statusPageId: first.statusPage.id },
    });
    expect(componentsSecond).toHaveLength(6);
  });
});
