import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import { BadRequestError } from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requireRole,
} from '../middleware/auth.js';
import { createAuditService } from '../services/audit.service.js';
import { createOrgExportService } from '../services/org-export.service.js';
import { createOrgDeletionService } from '../services/org-deletion.service.js';
import { createRetentionService } from '../services/retention.service.js';
import { createIntegrityReportService } from '../services/integrity-report.service.js';
import { getApiKeyRotationReminders } from '../utils/security-policy.js';

export function createOrgGovernanceRouter({
  db = prisma,
  auditService = createAuditService({ db }),
  orgExportService = null,
  orgDeletionService = null,
  retentionService = null,
  integrityReportService = null,
  emailNotifier = null,
} = {}) {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  const exportSvc = orgExportService || createOrgExportService({ db, auditService });
  const deletionSvc =
    orgDeletionService || createOrgDeletionService({ db, auditService, emailNotifier });
  const retentionSvc = retentionService || createRetentionService({ db, auditService });
  const reportSvc = integrityReportService || createIntegrityReportService({ db });

  // ==========================================
  // 1. ORG DATA EXPORT (ASYNC ZIP + SIGNED LINK)
  // ==========================================

  router.post(
    '/:organizationId/exports',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const runAsync = req.body?.sync ? false : true;
        const job = await exportSvc.requestExport({
          organizationId: req.organizationId,
          requestedById: req.user?.id || null,
          req,
          runAsync,
        });
        const finalJob = req.body?.sync ? await exportSvc.processExportJob(job.id) : job;
        res.status(req.body?.sync ? 200 : 202).json({
          success: true,
          exportJob: finalJob,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:organizationId/exports/:exportId',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const exportJob = await exportSvc.getExportJob(req.organizationId, req.params.exportId);
        res.status(200).json({ success: true, exportJob });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/:organizationId/exports/:exportId/download', async (req, res, next) => {
    try {
      const { expires, sig } = req.query;
      const { fileName, buffer } = await exportSvc.downloadExport({
        organizationId: req.params.organizationId,
        exportId: req.params.exportId,
        expires,
        sig,
        req,
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 2. ORG DELETION (REQUEST, CONFIRM, CANCEL, PURGE)
  // ==========================================

  router.post(
    '/:organizationId/deletion',
    requireAuth,
    resolveOrg,
    requireRole('OWNER'),
    async (req, res, next) => {
      try {
        const result = await deletionSvc.requestDeletion({
          organizationId: req.organizationId,
          requestedById: req.user.id,
          ownerEmail: req.user.email,
          req,
        });
        res.status(201).json({
          success: true,
          deletionRequest: result.request,
          confirmationToken: result.confirmationToken,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:organizationId/deletion/confirm',
    requireAuth,
    resolveOrg,
    requireRole('OWNER'),
    async (req, res, next) => {
      try {
        const { confirmationToken } = req.body || {};
        if (!confirmationToken) {
          throw new BadRequestError('confirmationToken is required');
        }
        const deletionRequest = await deletionSvc.confirmDeletion({
          organizationId: req.organizationId,
          confirmationToken,
          ownerId: req.user.id,
          ownerEmail: req.user.email,
          req,
        });
        res.status(200).json({ success: true, deletionRequest });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:organizationId/deletion/cancel',
    requireAuth,
    resolveOrg,
    requireRole('OWNER'),
    async (req, res, next) => {
      try {
        const deletionRequest = await deletionSvc.cancelDeletion({
          organizationId: req.organizationId,
          actorId: req.user.id,
          ownerEmail: req.user.email,
          req,
        });
        res.status(200).json({ success: true, deletionRequest });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:organizationId/deletion/purge',
    requireAuth,
    resolveOrg,
    requireRole('OWNER'),
    async (req, res, next) => {
      try {
        const { forceNow = false, atTime } = req.body || {};
        const result = await deletionSvc.executePurge(req.organizationId, {
          forceNow: Boolean(forceNow),
          atTime: atTime ? new Date(atTime) : new Date(),
          ownerEmail: req.user.email,
        });
        if (result.blocked) {
          return res.status(409).json({ success: false, ...result });
        }
        res.status(200).json({ success: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 3. RETENTION POLICIES & LEGAL HOLD
  // ==========================================

  router.get(
    '/:organizationId/retention',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const retention = await retentionSvc.getRetentionPolicy(req.organizationId);
        res.status(200).json({ success: true, ...retention });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/:organizationId/retention',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const result = await retentionSvc.updateRetentionPolicy(
          req.organizationId,
          req.body || {},
          { actorId: req.user.id, req }
        );
        res.status(200).json({ success: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:organizationId/retention/runs',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const runs = await retentionSvc.listRetentionRuns(req.organizationId);
        res.status(200).json({ success: true, runs });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/:organizationId/legal-hold',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const { enabled, reason } = req.body || {};
        if (typeof enabled !== 'boolean') {
          throw new BadRequestError('enabled (boolean) is required');
        }
        const result = await retentionSvc.setLegalHold(req.organizationId, {
          enabled,
          reason,
          actorId: req.user.id,
          req,
        });
        res.status(200).json({ success: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 4. ACCESS SECURITY POLICY & KEY ROTATION REMINDERS
  // ==========================================

  router.get(
    '/:organizationId/security-policy',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const org = await db.organization.findUnique({ where: { id: req.organizationId } });
        res.status(200).json({
          success: true,
          policy: {
            require2FA: Boolean(org.require2FA),
            ipAllowlist: org.ipAllowlist || [],
            enforceIpAllowlistForWeb: org.enforceIpAllowlistForWeb ?? true,
            enforceIpAllowlistForApiKeys: org.enforceIpAllowlistForApiKeys ?? true,
            passwordMinLength: org.passwordMinLength ?? 12,
            apiKeyMaxAgeDays: org.apiKeyMaxAgeDays ?? null,
            apiKeyRotationReminderDays: org.apiKeyRotationReminderDays ?? 14,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/:organizationId/security-policy',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const body = req.body || {};
        const updateData = {};
        if (body.require2FA !== undefined) updateData.require2FA = Boolean(body.require2FA);
        if (body.ipAllowlist !== undefined) {
          if (!Array.isArray(body.ipAllowlist)) {
            throw new BadRequestError('ipAllowlist must be an array of IP/CIDR strings');
          }
          updateData.ipAllowlist = body.ipAllowlist;
        }
        if (body.enforceIpAllowlistForWeb !== undefined) {
          updateData.enforceIpAllowlistForWeb = Boolean(body.enforceIpAllowlistForWeb);
        }
        if (body.enforceIpAllowlistForApiKeys !== undefined) {
          updateData.enforceIpAllowlistForApiKeys = Boolean(body.enforceIpAllowlistForApiKeys);
        }
        if (body.passwordMinLength !== undefined) {
          const minLen = Number(body.passwordMinLength);
          if (!Number.isInteger(minLen) || minLen < 8 || minLen > 128) {
            throw new BadRequestError('passwordMinLength must be an integer between 8 and 128');
          }
          updateData.passwordMinLength = minLen;
        }
        if (body.apiKeyMaxAgeDays !== undefined) {
          updateData.apiKeyMaxAgeDays =
            body.apiKeyMaxAgeDays === null ? null : Number(body.apiKeyMaxAgeDays);
        }
        if (body.apiKeyRotationReminderDays !== undefined) {
          updateData.apiKeyRotationReminderDays = Number(body.apiKeyRotationReminderDays);
        }

        const updated = await db.organization.update({
          where: { id: req.organizationId },
          data: updateData,
        });

        await auditService.record({
          organizationId: req.organizationId,
          userId: req.user.id,
          action: 'org.security_policy_updated',
          entityType: 'organization',
          entityId: req.organizationId,
          req,
          after: updateData,
        });

        res.status(200).json({
          success: true,
          policy: {
            require2FA: Boolean(updated.require2FA),
            ipAllowlist: updated.ipAllowlist || [],
            enforceIpAllowlistForWeb: updated.enforceIpAllowlistForWeb ?? true,
            enforceIpAllowlistForApiKeys: updated.enforceIpAllowlistForApiKeys ?? true,
            passwordMinLength: updated.passwordMinLength ?? 12,
            apiKeyMaxAgeDays: updated.apiKeyMaxAgeDays ?? null,
            apiKeyRotationReminderDays: updated.apiKeyRotationReminderDays ?? 14,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:organizationId/api-keys/rotation-reminders',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const org = await db.organization.findUnique({ where: { id: req.organizationId } });
        const keys = await db.apiKey.findMany({ where: { organizationId: req.organizationId } });
        const reminders = getApiKeyRotationReminders(keys, {
          reminderDays: org?.apiKeyRotationReminderDays ?? 14,
          maxAgeDays: org?.apiKeyMaxAgeDays ?? null,
        });
        res.status(200).json({ success: true, reminders });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 5. INTEGRITY: KEY ROTATION & SECRETS AGE REPORT
  // ==========================================

  router.get(
    '/:organizationId/security/secrets-report',
    requireAuth,
    resolveOrg,
    requireRole('OWNER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const report = await reportSvc.getSecretsAndKeyReport(req.organizationId);
        res.status(200).json({ success: true, report });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
