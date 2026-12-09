import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@apiwatch/shared';
import { AuditService } from './audit.service.js';

const GRACE_PERIOD_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const PARTITIONED_TABLES = [
  'check_results',
  'check_results_partitioned',
  'logs',
  'spans',
  'metric_aggregates',
  'notification_deliveries',
];

const PRISMA_TENANT_MODELS = [
  'featureFlagOverride',
  'usageFlushLedger',
  'usageDaily',
  'orgEntitlementOverride',
  'weeklyDigestRun',
  'serviceReliabilitySnapshot',
  'postmortemComment',
  'postmortemReviewer',
  'postmortemActionItem',
  'postmortemIncident',
  'postmortem',
  'orgSecret',
  'incidentSlackThread',
  'notificationMuteRule',
  'notification',
  'dashboardShareToken',
  'dashboardVersion',
  'dashboard',
  'reportRun',
  'reportSchedule',
  'integration',
  'webhookDelivery',
  'webhookEndpoint',
  'idempotencyRecord',
  'automationApproval',
  'actionLog',
  'automationExecution',
  'automationVersion',
  'automation',
  'domainOutboxEvent',
  'aiActionApproval',
  'aiToolAuditLog',
  'aiCacheEntry',
  'aiUsageLog',
  'scrubbingRule',
  'savedTelemetrySearch',
  'traceSpan',
  'logEntry',
  'telemetryQuotaUsage',
  'ingestApiKey',
  'deploymentFreeze',
  'deliveryKey',
  'deploymentMapping',
  'deployment',
  'serviceStatusHistory',
  'serviceDependency',
  'statusPageSubscriber',
  'statusPageAnnouncementUpdate',
  'statusPageAnnouncement',
  'statusPageComponent',
  'statusPageComponentGroup',
  'statusPage',
  'anomalySettings',
  'anomalyEvent',
  'slaReport',
  'sloBurnAlert',
  'slo',
  'studioHistory',
  'studioEnvironment',
  'studioRequest',
  'studioCollection',
  'stepResult',
  'workflowRun',
  'workflow',
  'securityEvent',
  'domainVerification',
  'probe',
  'metricAggregate',
  'notificationDelivery',
  'maintenanceWindow',
  'onCallOverride',
  'onCallSchedule',
  'escalationStep',
  'escalationPolicy',
  'alertRule',
  'alertChannel',
  'incidentLink',
  'incidentComment',
  'incidentEvent',
  'incident',
  'checkResult',
  'service',
  'serviceGroup',
  'monitor',
  'apiKey',
  'invitation',
  'customRole',
  'membership',
  'organizationKey',
  'auditLog',
  'orgExportJob',
  'retentionPolicy',
  'retentionRun',
  'orgDeletionRequest',
];

/**
 * Organization Deletion & Verified Purge Service.
 * - Request -> Owner Confirmation -> 14-day Grace Period with email notices -> Complete Purge
 * - Blocked if organization.legalHold === true
 * - Removes tenant across all tables including partitioned ones, revokes keys/tokens,
 *   and verifies zero remaining rows by counting.
 */
export class OrgDeletionService {
  /**
   * @param {object} [options]
   * @param {any} [options.db]
   * @param {AuditService} [options.auditService]
   * @param {Function} [options.emailNotifier] async ({ to, type, organizationId, details }) => void
   */
  constructor({ db = prisma, auditService = null, emailNotifier = null } = {}) {
    this.db = db;
    this.auditService = auditService || new AuditService({ db });
    this.emailNotifier = emailNotifier || (async () => {});
  }

  async _sendNotice(request, { to, type, details = {} }) {
    await this.emailNotifier({
      to,
      type,
      organizationId: request.organizationId,
      requestId: request.id,
      details,
    });
    const notices = Array.isArray(request.noticesSent) ? [...request.noticesSent] : [];
    notices.push({
      type,
      to: to || null,
      sentAt: new Date().toISOString(),
      details,
    });
    return this.db.orgDeletionRequest.update({
      where: { id: request.id },
      data: { noticesSent: notices },
    });
  }

  /**
   * Step 1: Request organization deletion (Owner only).
   */
  async requestDeletion({ organizationId, requestedById, ownerEmail = null, req = null }) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundError('Organization not found');

    if (org.legalHold) {
      throw new ConflictError(
        'Organization is under legal hold; deletion cannot be requested until legal hold is lifted'
      );
    }

    const existing = await this.db.orgDeletionRequest.findFirst({
      where: {
        organizationId,
        status: { in: ['PENDING_CONFIRMATION', 'GRACE_PERIOD'] },
      },
    });
    if (existing) {
      throw new ConflictError('An active deletion request already exists for this organization');
    }

    const confirmationToken = crypto.randomBytes(24).toString('hex');
    const confirmationTokenHash = crypto
      .createHash('sha256')
      .update(confirmationToken)
      .digest('hex');

