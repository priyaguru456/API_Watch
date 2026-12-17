import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { IncidentEngine } from '../incidents/incident-engine.js';
import { EscalationEngine } from '../alerting/escalation-engine.js';
import { buildIncidentSlackBlocks } from '../../../api/src/services/slack-blocks.service.js';

describe('Incident Correlation, Safety Valves & Customer Impact Engine', () => {
  let db;
  let org;
  let channel;
  let rule;
  let escalationEngine;
  let engine;

  let paymentsDb;
  let paymentsApi;
  let checkoutApi;
  let webFrontend;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });

    org = await db.organization.create({
      data: {
        name: 'Acme Platform',
        slug: 'acme-platform',
        correlationMode: 'SUPPRESS',
        correlationWindowMinutes: 30,
        allowSuppressCriticalSev1: false,
        downstreamEscalationMinutes: 15,
        raiseSeverityForTopTierCustomers: false,
      },
    });

    channel = await db.alertChannel.create({
      data: {
        organizationId: org.id,
        name: 'Primary Pager',
        type: 'WEBHOOK',
        config: { url: 'https://example.com/hook' },
      },
    });

    rule = await db.alertRule.create({
      data: {
        organizationId: org.id,
        name: 'Page All Incidents',
        isEnabled: true,
        channelIds: [channel.id],
      },
    });

    escalationEngine = new EscalationEngine({
      db,
      alertQueue: {
        add: vi.fn().mockResolvedValue({ id: 'job-1' }),
      },
    });

    engine = new IncidentEngine({ db, escalationEngine });

    paymentsDb = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'payments-db',
        url: 'https://payments-db.internal',
        criticality: 'CRITICAL',
        failureThreshold: 2,
        successThreshold: 2,
        status: 'OPERATIONAL',
      },
    });

    paymentsApi = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'payments-api',
        url: 'https://payments-api.internal',
        criticality: 'HIGH',
        failureThreshold: 2,
        successThreshold: 2,
        status: 'OPERATIONAL',
      },
    });

    checkoutApi = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'checkout-api',
        url: 'https://checkout-api.internal',
        criticality: 'HIGH',
        failureThreshold: 2,
        successThreshold: 2,
        status: 'OPERATIONAL',
      },
    });

    webFrontend = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'web-frontend',
        url: 'https://web.internal',
        criticality: 'MEDIUM',
        failureThreshold: 2,
        successThreshold: 2,
        status: 'OPERATIONAL',
      },
    });

    // Edge convention: fromServiceId -> toServiceId means fromService depends on toService
    await db.serviceDependency.create({
      data: {
        organizationId: org.id,
        fromServiceId: paymentsApi.id,
        toServiceId: paymentsDb.id,
        strength: 'HARD',
      },
    });
    await db.serviceDependency.create({
      data: {
        organizationId: org.id,
        fromServiceId: checkoutApi.id,
        toServiceId: paymentsApi.id,
        strength: 'HARD',
      },
    });
    await db.serviceDependency.create({
      data: {
        organizationId: org.id,
        fromServiceId: webFrontend.id,
        toServiceId: checkoutApi.id,
        strength: 'SOFT',
      },
    });

    // Customers
    const acme = await db.customer.create({
      data: {
        organizationId: org.id,
        name: 'Acme Corp',
        tier: 'ENTERPRISE',
        externalId: 'cust-acme',
      },
    });
    const beta = await db.customer.create({
      data: {
        organizationId: org.id,
        name: 'Beta LLC',
        tier: 'PRO',
        externalId: 'cust-beta',
      },
    });
    const freeUser = await db.customer.create({
      data: {
        organizationId: org.id,
        name: 'Starter Co',
        tier: 'FREE',
        externalId: 'cust-free',
      },
    });

    await db.customerService.create({
      data: {
        organizationId: org.id,
        customerId: acme.id,
        serviceId: checkoutApi.id,
        weight: 2.0,
      },
    });
    await db.customerService.create({
      data: {
        organizationId: org.id,
        customerId: beta.id,
        serviceId: paymentsApi.id,
        weight: 1.0,
      },
    });
    await db.customerService.create({
      data: {
        organizationId: org.id,
        customerId: freeUser.id,
        serviceId: webFrontend.id,
        weight: 1.0,
      },
    });
  });

  async function failService(svc, count = 2) {
    let latest = svc;
    let res;
    for (let i = 0; i < count; i++) {
      latest = await db.service.findUnique({ where: { id: svc.id } });
      res = await engine.processCheckResult(latest, {
        id: `chk-${svc.id}-${i}`,
        isSuccess: false,
        statusCode: 500,
        errorMessage: 'Connection refused',
        region: 'us-east-1',
      });
    }
    return res;
  }

  it('produces ONE page, ranked affected customers, draft status update, and decision explanations on simulated DB outage', async () => {
    // Status page with components for payments-db and checkout-api
    const sp = await db.statusPage.create({
      data: { organizationId: org.id, title: 'Acme Status', slug: 'acme-status' },
    });
    const compDb = await db.statusPageComponent.create({
      data: {
        organizationId: org.id,
        statusPageId: sp.id,
        serviceId: paymentsDb.id,
        name: 'Payments Database',
      },
    });
    const compCheckout = await db.statusPageComponent.create({
      data: {
        organizationId: org.id,
        statusPageId: sp.id,
        serviceId: checkoutApi.id,
        name: 'Checkout API',
      },
    });

    // 1. Database fails -> opens 1 incident, triggers 1 page
    const dbRes = await failService(paymentsDb);
    expect(dbRes.action).toBe('opened');
    expect(escalationEngine.alertQueue.add).toHaveBeenCalledTimes(1);

    // Give it incidentNumber 142 to verify exact INC-142 formatting
    await db.incident.update({
      where: { id: dbRes.incident.id },
      data: { incidentNumber: 142 },
    });

    // Verify ranked affected customers & impact score
    expect(dbRes.incident.affectedCustomerCount).toBe(3);
    expect(dbRes.incident.affectedCustomers[0].name).toBe('Acme Corp');
    expect(dbRes.incident.affectedCustomers[1].name).toBe('Beta LLC');
    expect(dbRes.incident.affectedCustomers[2].name).toBe('Starter Co');
    expect(dbRes.incident.impactScore).toBeGreaterThan(0);

    // Verify DRAFT status page announcement was pre-filled and NOT published
    const drafts = await db.statusPageAnnouncement.findMany({
      where: { organizationId: org.id, incidentId: dbRes.incident.id },
    });
    expect(drafts.length).toBe(1);
    expect(drafts[0].status).toBe('DRAFT');
    expect(drafts[0].affectedComponentIds).toContain(compDb.id);
    expect(drafts[0].affectedComponentIds).toContain(compCheckout.id);

    // 2. Downstream payments-api fails -> suppressed, 0 extra pages
    const payRes = await failService(paymentsApi);
    expect(payRes.action).toBe('suppressed');
    expect(payRes.decision).toBe('suppressed because payments-db is DOWN, incident INC-142');
    expect(escalationEngine.alertQueue.add).toHaveBeenCalledTimes(1);

    // 3. Transitive downstream checkout-api fails -> suppressed, 0 extra pages
    const chkRes = await failService(checkoutApi);
    expect(chkRes.action).toBe('suppressed');
    expect(chkRes.decision).toBe('suppressed because payments-db is DOWN, incident INC-142');
    expect(escalationEngine.alertQueue.add).toHaveBeenCalledTimes(1);

    // Verify only 1 open incident exists and both decisions are recorded
    const allIncidents = await db.incident.findMany({ where: { organizationId: org.id } });
    expect(allIncidents).toHaveLength(1);
    expect(allIncidents[0].suppressedAlertCount).toBe(2);
    expect(allIncidents[0].correlationDecisions).toHaveLength(2);

    // Verify Slack blocks include impact score & top affected customers
    const slackMsg = buildIncidentSlackBlocks({
      incident: allIncidents[0],
      service: paymentsDb,
    });
    const slackText = JSON.stringify(slackMsg);
    expect(slackText).toContain('Impact Score:');
    expect(slackText).toContain('Acme Corp');
    expect(slackText).toContain('ENTERPRISE');
  });

  it('respects PAGE_ANYWAY mode and time window expiry', async () => {
    const dbRes = await failService(paymentsDb);
    expect(dbRes.action).toBe('opened');

    // Switch to PAGE_ANYWAY
    await db.organization.update({
      where: { id: org.id },
      data: { correlationMode: 'PAGE_ANYWAY' },
    });

    const payRes = await failService(paymentsApi);
    expect(payRes.action).toBe('opened');
    expect(escalationEngine.alertQueue.add).toHaveBeenCalledTimes(2);

    // Resolve payments-api incident so only payments-db has an open incident
    await db.incident.update({
      where: { id: payRes.incident.id },
      data: { status: 'RESOLVED', resolvedAt: new Date() },
    });
    await db.service.update({
      where: { id: paymentsApi.id },
      data: { status: 'OPERATIONAL', consecutiveFailures: 0 },
    });

    // Switch to SUPPRESS with 5-minute window and backdate payments-db incident
    await db.organization.update({
      where: { id: org.id },
      data: { correlationMode: 'SUPPRESS', correlationWindowMinutes: 5 },
    });
    await db.incident.update({
      where: { id: dbRes.incident.id },
      data: { detectedAt: new Date(Date.now() - 60 * 60 * 1000) },
    });

    const chkRes = await failService(checkoutApi);
    expect(chkRes.action).toBe('opened');
  });

  it('enforces safety valves: never suppress SEV1 on CRITICAL service unless configured, and escalate when upstream is acked past timeout', async () => {
    // Open upstream incident on payments-db
    const dbRes = await failService(paymentsDb);
    expect(dbRes.action).toBe('opened');

    // Make payments-api CRITICAL with 2 failing regions so it calculates SEV1
    await db.service.update({
      where: { id: paymentsApi.id },
      data: {
        criticality: 'CRITICAL',
        regions: ['us-east-1', 'eu-west-1'],
        quorumCount: 2,
      },
    });
    await db.checkResult.create({
      data: {
        organizationId: org.id,
        serviceId: paymentsApi.id,
        region: 'eu-west-1',
        isSuccess: false,
        statusCode: 500,
        checkedAt: new Date(),
      },
    });

    // Safety valve 1: SEV1 on CRITICAL service should NOT be suppressed
    const critRes = await failService(paymentsApi);
    expect(critRes.action).toBe('opened');
    expect(critRes.incident.severity).toBe('SEV1');
    expect(escalationEngine.alertQueue.add).toHaveBeenCalledTimes(2);

    // Safety valve 2: Ack upstream incident, mark checkout-api DOWN & suppressed 20m ago, then processPendingEscalations
    await db.service.update({
      where: { id: checkoutApi.id },
      data: { status: 'DOWN' },
    });
    await db.incident.update({
      where: { id: dbRes.incident.id },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(Date.now() - 20 * 60 * 1000),
        escalationPolicyId: (
          await db.escalationPolicy.create({
            data: {
              organizationId: org.id,
              name: 'Default Policy',
            },
          })
        ).id,
        suppressedServices: [
          {
            serviceId: checkoutApi.id,
            serviceName: 'checkout-api',
            firstSuppressedAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
            lastFailedAt: new Date().toISOString(),
            escalatedAt: null,
          },
        ],
      },
    });

    const escResult = await escalationEngine.processPendingEscalations(new Date());
    expect(escResult.escalatedCount).toBeGreaterThanOrEqual(1);
    const events = await db.incidentEvent.findMany({
      where: { incidentId: dbRes.incident.id },
    });
    expect(events.some((e) => e.type === 'CORRELATION_ESCALATED')).toBe(true);
  });

  it('raises severity when raiseSeverityForTopTierCustomers is enabled', async () => {
    await db.organization.update({
      where: { id: org.id },
      data: { raiseSeverityForTopTierCustomers: true },
    });

    // checkout-api is HIGH (base SEV3), but Acme Corp (ENTERPRISE) depends on it -> raises to SEV2
    const res = await failService(checkoutApi);
    expect(res.action).toBe('opened');
    expect(res.incident.severity).toBe('SEV2');
  });
});
