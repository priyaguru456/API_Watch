import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import { env, redactSensitiveData, ForbiddenError, NotFoundError } from '@apiwatch/shared';
import { createZipBuffer } from '../utils/zip.js';
import { AuditService, formatAuditLogResponse, toCsv as auditToCsv } from './audit.service.js';

const SECRET_FIELD_NAMES = new Set([
  'encryptedAuth',
  'encryptedValue',
  'encryptedKey',
  'keyHash',
  'passwordHash',
  'totpSecret',
  'emailVerifyToken',
  'passwordResetToken',
  'webhookSecret',
  'secret',
  'secretKey',
  'signingSecret',
  'clientSecret',
  'botToken',
  'accessToken',
  'refreshToken',
  'apiKey',
  'dek',
  'masterKey',
]);

function stripSecretsDeep(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => stripSecretsDeep(item));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_FIELD_NAMES.has(k)) continue;
      out[k] = stripSecretsDeep(v);
    }
    return redactSensitiveData(out);
  }
  return redactSensitiveData(value);
}

function escapeCsvCell(val) {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function objectsToCsv(rows, columns) {
  if (!rows || rows.length === 0) {
    return (columns || ['id']).join(',');
  }
  const cols =
    columns ||
    Array.from(
      rows.reduce((set, r) => {
        Object.keys(r || {}).forEach((k) => set.add(k));
        return set;
      }, new Set())
    );
  const lines = [cols.join(',')];
  for (const row of rows) {
    lines.push(cols.map((c) => escapeCsvCell(row?.[c])).join(','));
  }
  return lines.join('\r\n');
}

/**
 * Asynchronous Organization Data Export Service.
 * Produces a secret-free ZIP archive (JSON + CSV) delivered via a signed expiring link.
 */
export class OrgExportService {
  /**
   * @param {object} [options]
   * @param {any} [options.db]
   * @param {AuditService} [options.auditService]
   * @param {string} [options.signingSecret]
   * @param {number} [options.linkTtlMs] Default 24 hours
   */
  constructor({
    db = prisma,
    auditService = null,
    signingSecret = env.JWT_ACCESS_SECRET || 'apiwatch-export-signing-secret',
    linkTtlMs = 24 * 60 * 60 * 1000,
  } = {}) {
    this.db = db;
    this.auditService = auditService || new AuditService({ db });
    this.signingSecret = signingSecret;
    this.linkTtlMs = linkTtlMs;
    this.archiveStore = new Map(); // jobId -> Buffer
  }

  signDownloadParams(exportId, organizationId, expiresAtMs) {
    const payload = `${exportId}:${organizationId}:${expiresAtMs}`;
    return crypto.createHmac('sha256', this.signingSecret).update(payload).digest('hex');
  }

  verifySignedDownload(exportId, organizationId, expires, sig) {
    const expiresMs = Number(expires);
    if (!Number.isFinite(expiresMs) || Date.now() > expiresMs) {
      throw new ForbiddenError('Export download link has expired');
    }
    const expected = this.signDownloadParams(exportId, organizationId, expiresMs);
    const sigBuf = Buffer.from(String(sig || ''), 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new ForbiddenError('Invalid export download signature');
    }
    return true;
  }

  buildSignedDownloadUrl(job) {
    if (!job.expiresAt) return null;
    const expiresMs = new Date(job.expiresAt).getTime();
    const sig = this.signDownloadParams(job.id, job.organizationId, expiresMs);
    return `/api/v1/orgs/${job.organizationId}/exports/${job.id}/download?expires=${expiresMs}&sig=${sig}`;
  }

  /**
   * Enqueues an asynchronous org export job.
   */
  async requestExport({ organizationId, requestedById = null, req = null, runAsync = true }) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundError('Organization not found');

    const downloadToken = crypto.randomBytes(24).toString('hex');
    const job = await this.db.orgExportJob.create({
      data: {
        organizationId,
        requestedById,
        status: 'PENDING',
        format: 'zip',
        downloadToken,
      },
    });

    await this.auditService.record({
      organizationId,
      userId: requestedById,
      action: 'org.export_requested',
      entityType: 'org_export_job',
      entityId: job.id,
      req,
      details: { format: 'zip' },
    });

    if (runAsync) {
      setImmediate(() => {
        this.processExportJob(job.id).catch(() => {});
      });
    }

    return job;
  }

  /**
   * Processes an export job: gathers all org data without secrets, builds ZIP, and generates signed link.
   */
  async processExportJob(jobId) {
    const job = await this.db.orgExportJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundError(`Export job not found: ${jobId}`);

    const { organizationId } = job;
    await this.db.orgExportJob.update({
      where: { id: jobId },
      data: { status: 'PROCESSING' },
    });

    try {
      const org = await this.db.organization.findUnique({ where: { id: organizationId } });

      const safeFindMany = async (model, args) => {
        if (!this.db[model] || typeof this.db[model].findMany !== 'function') return [];
        return this.db[model].findMany(args);
      };

      const [
        servicesRaw,
        monitorsRaw,
        incidentsRaw,
        postmortemsRaw,
        alertChannelsRaw,
        alertRulesRaw,
        escalationPoliciesRaw,
        auditLogsRaw,
        telemetryUsageRaw,
        aiUsageRaw,
        usageDailyRaw,
      ] = await Promise.all([
        safeFindMany('service', { where: { organizationId }, take: 10000 }),
        safeFindMany('monitor', { where: { organizationId }, take: 10000 }),
        safeFindMany('incident', { where: { organizationId }, take: 10000 }),
        safeFindMany('postmortem', { where: { organizationId }, take: 10000 }),
        safeFindMany('alertChannel', { where: { organizationId }, take: 10000 }),
        safeFindMany('alertRule', { where: { organizationId }, take: 10000 }),
        safeFindMany('escalationPolicy', { where: { organizationId }, take: 10000 }),
        safeFindMany('auditLog', {
          where: { organizationId },
          orderBy: { createdAt: 'asc' },
          take: 50000,
        }),
        safeFindMany('telemetryQuotaUsage', { where: { organizationId }, take: 10000 }),
        safeFindMany('aiUsageLog', { where: { organizationId }, take: 10000 }),
        safeFindMany('usageDaily', { where: { organizationId }, take: 10000 }),
      ]);

      const servicesData = [
        ...servicesRaw.map((s) => ({ kind: 'service', ...stripSecretsDeep(s) })),
        ...monitorsRaw.map((m) => ({
          kind: 'monitor',
          ...stripSecretsDeep(m),
          hasAuth: Boolean(m.encryptedAuth),
        })),
      ];
      const incidentsData = incidentsRaw.map(stripSecretsDeep);
      const postmortemsData = postmortemsRaw.map(stripSecretsDeep);
      const alertConfigData = {
        channels: alertChannelsRaw.map(stripSecretsDeep),
        rules: alertRulesRaw.map(stripSecretsDeep),
        escalationPolicies: escalationPoliciesRaw.map(stripSecretsDeep),
      };
      const alertConfigRows = [
        ...alertConfigData.channels.map((c) => ({
          kind: 'channel',
          id: c.id,
          name: c.name,
          type: c.type,
          enabled: c.enabled,
        })),
        ...alertConfigData.rules.map((r) => ({
          kind: 'rule',
          id: r.id,
          name: r.name,
          type: r.conditionType || r.type,
          enabled: r.enabled,
        })),
        ...alertConfigData.escalationPolicies.map((p) => ({
          kind: 'escalation_policy',
          id: p.id,
          name: p.name,
        })),
      ];
      const auditData = auditLogsRaw.map((l) => stripSecretsDeep(formatAuditLogResponse(l)));
      const usageData = [
        ...telemetryUsageRaw.map((u) => ({ kind: 'telemetry_quota', ...stripSecretsDeep(u) })),
        ...aiUsageRaw.map((u) => ({ kind: 'ai_usage', ...stripSecretsDeep(u) })),
        ...usageDailyRaw.map((u) => ({ kind: 'usage_daily', ...stripSecretsDeep(u) })),
      ];

      const manifest = {
        exportId: job.id,
        organizationId,
        organizationName: org?.name || null,
        exportedAt: new Date().toISOString(),
        includesSecrets: false,
        counts: {
          services: servicesData.length,
          incidents: incidentsData.length,
          postmortems: postmortemsData.length,
          alertConfigItems: alertConfigRows.length,
          auditLogs: auditData.length,
          usageRecords: usageData.length,
        },
      };

      const zipEntries = [
        { name: 'manifest.json', content: JSON.stringify(manifest, null, 2) },
        { name: 'services.json', content: JSON.stringify(servicesData, null, 2) },
        {
          name: 'services.csv',
          content: objectsToCsv(servicesData, [
            'kind',
            'id',
            'name',
            'url',
            'method',
            'status',
            'createdAt',
          ]),
        },
        { name: 'incidents.json', content: JSON.stringify(incidentsData, null, 2) },
        {
          name: 'incidents.csv',
          content: objectsToCsv(incidentsData, [
            'id',
            'title',
            'severity',
            'status',
            'serviceId',
            'startedAt',
            'resolvedAt',
          ]),
        },
        { name: 'postmortems.json', content: JSON.stringify(postmortemsData, null, 2) },
        {
          name: 'postmortems.csv',
          content: objectsToCsv(postmortemsData, [
            'id',
            'title',
            'status',
            'severity',
            'createdAt',
            'publishedAt',
          ]),
        },
        { name: 'alert-config.json', content: JSON.stringify(alertConfigData, null, 2) },
        {
          name: 'alert-config.csv',
          content: objectsToCsv(alertConfigRows, ['kind', 'id', 'name', 'type', 'enabled']),
        },
        { name: 'audit-log.json', content: JSON.stringify(auditData, null, 2) },
        { name: 'audit-log.csv', content: auditToCsv(auditData) },
        { name: 'usage.json', content: JSON.stringify(usageData, null, 2) },
        {
          name: 'usage.csv',
          content: objectsToCsv(usageData),
        },
      ];

      const zipBuffer = createZipBuffer(zipEntries);
      this.archiveStore.set(job.id, zipBuffer);

      const fileName = `org-export-${organizationId}-${Date.now()}.zip`;
      const expiresAt = new Date(Date.now() + this.linkTtlMs);
      const completedAt = new Date();

      const updated = await this.db.orgExportJob.update({
        where: { id: job.id },
        data: {
          status: 'COMPLETED',
          fileName,
          sizeBytes: zipBuffer.length,
          expiresAt,
          completedAt,
          metadata: manifest,
        },
      });

      await this.auditService.record({
        organizationId,
        userId: job.requestedById,
        action: 'org.export_completed',
        entityType: 'org_export_job',
        entityId: job.id,
        details: { fileName, sizeBytes: zipBuffer.length, counts: manifest.counts },
      });

      return {
        ...updated,
        downloadUrl: this.buildSignedDownloadUrl(updated),
      };
    } catch (err) {
      await this.db.orgExportJob.update({
        where: { id: job.id },
        data: { status: 'FAILED', error: err.message },
      });
      throw err;
    }
  }

  async getExportJob(organizationId, exportId) {
    const job = await this.db.orgExportJob.findUnique({ where: { id: exportId } });
    if (!job || job.organizationId !== organizationId) {
      throw new NotFoundError('Export job not found');
    }
    return {
      ...job,
      downloadUrl: job.status === 'COMPLETED' ? this.buildSignedDownloadUrl(job) : null,
    };
  }

  async downloadExport({ organizationId, exportId, expires, sig, actor = null, req = null }) {
    const job = await this.db.orgExportJob.findUnique({ where: { id: exportId } });
    if (!job || job.organizationId !== organizationId) {
      throw new NotFoundError('Export job not found');
    }
    if (job.status !== 'COMPLETED') {
      throw new NotFoundError('Export archive is not ready');
    }

    this.verifySignedDownload(exportId, organizationId, expires, sig);

    const buffer = this.archiveStore.get(exportId);
    if (!buffer) {
      throw new NotFoundError('Export archive has expired from storage');
    }

    await this.db.orgExportJob.update({
      where: { id: exportId },
      data: { downloadedAt: new Date() },
    });

    await this.auditService.record({
      organizationId,
      userId: actor?.id || job.requestedById,
      action: 'org.export_downloaded',
      entityType: 'org_export_job',
      entityId: exportId,
      req,
      details: { fileName: job.fileName, sizeBytes: job.sizeBytes },
    });

    return {
      fileName: job.fileName || `org-export-${organizationId}.zip`,
      buffer,
    };
  }
}

export function createOrgExportService(options = {}) {
  return new OrgExportService(options);
}
