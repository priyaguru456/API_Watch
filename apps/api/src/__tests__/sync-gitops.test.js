import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import { createApp } from '../app.js';

async function seedOrgAndKey(
  db,
  scopes = ['sync:read', 'sync:write', 'secrets:read', 'secrets:write']
) {
  const org = await db.organization.create({
    data: { name: 'GitOps Org', slug: `gitops-${crypto.randomBytes(4).toString('hex')}` },
  });
  const rawKey = `ak_live_${crypto.randomBytes(16).toString('hex')}`;
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  await db.apiKey.create({
    data: {
      organizationId: org.id,
      name: 'GitOps Key',
      keyHash,
      keyPrefix: rawKey.slice(0, 12),
      scopes,
    },
  });
  return { org, rawKey };
}

const SAMPLE_YAML = `
version: 1
sourceRepo: https://github.com/acme/monitoring-config

groups:
  - key: core-payments
    name: Core Payments
    description: Payment services

services:
  - key: payments-api
    name: Payments API
    url: https://payments.acme.com/health
    method: GET
    groupKey: core-payments
    interval: 30
    expectedStatus: 200
    headers:
      Authorization: "Bearer \${secrets.PAYMENT_TOKEN}"
    assertions:
      - type: jsonPath
        target: $.status
        operator: eq
        expected: ok

workflows:
  - key: payment-flow
    name: Payment Flow
    groupKey: core-payments
    steps:
      - name: Health
        method: GET
        url: https://payments.acme.com/health

escalationPolicies:
  - key: primary-oncall
    name: Primary On-Call
    steps:
      - stepOrder: 1
        delayMinutes: 0
        targetType: CHANNEL
        targetId: ch-slack

alertRules:
  - key: payments-sev1
    name: Payments Sev1
    serviceKeys:
      - payments-api
    escalationPolicyKey: primary-oncall

slos:
  - key: payments-slo
    name: Payments 99.9%
    serviceKey: payments-api
    sliType: availability
    target: 99.9

statusPageComponents:
  - key: payments-comp
    statusPageSlug: acme-status
    name: Payments API
    serviceKey: payments-api
`;

