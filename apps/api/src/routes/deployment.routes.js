import crypto from 'node:crypto';
import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import {
  createDeploymentSchema,
  updateDeploymentSchema,
  deploymentQuerySchema,
  createDeploymentMappingSchema,
  createDeliveryKeySchema,
  createDeploymentFreezeSchema,
  verifyWebhookSignature,
  resolveDeploymentMappedServices,
  detectRollback,
  isDeploymentFrozen,
  setDeploymentFreeze,
  releaseDeploymentFreeze,
  BadRequestError,
  NotFoundError,
  UnauthorizedError,
} from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import {
  computeBeforeAfterComparison,
  computeDoraMetrics,
} from '../services/deployment-analytics.service.js';
import { verifyGateProof } from '../services/deploy-gate.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';

const WEBHOOK_SOURCES = new Set(['GITHUB', 'GITLAB', 'JENKINS', 'VERCEL']);
const MAX_WEBHOOK_PAYLOAD_BYTES = 256 * 1024; // 256 KB
const DEFAULT_TIMESTAMP_TOLERANCE_SECONDS = 300; // 5 minutes

function normalizeWebhookStatus(rawStatus) {
  const s = String(rawStatus || '').toUpperCase();
  if (['SUCCESS', 'SUCCEEDED', 'READY', 'COMPLETED', 'PASSED', 'ACTIVE'].includes(s))
    return 'SUCCEEDED';
  if (['FAILURE', 'FAILED', 'ERROR', 'ABORTED', 'CANCELED', 'CANCELLED'].includes(s))
    return 'FAILED';
  if (['ROLLED_BACK', 'ROLLBACK', 'REVERTED'].includes(s)) return 'ROLLED_BACK';
  if (['STARTED', 'IN_PROGRESS', 'PENDING', 'QUEUED', 'BUILDING', 'RUNNING'].includes(s))
    return 'STARTED';
  return 'SUCCEEDED';
}

function normalizeWebhookEnvironment(rawEnv) {
  const e = String(rawEnv || 'prod')
    .toLowerCase()
    .trim();
  if (['production', 'prod', 'live'].includes(e)) return 'prod';
  if (['staging', 'stage', 'preprod'].includes(e)) return 'staging';
  if (['preview', 'pr', 'review'].includes(e)) return 'preview';
  if (['test', 'testing', 'qa', 'ci'].includes(e)) return 'test';
  if (['dev', 'development', 'local'].includes(e)) return 'dev';
  return null;
}

/**
 * Normalizes incoming webhook payloads from GitHub, GitLab, Jenkins, or Vercel.
 */
