import { describe, it, expect, beforeEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { applySync } from '../../../api/src/services/sync.service.js';
import { DriftDetector } from '../sync/drift-detector.js';

describe('GitOps Drift Detection Worker Job', () => {
  let db;
  let org;

  beforeEach(async () => {
    db = createMockPrisma();
    org = await db.organization.create({
      data: { name: 'Drift Org', slug: 'drift-org' },
    });

    const yamlText = `
version: 1
sourceRepo: https://github.com/acme/monitoring
services:
  - key: billing-api
    name: Billing API
    url: https://billing.acme.com/health
    interval: 30
slos:
  - key: billing-slo
    name: Billing SLO
    serviceKey: billing-api
    sliType: availability
    target: 99.9
`;
    await applySync({ db, organizationId: org.id, yamlText });
  });

  it('produces no drift alerts when CODE-managed resources match syncHash', async () => {
    const detector = new DriftDetector({ db });
    const drifts = await detector.detectDriftForOrg(org.id);
    expect(drifts).toEqual([]);

    const incidents = await db.incident.findMany({ where: { organizationId: org.id } });
    expect(incidents).toHaveLength(0);
  });

  it('creates a drift alert incident when a CODE-managed resource is manually edited', async () => {
    const services = await db.service.findMany({ where: { organizationId: org.id } });
    const billing = services.find((s) => s.syncKey === 'billing-api');

    // Simulate manual out-of-band edit in DB
    await db.service.update({
      where: { id: billing.id },
      data: { interval: 120 },
    });

    const detector = new DriftDetector({ db });
    const drifts = await detector.detectDriftForOrg(org.id);

    expect(drifts).toHaveLength(1);
    expect(drifts[0].resourceType).toBe('services');
    expect(drifts[0].syncKey).toBe('billing-api');
    expect(drifts[0].incidentId).toBeTruthy();

    const incidents = await db.incident.findMany({ where: { organizationId: org.id } });
    expect(incidents).toHaveLength(1);
    expect(incidents[0].title).toContain('Configuration drift detected');
    expect(incidents[0].status).toBe('OPEN');

    // Subsequent run does not create duplicate open incident
    const drifts2 = await detector.detectDriftForOrg(org.id);
    expect(drifts2).toHaveLength(1);
    const incidentsAfter = await db.incident.findMany({ where: { organizationId: org.id } });
    expect(incidentsAfter).toHaveLength(1);
  });
});
