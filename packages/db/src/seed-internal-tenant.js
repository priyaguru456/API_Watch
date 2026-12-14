import crypto from 'node:crypto';

export const INTERNAL_ORG_SLUG = 'apiwatch-internal';
export const INTERNAL_STATUS_PAGE_SLUG = 'apiwatch-platform';

async function upsertByUnique(model, where, createData, updateData) {
  if (typeof model.upsert === 'function') {
    return model.upsert({ where, create: createData, update: updateData });
  }
  const existing = await model.findUnique({ where });
  if (existing) {
    return model.update({ where: { id: existing.id }, data: updateData });
  }
  return model.create({ data: createData });
}

/**
 * Idempotently seeds the internal APIWatch self-monitoring organization,
 * health-endpoint services, synthetic login workflow, and platform status page.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {object} [options]
 * @param {string} [options.apiBaseUrl]
 * @param {string} [options.ingestBaseUrl]
 * @param {string} [options.workerBaseUrl]
 * @param {string} [options.statusBaseUrl]
 * @param {string} [options.syntheticEmail]
 * @param {string} [options.syntheticPasswordHash]
 */
export async function seedInternalTenant(db, options = {}) {
  const apiBaseUrl = (
    options.apiBaseUrl ||
    process.env.API_BASE_URL ||
    'http://localhost:5000'
  ).replace(/\/+$/, '');
  const ingestBaseUrl = (
    options.ingestBaseUrl ||
    process.env.INGEST_BASE_URL ||
    'http://localhost:5001'
  ).replace(/\/+$/, '');
  const workerBaseUrl = (
    options.workerBaseUrl ||
    process.env.WORKER_BASE_URL ||
    'http://localhost:5002'
  ).replace(/\/+$/, '');
  const statusBaseUrl = (
    options.statusBaseUrl ||
    process.env.STATUS_BASE_URL ||
    'http://localhost:3002'
  ).replace(/\/+$/, '');
  const syntheticEmail =
    options.syntheticEmail ||
    process.env.INTERNAL_SYNTHETIC_EMAIL ||
    'synthetic-probe@apiwatch.local';
  const syntheticPassword = process.env.INTERNAL_SYNTHETIC_PASSWORD || 'LocalSyntheticProbe!2026';
  const passwordHash =
    options.syntheticPasswordHash ||
    crypto.createHash('sha256').update(syntheticPassword).digest('hex');

  // 1. Internal Organization
  const org = await upsertByUnique(
    db.organization,
    { slug: INTERNAL_ORG_SLUG },
    {
      name: 'APIWatch Platform Ops',
      slug: INTERNAL_ORG_SLUG,
      plan: 'enterprise',
      planCode: 'ENTERPRISE',
    },
    {
      name: 'APIWatch Platform Ops',
      plan: 'enterprise',
      planCode: 'ENTERPRISE',
    }
  );

  // 2. Synthetic Probe User + Membership
  const user = await upsertByUnique(
    db.user,
    { email: syntheticEmail },
    {
      email: syntheticEmail,
      name: 'APIWatch Synthetic Probe',
      passwordHash,
      emailVerified: true,
      isPlatformAdmin: true,
    },
    {
      name: 'APIWatch Synthetic Probe',
      emailVerified: true,
    }
  );

  const existingMembership = await db.membership.findFirst({
    where: { organizationId: org.id, userId: user.id },
  });
  if (!existingMembership) {
    await db.membership.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        role: 'OWNER',
      },
    });
  }

  // 3. Health Endpoint Services
  const healthTargets = [
    {
      syncKey: 'internal-api-health',
      name: 'APIWatch Control Plane API (/health)',
      url: `${apiBaseUrl}/health`,
      criticality: 'CRITICAL',
    },
    {
      syncKey: 'internal-api-ready',
      name: 'APIWatch Control Plane Readiness (/ready)',
      url: `${apiBaseUrl}/ready`,
      criticality: 'CRITICAL',
    },
    {
      syncKey: 'internal-ingest-health',
      name: 'APIWatch Telemetry Ingest (/health)',
      url: `${ingestBaseUrl}/health`,
      criticality: 'HIGH',
    },
    {
      syncKey: 'internal-worker-health',
      name: 'APIWatch Worker & Scheduler (/health)',
      url: `${workerBaseUrl}/health`,
      criticality: 'HIGH',
    },
    {
      syncKey: 'internal-status-health',
      name: 'APIWatch Public Status App (/health)',
      url: `${statusBaseUrl}/health`,
      criticality: 'HIGH',
    },
  ];

  const services = [];
  for (const target of healthTargets) {
    let svc = await db.service.findFirst({
      where: { organizationId: org.id, name: target.name },
    });
    if (svc) {
      svc = await db.service.update({
        where: { id: svc.id },
        data: {
          url: target.url,
          criticality: target.criticality,
          interval: 30,
          timeout: 10,
          expectedStatus: 200,
          tags: ['internal', 'self-monitoring'],
        },
      });
    } else {
      svc = await db.service.create({
        data: {
          organizationId: org.id,
          name: target.name,
          url: target.url,
          method: 'GET',
          expectedStatus: 200,
          interval: 30,
          timeout: 10,
          criticality: target.criticality,
          environment: 'prod',
          regions: ['us-east-1'],
          tags: ['internal', 'self-monitoring'],
          syncKey: target.syncKey,
        },
      });
    }
    services.push(svc);
  }

  // 4. Synthetic Login Workflow
  const workflowName = 'APIWatch Synthetic Login Workflow';
  const workflowSteps = [
    {
      id: 'step-login',
      name: 'Login to APIWatch Control Plane',
      method: 'POST',
      url: `${apiBaseUrl}/api/v1/auth/login`,
      headers: { 'Content-Type': 'application/json' },
      body: {
        email: syntheticEmail,
        password: syntheticPassword,
      },
      assertions: [{ type: 'STATUS_CODE', operator: 'EQUALS', expected: 200 }],
      extract: [{ name: 'authToken', path: '$.token' }],
    },
    {
      id: 'step-me',
      name: 'Verify Authenticated Session (/auth/me)',
      method: 'GET',
      url: `${apiBaseUrl}/api/v1/auth/me`,
      headers: { Authorization: 'Bearer {{authToken}}' },
      assertions: [{ type: 'STATUS_CODE', operator: 'EQUALS', expected: 200 }],
    },
  ];

  let workflow = await db.workflow.findFirst({
    where: { organizationId: org.id, name: workflowName },
  });
  if (workflow) {
    workflow = await db.workflow.update({
      where: { id: workflow.id },
      data: {
        steps: workflowSteps,
        interval: 60,
        timeout: 15000,
        regions: ['us-east-1'],
      },
    });
  } else {
    workflow = await db.workflow.create({
      data: {
        organizationId: org.id,
        name: workflowName,
        description: 'Synthetic end-to-end login and session verification for APIWatch itself.',
        interval: 60,
        timeout: 15000,
        regions: ['us-east-1'],
        steps: workflowSteps,
        syncKey: 'internal-synthetic-login',
      },
    });
  }

  // 5. Platform Status Page + Components
  const statusPage = await upsertByUnique(
    db.statusPage,
    { slug: INTERNAL_STATUS_PAGE_SLUG },
    {
      organizationId: org.id,
      title: 'APIWatch Platform Status',
      slug: INTERNAL_STATUS_PAGE_SLUG,
      description:
        'Live operational status for APIWatch Control Plane, Telemetry Ingest, Worker, and Public Status services.',
      visibility: 'PUBLIC',
      timezone: 'UTC',
    },
    {
      title: 'APIWatch Platform Status',
      visibility: 'PUBLIC',
    }
  );

  const existingComponents = await db.statusPageComponent.findMany({
    where: { statusPageId: statusPage.id },
  });
  const byName = new Map(existingComponents.map((c) => [c.name, c]));

  let order = 0;
  for (const svc of services) {
    if (!byName.has(svc.name)) {
      await db.statusPageComponent.create({
        data: {
          statusPageId: statusPage.id,
          organizationId: org.id,
          serviceId: svc.id,
          name: svc.name,
          status: 'OPERATIONAL',
          showUptime: true,
          order: order++,
        },
      });
    } else {
      order++;
    }
  }

  if (!byName.has(workflowName)) {
    await db.statusPageComponent.create({
      data: {
        statusPageId: statusPage.id,
        organizationId: org.id,
        workflowId: workflow.id,
        name: workflowName,
        status: 'OPERATIONAL',
        showUptime: true,
        order,
      },
    });
  }

  return {
    organization: org,
    user,
    services,
    workflow,
    statusPage,
  };
}
