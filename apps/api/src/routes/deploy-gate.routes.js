import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { BadRequestError, ForbiddenError, NotFoundError } from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { createAuditService } from '../services/audit.service.js';
import {
  DEFAULT_POLICY,
  DEFAULT_REASON_ACTIONS,
  GATE_REASON_CODES,
  evaluateDeployGate,
  resolveEffectiveGatePolicy,
  resolveServiceForGate,
  verifyGateProof,
} from '../services/deploy-gate.service.js';

const environmentSchema = z.enum(['prod', 'staging', 'dev', 'test', 'preview']);
const reasonActionSchema = z.enum(['BLOCK', 'WARN', 'IGNORE']);

const createPolicySchema = z.object({
  name: z.string().min(1).max(120).default('Deploy Gate Policy'),
  serviceId: z.string().uuid().optional().nullable(),
  serviceGroupId: z.string().uuid().optional().nullable(),
  environment: environmentSchema.optional().nullable(),
  isEnabled: z.boolean().default(true),
  dryRun: z.boolean().default(false),
  minErrorBudgetPercent: z.number().min(0).max(100).default(10),
  maxBurnRate: z.number().min(0.1).max(1000).default(6),
  maxChangeFailureRatePercent: z.number().min(0).max(100).default(25),
  cfrWindowDays: z.number().int().min(1).max(90).default(14),
  cfrMinDeployments: z.number().int().min(1).max(100).default(1),
  reasonActions: z.record(z.enum(GATE_REASON_CODES), reasonActionSchema).optional().default({}),
  overrideRoles: z
    .array(z.enum(['OWNER', 'ADMIN', 'ENGINEER', 'VIEWER']))
    .min(1)
    .default(['OWNER', 'ADMIN']),
});

const updatePolicySchema = createPolicySchema.partial();

const createOverrideSchema = z.object({
  serviceId: z.string().min(1),
  environment: environmentSchema.default('prod'),
  reason: z.string().trim().min(3, 'Override reason is required (min 3 characters)').max(500),
  expiresAt: z.string().min(1, 'Override expiry timestamp is required'),
});

const verifyProofSchema = z.object({
  payload: z.record(z.any()),
  signature: z.string().min(1),
});

