import { prisma } from '@apiwatch/db';
import { BadRequestError, NotFoundError } from '@apiwatch/shared';
import { AuditService } from './audit.service.js';

export const PLAN_RETENTION_LIMITS = {
  free: {
    checkResultsDays: 7,
    logsDays: 7,
    spansDays: 3,
    metricsDays: 7,
    notificationsDays: 14,
    auditDays: 30,
  },
  pro: {
    checkResultsDays: 30,
    logsDays: 30,
    spansDays: 14,
    metricsDays: 30,
    notificationsDays: 90,
    auditDays: 365,
  },
  enterprise: {
    checkResultsDays: 365,
    logsDays: 365,
    spansDays: 90,
    metricsDays: 90,
    notificationsDays: 365,
    auditDays: 2555,
  },
};

export function getPlanRetentionLimits(plan = 'free') {
  const key = String(plan || 'free').toLowerCase();
  return PLAN_RETENTION_LIMITS[key] || PLAN_RETENTION_LIMITS.free;
}

/**
 * Retention Policy & Legal Hold Service.
 */
export class RetentionService {
  constructor({ db = prisma, auditService = null } = {}) {
    this.db = db;
    this.auditService = auditService || new AuditService({ db });
  }

  async getRetentionPolicy(organizationId) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundError('Organization not found');

    const limits = getPlanRetentionLimits(org.planCode || org.plan);
    const existing = await this.db.retentionPolicy.findUnique({ where: { organizationId } });

    return {
      organizationId,
      plan: (org.planCode || org.plan || 'free').toLowerCase(),
      planLimits: limits,
      legalHold: Boolean(org.legalHold),
      legalHoldReason: org.legalHoldReason || null,
      legalHoldSetAt: org.legalHoldSetAt || null,
      policy: existing || {
        organizationId,
        ...limits,
      },
    };
  }

  async updateRetentionPolicy(organizationId, input = {}, { actorId = null, req = null } = {}) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundError('Organization not found');

    const limits = getPlanRetentionLimits(org.planCode || org.plan);
    const existing = await this.db.retentionPolicy.findUnique({ where: { organizationId } });

    const fields = [
      'checkResultsDays',
      'logsDays',
      'spansDays',
      'metricsDays',
      'notificationsDays',
      'auditDays',
    ];

    const nextPolicy = {};
    for (const field of fields) {
      const val =
        input[field] !== undefined ? Number(input[field]) : (existing?.[field] ?? limits[field]);

      if (!Number.isInteger(val) || val < 1) {
        throw new BadRequestError(`${field} must be a positive integer`);
      }
      if (val > limits[field]) {
        throw new BadRequestError(
          `${field} (${val} days) exceeds plan limit of ${limits[field]} days for ${(org.planCode || org.plan || 'free').toLowerCase()} plan`
        );
      }
      nextPolicy[field] = val;
    }

    const updated = await this.db.retentionPolicy.upsert({
      where: { organizationId },
      create: {
        organizationId,
        ...nextPolicy,
      },
      update: nextPolicy,
    });

    await this.auditService.record({
      organizationId,
      userId: actorId,
      action: 'org.retention_policy_updated',
      entityType: 'retention_policy',
      entityId: updated.id,
      req,
      before: existing || null,
      after: updated,
    });

    return {
      organizationId,
      planLimits: limits,
      policy: updated,
    };
  }

  async setLegalHold(organizationId, { enabled, reason = null, actorId = null, req = null }) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundError('Organization not found');

    const updated = await this.db.organization.update({
      where: { id: organizationId },
      data: {
        legalHold: Boolean(enabled),
        legalHoldReason: enabled ? reason || 'Legal hold active' : null,
        legalHoldSetAt: enabled ? new Date() : null,
        legalHoldSetBy: enabled ? actorId : null,
      },
    });

    await this.auditService.record({
      organizationId,
      userId: actorId,
      action: 'org.legal_hold_updated',
      entityType: 'organization',
      entityId: organizationId,
      req,
      before: { legalHold: Boolean(org.legalHold), legalHoldReason: org.legalHoldReason || null },
      after: {
        legalHold: Boolean(updated.legalHold),
        legalHoldReason: updated.legalHoldReason || null,
      },
    });

    return {
      organizationId,
      legalHold: Boolean(updated.legalHold),
      legalHoldReason: updated.legalHoldReason,
      legalHoldSetAt: updated.legalHoldSetAt,
      legalHoldSetBy: updated.legalHoldSetBy,
    };
  }

  async listRetentionRuns(organizationId, { limit = 50 } = {}) {
    return this.db.retentionRun.findMany({
      where: { organizationId },
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
  }
}

export function createRetentionService(options = {}) {
  return new RetentionService(options);
}