    let request = await this.db.orgDeletionRequest.create({
      data: {
        organizationId,
        requestedById,
        status: 'PENDING_CONFIRMATION',
        confirmationTokenHash,
        noticesSent: [],
      },
    });

    request = await this._sendNotice(request, {
      to: ownerEmail,
      type: 'DELETION_REQUESTED',
      details: { organizationName: org.name },
    });

    await this.auditService.record({
      organizationId,
      userId: requestedById,
      action: 'org.deletion_requested',
      entityType: 'org_deletion_request',
      entityId: request.id,
      req,
    });

    return { request, confirmationToken };
  }

  /**
   * Step 2: Owner confirms deletion -> starts 14-day grace period.
   */
  async confirmDeletion({
    organizationId,
    confirmationToken,
    ownerId,
    ownerEmail = null,
    now = new Date(),
    req = null,
  }) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundError('Organization not found');

    if (org.legalHold) {
      throw new ConflictError('Organization is under legal hold; deletion cannot be confirmed');
    }

    const request = await this.db.orgDeletionRequest.findFirst({
      where: { organizationId, status: 'PENDING_CONFIRMATION' },
      orderBy: { createdAt: 'desc' },
    });
    if (!request) {
      throw new NotFoundError('No pending deletion request found');
    }

    const tokenHash = crypto
      .createHash('sha256')
      .update(String(confirmationToken || ''))
      .digest('hex');
    if (tokenHash !== request.confirmationTokenHash) {
      throw new ForbiddenError('Invalid deletion confirmation token');
    }

    const confirmedAt = new Date(now);
    const graceEndsAt = new Date(confirmedAt.getTime() + GRACE_PERIOD_DAYS * MS_PER_DAY);

    let updated = await this.db.orgDeletionRequest.update({
      where: { id: request.id },
      data: {
        status: 'GRACE_PERIOD',
        confirmedAt,
        graceEndsAt,
      },
    });

    updated = await this._sendNotice(updated, {
      to: ownerEmail,
      type: 'DELETION_CONFIRMED_GRACE_STARTED',
      details: { graceEndsAt: graceEndsAt.toISOString(), graceDays: GRACE_PERIOD_DAYS },
    });

    await this.auditService.record({
      organizationId,
      userId: ownerId,
      action: 'org.deletion_confirmed',
      entityType: 'org_deletion_request',
      entityId: updated.id,
      req,
      details: { graceEndsAt: graceEndsAt.toISOString() },
    });

    return updated;
  }

  /**
   * Cancels a pending or grace-period deletion request.
   */
  async cancelDeletion({ organizationId, actorId, ownerEmail = null, req = null }) {
    const request = await this.db.orgDeletionRequest.findFirst({
      where: {
        organizationId,
        status: { in: ['PENDING_CONFIRMATION', 'GRACE_PERIOD'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!request) {
      throw new NotFoundError('No active deletion request found to cancel');
    }

    let updated = await this.db.orgDeletionRequest.update({
      where: { id: request.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
      },
    });

    updated = await this._sendNotice(updated, {
      to: ownerEmail,
      type: 'DELETION_CANCELLED',
    });

    await this.auditService.record({
      organizationId,
      userId: actorId,
      action: 'org.deletion_cancelled',
      entityType: 'org_deletion_request',
      entityId: updated.id,
      req,
    });

    return updated;
  }

  /**
   * Counts remaining rows for an organization across all tables (and partitioned tables).
   */
  async countRemainingOrgRows(organizationId) {
    const tableCounts = {};
    let totalRemainingRows = 0;

    if (this.db._tenantStores) {
      for (const [storeName, storeMap] of Object.entries(this.db._tenantStores)) {
        let count = 0;
        for (const row of storeMap.values()) {
          if (row && row.organizationId === organizationId) count++;
        }
        tableCounts[storeName] = count;
        totalRemainingRows += count;
      }
      const orgExists = await this.db.organization.findUnique({ where: { id: organizationId } });
      tableCounts.organizations = orgExists ? 1 : 0;
      totalRemainingRows += tableCounts.organizations;
      return { totalRemainingRows, tableCounts };
    }

    for (const model of PRISMA_TENANT_MODELS) {
      if (this.db[model] && typeof this.db[model].count === 'function') {
        const count = await this.db[model].count({ where: { organizationId } });
        tableCounts[model] = count;
        totalRemainingRows += count;
      }
    }

    if (typeof this.db.$queryRawUnsafe === 'function') {
      for (const table of PARTITIONED_TABLES) {
        try {
          const rows = await this.db.$queryRawUnsafe(
            `SELECT COUNT(*)::int AS cnt FROM "${table}" WHERE "organizationId" = $1`,
            organizationId
          );
          const cnt = rows?.[0]?.cnt ?? 0;
          tableCounts[`partitioned:${table}`] = cnt;
          totalRemainingRows += cnt;
        } catch (_err) {
          // Table may not exist in all environments
        }
      }
    }

    const orgExists = await this.db.organization.findUnique({ where: { id: organizationId } });
    tableCounts.organizations = orgExists ? 1 : 0;
    totalRemainingRows += tableCounts.organizations;

    return { totalRemainingRows, tableCounts };
  }

  /**
   * Step 3: Executes tenant purge after 14-day grace period, revoking keys/tokens
   * and verifying zero remaining rows by counting.
   */
  async executePurge(
    organizationId,
    { atTime = new Date(), forceNow = false, ownerEmail = null } = {}
  ) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) {
      throw new NotFoundError('Organization not found');
    }

    // Legal hold always blocks purge
    if (org.legalHold) {
      return {
        purged: false,
        blocked: true,
        reason: 'LEGAL_HOLD',
        organizationId,
      };
    }

    const request = await this.db.orgDeletionRequest.findFirst({
      where: { organizationId, status: 'GRACE_PERIOD' },
      orderBy: { createdAt: 'desc' },
    });

    if (!forceNow) {
      if (!request) {
        throw new BadRequestError('Organization has no confirmed deletion request in grace period');
      }
      if (request.graceEndsAt && new Date(atTime) < new Date(request.graceEndsAt)) {
        return {
          purged: false,
          blocked: true,
          reason: 'GRACE_PERIOD_ACTIVE',
          graceEndsAt: request.graceEndsAt,
          organizationId,
        };
      }
    }

    if (request) {
      await this.db.orgDeletionRequest.update({
        where: { id: request.id },
        data: { status: 'PURGING' },
      });
    }

    // 1. Revoke API keys, organization keys, and user refresh tokens for org-exclusive users
    if (this.db.apiKey?.updateMany) {
      await this.db.apiKey.updateMany({
        where: { organizationId },
        data: { isRevoked: true },
      });
    }
    if (this.db.organizationKey?.updateMany) {
      await this.db.organizationKey.updateMany({
        where: { organizationId },
        data: { status: 'REVOKED' },
      });
    }

    // Revoke refresh tokens for members who only belong to this org
    if (this.db.membership?.findMany && this.db.refreshToken?.updateMany) {
      const memberships = await this.db.membership.findMany({ where: { organizationId } });
      for (const m of memberships) {
        const otherMemberships = await this.db.membership.findMany({
          where: { userId: m.userId },
        });
        const belongsElsewhere = otherMemberships.some(
          (om) => om.organizationId !== organizationId
        );
        if (!belongsElsewhere) {
          await this.db.refreshToken.updateMany({
            where: { userId: m.userId },
            data: { isRevoked: true },
          });
        }
      }
    }

    // 2. Delete all tenant rows across partitioned SQL tables (when connected to Postgres)
    if (typeof this.db.$executeRawUnsafe === 'function') {
      for (const table of PARTITIONED_TABLES) {
        try {
          await this.db.$executeRawUnsafe(
            `DELETE FROM "${table}" WHERE "organizationId" = $1`,
            organizationId
          );
        } catch (_err) {
          // Ignore if partitioned table not present
        }
      }
    }

    // 3. Delete all tenant rows across all Prisma/MockDB stores
    if (this.db._tenantStores) {
      for (const storeMap of Object.values(this.db._tenantStores)) {
        for (const [key, row] of storeMap.entries()) {
          if (row && row.organizationId === organizationId) {
            storeMap.delete(key);
          }
        }
      }
    } else {
      for (const model of PRISMA_TENANT_MODELS) {
        if (this.db[model] && typeof this.db[model].deleteMany === 'function') {
          await this.db[model].deleteMany({ where: { organizationId } });
        }
      }
    }

    // 4. Delete the organization record itself
    await this.db.organization.delete({ where: { id: organizationId } });

    // 5. Verify zero remaining rows by counting
    const verification = await this.countRemainingOrgRows(organizationId);
    if (verification.totalRemainingRows !== 0) {
      throw new Error(
        `Org purge verification failed: ${verification.totalRemainingRows} row(s) still remain for ${organizationId}`
      );
    }

    await this.emailNotifier({
      to: ownerEmail,
      type: 'DELETION_PURGED',
      organizationId,
      details: { purgedAt: new Date(atTime).toISOString(), totalRemainingRows: 0 },
    });

    return {
      purged: true,
      blocked: false,
      organizationId,
      purgedAt: new Date(atTime).toISOString(),
      totalRemainingRows: verification.totalRemainingRows,
      tableCounts: verification.tableCounts,
    };
  }
}

export function createOrgDeletionService(options = {}) {
  return new OrgDeletionService(options);
}
