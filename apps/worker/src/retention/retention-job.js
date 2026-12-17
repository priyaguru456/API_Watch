import { logger } from '../logger.js';
import { getPlanRetentionLimits } from '../../../api/src/services/retention.service.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Metered & Monitored Data Retention Job Runner.
 * Enforces per-data-class retention policies (checkResults, logs, spans, notifications, audit)
 * and pauses all deletion when organization.legalHold === true.
 */
export class RetentionJobRunner {
  /**
   * @param {object} options
   * @param {any} options.db
   * @param {Function} [options.onMetrics] Optional callback(runSummary) for Prometheus/OTel metering
   */
  constructor({ db, onMetrics = null } = {}) {
    this.db = db;
    this.onMetrics = onMetrics;
  }

  async _deleteExpiredInStore(storeMap, organizationId, cutoffDate, dateField = 'createdAt') {
    let count = 0;
    for (const [id, row] of storeMap.entries()) {
      if (!row || row.organizationId !== organizationId) continue;
      const ts = row[dateField] || row.createdAt || row.ts || row.startTime;
      if (ts && new Date(ts) < cutoffDate) {
        storeMap.delete(id);
        count++;
      }
    }
    return count;
  }

  async _deleteExpiredForClass(
    modelName,
    storeName,
    organizationId,
    cutoffDate,
    dateField = 'createdAt'
  ) {
    if (this.db._tenantStores && this.db._tenantStores[storeName]) {
      return this._deleteExpiredInStore(
        this.db._tenantStores[storeName],
        organizationId,
        cutoffDate,
        dateField
      );
    }
    if (this.db[modelName] && typeof this.db[modelName].deleteMany === 'function') {
      const res = await this.db[modelName].deleteMany({
        where: {
          organizationId,
          [dateField]: { lt: cutoffDate },
        },
      });
      return res?.count ?? 0;
    }
    return 0;
  }

  /**
   * Executes retention for a single organization and records a metered RetentionRun.
   * @param {string} organizationId
   * @param {object} [options]
   * @param {Date} [options.atTime]
   */
  async runForOrganization(organizationId, { atTime = new Date() } = {}) {
    const startedAt = new Date();
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) {
      throw new Error(`Organization not found: ${organizationId}`);
    }

    if (org.legalHold) {
      const durationMs = Math.max(1, Date.now() - startedAt.getTime());
      const run = await this.db.retentionRun.create({
        data: {
          organizationId,
          status: 'SKIPPED_LEGAL_HOLD',
          deletedCounts: {
            checkResults: 0,
            logs: 0,
            spans: 0,
            notifications: 0,
            auditLogs: 0,
          },
          totalDeleted: 0,
          durationMs,
          startedAt,
          completedAt: new Date(),
        },
      });
      logger.info({ organizationId, status: run.status }, 'Retention skipped due to legal hold');
      if (typeof this.onMetrics === 'function') await this.onMetrics(run);
      return run;
    }

    try {
      const defaults = getPlanRetentionLimits(org.planCode || org.plan);
      const policy =
        (await this.db.retentionPolicy.findUnique({ where: { organizationId } })) || defaults;

      const cutoff = (days) => new Date(atTime.getTime() - days * MS_PER_DAY);

      const checkResults = await this._deleteExpiredForClass(
        'checkResult',
        'checkResults',
        organizationId,
        cutoff(policy.checkResultsDays),
        'createdAt'
      );
      const logs = await this._deleteExpiredForClass(
        'logEntry',
        'logs',
        organizationId,
        cutoff(policy.logsDays),
        'ts'
      );
      const spans = await this._deleteExpiredForClass(
        'traceSpan',
        'spans',
        organizationId,
        cutoff(policy.spansDays),
        'startTime'
      );
      const metrics = await this._deleteExpiredForClass(
        'metricPoint',
        'metrics',
        organizationId,
        cutoff(policy.metricsDays ?? defaults.metricsDays ?? 7),
        'ts'
      );
      const notifications =
        (await this._deleteExpiredForClass(
          'notification',
          'notifications',
          organizationId,
          cutoff(policy.notificationsDays),
          'createdAt'
        )) +
        (await this._deleteExpiredForClass(
          'notificationDelivery',
          'notificationDeliveries',
          organizationId,
          cutoff(policy.notificationsDays),
          'createdAt'
        ));
      const auditLogs = await this._deleteExpiredForClass(
        'auditLog',
        'auditLogs',
        organizationId,
        cutoff(policy.auditDays),
        'createdAt'
      );

      const deletedCounts = { checkResults, logs, spans, metrics, notifications, auditLogs };
      const totalDeleted = checkResults + logs + spans + metrics + notifications + auditLogs;
      const durationMs = Math.max(1, Date.now() - startedAt.getTime());

      const run = await this.db.retentionRun.create({
        data: {
          organizationId,
          status: 'COMPLETED',
          deletedCounts,
          totalDeleted,
          durationMs,
          startedAt,
          completedAt: new Date(),
        },
      });

      logger.info(
        { organizationId, deletedCounts, totalDeleted, durationMs },
        'Retention job completed'
      );
      if (typeof this.onMetrics === 'function') await this.onMetrics(run);
      return run;
    } catch (err) {
      const durationMs = Math.max(1, Date.now() - startedAt.getTime());
      const run = await this.db.retentionRun.create({
        data: {
          organizationId,
          status: 'FAILED',
          deletedCounts: {},
          totalDeleted: 0,
          durationMs,
          error: err.message,
          startedAt,
          completedAt: new Date(),
        },
      });
      logger.error({ err, organizationId, durationMs }, 'Retention job failed');
      if (typeof this.onMetrics === 'function') await this.onMetrics(run);
      return run;
    }
  }

  /**
   * Executes retention across all organizations and returns aggregate metered stats.
   */
  async runAll({ atTime = new Date() } = {}) {
    const orgs = await this.db.organization.findMany({});
    const runs = [];
    let orgsSkippedLegalHold = 0;
    let totalDeleted = 0;
    let totalDurationMs = 0;

    for (const org of orgs) {
      const run = await this.runForOrganization(org.id, { atTime });
      runs.push(run);
      if (run.status === 'SKIPPED_LEGAL_HOLD') orgsSkippedLegalHold++;
      totalDeleted += run.totalDeleted || 0;
      totalDurationMs += run.durationMs || 0;
    }

    return {
      orgsProcessed: orgs.length,
      orgsSkippedLegalHold,
      totalDeleted,
      totalDurationMs,
      runs,
    };
  }
}

export function createRetentionJobRunner(options = {}) {
  return new RetentionJobRunner(options);
}
