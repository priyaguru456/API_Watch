import 'dotenv/config';
import crypto from 'node:crypto';
import { prisma, seedProbeRegions, seedPlansAndFlags } from '@apiwatch/db';
import { hashToken } from '@apiwatch/shared';
import { hashPassword } from '../apps/api/src/utils/password.js';

export const DEMO_ORG_SLUG = 'acme-cloud-demo';
export const DEMO_USER_EMAIL = 'demo@apiwatch.local';
export const DEMO_USER_PASSWORD = 'DemoPassword!2026';
export const DEMO_STATUS_SLUG = 'acme-cloud-status';
export const DEMO_INGEST_KEY_RAW = 'ak_ingest_demo_acme_cloud_offline_2026';

function deterministicUuid(seed) {
  const hex = crypto.createHash('sha256').update(`apiwatch-demo:${seed}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

async function seedDemo() {
  const startedAt = Date.now();
  await seedProbeRegions(prisma);
  await seedPlansAndFlags(prisma);

  // 1. Demo Organization
  const org = await prisma.organization.upsert({
    where: { slug: DEMO_ORG_SLUG },
    create: {
      name: 'Acme Cloud Platform',
      slug: DEMO_ORG_SLUG,
      plan: 'enterprise',
      planCode: 'ENTERPRISE',
    },
    update: {
      name: 'Acme Cloud Platform',
      plan: 'enterprise',
      planCode: 'ENTERPRISE',
    },
  });

  // 2. Demo Owner User & Membership
  const passwordHash = await hashPassword(DEMO_USER_PASSWORD);
  const user = await prisma.user.upsert({
    where: { email: DEMO_USER_EMAIL },
    create: {
      email: DEMO_USER_EMAIL,
      name: 'Alex Rivera (Demo SRE)',
      passwordHash,
      emailVerified: true,
      isPlatformAdmin: true,
    },
    update: {
      name: 'Alex Rivera (Demo SRE)',
      passwordHash,
      emailVerified: true,
    },
  });

  const existingMember = await prisma.membership.findFirst({
    where: { organizationId: org.id, userId: user.id },
  });
  if (!existingMember) {
    await prisma.membership.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        role: 'OWNER',
      },
    });
  }

  // 3. Service Groups
  const groupDefs = [
    {
      key: 'core-api',
      name: 'Core Payments & Checkout',
      description: 'Tier-1 revenue-critical APIs',
    },
    {
      key: 'identity',
      name: 'Identity & Auth',
      description: 'Authentication, OAuth2, and session edge',
    },
    {
      key: 'data-platform',
      name: 'Data & Telemetry Pipeline',
      description: 'Ingestion, webhooks, and analytics',
    },
  ];

  const groups = {};
  for (const g of groupDefs) {
    const id = deterministicUuid(`group:${g.key}`);
    groups[g.key] = await prisma.serviceGroup.upsert({
      where: { id },
      create: {
        id,
        organizationId: org.id,
        name: g.name,
        description: g.description,
      },
      update: {
        name: g.name,
        description: g.description,
      },
    });
  }

  // 4. Services across multi-region probes
  const serviceDefs = [
    {
      key: 'checkout-api',
      name: 'Checkout API',
      url: 'https://checkout.acme-demo.invalid/v1/health',
      groupKey: 'core-api',
      criticality: 'CRITICAL',
      status: 'OPERATIONAL',
      regions: ['us-east-1', 'us-west-2', 'eu-west-1'],
      interval: 30,
      tags: ['tier-1', 'payments', 'pci'],
    },
    {
      key: 'ledger-service',
      name: 'Ledger Settlement Service',
      url: 'https://ledger.acme-demo.invalid/healthz',
      groupKey: 'core-api',
      criticality: 'CRITICAL',
      status: 'DEGRADED',
      regions: ['us-east-1', 'eu-central-1'],
      interval: 30,
      tags: ['tier-1', 'ledger'],
    },
    {
      key: 'auth-gateway',
      name: 'OAuth2 & Session Gateway',
      url: 'https://auth.acme-demo.invalid/oauth/health',
      groupKey: 'identity',
      criticality: 'CRITICAL',
      status: 'OPERATIONAL',
      regions: ['us-east-1', 'us-west-2', 'eu-west-1', 'ap-southeast-1'],
      interval: 60,
      tags: ['auth', 'edge'],
    },
    {
      key: 'webhook-dispatcher',
      name: 'Outbound Webhook Dispatcher',
      url: 'https://webhooks.acme-demo.invalid/ready',
      groupKey: 'data-platform',
      criticality: 'HIGH',
      status: 'OPERATIONAL',
      regions: ['us-east-1', 'ap-northeast-1'],
      interval: 60,
      tags: ['webhooks', 'async'],
    },
    {
      key: 'search-index-api',
      name: 'Catalog Search API',
      url: 'https://search.acme-demo.invalid/v2/ping',
      groupKey: 'data-platform',
      criticality: 'MEDIUM',
      status: 'OPERATIONAL',
      regions: ['us-west-2', 'eu-west-1'],
      interval: 60,
      tags: ['search'],
    },
  ];

  const services = {};
  const nowMs = Date.now();
  for (const s of serviceDefs) {
    const id = deterministicUuid(`service:${s.key}`);
    services[s.key] = await prisma.service.upsert({
      where: { id },
      create: {
        id,
        organizationId: org.id,
        serviceGroupId: groups[s.groupKey].id,
        name: s.name,
        url: s.url,
        method: 'GET',
        environment: 'prod',
        interval: s.interval,
        timeout: 10,
        retries: 1,
        expectedStatus: 200,
        status: s.status,
        criticality: s.criticality,
        regions: s.regions,
        tags: s.tags,
        owner: 'Platform SRE',
        team: 'Core Reliability',
        lastCheckedAt: new Date(nowMs - 15_000),
      },
      update: {
        serviceGroupId: groups[s.groupKey].id,
        name: s.name,
        url: s.url,
        status: s.status,
        criticality: s.criticality,
        regions: s.regions,
        tags: s.tags,
      },
    });
  }

  // 5. Historical CheckResults (including an outage window for Ledger Settlement Service)
  const existingChecks = await prisma.checkResult.count({ where: { organizationId: org.id } });
  if (existingChecks === 0) {
    const checkRows = [];
    for (const s of serviceDefs) {
      const svc = services[s.key];
      for (let i = 0; i < 48; i++) {
        const checkedAt = new Date(nowMs - i * 30 * 60_000); // 24h at 30m steps
        const isOutageWindow = s.key === 'ledger-service' && i >= 2 && i <= 5;
        const isCheckoutSpike = s.key === 'checkout-api' && i === 12;
        checkRows.push({
          id: deterministicUuid(`check:${s.key}:${i}`),
          organizationId: org.id,
          serviceId: svc.id,
          statusCode: isOutageWindow ? 503 : isCheckoutSpike ? 502 : 200,
          responseTimeMs: isOutageWindow ? 1850 : isCheckoutSpike ? 920 : 42 + (i % 15) * 4,
          isSuccess: !isOutageWindow && !isCheckoutSpike,
          errorMessage: isOutageWindow
            ? 'HTTP 503 Service Unavailable: upstream pool exhausted'
            : isCheckoutSpike
              ? 'HTTP 502 Bad Gateway'
              : null,
          errorType: isOutageWindow || isCheckoutSpike ? 'SERVER_ERROR' : null,
          region: s.regions[i % s.regions.length],
          checkedAt,
        });
      }
    }
    await prisma.checkResult.createMany({ data: checkRows, skipDuplicates: true });
  }

  // 6. Incidents (1 resolved historical outage + 1 active degraded incident)
  const resolvedIncidentId = deterministicUuid('incident:checkout-spike-01');
  await prisma.incident.upsert({
    where: { id: resolvedIncidentId },
    create: {
      id: resolvedIncidentId,
      organizationId: org.id,
      serviceId: services['checkout-api'].id,
      title: 'Checkout API elevated 502s in us-east-1',
      summary: 'Transient upstream connection pool saturation following release v2.14.0.',
      severity: 'SEV2',
      status: 'RESOLVED',
      startedAt: new Date(nowMs - 6 * 3600_000),
      acknowledgedAt: new Date(nowMs - 5.9 * 3600_000),
      resolvedAt: new Date(nowMs - 5.5 * 3600_000),
      rootCause: 'PgBouncer max_client_conn saturation during traffic spike.',
    },
    update: {},
  });

  const activeIncidentId = deterministicUuid('incident:ledger-degraded-02');
  await prisma.incident.upsert({
    where: { id: activeIncidentId },
    create: {
      id: activeIncidentId,
      organizationId: org.id,
      serviceId: services['ledger-service'].id,
      title: 'Ledger Settlement Service latency & 503s',
      summary: 'Multi-region quorum detected 503 responses from us-east-1 and eu-central-1.',
      severity: 'SEV1',
      status: 'INVESTIGATING',
      startedAt: new Date(nowMs - 45 * 60_000),
      acknowledgedAt: new Date(nowMs - 40 * 60_000),
    },
    update: {},
  });

  // 7. Deployments
  const deployId = deterministicUuid('deployment:ledger-v2.14.3');
  await prisma.deployment.upsert({
    where: { id: deployId },
    create: {
      id: deployId,
      organizationId: org.id,
      serviceId: services['ledger-service'].id,
      version: 'v2.14.3',
      environment: 'prod',
      status: 'SUCCEEDED',
      commitSha: 'a1b2c3d4e5f678901234567890abcdef12345678',
      author: 'alex.rivera@acme-demo.local',
      metadata: { summary: 'Increase settlement batch size and connection pool timeout' },
      startedAt: new Date(nowMs - 55 * 60_000),
      finishedAt: new Date(nowMs - 53 * 60_000),
    },
    update: {},
  });

  // 8. SLO near breach (99.9% target with recent outage eroding error budget)
  const sloId = deterministicUuid('slo:ledger-availability');
  await prisma.slo.upsert({
    where: { id: sloId },
    create: {
      id: sloId,
      organizationId: org.id,
      serviceId: services['ledger-service'].id,
      name: 'Ledger Settlement 99.9% Availability',
      description: 'Monthly availability SLO — currently near error budget breach due to 503s.',
      sliType: 'availability',
      target: 99.9,
      windowType: 'rolling',
      windowDays: 30,
    },
    update: {},
  });

  const checkoutSloId = deterministicUuid('slo:checkout-latency');
  await prisma.slo.upsert({
    where: { id: checkoutSloId },
    create: {
      id: checkoutSloId,
      organizationId: org.id,
      serviceId: services['checkout-api'].id,
      name: 'Checkout API p95 < 250ms',
      description: 'Latency SLO for tier-1 checkout endpoint.',
      sliType: 'latency',
      target: 99.5,
      latencyThresholdMs: 250,
      windowType: 'rolling',
      windowDays: 30,
    },
    update: {},
  });

  // 9. Runbook
  const runbookId = deterministicUuid('runbook:ledger-pool-exhaustion');
  await prisma.runbook.upsert({
    where: { id: runbookId },
    create: {
      id: runbookId,
      organizationId: org.id,
      title: 'Ledger Connection Pool Saturation Mitigation',
      description: 'Step-by-step triage and mitigation for HTTP 503 pool exhaustion.',
      markdownBody:
        '## Triage\n1. Check PgBouncer `SHOW POOLS`.\n2. Verify recent deployments in the last 60 minutes.\n3. Roll back or increase `max_client_conn`.',
      tags: ['ledger', 'postgres', 'sev1'],
      serviceIds: [services['ledger-service'].id],
      status: 'PUBLISHED',
      ownerId: user.id,
      createdBy: user.id,
      publishedBy: user.id,
      publishedAt: new Date(nowMs - 7 * 86400_000),
    },
    update: {},
  });

  // 10. Status Page + Components
  const statusPage = await prisma.statusPage.upsert({
    where: { slug: DEMO_STATUS_SLUG },
    create: {
      id: deterministicUuid('status-page:acme'),
      organizationId: org.id,
      slug: DEMO_STATUS_SLUG,
      title: 'Acme Cloud Platform Status',
      description: 'Real-time operational status for Acme Cloud APIs and services.',
      visibility: 'PUBLIC',
      branding: { theme: 'dark', primaryColor: '#2563eb' },
    },
    update: {
      title: 'Acme Cloud Platform Status',
      visibility: 'PUBLIC',
    },
  });

  for (const [idx, s] of serviceDefs.entries()) {
    const compId = deterministicUuid(`sp-comp:${s.key}`);
    await prisma.statusPageComponent.upsert({
      where: { id: compId },
      create: {
        id: compId,
        organizationId: org.id,
        statusPageId: statusPage.id,
        serviceId: services[s.key].id,
        name: s.name,
        description: `${s.criticality} tier service`,
        status: s.status === 'DEGRADED' ? 'DEGRADED_PERFORMANCE' : 'OPERATIONAL',
        order: idx,
      },
      update: {
        name: s.name,
        status: s.status === 'DEGRADED' ? 'DEGRADED_PERFORMANCE' : 'OPERATIONAL',
      },
    });
  }

  // 11. Postmortem
  const postmortemId = deterministicUuid('postmortem:checkout-01');
  await prisma.postmortem.upsert({
    where: { id: postmortemId },
    create: {
      id: postmortemId,
      organizationId: org.id,
      serviceId: services['checkout-api'].id,
      title: 'PIR-2026-01: Checkout API 502 Spike During Peak Traffic',
      status: 'PUBLISHED',
      severity: 'SEV2',
      summary: 'Brief 30-minute elevation in HTTP 502 responses due to connection pool saturation.',
      impact: '1.8% of checkout requests failed between 06:00 and 06:30 UTC.',
      timeline: [
        { time: '06:00Z', event: 'Alert triggered: Checkout API 502 rate > 1%' },
        { time: '06:06Z', event: 'On-call SRE acknowledged incident' },
        { time: '06:30Z', event: 'Pool limit increased and traffic stabilized' },
      ],
      rootCauseFiveWhys: [
        'PgBouncer client pool filled during burst',
        'Timeout was set to 30s without circuit breaking',
      ],
      contributingFactors: ['Burst traffic from promotional campaign', 'Default pool size'],
      detectionAnalysis: 'Detected within 60s by multi-region us-east-1 probe.',
      whatWentWell: ['Multi-region quorum prevented false positives', 'Runbook steps were clear'],
      whatWentPoorly: ['Alert lacked deployment correlation link initially'],
      lessons: ['Add circuit breaker and pre-warm pools before campaigns'],
      createdBy: user.id,
      publishedAt: new Date(nowMs - 3 * 3600_000),
      publishedBy: user.id,
    },
    update: {},
  });

  // 12. Customers + Service Impact Mapping
  const customerDefs = [
    { key: 'globex', name: 'Globex Financial', tier: 'ENTERPRISE', serviceKey: 'ledger-service' },
    { key: 'initech', name: 'Initech Commerce', tier: 'BUSINESS', serviceKey: 'checkout-api' },
    { key: 'soylent', name: 'Soylent Logistics', tier: 'PRO', serviceKey: 'webhook-dispatcher' },
  ];
  for (const c of customerDefs) {
    const custId = deterministicUuid(`customer:${c.key}`);
    await prisma.customer.upsert({
      where: { id: custId },
      create: {
        id: custId,
        organizationId: org.id,
        name: c.name,
        tier: c.tier,
        externalId: `cust_${c.key}`,
        notes: `Demo ${c.tier} customer`,
      },
      update: { name: c.name, tier: c.tier },
    });

    const csId = deterministicUuid(`cust-svc:${c.key}`);
    await prisma.customerService.upsert({
      where: { id: csId },
      create: {
        id: csId,
        organizationId: org.id,
        customerId: custId,
        serviceId: services[c.serviceKey].id,
        weight: 1.0,
      },
      update: {},
    });
  }

  // 13. Custom Dashboard
  const dashboardId = deterministicUuid('dashboard:sre-exec');
  await prisma.dashboard.upsert({
    where: { id: dashboardId },
    create: {
      id: dashboardId,
      organizationId: org.id,
      name: 'Executive Reliability Overview',
      description: 'SLO burn rate, latency percentiles, and active incident impact.',
      ownerId: user.id,
      team: 'Core Reliability',
      visibility: 'ORG',
      isDefault: true,
      layout: [
        { i: 'uptime', x: 0, y: 0, w: 6, h: 4, type: 'uptime_summary', title: 'Service Uptime' },
        {
          i: 'incidents',
          x: 6,
          y: 0,
          w: 6,
          h: 4,
          type: 'incident_list',
          title: 'Active Incidents',
        },
        { i: 'slo', x: 0, y: 4, w: 12, h: 4, type: 'slo_burn', title: 'SLO Error Budget Burn' },
      ],
    },
    update: {},
  });

  // 14. Ingest API Key + Offline Logs, Traces & Metrics
  const ingestKeyId = deterministicUuid('ingest-key:demo');
  await prisma.ingestApiKey.upsert({
    where: { id: ingestKeyId },
    create: {
      id: ingestKeyId,
      organizationId: org.id,
      name: 'Demo OTLP Ingest Key',
      keyPrefix: DEMO_INGEST_KEY_RAW.slice(0, 12),
      keyHash: hashToken(DEMO_INGEST_KEY_RAW),
      environment: 'prod',
      scopes: ['logs:write', 'traces:write', 'metrics:write'],
    },
    update: {},
  });

  const existingLogs = await prisma.logEntry.count({ where: { organizationId: org.id } });
  if (existingLogs === 0) {
    const traceId = crypto.createHash('md5').update('demo-trace-01').digest('hex');
    const rootSpanId = traceId.slice(0, 16);
    const childSpanId = crypto.createHash('md5').update('demo-span-02').digest('hex').slice(0, 16);

    await prisma.logEntry.createMany({
      data: [
        {
          id: deterministicUuid('log:1'),
          organizationId: org.id,
          ts: new Date(nowMs - 10 * 60_000),
          serviceName: 'ledger-service',
          environment: 'prod',
          level: 'ERROR',
          message: 'Upstream Postgres pool exhausted after 10000ms wait',
          traceId,
          spanId: childSpanId,
          attributes: { 'http.status_code': 503, region: 'us-east-1' },
        },
        {
          id: deterministicUuid('log:2'),
          organizationId: org.id,
          ts: new Date(nowMs - 5 * 60_000),
          serviceName: 'checkout-api',
          environment: 'prod',
          level: 'INFO',
          message: 'Checkout order completed successfully in 48ms',
          traceId,
          spanId: rootSpanId,
          attributes: { 'http.status_code': 200, region: 'eu-west-1' },
        },
      ],
      skipDuplicates: true,
    });

    await prisma.traceSpan.createMany({
      data: [
        {
          id: deterministicUuid('span:1'),
          organizationId: org.id,
          traceId,
          spanId: rootSpanId,
          name: 'POST /v1/checkout',
          kind: 'SERVER',
          serviceName: 'checkout-api',
          environment: 'prod',
          startTs: new Date(nowMs - 10 * 60_000),
          durationNs: BigInt(185_000_000),
          statusCode: 'ERROR',
          attributes: { 'http.method': 'POST', 'http.route': '/v1/checkout' },
        },
        {
          id: deterministicUuid('span:2'),
          organizationId: org.id,
          traceId,
          spanId: childSpanId,
          parentSpanId: rootSpanId,
          name: 'POST /internal/ledger/commit',
          kind: 'CLIENT',
          serviceName: 'ledger-service',
          environment: 'prod',
          startTs: new Date(nowMs - 10 * 60_000 + 12),
          durationNs: BigInt(160_000_000),
          statusCode: 'ERROR',
          statusMessage: 'HTTP 503 Service Unavailable',
          attributes: { 'peer.service': 'ledger-service' },
        },
      ],
      skipDuplicates: true,
    });

    await prisma.metricPoint.createMany({
      data: [
        {
          id: deterministicUuid('metric:1'),
          organizationId: org.id,
          ts: new Date(nowMs - 5 * 60_000),
          metricName: 'http.server.duration_ms',
          metricType: 'GAUGE',
          unit: 'ms',
          serviceName: 'checkout-api',
          environment: 'prod',
          value: 48.2,
          seriesHash: 'demo-checkout-latency',
        },
        {
          id: deterministicUuid('metric:2'),
          organizationId: org.id,
          ts: new Date(nowMs - 5 * 60_000),
          metricName: 'http.server.duration_ms',
          metricType: 'GAUGE',
          unit: 'ms',
          serviceName: 'ledger-service',
          environment: 'prod',
          value: 1850.0,
          seriesHash: 'demo-ledger-latency',
        },
      ],
      skipDuplicates: true,
    });
  }

  return {
    organizationId: org.id,
    organizationSlug: org.slug,
    userEmail: DEMO_USER_EMAIL,
    userPassword: DEMO_USER_PASSWORD,
    statusPageSlug: DEMO_STATUS_SLUG,
    ingestKey: DEMO_INGEST_KEY_RAW,
    serviceCount: Object.keys(services).length,
    durationMs: Date.now() - startedAt,
  };
}

const summary = await seedDemo();
console.info('\n=== APIWatch Demo Environment Ready (Idempotent & Offline) ===');
console.info(JSON.stringify(summary, null, 2));
await prisma.$disconnect();
