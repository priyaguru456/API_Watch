import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { validateUrl, safeFetch } from '@apiwatch/ssrf-guard';
import { BadRequestError, NotFoundError } from '@apiwatch/shared';
import { createRequireAuthMiddleware, createResolveOrgMiddleware } from '../middleware/auth.js';
import { requireScope } from './scopes.js';
import { paginateWithCursor } from './pagination.js';
import { createIdempotencyMiddleware } from './idempotency.js';
import { createV1RateLimitMiddleware } from './rate-limit.js';
import { etagMiddleware, enforceIfMatch } from './etag.js';
import { v1ProblemErrorHandler } from './problem-details.js';
import { buildOpenApiSpec, renderOpenApiDocsHtml } from './openapi.js';
import {
  registerWebhookEndpoint,
  rotateWebhookSecret,
  sanitizeWebhookEndpoint,
  replayWebhookDelivery,
  dispatchWebhookEvent,
} from '../services/webhook.service.js';
import {
  buildSlackOAuthUrl,
  connectSlackOAuth,
  connectPagerDuty,
  connectGitHub,
  connectIssueTracker,
  sendIntegrationEvent,
  checkIntegrationHealth,
  disconnectIntegration,
  sanitizeIntegration,
} from '../services/integration.service.js';
import {
  generateReport,
  formatReportOutput,
  runReportSchedule,
  validateTimezone,
  computeNextRunAt,
  REPORT_TYPES,
  REPORT_FREQUENCIES,
  REPORT_SCOPES,
  REPORT_FORMATS,
} from '../services/report.service.js';
import { getStartDateForRange } from '../routes/analytics.routes.js';
import { createSyncSchemaRouter, createSyncRouter } from './sync.routes.js';
import { evaluateDeployGate, verifyGateProof } from '../services/deploy-gate.service.js';

const createServiceBodySchema = z.object({
  name: z.string().min(1).max(120),
  url: z.string().url(),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']).default('GET'),
  environment: z.string().min(1).max(40).default('prod'),
  intervalSeconds: z.number().int().min(10).max(86400).default(60),
  timeoutMs: z.number().int().min(100).max(60000).default(5000),
  groupId: z.string().optional().nullable(),
});

const updateServiceBodySchema = z.object({
  name: z.string().min(1).max(120).optional(),
  url: z.string().url().optional(),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']).optional(),
  environment: z.string().min(1).max(40).optional(),
  intervalSeconds: z.number().int().min(10).max(86400).optional(),
  timeoutMs: z.number().int().min(100).max(60000).optional(),
  isPaused: z.boolean().optional(),
});

const createDeploymentBodySchema = z.object({
  serviceId: z.string().optional().nullable(),
  environment: z.string().min(1).max(40).default('prod'),
  version: z.string().min(1).max(120),
  commitSha: z.string().max(64).optional().nullable(),
  actor: z.string().max(120).optional().nullable(),
  status: z.string().default('SUCCEEDED'),
});

const createWebhookBodySchema = z.object({
  name: z.string().min(1).max(120),
  url: z.string().url(),
  description: z.string().max(500).optional().nullable(),
  eventTypes: z.array(z.string().min(1)).min(1),
});

const updateWebhookBodySchema = z.object({
  name: z.string().min(1).max(120).optional(),
  url: z.string().url().optional(),
  description: z.string().max(500).optional().nullable(),
  eventTypes: z.array(z.string().min(1)).min(1).optional(),
  isActive: z.boolean().optional(),
});

const generateReportBodySchema = z.object({
  reportType: z.enum(REPORT_TYPES).default('RELIABILITY'),
  frequency: z.enum(REPORT_FREQUENCIES).default('WEEKLY'),
  scopeType: z.enum(REPORT_SCOPES).default('ORG'),
  scopeId: z.string().optional().nullable(),
  format: z.enum(REPORT_FORMATS).default('JSON'),
  retentionDays: z.number().int().min(1).max(3650).default(90),
  periodStart: z.string().optional(),
  periodEnd: z.string().optional(),
});