export function createDeployGateRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // 1. Evaluate deploy gate for a service & environment (persists audited decision)
  router.get('/evaluate', requirePermission('gate:read'), async (req, res, next) => {
    try {
      const serviceIdentifier = String(req.query.service || req.query.serviceId || '').trim();
      if (!serviceIdentifier) {
        throw new BadRequestError('Query parameter `service` is required');
      }
      const envParsed = environmentSchema.safeParse(
        req.query.environment || req.query.env || 'prod'
      );
      if (!envParsed.success) {
        throw new BadRequestError('Invalid `environment` parameter');
      }

      const result = await evaluateDeployGate(db, {
        organizationId: req.organizationId,
        serviceIdentifier,
        environment: envParsed.data,
        actorType: req.apiKey ? 'API' : 'UI',
        actorId: req.user?.id || null,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') || null,
      });

      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  // 2. Command Center summary: latest decisions + active overrides + service readiness
  router.get('/summary', requirePermission('gate:read'), async (req, res, next) => {
    try {
      const envParam = req.query.environment
        ? environmentSchema.parse(req.query.environment)
        : null;
      const [services, decisions, overrides, policies] = await Promise.all([
        db.service.findMany({
          where: {
            organizationId: req.organizationId,
            ...(envParam ? { environment: envParam } : {}),
          },
          orderBy: { name: 'asc' },
        }),
        db.deployGateDecision.findMany({
          where: { organizationId: req.organizationId },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        db.deployGateOverride.findMany({
          where: {
            organizationId: req.organizationId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: 'desc' },
        }),
        db.deployGatePolicy.findMany({
          where: { organizationId: req.organizationId },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      const latestByService = new Map();
      for (const d of decisions) {
        if (d.serviceId && !latestByService.has(d.serviceId)) {
          latestByService.set(d.serviceId, d);
        }
      }

      const serviceStatuses = services.map((svc) => {
        const latest = latestByService.get(svc.id) || null;
        return {
          serviceId: svc.id,
          serviceName: svc.name,
          environment: svc.environment,
          status: svc.status,
          latestDecision: latest
            ? {
                id: latest.id,
                decision: latest.decision,
                rawDecision: latest.rawDecision,
                dryRun: latest.dryRun,
                overridden: latest.overridden,
                reasons: latest.reasons,
                createdAt: latest.createdAt,
              }
            : null,
        };
      });

      const counts = {
        totalServices: services.length,
        allow: serviceStatuses.filter((s) => s.latestDecision?.decision === 'ALLOW').length,
        warn: serviceStatuses.filter((s) => s.latestDecision?.decision === 'WARN').length,
        block: serviceStatuses.filter((s) => s.latestDecision?.decision === 'BLOCK').length,
        unevaluated: serviceStatuses.filter((s) => !s.latestDecision).length,
        activeOverrides: overrides.length,
        policiesCount: policies.length,
      };

      res.json({
        success: true,
        data: {
          counts,
          services: serviceStatuses,
          recentDecisions: decisions.slice(0, 10),
          activeOverrides: overrides,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. List policies
  router.get('/policies', requirePermission('gate:read'), async (req, res, next) => {
    try {
      const where = { organizationId: req.organizationId };
      if (req.query.serviceId) where.serviceId = String(req.query.serviceId);
      if (req.query.serviceGroupId) where.serviceGroupId = String(req.query.serviceGroupId);

      const policies = await db.deployGatePolicy.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });

      res.json({
        success: true,
        data: policies,
        defaults: {
          ...DEFAULT_POLICY,
          reasonActions: DEFAULT_REASON_ACTIONS,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // 4. Create policy
  router.post('/policies', requirePermission('deployments:write'), async (req, res, next) => {
    try {
      const data = createPolicySchema.parse(req.body);
      if (data.serviceId && data.serviceGroupId) {
        throw new BadRequestError('Specify either serviceId or serviceGroupId, not both');
      }

      if (data.serviceId) {
        const svc = await db.service.findUnique({ where: { id: data.serviceId } });
        if (!svc || svc.organizationId !== req.organizationId) {
          throw new NotFoundError('Service not found in organization');
        }
      }

      if (data.serviceGroupId) {
        const grp = await db.serviceGroup.findUnique({ where: { id: data.serviceGroupId } });
        if (!grp || grp.organizationId !== req.organizationId) {
          throw new NotFoundError('Service group not found in organization');
        }
      }

      const policy = await db.deployGatePolicy.create({
        data: {
          ...data,
          organizationId: req.organizationId,
          reasonActions: {
            ...DEFAULT_REASON_ACTIONS,
            ...data.reasonActions,
          },
        },
      });

      const audit = createAuditService({ db });
      await audit.log({
        organizationId: req.organizationId,
        userId: req.user?.id || null,
        action: 'deploy_gate.policy_created',
        entityType: 'DeployGatePolicy',
        entityId: policy.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') || null,
        after: policy,
      });

      res.status(201).json({ success: true, data: policy });
    } catch (err) {
      next(err);
    }
  });

  // 5. Update policy
  router.patch('/policies/:id', requirePermission('deployments:write'), async (req, res, next) => {
    try {
      const existing = await db.deployGatePolicy.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Deploy gate policy not found');
      }

      const data = updatePolicySchema.parse(req.body);
      const updated = await db.deployGatePolicy.update({
        where: { id: existing.id },
        data: {
          ...data,
          ...(data.reasonActions
            ? {
                reasonActions: {
                  ...DEFAULT_REASON_ACTIONS,
                  ...(existing.reasonActions || {}),
                  ...data.reasonActions,
                },
              }
            : {}),
        },
      });

      const audit = createAuditService({ db });
      await audit.log({
        organizationId: req.organizationId,
        userId: req.user?.id || null,
        action: 'deploy_gate.policy_updated',
        entityType: 'DeployGatePolicy',
        entityId: updated.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') || null,
        before: existing,
        after: updated,
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  });

  // 6. Delete policy
  router.delete('/policies/:id', requirePermission('deployments:write'), async (req, res, next) => {
    try {
      const existing = await db.deployGatePolicy.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError('Deploy gate policy not found');
      }

      await db.deployGatePolicy.delete({ where: { id: existing.id } });

      const audit = createAuditService({ db });
      await audit.log({
        organizationId: req.organizationId,
        userId: req.user?.id || null,
        action: 'deploy_gate.policy_deleted',
        entityType: 'DeployGatePolicy',
        entityId: existing.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') || null,
        before: existing,
      });

      res.json({ success: true, deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // 7. List overrides
  router.get('/overrides', requirePermission('gate:read'), async (req, res, next) => {
    try {
      const where = { organizationId: req.organizationId };
      if (req.query.serviceId) where.serviceId = String(req.query.serviceId);
      if (req.query.environment) where.environment = environmentSchema.parse(req.query.environment);
      if (req.query.activeOnly === 'true') {
        where.revokedAt = null;
        where.expiresAt = { gt: new Date() };
      }

      const overrides = await db.deployGateOverride.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });

      res.json({ success: true, data: overrides });
    } catch (err) {
      next(err);
    }
  });

  // 8. Create override (restricted to defined role, mandatory reason and future expiry)
  router.post('/overrides', requirePermission('deployments:write'), async (req, res, next) => {
    try {
      const data = createOverrideSchema.parse(req.body);
      const service = await resolveServiceForGate(
        db,
        req.organizationId,
        data.serviceId,
        data.environment
      );
      if (!service) {
        throw new NotFoundError('Service not found in organization');
      }

      const policy = await resolveEffectiveGatePolicy(
        db,
        req.organizationId,
        service,
        data.environment
      );
      const allowedRoles = policy.overrideRoles || ['OWNER', 'ADMIN'];
      const callerRole = req.apiKey ? null : req.orgRole;

      if (!callerRole || !allowedRoles.includes(callerRole)) {
        throw new ForbiddenError(
          `Deploy gate overrides are restricted to role(s): ${allowedRoles.join(', ')}`
        );
      }

      const expiresAt = new Date(data.expiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        throw new BadRequestError('Override `expiresAt` must be a valid future timestamp');
      }

      const override = await db.deployGateOverride.create({
        data: {
          organizationId: req.organizationId,
          serviceId: service.id,
          environment: data.environment,
          reason: data.reason,
          createdBy: req.user.id,
          createdByEmail: req.user.email || null,
          createdByRole: callerRole,
          expiresAt,
        },
      });

      const audit = createAuditService({ db });
      await audit.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'deploy_gate.override_created',
        entityType: 'DeployGateOverride',
        entityId: override.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') || null,
        after: override,
        details: {
          serviceId: service.id,
          serviceName: service.name,
          environment: data.environment,
          reason: data.reason,
          role: callerRole,
          expiresAt: expiresAt.toISOString(),
        },
      });

      res.status(201).json({ success: true, data: override });
    } catch (err) {
      next(err);
    }
  });

  // 9. Revoke override
  router.post(
    '/overrides/:id/revoke',
    requirePermission('deployments:write'),
    async (req, res, next) => {
      try {
        const existing = await db.deployGateOverride.findUnique({ where: { id: req.params.id } });
        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError('Deploy gate override not found');
        }

        const service = await db.service.findUnique({ where: { id: existing.serviceId } });
        const policy = service
          ? await resolveEffectiveGatePolicy(db, req.organizationId, service, existing.environment)
          : DEFAULT_POLICY;
        const allowedRoles = policy.overrideRoles || ['OWNER', 'ADMIN'];
        const callerRole = req.apiKey ? null : req.orgRole;
        if (!callerRole || !allowedRoles.includes(callerRole)) {
          throw new ForbiddenError(
            `Revoking deploy gate overrides is restricted to role(s): ${allowedRoles.join(', ')}`
          );
        }

        const updated = await db.deployGateOverride.update({
          where: { id: existing.id },
          data: { revokedAt: new Date(), revokedBy: req.user.id },
        });

        const audit = createAuditService({ db });
        await audit.log({
          organizationId: req.organizationId,
          userId: req.user.id,
          action: 'deploy_gate.override_revoked',
          entityType: 'DeployGateOverride',
          entityId: existing.id,
          ipAddress: req.ip,
          userAgent: req.get('user-agent') || null,
          before: existing,
          after: updated,
        });

        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // 10. List decision history
  router.get('/decisions', requirePermission('gate:read'), async (req, res, next) => {
    try {
      const where = { organizationId: req.organizationId };
      if (req.query.serviceId) where.serviceId = String(req.query.serviceId);
      if (req.query.environment) where.environment = environmentSchema.parse(req.query.environment);
      if (req.query.decision) where.decision = String(req.query.decision).toUpperCase();
      if (req.query.deploymentId) where.deploymentId = String(req.query.deploymentId);

      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
      const decisions = await db.deployGateDecision.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
      });

      res.json({ success: true, data: decisions });
    } catch (err) {
      next(err);
    }
  });

  // 11. Verify HMAC-signed gate proof
  router.post('/verify-proof', requirePermission('gate:read'), async (req, res, next) => {
    try {
      const proof = verifyProofSchema.parse(req.body);
      const result = verifyGateProof(proof);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
