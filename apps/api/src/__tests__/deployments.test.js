import crypto from 'node:crypto';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockPrisma } from './mock-db.js';
import { generateAccessToken } from '../utils/tokens.js';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';
import { createAuditService } from '../services/audit.service.js';
import {
  isDeploymentFrozen,
  setDeploymentFreeze,
  releaseDeploymentFreeze,
} from '../../../worker/src/slo/slo-engine.js';
import { AnomalyDetector } from '../../../worker/src/anomaly/anomaly-detector.js';

describe('Deployment Tracking, Change Correlation & DORA Metrics', () => {
  let db;
  let app;
  let vault;
  let auditService;

  let userA;
  let orgA;
  let tokenA;
  let serviceProd;
  let serviceStaging;
  let serviceUnmapped;
  let serviceHardDep;

  const RAW_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  beforeEach(async () => {
    db = createMockPrisma();
    const masterKeyProvider = new EnvMasterKeyProvider({
      keys: { v1: RAW_MASTER_KEY },
      activeKeyId: 'v1',
    });
    vault = createVaultService({ masterKeyProvider, keyStore: new MemoryKeyStore(), db });
    auditService = createAuditService({ db });

    app = createApp({ db, vault, auditService });

    userA = await db.user.create({
      data: { email: 'devops@acme.io', passwordHash: 'hash', name: 'DevOps Lead' },
    });
    orgA = await db.organization.create({
      data: { name: 'Acme Corp', slug: 'acme-corp' },
    });
    await db.membership.create({
      data: { organizationId: orgA.id, userId: userA.id, role: 'OWNER' },
    });
    tokenA = generateAccessToken({ id: userA.id, email: userA.email });

    serviceProd = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Payments API',
        url: 'https://api.acme.io/pay',
        environment: 'prod',
        team: 'payments',
        criticality: 'CRITICAL',
      },
    });

    serviceStaging = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Payments API Staging',
        url: 'https://staging.acme.io/pay',
        environment: 'staging',
        team: 'payments',
      },
    });

    serviceUnmapped = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Billing Batch',
        url: 'https://api.acme.io/billing',
        environment: 'prod',
        team: 'billing',
      },
    });

    serviceHardDep = await db.service.create({
      data: {
        organizationId: orgA.id,
        name: 'Auth Token Service',
        url: 'https://api.acme.io/auth',
        environment: 'prod',
        team: 'identity',
      },
    });

    await db.serviceDependency.create({
      data: {
        organizationId: orgA.id,
        fromServiceId: serviceProd.id,
        toServiceId: serviceHardDep.id,
        strength: 'HARD',
      },
    });
  });

  describe('Webhook Receivers: Signature Verification, Idempotency & Validation', () => {
    it('verifies signatures for GITHUB, GITLAB, JENKINS, and VERCEL and rejects invalid ones', async () => {
      const secrets = {
        GITHUB: 'gh_secret_123456',
        GITLAB: 'gl_secret_123456',
        JENKINS: 'jk_secret_123456',
        VERCEL: 'vc_secret_123456',
      };

      for (const [source, secret] of Object.entries(secrets)) {
        const encryptedSecret = await vault.encrypt(orgA.id, secret);
        await db.deliveryKey.create({
          data: {
            organizationId: orgA.id,
            name: `${source} key`,
            source,
            encryptedSecret,
            secretPrefix: secret.slice(0, 6),
          },
        });
      }

      // 1. GitHub valid & invalid
      const ghPayload = JSON.stringify({
        deployment: { id: 101, ref: 'v1.2.0', sha: 'abc1234567890', environment: 'production' },
        repository: { full_name: 'acme/payments' },
        status: 'SUCCEEDED',
      });
      const ghSig = `sha256=${crypto.createHmac('sha256', secrets.GITHUB).update(ghPayload).digest('hex')}`;

      const ghRes = await request(app)
        .post('/hooks/deployments/github')
        .set('Content-Type', 'application/json')
        .set('X-Organization-Id', orgA.id)
        .set('X-Hub-Signature-256', ghSig)
        .set('X-GitHub-Delivery', 'gh-deliv-1')
        .send(ghPayload);
      expect(ghRes.status).toBe(201);
      expect(ghRes.body.deployment.source).toBe('GITHUB');
      expect(ghRes.body.deployment.environment).toBe('prod');

      const ghBad = await request(app)
        .post('/hooks/deployments/github')
        .set('Content-Type', 'application/json')
        .set('X-Organization-Id', orgA.id)
        .set('X-Hub-Signature-256', 'sha256=deadbeef')
        .send(ghPayload);
      expect(ghBad.status).toBe(401);

      // 2. GitLab valid & invalid
      const glRes = await request(app)
        .post('/hooks/deployments/gitlab')
        .set('X-Organization-Id', orgA.id)
        .set('X-Gitlab-Token', secrets.GITLAB)
        .set('X-Gitlab-Event-UUID', 'gl-deliv-1')
        .send({
          version: 'v1.2.1',
          environment: 'prod',
          status: 'success',
          project: { path_with_namespace: 'acme/payments' },
        });
      expect(glRes.status).toBe(201);
      expect(glRes.body.deployment.source).toBe('GITLAB');

      const glBad = await request(app)
        .post('/hooks/deployments/gitlab')
        .set('X-Organization-Id', orgA.id)
        .set('X-Gitlab-Token', 'wrong-token')
        .send({ version: 'v1.2.1', environment: 'prod' });
      expect(glBad.status).toBe(401);

      // 3. Jenkins valid & invalid
      const jkRes = await request(app)
        .post('/hooks/deployments/jenkins')
        .set('X-Organization-Id', orgA.id)
        .set('X-Jenkins-Secret', secrets.JENKINS)
        .set('X-Jenkins-Delivery', 'jk-deliv-1')
        .send({
          build: { number: 42, status: 'SUCCESS' },
          name: 'payments-job',
          environment: 'prod',
        });
      expect(jkRes.status).toBe(201);
      expect(jkRes.body.deployment.version).toBe('build-42');

      const jkBad = await request(app)
        .post('/hooks/deployments/jenkins')
        .set('X-Organization-Id', orgA.id)
        .set('X-Jenkins-Secret', 'wrong')
        .send({ build: { number: 42 } });
      expect(jkBad.status).toBe(401);

      // 4. Vercel valid & invalid
      const vcPayload = JSON.stringify({
        type: 'deployment.succeeded',
        payload: { deployment: { id: 'dpl_999', name: 'payments-web', target: 'production' } },
      });
      const vcSig = crypto.createHmac('sha1', secrets.VERCEL).update(vcPayload).digest('hex');

      const vcRes = await request(app)
        .post('/hooks/deployments/vercel')
        .set('Content-Type', 'application/json')
        .set('X-Organization-Id', orgA.id)
        .set('X-Vercel-Signature', vcSig)
        .set('X-Vercel-Delivery', 'vc-deliv-1')
        .send(vcPayload);
      expect(vcRes.status).toBe(201);
      expect(vcRes.body.deployment.source).toBe('VERCEL');

      const vcBad = await request(app)
        .post('/hooks/deployments/vercel')
        .set('Content-Type', 'application/json')
        .set('X-Organization-Id', orgA.id)
        .set('X-Vercel-Signature', 'bad-sig')
        .send(vcPayload);
      expect(vcBad.status).toBe(401);
    });

    it('ignores replayed deliveries with same deliveryId (idempotency)', async () => {
      const secret = 'replay_secret_123';
      const encryptedSecret = await vault.encrypt(orgA.id, secret);
      await db.deliveryKey.create({
        data: { organizationId: orgA.id, name: 'GH Replay', source: 'GITHUB', encryptedSecret },
      });

      const body = JSON.stringify({ version: 'v2.0.0', environment: 'prod', status: 'SUCCEEDED' });
      const sig = `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;

      const first = await request(app)
        .post('/hooks/deployments/github')
        .set('Content-Type', 'application/json')
        .set('X-Organization-Id', orgA.id)
        .set('X-Hub-Signature-256', sig)
        .set('X-GitHub-Delivery', 'unique-delivery-id-77')
        .send(body);
      expect(first.status).toBe(201);
      expect(first.body.duplicate).toBe(false);

      const second = await request(app)
        .post('/hooks/deployments/github')
        .set('Content-Type', 'application/json')
        .set('X-Organization-Id', orgA.id)
        .set('X-Hub-Signature-256', sig)
        .set('X-GitHub-Delivery', 'unique-delivery-id-77')
        .send(body);
      expect(second.status).toBe(200);
      expect(second.body.duplicate).toBe(true);
      expect(second.body.deployment.id).toBe(first.body.deployment.id);

      const count = await db.deployment.count({ where: { organizationId: orgA.id } });
      expect(count).toBe(1);
    });

    it('rejects malformed payloads, expired timestamps, and oversized payloads', async () => {
      const secret = 'val_secret_123';
      const encryptedSecret = await vault.encrypt(orgA.id, secret);
      await db.deliveryKey.create({
        data: { organizationId: orgA.id, name: 'GL Val', source: 'GITLAB', encryptedSecret },
      });

      // Missing version
      const missingVersion = await request(app)
        .post('/hooks/deployments/gitlab')
        .set('X-Organization-Id', orgA.id)
        .set('X-Gitlab-Token', secret)
        .send({ environment: 'prod' });
      expect(missingVersion.status).toBe(400);

      // Expired timestamp (10 minutes ago)
      const oldTs = Math.floor((Date.now() - 10 * 60 * 1000) / 1000);
      const expiredRes = await request(app)
        .post('/hooks/deployments/gitlab')
        .set('X-Organization-Id', orgA.id)
        .set('X-Gitlab-Token', secret)
        .set('X-Webhook-Timestamp', String(oldTs))
        .send({ version: 'v1.0.0', environment: 'prod' });
      expect(expiredRes.status).toBe(401);

      // Oversized payload (> 256 KB)
      const hugeBody = { version: 'v1.0.0', environment: 'prod', pad: 'x'.repeat(300 * 1024) };
      const hugeRes = await request(app)
        .post('/hooks/deployments/gitlab')
        .set('X-Organization-Id', orgA.id)
        .set('X-Gitlab-Token', secret)
        .send(hugeBody);
      expect(hugeRes.status).toBe(413);
    });

    it('enforces API key scope deployments:write on manual/API endpoint', async () => {
      const writeRawKey = 'ak_live_deployments_write_key_123';
      await db.apiKey.create({
        data: {
          organizationId: orgA.id,
          userId: userA.id,
          name: 'CI Write Key',
          keyHash: crypto.createHash('sha256').update(writeRawKey).digest('hex'),
          keyPrefix: 'ak_live_dep',
          scopes: ['deployments:write'],
        },
      });

      const readRawKey = 'ak_live_deployments_read_key_123';
      await db.apiKey.create({
        data: {
          organizationId: orgA.id,
          userId: userA.id,
          name: 'CI Read Key',
          keyHash: crypto.createHash('sha256').update(readRawKey).digest('hex'),
          keyPrefix: 'ak_live_rd',
          scopes: ['deployments:read'],
        },
      });

      const okRes = await request(app)
        .post('/api/v1/deployments')
        .set('X-API-Key', writeRawKey)
        .send({
          serviceId: serviceProd.id,
          environment: 'prod',
          version: 'v3.0.0',
          source: 'API',
        });
      expect(okRes.status).toBe(201);

      const forbiddenRes = await request(app)
        .post('/api/v1/deployments')
        .set('X-API-Key', readRawKey)
        .send({
          serviceId: serviceProd.id,
          environment: 'prod',
          version: 'v3.0.1',
          source: 'API',
        });
      expect(forbiddenRes.status).toBe(403);
    });
  });

  describe('Change Correlation, Before/After Compare, DORA, Rollbacks & Freeze', () => {
    it('lists a mapped deployment 6 minutes prior as a suspected change, excludes unrelated env & unmapped services, and populates DORA', async () => {
      // Create mapping for repo -> serviceProd
      await db.deploymentMapping.create({
        data: {
          organizationId: orgA.id,
          pattern: 'acme/payments-*',
          serviceId: serviceProd.id,
        },
      });

      const sixMinutesAgo = new Date(Date.now() - 6 * 60 * 1000);
      const thirtyMinutesBeforeDeploy = new Date(sixMinutesAgo.getTime() - 30 * 60 * 1000);

      // 1. Mapped prod deployment 6 minutes before incident
      const prodDep = await db.deployment.create({
        data: {
          organizationId: orgA.id,
          environment: 'prod',
          version: 'v2.4.0',
          commitSha: 'deadbeef1234',
          project: 'acme/payments-api',
          source: 'GITHUB',
          status: 'SUCCEEDED',
          startedAt: sixMinutesAgo,
          finishedAt: sixMinutesAgo,
          commitTimestamp: thirtyMinutesBeforeDeploy,
        },
      });

      // 2. Unrelated environment (staging) deployment for same project
      const stagingDep = await db.deployment.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceStaging.id,
          environment: 'staging',
          version: 'v2.5.0-rc1',
          project: 'acme/payments-api',
          source: 'GITHUB',
          status: 'SUCCEEDED',
          startedAt: sixMinutesAgo,
        },
      });

      // 3. Unmapped service deployment in prod
      const unmappedDep = await db.deployment.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceUnmapped.id,
          environment: 'prod',
          version: 'v9.0.0',
          project: 'acme/billing-batch',
          source: 'GITHUB',
          status: 'SUCCEEDED',
          startedAt: sixMinutesAgo,
        },
      });

      // 4. Hard dependency deployment 10 minutes before incident
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
      const depServiceDep = await db.deployment.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceHardDep.id,
          environment: 'prod',
          version: 'v1.8.2',
          source: 'API',
          status: 'SUCCEEDED',
          startedAt: tenMinutesAgo,
        },
      });

      // Seed metric aggregates before & after prodDep for before/after compare
      await db.metricAggregate.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceProd.id,
          bucketResolution: '1m',
          bucketStart: new Date(sixMinutesAgo.getTime() - 15 * 60 * 1000),
          bucketEnd: new Date(sixMinutesAgo.getTime() - 14 * 60 * 1000),
          totalChecks: 100,
          failedChecks: 0,
          successRate: 100,
          p95Ms: 120,
          p99Ms: 180,
        },
      });
      await db.metricAggregate.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceProd.id,
          bucketResolution: '1m',
          bucketStart: new Date(sixMinutesAgo.getTime() + 6 * 60 * 1000),
          bucketEnd: new Date(sixMinutesAgo.getTime() + 7 * 60 * 1000),
          totalChecks: 20,
          failedChecks: 10,
          successRate: 50,
          p95Ms: 450,
          p99Ms: 700,
        },
      });

      // Open incident on serviceProd
      const incRes = await request(app)
        .post('/api/v1/incidents')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          serviceId: serviceProd.id,
          title: 'Payments API 500 spike',
          severity: 'SEV1',
        });

      expect(incRes.status).toBe(201);
      const links = incRes.body.incident.links || [];
      expect(links.length).toBeGreaterThanOrEqual(1);

      const linkedDeploymentIds = links.map((l) => l.deploymentId);
      expect(linkedDeploymentIds).toContain(prodDep.id);
      expect(linkedDeploymentIds).toContain(depServiceDep.id);
      expect(linkedDeploymentIds).not.toContain(stagingDep.id);
      expect(linkedDeploymentIds).not.toContain(unmappedDep.id);

      const primaryLink = links.find((l) => l.deploymentId === prodDep.id);
      expect(primaryLink.type).toBe('SUSPECTED_CHANGE');
      expect(primaryLink.metadata.label).toBe('suspected change');
      expect(primaryLink.title).toMatch(/6 minutes before the first failure/);
      expect(primaryLink.title.toLowerCase()).not.toContain('caused by');
      expect(primaryLink.metadata.note.toLowerCase()).not.toContain('caused by');

      // Check before/after comparison on deployment detail
      const detailRes = await request(app)
        .get(`/api/v1/deployments/${prodDep.id}?windowMinutes=60&warmupMinutes=5`)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id);

      expect(detailRes.status).toBe(200);
      expect(detailRes.body.linkedIncidents.length).toBe(1);
      expect(detailRes.body.comparison.before.availability).toBe(100);
      expect(detailRes.body.comparison.after.availability).toBe(50);
      expect(detailRes.body.comparison.deltas.availabilityDelta).toBe(-50);
      expect(detailRes.body.comparison.deltas.p95DeltaMs).toBe(330);
      expect(detailRes.body.comparison.lowSampleSize).toBe(true);
      expect(detailRes.body.comparison.sampleSizeNote).toContain('Low sample size');

      // Check DORA report
      const doraRes = await request(app)
        .get('/api/v1/deployments/dora?range=30d&environment=prod')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id);

      expect(doraRes.status).toBe(200);
      expect(doraRes.body.summary.deploymentFrequency.totalDeployments).toBe(3); // prodDep, unmappedDep, depServiceDep
      expect(doraRes.body.summary.changeFailureRate.failedDeployments).toBeGreaterThanOrEqual(1);
      expect(doraRes.body.summary.leadTimeForChangesSeconds).toBe(1800); // 30 minutes
      const paymentsTeamRow = doraRes.body.breakdown.find(
        (b) => b.team === 'payments' && b.environment === 'prod'
      );
      expect(paymentsTeamRow).toBeDefined();
      expect(paymentsTeamRow.changeFailureRate.percentage).toBe(100);
    });

    it('correlates anomalies with recent deployments in evidence', async () => {
      const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
      const dep = await db.deployment.create({
        data: {
          organizationId: orgA.id,
          serviceId: serviceProd.id,
          environment: 'prod',
          version: 'v4.1.0',
          source: 'API',
          status: 'SUCCEEDED',
          startedAt: fiveMinsAgo,
        },
      });

      const detector = new AnomalyDetector({
        db,
        organizationId: orgA.id,
        serviceId: serviceProd.id,
      });

      const baseline = Array.from({ length: 20 }, (_, i) => 100 + (i % 5));
      const result = await detector.evaluateMetrics({
        metricName: 'latency',
        baselineHistory: baseline,
        recentSamples: [650, 700, 720],
        atTime: new Date(),
      });

      expect(result.isAnomaly).toBe(true);
      expect(result.event.evidence.suspectedChanges).toBeDefined();
      expect(result.event.evidence.suspectedChanges[0].deploymentId).toBe(dep.id);
    });

    it('detects rollbacks when an earlier version is redeployed and supports deployment freeze flags', async () => {
      // Deploy v1.0.0 -> v1.1.0 -> v1.0.0 (rollback)
      await request(app)
        .post('/api/v1/deployments')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          serviceId: serviceProd.id,
          environment: 'prod',
          version: 'v1.0.0',
          startedAt: new Date(Date.now() - 300000).toISOString(),
        });

      await request(app)
        .post('/api/v1/deployments')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          serviceId: serviceProd.id,
          environment: 'prod',
          version: 'v1.1.0',
          startedAt: new Date(Date.now() - 200000).toISOString(),
        });

      const rollbackRes = await request(app)
        .post('/api/v1/deployments')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Organization-Id', orgA.id)
        .send({
          serviceId: serviceProd.id,
          environment: 'prod',
          version: 'v1.0.0',
          startedAt: new Date(Date.now() - 100000).toISOString(),
        });

      expect(rollbackRes.status).toBe(201);
      expect(rollbackRes.body.deployment.isRollback).toBe(true);
      expect(rollbackRes.body.deployment.rollbackReason).toContain('v1.0.0');

      // Deployment Freeze via SLO/automation helper + API
      const freeze = await setDeploymentFreeze(db, {
        organizationId: orgA.id,
        environment: 'prod',
        reason: 'SLO burn rate exceeded',
        source: 'SLO_POLICY',
      });
      expect(freeze.isFrozen).toBe(true);

      const check = await isDeploymentFrozen(db, { organizationId: orgA.id, environment: 'prod' });
      expect(check.frozen).toBe(true);

      await releaseDeploymentFreeze(db, { freezeId: freeze.id });
      const afterRelease = await isDeploymentFrozen(db, {
        organizationId: orgA.id,
        environment: 'prod',
      });
      expect(afterRelease.frozen).toBe(false);
    });
  });
});