const createReportScheduleBodySchema = z.object({
  name: z.string().min(1).max(120),
  reportType: z.enum(REPORT_TYPES),
  frequency: z.enum(REPORT_FREQUENCIES),
  scopeType: z.enum(REPORT_SCOPES).default('ORG'),
  scopeId: z.string().optional().nullable(),
  timezone: z.string().default('UTC'),
  recipients: z.array(z.string().email()).min(1),
  format: z.enum(REPORT_FORMATS).default('PDF'),
  retentionDays: z.number().int().min(1).max(3650).default(90),
  isEnabled: z.boolean().default(true),
});

function sanitizeService(s) {
  if (!s) return null;
  const { encryptedCredentials, ...rest } = s;
  return { ...rest, hasCredentials: Boolean(encryptedCredentials) };
}

/**
 * Creates the Public REST API /v1 router.
 *
 * @param {object} [options]
 * @param {import('@prisma/client').PrismaClient} [options.db]
 * @param {any} [options.vault]
 * @param {Function} [options.fetchFn]
 * @param {Function} [options.sendEmailFn]
 * @param {number} [options.rateLimit]
 */
export function createV1Router(options = {}) {
  const db = options.db || prisma;
  const vault = options.vault || null;
  const fetchFn = options.fetchFn || safeFetch;
  const sendEmailFn = options.sendEmailFn || null;

  const router = Router();
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });
  const rateLimiter = createV1RateLimitMiddleware({ limit: options.rateLimit ?? 120 });
  const idempotency = createIdempotencyMiddleware({ db });

  // Public OpenAPI 3.1 spec & Interactive Docs
  router.get('/openapi.json', (req, res) => {
    const spec = buildOpenApiSpec('/v1');
    res.json(spec);
  });

  router.get('/docs', (_req, res) => {
    res.type('text/html; charset=utf-8').send(renderOpenApiDocsHtml('/v1/openapi.json'));
  });

  // Public JSON Schema for apiwatch.yml editor autocomplete & validation
  router.use('/sync', createSyncSchemaRouter());

  // All operational /v1 endpoints require auth, org resolution, rate limit headers, ETags, and Idempotency-Key
  router.use(requireAuth);
  router.use(resolveOrg);
  router.use(rateLimiter);
  router.use(etagMiddleware);
  router.use(idempotency);

  // ==========================================
  // SERVICES
  // ==========================================
  router.get('/services', requireScope('services:read'), async (req, res, next) => {
    try {
      const all = await db.service.findMany({ where: { organizationId: req.organizationId } });
      let filtered = all.map(sanitizeService);
      if (req.query.environment) {
        filtered = filtered.filter((s) => s.environment === req.query.environment);
      }
      if (req.query.status) {
        filtered = filtered.filter((s) => s.status === req.query.status);
      }
      filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      res.json(paginateWithCursor(filtered, { cursor: req.query.cursor, limit: req.query.limit }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/services', requireScope('services:write'), async (req, res, next) => {
    try {
      const parsed = createServiceBodySchema.parse(req.body);
      await validateUrl(parsed.url);

      const service = await db.service.create({
        data: {
          organizationId: req.organizationId,
          name: parsed.name,
          url: parsed.url,
          method: parsed.method,
          environment: parsed.environment,
          intervalSeconds: parsed.intervalSeconds,
          timeoutMs: parsed.timeoutMs,
          groupId: parsed.groupId || null,
          status: 'PENDING',
        },
      });

      dispatchWebhookEvent({
        db,
        organizationId: req.organizationId,
        eventType: 'service.created',
        payload: sanitizeService(service),
        fetchFn,
      }).catch(() => {});

      res.status(201).json({ data: sanitizeService(service) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/services/:id', requireScope('services:read'), async (req, res, next) => {
    try {
      const service = await db.service.findUnique({ where: { id: req.params.id } });
      if (!service || service.organizationId !== req.organizationId) {
        throw new NotFoundError('Service not found');
      }
      res.json({ data: sanitizeService(service) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/services/:id', requireScope('services:write'), async (req, res, next) => {
    try {
      const existing = await db.service.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Service not found');
      }
      if (!enforceIfMatch(req, res, { data: sanitizeService(existing) })) return;

      const parsed = updateServiceBodySchema.parse(req.body);
      if (parsed.url) {
        await validateUrl(parsed.url);
      }

      const updated = await db.service.update({
        where: { id: req.params.id },
        data: parsed,
      });

      dispatchWebhookEvent({
        db,
        organizationId: req.organizationId,
        eventType: 'service.updated',
        payload: sanitizeService(updated),
        fetchFn,
      }).catch(() => {});

      res.json({ data: sanitizeService(updated) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/services/:id', requireScope('services:write'), async (req, res, next) => {
    try {
      const existing = await db.service.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Service not found');
      }
      if (!enforceIfMatch(req, res, { data: sanitizeService(existing) })) return;

      await db.service.delete({ where: { id: req.params.id } });

      dispatchWebhookEvent({
        db,
        organizationId: req.organizationId,
        eventType: 'service.deleted',
        payload: { id: req.params.id },
        fetchFn,
      }).catch(() => {});

      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // INCIDENTS
  // ==========================================
  router.get('/incidents', requireScope('incidents:read'), async (req, res, next) => {
    try {
      let incidents = await db.incident.findMany({ where: { organizationId: req.organizationId } });
      if (req.query.status) {
        incidents = incidents.filter((i) => i.status === req.query.status);
      }
      if (req.query.severity) {
        incidents = incidents.filter((i) => i.severity === req.query.severity);
      }
      incidents.sort(
        (a, b) => new Date(b.startedAt || b.createdAt) - new Date(a.startedAt || a.createdAt)
      );
      res.json(paginateWithCursor(incidents, { cursor: req.query.cursor, limit: req.query.limit }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/incidents/:id', requireScope('incidents:read'), async (req, res, next) => {
    try {
      const incident = await db.incident.findUnique({ where: { id: req.params.id } });
      if (!incident || incident.organizationId !== req.organizationId) {
        throw new NotFoundError('Incident not found');
      }
      res.json({ data: incident });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/incidents/:id/acknowledge',
    requireScope('incidents:write'),
    async (req, res, next) => {
      try {
        const existing = await db.incident.findUnique({ where: { id: req.params.id } });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Incident not found');
        }
        const updated = await db.incident.update({
          where: { id: req.params.id },
          data: { status: 'ACKNOWLEDGED', acknowledgedAt: new Date() },
        });
        dispatchWebhookEvent({
          db,
          organizationId: req.organizationId,
          eventType: 'incident.acknowledged',
          payload: updated,
          fetchFn,
        }).catch(() => {});
        res.json({ data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/incidents/:id/resolve', requireScope('incidents:write'), async (req, res, next) => {
    try {
      const existing = await db.incident.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Incident not found');
      }
      const updated = await db.incident.update({
        where: { id: req.params.id },
        data: { status: 'RESOLVED', resolvedAt: new Date() },
      });
      dispatchWebhookEvent({
        db,
        organizationId: req.organizationId,
        eventType: 'incident.resolved',
        payload: updated,
        fetchFn,
      }).catch(() => {});
      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // DEPLOYMENTS
  // ==========================================
  router.get('/deployments', requireScope('deployments:read'), async (req, res, next) => {
    try {
      let deployments = await db.deployment.findMany({
        where: { organizationId: req.organizationId },
      });
      if (req.query.serviceId) {
        deployments = deployments.filter((d) => d.serviceId === req.query.serviceId);
      }
      deployments.sort(
        (a, b) => new Date(b.deployedAt || b.createdAt) - new Date(a.deployedAt || a.createdAt)
      );
      res.json(
        paginateWithCursor(deployments, { cursor: req.query.cursor, limit: req.query.limit })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/deployments', requireScope('deployments:write'), async (req, res, next) => {
    try {
      const parsed = createDeploymentBodySchema.parse(req.body);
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
          serviceId: parsed.serviceId || null,
          environment: parsed.environment,
          version: parsed.version,
          commitSha: parsed.commitSha || null,
          actor: parsed.actor || req.user?.email || 'api-key',
          status: parsed.status,
          gateProof: verifiedGateProof,
          deployedAt: new Date(),
        },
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

      dispatchWebhookEvent({
        db,
        organizationId: req.organizationId,
        eventType: 'deployment.created',
        payload: deployment,
        fetchFn,
      }).catch(() => {});
      res.status(201).json({ data: deployment });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // DEPLOY GATE
  // ==========================================
  router.get('/deploy-gate', requireScope('gate:read'), async (req, res, next) => {
    try {
      const serviceIdentifier = String(req.query.service || req.query.serviceId || '').trim();
      if (!serviceIdentifier) {
        throw new BadRequestError('Query parameter `service` is required');
      }
      const environment = String(req.query.environment || req.query.env || 'prod')
        .trim()
        .toLowerCase();
      if (!['prod', 'staging', 'dev', 'test', 'preview'].includes(environment)) {
        throw new BadRequestError(
          'Invalid `environment` parameter. Expected one of: prod, staging, dev, test, preview'
        );
      }

      const result = await evaluateDeployGate(db, {
        organizationId: req.organizationId,
        serviceIdentifier,
        environment,
        actorType: req.apiKey ? 'API' : 'USER',
        actorId: req.user?.id || null,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') || null,
      });

      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // SLOS
  // ==========================================
  router.get('/slos', requireScope('slos:read'), async (req, res, next) => {
    try {
      const slos = await db.slo.findMany({ where: { organizationId: req.organizationId } });
      res.json(paginateWithCursor(slos, { cursor: req.query.cursor, limit: req.query.limit }));
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // ANALYTICS (Aggregates Only)
  // ==========================================
  router.get('/analytics/availability', requireScope('analytics:read'), async (req, res, next) => {
    try {
      const range = req.query.range || '24h';
      const startDate = getStartDateForRange(range);
      const aggregates = await db.metricAggregate.findMany({
        where: {
          organizationId: req.organizationId,
          bucketStart: { gte: startDate },
          ...(req.query.serviceId ? { serviceId: req.query.serviceId } : {}),
        },
        orderBy: { bucketStart: 'asc' },
      });

      let totalChecks = 0;
      let failedChecks = 0;
      for (const agg of aggregates) {
        totalChecks += agg.totalChecks || 0;
        failedChecks += agg.failedChecks || 0;
      }
      const availability =
        totalChecks > 0
          ? Math.round(((totalChecks - failedChecks) / totalChecks) * 10000) / 100
          : 100.0;
      const errorRate =
        totalChecks > 0 ? Math.round((failedChecks / totalChecks) * 10000) / 100 : 0.0;

      res.json({
        data: { range, totalChecks, failedChecks, availability, errorRate },
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // WEBHOOKS
  // ==========================================
  router.get('/webhooks', requireScope('webhooks:read'), async (req, res, next) => {
    try {
      const endpoints = await db.webhookEndpoint.findMany({
        where: { organizationId: req.organizationId },
      });
      res.json(
        paginateWithCursor(endpoints.map(sanitizeWebhookEndpoint), {
          cursor: req.query.cursor,
          limit: req.query.limit,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/webhooks', requireScope('webhooks:write'), async (req, res, next) => {
    try {
      const parsed = createWebhookBodySchema.parse(req.body);
      const result = await registerWebhookEndpoint({
        db,
        organizationId: req.organizationId,
        ...parsed,
      });
      res.status(201).json({ data: result.endpoint, signingSecret: result.signingSecret });
    } catch (err) {
      next(err);
    }
  });

  router.get('/webhooks/:id', requireScope('webhooks:read'), async (req, res, next) => {
    try {
      const endpoint = await db.webhookEndpoint.findUnique({ where: { id: req.params.id } });
      if (!endpoint || endpoint.organizationId !== req.organizationId) {
        throw new NotFoundError('Webhook endpoint not found');
      }
      res.json({ data: sanitizeWebhookEndpoint(endpoint) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/webhooks/:id', requireScope('webhooks:write'), async (req, res, next) => {
    try {
      const existing = await db.webhookEndpoint.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Webhook endpoint not found');
      }
      const parsed = updateWebhookBodySchema.parse(req.body);
      if (parsed.url) {
        await validateUrl(parsed.url);
      }
      const updated = await db.webhookEndpoint.update({
        where: { id: req.params.id },
        data: {
          ...parsed,
          ...(parsed.isActive === true ? { consecutiveFailures: 0, disabledReason: null } : {}),
        },
      });
      res.json({ data: sanitizeWebhookEndpoint(updated) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/webhooks/:id', requireScope('webhooks:write'), async (req, res, next) => {
    try {
      const existing = await db.webhookEndpoint.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Webhook endpoint not found');
      }
      await db.webhookEndpoint.delete({ where: { id: req.params.id } });
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/webhooks/:id/rotate-secret',
    requireScope('webhooks:write'),
    async (req, res, next) => {
      try {
        const result = await rotateWebhookSecret({
          db,
          organizationId: req.organizationId,
          endpointId: req.params.id,
          retireSecondary: Boolean(req.body?.retireSecondary),
        });
        res.json({ data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/webhooks/:id/deliveries', requireScope('webhooks:read'), async (req, res, next) => {
    try {
      const endpoint = await db.webhookEndpoint.findUnique({ where: { id: req.params.id } });
      if (!endpoint || endpoint.organizationId !== req.organizationId) {
        throw new NotFoundError('Webhook endpoint not found');
      }
      const deliveries = await db.webhookDelivery.findMany({
        where: { organizationId: req.organizationId, endpointId: req.params.id },
      });
      res.json(
        paginateWithCursor(deliveries, { cursor: req.query.cursor, limit: req.query.limit })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/webhooks/:id/deliveries/:deliveryId/replay',
    requireScope('webhooks:write'),
    async (req, res, next) => {
      try {
        const updated = await replayWebhookDelivery({
          db,
          organizationId: req.organizationId,
          endpointId: req.params.id,
          deliveryId: req.params.deliveryId,
          fetchFn,
        });
        res.json({ data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // INTEGRATIONS HUB
  // ==========================================
  router.get('/integrations', requireScope('integrations:read'), async (req, res, next) => {
    try {
      const list = await db.integration.findMany({
        where: { organizationId: req.organizationId },
      });
      res.json({ data: list.map(sanitizeIntegration) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/integrations/slack/oauth/start', requireScope('integrations:write'), (req, res) => {
    const result = buildSlackOAuthUrl({
      organizationId: req.organizationId,
      redirectUri: req.query.redirectUri,
    });
    res.json({ data: result });
  });

  router.get(
    '/integrations/slack/oauth/callback',
    requireScope('integrations:write'),
    async (req, res, next) => {
      try {
        const integration = await connectSlackOAuth({
          db,
          vault,
          organizationId: req.organizationId,
          code: req.query.code,
          redirectUri: req.query.redirectUri,
          fetchFn,
        });
        res.status(201).json({ data: integration });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/integrations/slack/connect',
    requireScope('integrations:write'),
    async (req, res, next) => {
      try {
        const integration = await connectSlackOAuth({
          db,
          vault,
          organizationId: req.organizationId,
          code: req.body?.code,
          redirectUri: req.body?.redirectUri,
          workspaceName: req.body?.workspaceName,
          channelId: req.body?.channelId,
          fetchFn,
        });
        res.status(201).json({ data: integration });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/integrations/pagerduty',
    requireScope('integrations:write'),
    async (req, res, next) => {
      try {
        const integration = await connectPagerDuty({
          db,
          vault,
          organizationId: req.organizationId,
          name: req.body?.name,
          routingKey: req.body?.routingKey,
          serviceName: req.body?.serviceName,
        });
        res.status(201).json({ data: integration });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/integrations/github',
    requireScope('integrations:write'),
    async (req, res, next) => {
      try {
        const integration = await connectGitHub({
          db,
          vault,
          organizationId: req.organizationId,
          name: req.body?.name,
          owner: req.body?.owner,
          repo: req.body?.repo,
          accessToken: req.body?.accessToken,
        });
        res.status(201).json({ data: integration });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/integrations/jira', requireScope('integrations:write'), async (req, res, next) => {
    try {
      const integration = await connectIssueTracker({
        db,
        vault,
        organizationId: req.organizationId,
        provider: 'JIRA',
        name: req.body?.name,
        baseUrl: req.body?.baseUrl,
        projectKey: req.body?.projectKey,
        email: req.body?.email,
        apiToken: req.body?.apiToken,
      });
      res.status(201).json({ data: integration });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/integrations/linear',
    requireScope('integrations:write'),
    async (req, res, next) => {
      try {
        const integration = await connectIssueTracker({
          db,
          vault,
          organizationId: req.organizationId,
          provider: 'LINEAR',
          name: req.body?.name,
          teamId: req.body?.teamId,
          apiToken: req.body?.apiToken,
        });
        res.status(201).json({ data: integration });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/integrations/:id/health-check',
    requireScope('integrations:write'),
    async (req, res, next) => {
      try {
        const updated = await checkIntegrationHealth({
          db,
          vault,
          organizationId: req.organizationId,
          integrationId: req.params.id,
          fetchFn,
        });
        res.json({ data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/integrations/:id/events',
    requireScope('integrations:write'),
    async (req, res, next) => {
      try {
        const result = await sendIntegrationEvent({
          db,
          vault,
          organizationId: req.organizationId,
          integrationId: req.params.id,
          eventType: req.body?.eventType || 'notification.test',
          payload: req.body?.payload || {},
          fetchFn,
        });
        res.json({ data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete('/integrations/:id', requireScope('integrations:write'), async (req, res, next) => {
    try {
      const result = await disconnectIntegration({
        db,
        vault,
        organizationId: req.organizationId,
        integrationId: req.params.id,
        fetchFn,
      });
      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // REPORTS & SCHEDULES
  // ==========================================
  router.get('/reports', requireScope('reports:read'), async (req, res, next) => {
    try {
      const runs = await db.reportRun.findMany({
        where: {
          organizationId: req.organizationId,
          ...(req.query.reportType ? { reportType: req.query.reportType } : {}),
        },
      });
      res.json(paginateWithCursor(runs, { cursor: req.query.cursor, limit: req.query.limit }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/reports/generate', requireScope('reports:write'), async (req, res, next) => {
    try {
      const parsed = generateReportBodySchema.parse(req.body);
      const run = await generateReport({
        db,
        organizationId: req.organizationId,
        ...parsed,
      });
      res.status(201).json({ data: run });
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports/schedules', requireScope('reports:read'), async (req, res, next) => {
    try {
      const schedules = await db.reportSchedule.findMany({
        where: { organizationId: req.organizationId },
      });
      res.json({ data: schedules });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reports/schedules', requireScope('reports:write'), async (req, res, next) => {
    try {
      const parsed = createReportScheduleBodySchema.parse(req.body);
      if (!validateTimezone(parsed.timezone)) {
        throw new BadRequestError(`Invalid IANA timezone: ${parsed.timezone}`);
      }
      const schedule = await db.reportSchedule.create({
        data: {
          organizationId: req.organizationId,
          ...parsed,
          nextRunAt: computeNextRunAt(parsed.frequency),
        },
      });
      res.status(201).json({ data: schedule });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/reports/schedules/:id', requireScope('reports:write'), async (req, res, next) => {
    try {
      const existing = await db.reportSchedule.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Report schedule not found');
      }
      if (req.body?.timezone && !validateTimezone(req.body.timezone)) {
        throw new BadRequestError(`Invalid IANA timezone: ${req.body.timezone}`);
      }
      const updated = await db.reportSchedule.update({
        where: { id: req.params.id },
        data: req.body || {},
      });
      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/reports/schedules/:id', requireScope('reports:write'), async (req, res, next) => {
    try {
      const existing = await db.reportSchedule.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Report schedule not found');
      }
      await db.reportSchedule.delete({ where: { id: req.params.id } });
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/reports/schedules/:id/run',
    requireScope('reports:write'),
    async (req, res, next) => {
      try {
        const result = await runReportSchedule({
          db,
          organizationId: req.organizationId,
          scheduleId: req.params.id,
          sendEmailFn,
        });
        res.json({ data: result.run, emailDeliveredTo: result.email.to });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/reports/:id', requireScope('reports:read'), async (req, res, next) => {
    try {
      const run = await db.reportRun.findUnique({ where: { id: req.params.id } });
      if (!run || run.organizationId !== req.organizationId) {
        throw new NotFoundError('Report not found');
      }
      const requestedFormat = req.query.format || run.format || 'JSON';
      const formatted = formatReportOutput(run, requestedFormat);
      if (String(requestedFormat).toUpperCase() === 'JSON') {
        return res.json({ data: formatted.body });
      }
      return res.type(formatted.contentType).send(formatted.body);
    } catch (err) {
      next(err);
    }
  });

  // Declarative GitOps Sync & Org Secrets
  router.use('/sync', createSyncRouter({ db, vault }));

  // RFC 7807 Problem Details error handler scoped to /v1
  router.use(v1ProblemErrorHandler);

  return router;
}