function normalizeWebhookPayload(source, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestError('Malformed webhook payload: JSON object required');
  }

  let version = null;
  let commitSha = null;
  let branch = null;
  let author = null;
  let environment = null;
  let status = null;
  let url = null;
  let project = null;
  let startedAt = null;
  let finishedAt = null;
  let commitTimestamp = null;

  if (source === 'GITHUB') {
    const dep = body.deployment || {};
    const depStatus = body.deployment_status || {};
    const repo = body.repository || {};
    project = body.project || repo.full_name || repo.name || null;
    commitSha = body.commitSha || dep.sha || body.after || body.head_commit?.id || null;
    version =
      body.version ||
      dep.ref ||
      (commitSha ? commitSha.slice(0, 12) : null) ||
      dep.id?.toString() ||
      null;
    branch =
      body.branch || dep.ref || (body.ref ? String(body.ref).replace(/^refs\/heads\//, '') : null);
    author =
      body.author ||
      dep.creator?.login ||
      body.sender?.login ||
      body.head_commit?.author?.email ||
      null;
    environment = normalizeWebhookEnvironment(
      body.environment || dep.environment || depStatus.environment || 'prod'
    );
    status = normalizeWebhookStatus(
      body.status || depStatus.state || (body.action === 'created' ? 'STARTED' : 'SUCCEEDED')
    );
    url =
      body.url ||
      depStatus.target_url ||
      depStatus.deployment_url ||
      dep.url ||
      repo.html_url ||
      null;
    startedAt = body.startedAt || dep.created_at || null;
    finishedAt = body.finishedAt || depStatus.updated_at || null;
    commitTimestamp = body.commitTimestamp || body.head_commit?.timestamp || null;
  } else if (source === 'GITLAB') {
    const proj = body.project || {};
    const commit = body.commit || {};
    project =
      body.project_name ||
      proj.path_with_namespace ||
      proj.name ||
      (typeof body.project === 'string' ? body.project : null);
    commitSha = body.commitSha || body.commit_sha || commit.id || body.checkout_sha || null;
    version =
      body.version || body.deployment_id?.toString() || (commitSha ? commitSha.slice(0, 12) : null);
    branch = body.branch || body.ref || null;
    author = body.author || body.user?.username || body.user_name || commit.author?.name || null;
    environment = normalizeWebhookEnvironment(body.environment || 'prod');
    status = normalizeWebhookStatus(body.status || 'SUCCEEDED');
    url = body.url || body.deployable_url || proj.web_url || null;
    startedAt = body.startedAt || body.status_changed_at || null;
    finishedAt = body.finishedAt || null;
    commitTimestamp = body.commitTimestamp || commit.timestamp || null;
  } else if (source === 'JENKINS') {
    const build = body.build || {};
    project = body.project || body.name || body.jobName || null;
    commitSha = body.commitSha || build.scm?.commit || body.gitCommit || null;
    version =
      body.version ||
      (build.number !== undefined ? `build-${build.number}` : null) ||
      (commitSha ? commitSha.slice(0, 12) : null);
    branch = body.branch || build.scm?.branch || null;
    author = body.author || body.triggeredBy || null;
    environment = normalizeWebhookEnvironment(body.environment || 'prod');
    status = normalizeWebhookStatus(body.status || build.status || build.phase || 'SUCCEEDED');
    url = body.url || build.full_url || build.url || null;
    startedAt = body.startedAt || null;
    finishedAt = body.finishedAt || null;
    commitTimestamp = body.commitTimestamp || null;
  } else if (source === 'VERCEL') {
    const payload = body.payload || body;
    const dep = payload.deployment || payload;
    const meta = dep.meta || {};
    project = body.project || payload.name || dep.name || meta.githubRepo || null;
    commitSha = body.commitSha || meta.githubCommitSha || meta.gitlabCommitSha || null;
    version = body.version || dep.id || dep.uid || (commitSha ? commitSha.slice(0, 12) : null);
    branch = body.branch || meta.githubCommitRef || meta.gitlabCommitRef || null;
    author = body.author || meta.githubCommitAuthorLogin || meta.githubCommitAuthorName || null;
    environment = normalizeWebhookEnvironment(
      body.environment || payload.target || dep.target || 'prod'
    );
    status = normalizeWebhookStatus(
      body.status || body.type?.split('.')?.[1] || dep.readyState || 'SUCCEEDED'
    );
    url =
      body.url || (dep.url ? (dep.url.startsWith('http') ? dep.url : `https://${dep.url}`) : null);
    startedAt = body.startedAt || (dep.createdAt ? new Date(dep.createdAt).toISOString() : null);
    finishedAt = body.finishedAt || null;
    commitTimestamp = body.commitTimestamp || null;
  }

  if (!version || typeof version !== 'string' || !version.trim()) {
    throw new BadRequestError('Malformed webhook payload: unable to determine deployment version');
  }

  if (!environment) {
    throw new BadRequestError('Malformed webhook payload: invalid environment');
  }

  return {
    version: version.trim(),
    commitSha,
    branch,
    author,
    environment,
    status,
    url,
    project,
    startedAt: startedAt ? new Date(startedAt) : new Date(),
    finishedAt: finishedAt ? new Date(finishedAt) : status === 'STARTED' ? null : new Date(),
    commitTimestamp: commitTimestamp ? new Date(commitTimestamp) : null,
  };
}

/**
 * Webhook Receiver Router: POST /hooks/deployments/:source
 */
export function createDeploymentWebhookRouter({
  db = prisma,
  vault = createVaultService({ db }),
  auditService = createAuditService({ db }),
  timestampToleranceSeconds = DEFAULT_TIMESTAMP_TOLERANCE_SECONDS,
} = {}) {
  const router = Router();

  router.post('/:source', async (req, res, next) => {
    try {
      const source = String(req.params.source || '').toUpperCase();
      if (!WEBHOOK_SOURCES.has(source)) {
        throw new BadRequestError(`Unsupported deployment webhook source: ${req.params.source}`);
      }

      const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');
      if (Buffer.byteLength(rawBody) > MAX_WEBHOOK_PAYLOAD_BYTES) {
        return res.status(413).json({
          success: false,
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: `Webhook payload exceeds maximum size of ${MAX_WEBHOOK_PAYLOAD_BYTES} bytes`,
          },
        });
      }

      // Timestamp tolerance check if header provided
      const tsHeader =
        req.headers['x-webhook-timestamp'] ||
        req.headers['x-hub-timestamp'] ||
        req.headers['x-timestamp'];
      if (tsHeader !== undefined) {
        const parsedTs = Number(tsHeader);
        const tsMs = Number.isFinite(parsedTs)
          ? parsedTs < 1e12
            ? parsedTs * 1000
            : parsedTs
          : new Date(String(tsHeader)).getTime();
        if (Number.isNaN(tsMs)) {
          throw new BadRequestError('Invalid webhook timestamp header');
        }
        const ageSeconds = (Date.now() - tsMs) / 1000;
        if (ageSeconds > timestampToleranceSeconds || ageSeconds < -60) {
          throw new UnauthorizedError('Webhook timestamp outside allowed tolerance window');
        }
      }

      const orgIdFilter =
        (typeof req.headers['x-organization-id'] === 'string' &&
          req.headers['x-organization-id'].trim()) ||
        (typeof req.query.orgId === 'string' && req.query.orgId.trim()) ||
        null;

      const candidateKeys = await db.deliveryKey.findMany({
        where: {
          source,
          isActive: true,
          ...(orgIdFilter ? { organizationId: orgIdFilter } : {}),
        },
      });

      let matchedKey = null;
      let lastReason = 'No active delivery key configured for source';

      for (const key of candidateKeys) {
        try {
          const plaintextSecret = await vault.decrypt(key.organizationId, key.encryptedSecret);
          const check = verifyWebhookSignature({
            source,
            secret: plaintextSecret,
            rawBody,
            headers: req.headers,
          });
          if (check.valid) {
            matchedKey = key;
            break;
          }
          lastReason = check.reason || 'Invalid webhook signature';
        } catch {
          lastReason = 'Failed to verify delivery key';
        }
      }

      if (!matchedKey) {
        if (orgIdFilter) {
          await auditService
            .log({
              organizationId: orgIdFilter,
              action: 'deployment.webhook_rejected',
              entityType: 'Deployment',
              ipAddress: req.ip,
              userAgent: req.headers['user-agent'],
              details: { source, reason: lastReason },
            })
            .catch(() => {});
        }
        throw new UnauthorizedError(`Webhook signature verification failed: ${lastReason}`);
      }

      const organizationId = matchedKey.organizationId;

      // Update key lastUsedAt asynchronously
      db.deliveryKey
        .update({ where: { id: matchedKey.id }, data: { lastUsedAt: new Date() } })
        .catch(() => {});

      // Delivery-ID idempotency
      const deliveryId =
        req.headers['x-github-delivery'] ||
        req.headers['x-gitlab-event-uuid'] ||
        req.headers['x-jenkins-delivery'] ||
        req.headers['x-vercel-delivery'] ||
        req.headers['x-delivery-id'] ||
        req.body?.deliveryId ||
        null;

      if (deliveryId) {
        const existing = await db.deployment.findUnique({
          where: {
            organizationId_source_deliveryId: {
              organizationId,
              source,
              deliveryId: String(deliveryId),
            },
          },
        });
        if (existing) {
          return res.status(200).json({
            success: true,
            duplicate: true,
            message: 'Delivery already processed (idempotent)',
            deployment: existing,
          });
        }
      }

      const normalized = normalizeWebhookPayload(source, req.body);

      const mapped = await resolveDeploymentMappedServices(db, organizationId, {
        ...normalized,
        source,
      });
      const primaryServiceId = mapped.length > 0 ? mapped[0].serviceId : null;

      const rollbackInfo = await detectRollback(db, {
        organizationId,
        serviceId: primaryServiceId,
        project: normalized.project,
        environment: normalized.environment,
        version: normalized.version,
        status: normalized.status,
      });

      const freezeStatus = await isDeploymentFrozen(db, {
        organizationId,
        environment: normalized.environment,
        serviceId: primaryServiceId,
      });

      const deployment = await db.deployment.create({
        data: {
          organizationId,
          serviceId: primaryServiceId,
          environment: normalized.environment,
          version: normalized.version,
          commitSha: normalized.commitSha,
          branch: normalized.branch,
          author: normalized.author,
          status: normalized.status,
          startedAt: normalized.startedAt,
          finishedAt: normalized.finishedAt,
          commitTimestamp: normalized.commitTimestamp,
          source,
          url: normalized.url,
          project: normalized.project,
          deliveryId: deliveryId ? String(deliveryId) : null,
          isRollback: rollbackInfo.isRollback,
          rollbackReason: rollbackInfo.rollbackReason,
          metadata: {
            mappedServices: mapped,
            frozenAtDeployTime: freezeStatus.frozen,
            rawEvent:
              req.headers['x-github-event'] ||
              req.headers['x-gitlab-event'] ||
              req.body?.type ||
              null,
          },
        },
      });

      await auditService.log({
        organizationId,
        action: 'deployment.webhook_received',
        entityType: 'Deployment',
        entityId: deployment.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        after: {
          id: deployment.id,
          source,
          version: deployment.version,
          environment: deployment.environment,
          status: deployment.status,
          isRollback: deployment.isRollback,
          deliveryId: deployment.deliveryId,
        },
      });

      res.status(201).json({
        success: true,
        duplicate: false,
        deployment,
        mappedServices: mapped,
        freezeWarning: freezeStatus.frozen ? freezeStatus.freezes[0]?.reason : null,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

/**
 * Authenticated & API-Key Deployment Management Router
 */
export function createDeploymentRouter({
  db = prisma,
  vault = createVaultService({ db }),
  auditService = createAuditService({ db }),
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // ==========================================
  // DORA METRICS PER TEAM & ENVIRONMENT
  // ==========================================
  router.get(
    '/dora',
    requirePermission('deployments:read', 'monitors:read'),
    async (req, res, next) => {
      try {
        const rangeParam = String(req.query.range || '30d');
        const rangeDays = rangeParam === '7d' ? 7 : rangeParam === '90d' ? 90 : 30;
        const environment = req.query.environment || null;
        const team = req.query.team || null;
        const failureWindowMinutes = Number(req.query.failureWindowMinutes) || 60;

        const dora = await computeDoraMetrics(db, {
          organizationId: req.organizationId,
          rangeDays,
          environment,
          team,
          failureWindowMinutes,
        });

        res.json({ success: true, ...dora });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // DEPLOYMENT FREEZE FLAGS
  // ==========================================
  router.get(
    '/freeze',
    requirePermission('deployments:read', 'monitors:read'),
    async (req, res, next) => {
      try {
        const result = await isDeploymentFrozen(db, {
          organizationId: req.organizationId,
          environment: req.query.environment || null,
          serviceId: req.query.serviceId || null,
        });
        res.json({ success: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/freeze',
    requirePermission('deployments:write', 'monitors:write'),
    async (req, res, next) => {
      try {
        const data = createDeploymentFreezeSchema.parse(req.body);
        const freeze = await setDeploymentFreeze(db, {
          organizationId: req.organizationId,
          environment: data.environment || null,
          serviceId: data.serviceId || null,
          reason: data.reason,
          source: data.source,
          createdBy: req.user?.id || null,
          expiresAt: data.expiresAt || null,
        });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user?.id,
          action: 'deployment.freeze_created',
          entityType: 'DeploymentFreeze',
          entityId: freeze.id,
          after: freeze,
        });

        res.status(201).json({ success: true, freeze });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/freeze/:freezeId',
    requirePermission('deployments:write', 'monitors:write'),
    async (req, res, next) => {
      try {
        const existing = await db.deploymentFreeze.findUnique({
          where: { id: req.params.freezeId },
        });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Deployment freeze not found');
        }

        const released = await releaseDeploymentFreeze(db, { freezeId: existing.id });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user?.id,
          action: 'deployment.freeze_released',
          entityType: 'DeploymentFreeze',
          entityId: existing.id,
          before: existing,
          after: released,
        });

        res.json({ success: true, freeze: released });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // DEPLOYMENT MAPPINGS CRUD
  // ==========================================
  router.get(
    '/mappings',
    requirePermission('deployments:read', 'monitors:read'),
    async (req, res, next) => {
      try {
        const mappings = await db.deploymentMapping.findMany({
          where: { organizationId: req.organizationId },
          orderBy: { priority: 'asc' },
        });
        res.json({ success: true, data: mappings });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/mappings',
    requirePermission('deployments:write', 'monitors:write'),
    async (req, res, next) => {
      try {
        const data = createDeploymentMappingSchema.parse(req.body);
        const mapping = await db.deploymentMapping.create({
          data: {
            organizationId: req.organizationId,
            source: data.source || null,
            pattern: data.pattern,
            serviceId: data.serviceId || null,
            serviceGroupId: data.serviceGroupId || null,
            tags: data.tags || [],
            environment: data.environment || null,
            priority: data.priority ?? 100,
          },
        });
        res.status(201).json({ success: true, mapping });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/mappings/:mappingId',
    requirePermission('deployments:write', 'monitors:write'),
    async (req, res, next) => {
      try {
        const existing = await db.deploymentMapping.findUnique({
          where: { id: req.params.mappingId },
        });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Deployment mapping not found');
        }
        await db.deploymentMapping.delete({ where: { id: existing.id } });
        res.json({ success: true, message: 'Deployment mapping deleted' });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // DELIVERY KEYS (WEBHOOK SECRETS) CRUD
  // ==========================================
  router.get(
    '/keys',
    requirePermission('deployments:read', 'api_keys:read'),
    async (req, res, next) => {
      try {
        const keys = await db.deliveryKey.findMany({
          where: { organizationId: req.organizationId },
        });
        const safeKeys = keys.map(({ encryptedSecret: _s, ...rest }) => rest);
        res.json({ success: true, data: safeKeys });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/keys',
    requirePermission('deployments:write', 'api_keys:create'),
    async (req, res, next) => {
      try {
        const data = createDeliveryKeySchema.parse(req.body);
        const rawSecret = data.secret || `whsec_${crypto.randomBytes(24).toString('hex')}`;
        const encryptedSecret = await vault.encrypt(req.organizationId, rawSecret);
        const secretPrefix = `${rawSecret.slice(0, 8)}...`;

        const created = await db.deliveryKey.create({
          data: {
            organizationId: req.organizationId,
            name: data.name,
            source: data.source,
            encryptedSecret,
            secretPrefix,
            isActive: data.isActive ?? true,
          },
        });

        const { encryptedSecret: _s, ...safeKey } = created;
        res.status(201).json({
          success: true,
          deliveryKey: safeKey,
          // Return plaintext secret once on creation (just like ApiKey)
          secret: data.secret ? undefined : rawSecret,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/keys/:keyId',
    requirePermission('deployments:write', 'api_keys:delete'),
    async (req, res, next) => {
      try {
        const existing = await db.deliveryKey.findUnique({ where: { id: req.params.keyId } });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Delivery key not found');
        }
        await db.deliveryKey.delete({ where: { id: existing.id } });
        res.json({ success: true, message: 'Delivery key deleted' });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // LIST DEPLOYMENTS
  // ==========================================
  router.get(
    '/',
    requirePermission('deployments:read', 'monitors:read'),
    async (req, res, next) => {
      try {
        const filters = deploymentQuerySchema.parse(req.query);
        const skip = (filters.page - 1) * filters.limit;

        const where = { organizationId: req.organizationId };
        if (filters.environment) where.environment = filters.environment;
        if (filters.source) where.source = filters.source;
        if (filters.status) where.status = filters.status;
        if (filters.serviceId) where.serviceId = filters.serviceId;
        if (filters.startDate || filters.endDate) {
          where.startedAt = {
            ...(filters.startDate ? { gte: new Date(filters.startDate) } : {}),
            ...(filters.endDate ? { lte: new Date(filters.endDate) } : {}),
          };
        }

        const [total, deployments] = await Promise.all([
          db.deployment.count({ where }),
          db.deployment.findMany({
            where,
            skip,
            take: filters.limit,
            orderBy: { startedAt: 'desc' },
            include: { service: true },
          }),
        ]);

        res.json({
          success: true,
          data: deployments,
          pagination: {
            page: filters.page,
            limit: filters.limit,
            total,
            totalPages: Math.ceil(total / filters.limit),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // CREATE DEPLOYMENT (MANUAL OR API KEY: deployments:write)
  // ==========================================
  router.post('/', requirePermission('deployments:write'), async (req, res, next) => {
    try {
      const data = createDeploymentSchema.parse(req.body);

      if (data.deliveryId) {
        const existing = await db.deployment.findUnique({
          where: {
            organizationId_source_deliveryId: {
              organizationId: req.organizationId,
              source: data.source,
              deliveryId: data.deliveryId,
            },
          },
        });
        if (existing) {
          return res.status(200).json({
            success: true,
            duplicate: true,
            deployment: existing,
          });
        }
      }

      const mapped = await resolveDeploymentMappedServices(db, req.organizationId, data);
      const resolvedServiceId = data.serviceId || (mapped.length > 0 ? mapped[0].serviceId : null);

      const rollbackInfo = await detectRollback(db, {
        organizationId: req.organizationId,
        serviceId: resolvedServiceId,
        project: data.project,
        environment: data.environment,
        version: data.version,
        status: data.status,
        isRollback: data.isRollback,
      });

      const freezeStatus = await isDeploymentFrozen(db, {
        organizationId: req.organizationId,
        environment: data.environment,
        serviceId: resolvedServiceId,
      });

      let verifiedGateProof = null;
      const rawGateProof = req.body?.gateProof || null;
      const gateDecisionId = req.body?.gateDecisionId || rawGateProof?.payload?.decisionId || null;

      if (rawGateProof) {
        const verification = verifyGateProof(rawGateProof);
        if (!verification.valid && !verification.expired) {
          throw new BadRequestError(`Invalid deploy gate proof: ${verification.reason}`);
        }
        verifiedGateProof = {
          ...rawGateProof,
          verified: verification.valid,
          expiredAtAttachment: verification.expired,
          attachedAt: new Date().toISOString(),
        };
      }

      const deployment = await db.deployment.create({
        data: {
          organizationId: req.organizationId,
          serviceId: resolvedServiceId,
          environment: data.environment,
          version: data.version,
          commitSha: data.commitSha || null,
          branch: data.branch || null,
          author: data.author || req.user?.email || null,
          status: data.status,
          startedAt: data.startedAt ? new Date(data.startedAt) : new Date(),
          finishedAt: data.finishedAt
            ? new Date(data.finishedAt)
            : data.status === 'STARTED'
              ? null
              : new Date(),
          commitTimestamp: data.commitTimestamp ? new Date(data.commitTimestamp) : null,
          source: data.source,
          url: data.url || null,
          project: data.project || null,
          deliveryId: data.deliveryId || null,
          isRollback: rollbackInfo.isRollback,
          rollbackReason: data.rollbackReason || rollbackInfo.rollbackReason,
          gateProof: verifiedGateProof,
          metadata: {
            ...(data.metadata || {}),
            mappedServices: mapped,
            frozenAtDeployTime: freezeStatus.frozen,
          },
        },
        include: { service: true },
      });

      if (gateDecisionId && db.deployGateDecision) {
        const linkedDecision = await db.deployGateDecision.findUnique({
          where: { id: String(gateDecisionId) },
        });
        if (linkedDecision && linkedDecision.organizationId === req.organizationId) {
          await db.deployGateDecision.update({
            where: { id: linkedDecision.id },
            data: { deploymentId: deployment.id },
          });
        }
      }

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user?.id,
        action: 'deployment.created',
        entityType: 'Deployment',
        entityId: deployment.id,
        after: {
          id: deployment.id,
          version: deployment.version,
          environment: deployment.environment,
          source: deployment.source,
          status: deployment.status,
          isRollback: deployment.isRollback,
        },
      });

      res.status(201).json({
        success: true,
        deployment,
        mappedServices: mapped,
        freezeWarning: freezeStatus.frozen ? freezeStatus.freezes[0]?.reason : null,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // GET DEPLOYMENT DETAIL (WITH LINKED INCIDENTS & COMPARE)
  // ==========================================
  router.get(
    '/:id',
    requirePermission('deployments:read', 'monitors:read'),
    async (req, res, next) => {
      try {
        const deployment = await db.deployment.findUnique({
          where: { id: req.params.id },
          include: { service: true, gateDecisions: true },
        });

        if (!deployment || deployment.organizationId !== req.organizationId) {
          throw new NotFoundError('Deployment not found');
        }

        const [links, comparison, gateDecisions, gateOverrides] = await Promise.all([
          db.incidentLink.findMany({
            where: {
              organizationId: req.organizationId,
              deploymentId: deployment.id,
            },
          }),
          computeBeforeAfterComparison(db, {
            deployment,
            windowMinutes: Number(req.query.windowMinutes) || 60,
            warmupMinutes: Number(req.query.warmupMinutes) || 5,
          }),
          db.deployGateDecision
            ? db.deployGateDecision.findMany({
                where: {
                  organizationId: req.organizationId,
                  ...(deployment.serviceId ? { serviceId: deployment.serviceId } : {}),
                  deploymentId: deployment.id,
                },
                orderBy: { createdAt: 'desc' },
              })
            : Promise.resolve([]),
          db.deployGateOverride && deployment.serviceId
            ? db.deployGateOverride.findMany({
                where: {
                  organizationId: req.organizationId,
                  serviceId: deployment.serviceId,
                  environment: deployment.environment,
                },
                orderBy: { createdAt: 'desc' },
                take: 10,
              })
            : Promise.resolve([]),
        ]);

        const linkedIncidents = [];
        for (const link of links) {
          const inc = await db.incident.findUnique({ where: { id: link.incidentId } });
          if (inc && inc.organizationId === req.organizationId) {
            linkedIncidents.push({
              ...inc,
              linkTitle: link.title,
              linkMetadata: link.metadata,
            });
          }
        }

        res.json({
          success: true,
          deployment,
          linkedIncidents,
          comparison,
          gateDecisions,
          gateOverrides,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // BEFORE / AFTER COMPARISON
  // ==========================================
  router.get(
    '/:id/compare',
    requirePermission('deployments:read', 'monitors:read'),
    async (req, res, next) => {
      try {
        const deployment = await db.deployment.findUnique({
          where: { id: req.params.id },
        });

        if (!deployment || deployment.organizationId !== req.organizationId) {
          throw new NotFoundError('Deployment not found');
        }

        const windowMinutes = Math.min(1440, Math.max(5, Number(req.query.windowMinutes) || 60));
        const warmupMinutes = Math.min(120, Math.max(0, Number(req.query.warmupMinutes) || 5));

        const comparison = await computeBeforeAfterComparison(db, {
          deployment,
          windowMinutes,
          warmupMinutes,
        });

        res.json({ success: true, ...comparison });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // UPDATE DEPLOYMENT STATUS / ROLLBACK
  // ==========================================
  router.patch('/:id', requirePermission('deployments:write'), async (req, res, next) => {
    try {
      const existing = await db.deployment.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Deployment not found');
      }

      const data = updateDeploymentSchema.parse(req.body);
      const isRollback =
        data.isRollback !== undefined
          ? data.isRollback
          : data.status === 'ROLLED_BACK'
            ? true
            : existing.isRollback;

      const updated = await db.deployment.update({
        where: { id: existing.id },
        data: {
          ...(data.status ? { status: data.status } : {}),
          ...(data.finishedAt !== undefined
            ? { finishedAt: data.finishedAt ? new Date(data.finishedAt) : null }
            : {}),
          ...(data.url !== undefined ? { url: data.url } : {}),
          ...(data.metadata
            ? { metadata: { ...(existing.metadata || {}), ...data.metadata } }
            : {}),
          isRollback,
          ...(data.rollbackReason !== undefined ? { rollbackReason: data.rollbackReason } : {}),
        },
        include: { service: true },
      });

      res.json({ success: true, deployment: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
