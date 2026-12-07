import { prisma } from '@apiwatch/db';
import { AuditService } from '../services/audit.service.js';

/**
 * Records a tenant-scoped or security audit log entry (chained with SHA-256).
 *
 * @param {object} params
 * @param {import('@prisma/client').PrismaClient} [params.db]
 * @param {string} params.organizationId
 * @param {string} [params.userId]
 * @param {string} params.action
 * @param {string} params.entityType
 * @param {string} [params.entityId]
 * @param {object} [params.details]
 * @param {import('express').Request} [params.req]
 * @returns {Promise<any>}
 */
export async function recordAuditLog({
  db = prisma,
  organizationId,
  userId = null,
  action,
  entityType,
  entityId = null,
  details = null,
  req = null,
}) {
  if (!organizationId) {
    return null;
  }

  const rawIp = req
    ? req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || null
    : null;
  const ipAddress = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : null;
  const userAgent = req ? req.headers['user-agent'] || null : null;

  try {
    const service = new AuditService({ db });
    return await service.record({
      organizationId,
      userId: userId || null,
      action,
      entityType,
      entityId: entityId || null,
      ipAddress,
      userAgent,
      details: details || undefined,
    });
  } catch (_err) {
    // Audit log should not break main user flow, but errors should be observable
    return null;
  }
}
