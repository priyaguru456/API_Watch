import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import { NotFoundError, redactSensitiveData } from '@apiwatch/shared';
import { AuditService, formatAuditLogResponse } from './audit.service.js';

/**
 * User Privacy & Data Subject Request (DSR) Service.
 * - Export: gathers all personal data for a user without secrets/hashes.
 * - Deletion: replaces personal data with a pseudonymous ID, removes credentials & sessions,
 *   and preserves audit log userId references so the cryptographic audit chain stays valid.
 */
export class UserPrivacyService {
  constructor({ db = prisma, auditService = null } = {}) {
    this.db = db;
    this.auditService = auditService || new AuditService({ db });
  }

  /**
   * Exports all personal data associated with a user (GDPR/CCPA DSR export).
   * @param {string} userId
   */
  async exportUserData(userId) {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');

    const memberships = this.db.membership?.findMany
      ? await this.db.membership.findMany({ where: { userId } })
      : [];

    const apiKeysRaw = this.db.apiKey?.findMany
      ? await this.db.apiKey.findMany({ where: { userId } })
      : [];

    const auditLogsRaw = this.db.auditLog?.findMany
      ? await this.db.auditLog.findMany({
          where: { userId },
          orderBy: { createdAt: 'asc' },
          take: 10000,
        })
      : [];

    const sessionsRaw = this.db.refreshToken?.findMany
      ? await this.db.refreshToken.findMany({ where: { userId } })
      : [];

    const notificationsRaw = this.db.notification?.findMany
      ? await this.db.notification.findMany({ where: { userId } })
      : [];

    const preference = this.db.userPreference?.findUnique
      ? await this.db.userPreference.findUnique({ where: { userId } })
      : null;

    return {
      exportedAt: new Date().toISOString(),
      profile: {
        id: user.id,
        email: user.email,
        name: user.name,
        emailVerified: user.emailVerified,
        totpEnabled: user.totpEnabled,
        isDeleted: Boolean(user.isDeleted),
        pseudonymousId: user.pseudonymousId || null,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      memberships: memberships.map((m) => ({
        id: m.id,
        organizationId: m.organizationId,
        role: m.role,
        createdAt: m.createdAt,
      })),
      apiKeys: apiKeysRaw.map((k) => ({
        id: k.id,
        organizationId: k.organizationId,
        name: k.name,
        keyPrefix: k.keyPrefix,
        scopes: k.scopes,
        isRevoked: k.isRevoked,
        expiresAt: k.expiresAt,
        createdAt: k.createdAt,
      })),
      sessions: sessionsRaw.map((s) => ({
        id: s.id,
        ipAddress: s.ipAddress || null,
        userAgent: s.userAgent || null,
        isRevoked: s.isRevoked,
        expiresAt: s.expiresAt,
        createdAt: s.createdAt,
      })),
      notifications: notificationsRaw.map((n) => redactSensitiveData(n)),
      preference: preference ? redactSensitiveData(preference) : null,
      auditLogs: auditLogsRaw.map((l) => formatAuditLogResponse(l)),
    };
  }

  /**
   * Pseudonymizes a user's personal data and removes all credentials and sessions,
   * while keeping audit log entries and their hash chain intact.
   * @param {string} userId
   * @param {object} [options]
   * @param {any} [options.req]
   */
  async deleteAndPseudonymizeUser(userId, { req = null } = {}) {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');

    const memberships = this.db.membership?.findMany
      ? await this.db.membership.findMany({ where: { userId } })
      : [];

    const pseudonymousId = `anon_${crypto.randomBytes(12).toString('hex')}`;
    const deletedAt = new Date();

    // 1. Replace PII with pseudonymous identifier & wipe credentials
    await this.db.user.update({
      where: { id: userId },
      data: {
        email: `${pseudonymousId}@deleted.apiwatch.local`,
        name: `Deleted User (${pseudonymousId})`,
        passwordHash: `!PSEUDONYMIZED:${pseudonymousId}!`,
        emailVerified: false,
        emailVerifyToken: null,
        emailVerifyExpiresAt: null,
        passwordResetToken: null,
        passwordResetExpiresAt: null,
        totpSecret: null,
        totpEnabled: false,
        isDeleted: true,
        deletedAt,
        pseudonymousId,
      },
    });

    // 2. Remove all sessions (RefreshTokens)
    let sessionsRemoved = 0;
    if (this.db.refreshToken?.deleteMany) {
      const res = await this.db.refreshToken.deleteMany({ where: { userId } });
      sessionsRemoved = res?.count ?? 0;
    } else if (this.db.refreshToken?.updateMany) {
      const res = await this.db.refreshToken.updateMany({
        where: { userId },
        data: { isRevoked: true },
      });
      sessionsRemoved = res?.count ?? 0;
    }

    // 3. Revoke user-owned API keys
    let apiKeysRevoked = 0;
    if (this.db.apiKey?.updateMany) {
      const res = await this.db.apiKey.updateMany({
        where: { userId },
        data: { isRevoked: true },
      });
      apiKeysRevoked = res?.count ?? 0;
    }

    // 4. Remove user preferences & notifications if supported
    if (this.db.userPreference?.deleteMany) {
      await this.db.userPreference.deleteMany({ where: { userId } });
    }
    if (this.db.notification?.deleteMany) {
      await this.db.notification.deleteMany({ where: { userId } });
    }
    if (this.db.notificationMuteRule?.deleteMany) {
      await this.db.notificationMuteRule.deleteMany({ where: { userId } });
    }

    // 5. Record pseudonymization event in each org's audit chain without altering historical entries
    for (const m of memberships) {
      await this.auditService.record({
        organizationId: m.organizationId,
        userId,
        action: 'user.pseudonymized',
        entityType: 'user',
        entityId: userId,
        req,
        details: { pseudonymousId, sessionsRemoved, apiKeysRevoked },
      });
    }

    return {
      userId,
      pseudonymousId,
      deletedAt: deletedAt.toISOString(),
      sessionsRemoved,
      apiKeysRevoked,
      auditChainPreserved: true,
    };
  }
}

export function createUserPrivacyService(options = {}) {
  return new UserPrivacyService(options);
}