describe('Declarative GitOps Sync API (/v1/sync)', () => {
  let db;
  let vault;
  let app;

  beforeEach(() => {
    db = createMockPrisma();
    vault = createVaultService({ db });
    app = createApp({ db, vault, rateLimit: 100 });
  });

  it('publishes JSON Schema at GET /v1/sync/schema.json without auth', async () => {
    const res = await request(app).get('/v1/sync/schema.json').expect(200);
    expect(res.body.$schema).toContain('json-schema.org');
    expect(res.body.properties.services).toBeDefined();
    expect(res.body.properties.slos).toBeDefined();
  });

  it('returns line-level errors on invalid YAML in POST /v1/sync/validate', async () => {
    const { rawKey } = await seedOrgAndKey(db);
    const badYaml = [
      'version: 1',
      'services:',
      '  - key: api-1',
      '    name: API 1',
      '    url: https://example.com',
      '    environment: bad_env',
    ].join('\n');

    const res = await request(app)
      .post('/v1/sync/validate')
      .set('X-API-Key', rawKey)
      .send({ yaml: badYaml })
      .expect(400);

    expect(res.body.valid).toBe(false);
    expect(res.body.errors[0].line).toBe(6);
    expect(res.body.errors[0].path).toBe('services[0].environment');
  });

  it('plan and apply are idempotent and support field-level diffs', async () => {
    const { org, rawKey } = await seedOrgAndKey(db);
    await db.statusPage.create({
      data: { organizationId: org.id, title: 'Acme Status', slug: 'acme-status' },
    });
    await request(app)
      .put('/v1/sync/secrets/PAYMENT_TOKEN')
      .set('X-API-Key', rawKey)
      .send({ value: 'tok_live_secret_987654' })
      .expect(200);

    // 1. Dry-run plan shows creates
    const plan1 = await request(app)
      .post('/v1/sync/plan')
      .set('X-API-Key', rawKey)
      .send({ yaml: SAMPLE_YAML })
      .expect(200);

    expect(plan1.body.data.hasChanges).toBe(true);
    expect(plan1.body.data.summary.create).toBe(7);
    expect(plan1.body.data.missingSecrets).toEqual([]);

    // 2. Apply creates all 7 resources with managedBy=CODE
    const apply1 = await request(app)
      .post('/v1/sync/apply')
      .set('X-API-Key', rawKey)
      .send({ yaml: SAMPLE_YAML })
      .expect(200);

    expect(apply1.body.data.applied).toBe(true);
    expect(apply1.body.data.summary.create).toBe(7);

    const services = await db.service.findMany({ where: { organizationId: org.id } });
    expect(services).toHaveLength(1);
    expect(services[0].managedBy).toBe('CODE');
    expect(services[0].syncKey).toBe('payments-api');
    expect(services[0].sourceRepo).toBe('https://github.com/acme/monitoring-config');
    expect(services[0].syncHash).toBeTruthy();

    // 3. Second plan is completely unchanged (idempotent)
    const plan2 = await request(app)
      .post('/v1/sync/plan')
      .set('X-API-Key', rawKey)
      .send({ yaml: SAMPLE_YAML })
      .expect(200);

    expect(plan2.body.data.hasChanges).toBe(false);
    expect(plan2.body.data.summary).toEqual({ create: 0, update: 0, delete: 0, unchanged: 7 });

    // 4. Second apply is idempotent
    const apply2 = await request(app)
      .post('/v1/sync/apply')
      .set('X-API-Key', rawKey)
      .send({ yaml: SAMPLE_YAML })
      .expect(200);
    expect(apply2.body.data.summary).toEqual({ create: 0, update: 0, delete: 0, unchanged: 7 });

    // 5. Updating interval in YAML yields field-level diff
    const updatedYaml = SAMPLE_YAML.replace('interval: 30', 'interval: 60');
    const plan3 = await request(app)
      .post('/v1/sync/plan')
      .set('X-API-Key', rawKey)
      .send({ yaml: updatedYaml })
      .expect(200);
    expect(plan3.body.data.summary.update).toBe(1);
    const svcChange = plan3.body.data.changes.services.find((c) => c.key === 'payments-api');
    expect(svcChange.diffs).toEqual([{ field: 'interval', before: 30, after: 60 }]);
  });

  it('prune only removes CODE-managed resources and never deletes UI-managed resources', async () => {
    const { org, rawKey } = await seedOrgAndKey(db);

    // Create a UI-managed service
    const uiService = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'UI Manual Service',
        url: 'https://manual.acme.com/health',
        managedBy: 'UI',
      },
    });

    const yamlWithTwo = `
version: 1
services:
  - key: code-svc-1
    name: Code Service 1
    url: https://one.acme.com/health
  - key: code-svc-2
    name: Code Service 2
    url: https://two.acme.com/health
`;
    await request(app)
      .post('/v1/sync/apply')
      .set('X-API-Key', rawKey)
      .send({ yaml: yamlWithTwo })
      .expect(200);

    // Remove code-svc-2 from YAML and apply with prune: true
    const yamlWithOne = `
version: 1
services:
  - key: code-svc-1
    name: Code Service 1
    url: https://one.acme.com/health
`;
    const applyPrune = await request(app)
      .post('/v1/sync/apply')
      .set('X-API-Key', rawKey)
      .send({ yaml: yamlWithOne, prune: true })
      .expect(200);

    expect(applyPrune.body.data.summary.delete).toBe(1);

    const remaining = await db.service.findMany({ where: { organizationId: org.id } });
    const names = remaining.map((s) => s.name);
    expect(names).toContain('UI Manual Service');
    expect(names).toContain('Code Service 1');
    expect(names).not.toContain('Code Service 2');
    expect(remaining.find((s) => s.id === uiService.id).managedBy).toBe('UI');
  });

  it('secrets never leak into plan output, apply response, secret list, or exports', async () => {
    const { org, rawKey } = await seedOrgAndKey(db);
    await db.statusPage.create({
      data: { organizationId: org.id, title: 'Acme Status', slug: 'acme-status' },
    });

    const secretPlaintext = 'super_secret_payment_token_xyz_999';
    await request(app)
      .put('/v1/sync/secrets/PAYMENT_TOKEN')
      .set('X-API-Key', rawKey)
      .send({ value: secretPlaintext, description: 'Payment token' })
      .expect(200);

    const listSecrets = await request(app)
      .get('/v1/sync/secrets')
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(JSON.stringify(listSecrets.body)).not.toContain(secretPlaintext);
    expect(listSecrets.body.data[0].name).toBe('PAYMENT_TOKEN');

    const planRes = await request(app)
      .post('/v1/sync/plan')
      .set('X-API-Key', rawKey)
      .send({ yaml: SAMPLE_YAML })
      .expect(200);
    expect(JSON.stringify(planRes.body)).not.toContain(secretPlaintext);
    expect(JSON.stringify(planRes.body)).toContain('${secrets.PAYMENT_TOKEN}');

    const applyRes = await request(app)
      .post('/v1/sync/apply')
      .set('X-API-Key', rawKey)
      .send({ yaml: SAMPLE_YAML })
      .expect(200);
    expect(JSON.stringify(applyRes.body)).not.toContain(secretPlaintext);

    const exportRes = await request(app)
      .get('/v1/sync/export')
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(exportRes.text).not.toContain(secretPlaintext);
    expect(exportRes.text).toContain('${secrets.PAYMENT_TOKEN}');
  });
});
