import { logger } from '../logger.js';
import { AuditService } from '../../../api/src/services/audit.service.js';

/**
 * Scheduled Audit-Chain Verifier.
 * Verifies the cryptographic SHA-256 hash chain for all organizations (or a single org)
 * and emits an alert (SecurityEvent + Notification + callback) if tampering or breaks are detected.
 */
export class AuditChainVerifier {
  /**
   * @param {object} options
   * @param {any} options.db
   * @param {Function} [options.onAlert] Optional async alert callback(failureDetails)
   * @param {any} [options.auditService]
   */
  constructor({ db, onAlert = null, auditService = null } = {}) {
    this.db = db;
    this.onAlert = onAlert;
    this.auditService = auditService || new AuditService({ db });
  }

  /**
   * Verifies the audit chain for a single organization and alerts on failure.
   * @param {string} organizationId
   */
  async verifyOrganization(organizationId) {
    const result = await this.auditService.verifyChain(organizationId);
    if (!result.valid) {
      await this.emitFailureAlert(organizationId, result);
    }
    return result;
  }

  /**
   * Verifies audit chains across all organizations.
   */
  async verifyAll() {
    const orgs = await this.db.organization.findMany({});
    const results = [];
    let failedCount = 0;

    for (const org of orgs) {
      const res = await this.verifyOrganization(org.id);
      results.push(res);
      if (!res.valid) failedCount++;
    }

    return {
      checkedOrganizations: orgs.length,
      failedCount,
      allValid: failedCount === 0,
      results,
      verifiedAt: new Date().toISOString(),
    };
  }

  async emitFailureAlert(organizationId, verificationResult) {
    logger.error(
      { organizationId, ...verificationResult },
      'CRITICAL: Audit log hash chain verification failed!'
    );

    const payload = {
      type: 'AUDIT_CHAIN_TAMPER_DETECTED',
      severity: 'CRITICAL',
      organizationId,
      brokenAtSequence: verificationResult.brokenAtSequence ?? null,
      brokenEntryId: verificationResult.brokenEntryId ?? null,
      reason: verificationResult.reason || 'Audit chain verification failed',
      detectedAt: new Date().toISOString(),
    };

    if (this.db.securityEvent && typeof this.db.securityEvent.create === 'function') {
      try {
        await this.db.securityEvent.create({
          data: {
            organizationId,
            serviceId: 'audit-chain',
            type: 'AUDIT_CHAIN_INTEGRITY_FAILURE',
            severity: 'CRITICAL',
            title: 'Audit chain integrity verification failed',
            description: payload.reason,
            details: payload,
            status: 'OPEN',
          },
        });
      } catch (_err) {
        // Best-effort security event persistence
      }
    }

    if (
      this.db.membership &&
      this.db.notification &&
      typeof this.db.notification.create === 'function'
    ) {
      try {
        const admins = await this.db.membership.findMany({
          where: { organizationId },
        });
        for (const m of admins) {
          if (m.role !== 'OWNER' && m.role !== 'ADMIN') continue;
          await this.db.notification.create({
            data: {
              organizationId,
              userId: m.userId,
              type: 'SECURITY_ALERT',
              title: 'Audit Chain Integrity Alert',
              message: `Audit chain verification failed: ${payload.reason}`,
              metadata: payload,
            },
          });
        }
      } catch (_err) {
        // Best-effort notification
      }
    }

    if (typeof this.onAlert === 'function') {
      await this.onAlert(payload);
    }
  }
}

export function createAuditChainVerifier(options = {}) {
  return new AuditChainVerifier(options);
}
