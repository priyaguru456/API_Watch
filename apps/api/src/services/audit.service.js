import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import { redactSensitiveData } from '@apiwatch/shared';

/**
 * Deterministic JSON serialization with sorted object keys for hash stability.
 * @param {any} value
 * @returns {string}
 */
export function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    const parts = [];
    for (const k of keys) {
      if (value[k] === undefined) continue;
      parts.push(`${JSON.stringify(k)}:${canonicalJson(value[k])}`);
    }
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Computes the SHA-256 hash for an audit log entry in the tamper-evident chain.
 * @param {object} entry
 * @returns {string}
 */
export function computeAuditEntryHash(entry) {
  const payload = {
    organizationId: entry.organizationId,
    sequence: entry.sequence ?? 0,
    prevHash: entry.prevHash || 'GENESIS',
    userId: entry.userId || null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId || null,
    ipAddress: entry.ipAddress || null,
    userAgent: entry.userAgent || null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    details: entry.details ?? null,
    createdAt: entry.createdAt ? new Date(entry.createdAt).toISOString() : null,
  };
  return crypto.createHash('sha256').update(canonicalJson(payload)).digest('hex');
}

/**
 * Formats an AuditLog model instance for API responses.
 * @param {object} log
 */
export function formatAuditLogResponse(log) {
  return {
    id: log.id,
    organizationId: log.organizationId,
    action: log.action,
    actor: {
      id: log.userId,
      email: log.user?.email || null,
      name: log.user?.name || null,
    },
    target: {
      type: log.entityType,
      id: log.entityId,
    },
    ipAddress: log.ipAddress,
    userAgent: log.userAgent,
    before: log.before,
    after: log.after,
    details: log.details,
    sequence: log.sequence ?? 0,
    prevHash: log.prevHash || null,
    hash: log.hash || null,
    createdAt: log.createdAt,
  };
}

/**
 * Formats audit logs as a clean, properly escaped CSV string.
 * @param {object[]} logs
 * @returns {string}
 */
export function toCsv(logs) {
  const headers = [
    'id',
    'createdAt',
    'actorId',
    'actorEmail',
    'action',
    'targetType',
    'targetId',
    'ipAddress',
    'userAgent',
    'details',
  ];

  const escapeCell = (val) => {
    if (val === null || val === undefined) return '';
    const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = [headers.join(',')];
  for (const log of logs) {
    const row = [
      escapeCell(log.id),
      escapeCell(log.createdAt),
      escapeCell(log.actor?.id || log.userId),
      escapeCell(log.actor?.email),
      escapeCell(log.action),
      escapeCell(log.target?.type || log.entityType),
      escapeCell(log.target?.id || log.entityId),
      escapeCell(log.ipAddress),
      escapeCell(log.userAgent),
      escapeCell(log.details),
    ];
    rows.push(row.join(','));
  }

  return rows.join('\r\n');
}

/**
 * Multi-tenant Audit Service.
 * Records security and lifecycle events with strictly redacted state before/after,
 * and provides org-scoped search, filtering, and export capabilities.
 */
export class AuditService {
  /**
   * @param {object} [options]
   * @param {import('@prisma/client').PrismaClient} [options.db]
   */
  constructor(options = {}) {
    this.db = options.db || prisma;
  }

  /**
   * Records an audit event. Guaranteed strictly org-scoped and redacted.
   *
   * @param {object} params
   * @param {string} params.organizationId
   * @param {object|string} [params.actor] User object or ID
   * @param {string} params.action E.g. 'monitor.create', 'key.rotate'
   * @param {object|string} [params.target] Entity type and ID
   * @param {string} [params.ipAddress]
   * @param {string} [params.userAgent]
   * @param {any} [params.before] Pre-action state (redacted)
   * @param {any} [params.after] Post-action state (redacted)
   * @param {any} [params.details] Contextual details (redacted)
   * @returns {Promise<object>}
   */
  async record({
    organizationId,
    actor,
    action,
    target,
    ipAddress,
    userAgent,
    before,
    after,
    details = {},
    userId,
    entityType,
    entityId,
    req,
  }) {
    if (!organizationId || typeof organizationId !== 'string') {
      throw new Error('organizationId is required to record an audit log');
    }
    if (!action || typeof action !== 'string') {
      throw new Error('action is required to record an audit log');
    }

    const resolvedActorId =
      userId ||
      (actor && typeof actor === 'object'
        ? actor.id || null
        : typeof actor === 'string'
          ? actor
          : null);

    let resolvedEntityType = entityType || 'general';
    let resolvedEntityId = entityId || null;
    if (target && typeof target === 'object') {
      resolvedEntityType = target.type || resolvedEntityType;
      resolvedEntityId = target.id || resolvedEntityId;
    } else if (typeof target === 'string') {
      resolvedEntityType = target;
    }

    const resolvedIp = ipAddress || req?.ip || req?.headers?.['x-forwarded-for'];
    const resolvedUserAgent = userAgent || req?.headers?.['user-agent'];
    const redactedBefore = before ? redactSensitiveData(before) : null;
    const redactedAfter = after ? redactSensitiveData(after) : null;
    const redactedDetails = details ? redactSensitiveData(details) : null;
    const createdAt = new Date();

    let latest = null;
    if (typeof this.db.auditLog.findFirst === 'function') {
      latest = await this.db.auditLog.findFirst({
        where: { organizationId },
        orderBy: { sequence: 'desc' },
      });
    } else {
      const recent = await this.db.auditLog.findMany({
        where: { organizationId },
        orderBy: { sequence: 'desc' },
        take: 1,
      });
      latest = recent[0] || null;
    }

    const sequence = (latest?.sequence || 0) + 1;
    const prevHash = latest?.hash || 'GENESIS';
    const hash = computeAuditEntryHash({
      organizationId,
      sequence,
      prevHash,
      userId: resolvedActorId,
      action,
      entityType: resolvedEntityType,
      entityId: resolvedEntityId,
      ipAddress: resolvedIp || null,
      userAgent: resolvedUserAgent || null,
      before: redactedBefore,
      after: redactedAfter,
      details: redactedDetails,
      createdAt,
    });

    return this.db.auditLog.create({
      data: {
        organizationId,
        userId: resolvedActorId,
        action,
        entityType: resolvedEntityType,
        entityId: resolvedEntityId,
        ipAddress: resolvedIp || null,
        userAgent: resolvedUserAgent || null,
        before: redactedBefore,
        after: redactedAfter,
        details: redactedDetails,
        sequence,
        prevHash,
        hash,
        createdAt,
      },
    });
  }

  /**
   * Verifies the cryptographic hash chain for an organization's audit logs.
   * @param {string} organizationId
   * @returns {Promise<{ valid: boolean, organizationId: string, checkedCount: number, latestSequence: number, latestHash: string|null, brokenAtSequence?: number, brokenEntryId?: string, reason?: string }>}
   */
  async verifyChain(organizationId) {
    if (!organizationId) {
      throw new Error('organizationId is required to verify audit chain');
    }

    const logs = await this.db.auditLog.findMany({
      where: { organizationId },
      orderBy: { sequence: 'asc' },
      take: 100000,
    });

    if (logs.length === 0) {
      return {
        valid: true,
        organizationId,
        checkedCount: 0,
        latestSequence: 0,
        latestHash: null,
      };
    }

    let prevEntry = null;
    for (const entry of logs) {
      if (!entry.hash) {
        return {
          valid: false,
          organizationId,
          checkedCount: logs.length,
          latestSequence: logs[logs.length - 1].sequence || 0,
          latestHash: logs[logs.length - 1].hash || null,
          brokenAtSequence: entry.sequence,
          brokenEntryId: entry.id,
          reason: 'Missing hash on audit entry',
        };
      }

      if (prevEntry) {
        if (entry.prevHash !== prevEntry.hash) {
          return {
            valid: false,
            organizationId,
            checkedCount: logs.length,
            latestSequence: logs[logs.length - 1].sequence || 0,
            latestHash: logs[logs.length - 1].hash || null,
            brokenAtSequence: entry.sequence,
            brokenEntryId: entry.id,
            reason: `prevHash mismatch at sequence ${entry.sequence}`,
          };
        }
        if (entry.sequence !== prevEntry.sequence + 1) {
          return {
            valid: false,
            organizationId,
            checkedCount: logs.length,
            latestSequence: logs[logs.length - 1].sequence || 0,
            latestHash: logs[logs.length - 1].hash || null,
            brokenAtSequence: entry.sequence,
            brokenEntryId: entry.id,
            reason: `Sequence gap at sequence ${entry.sequence}`,
          };
        }
      }

      const expectedHash = computeAuditEntryHash(entry);
      if (entry.hash !== expectedHash) {
        return {
          valid: false,
          organizationId,
          checkedCount: logs.length,
          latestSequence: logs[logs.length - 1].sequence || 0,
          latestHash: logs[logs.length - 1].hash || null,
          brokenAtSequence: entry.sequence,
          brokenEntryId: entry.id,
          reason: `Hash tamper detected at sequence ${entry.sequence}`,
        };
      }

      prevEntry = entry;
    }

    const last = logs[logs.length - 1];
    return {
      valid: true,
      organizationId,
      checkedCount: logs.length,
      latestSequence: last.sequence,
      latestHash: last.hash,
    };
  }

  async log(params) {
    return this.record(params);
  }

  /**
   * Queries and searches audit logs scoped strictly to the specified organization.
   *
   * @param {string} organizationId
   * @param {object} [filters]
   * @returns {Promise<{ logs: object[]; pagination: object }>}
   */
  async search(organizationId, filters = {}) {
    if (!organizationId) {
      throw new Error('organizationId is required to search audit logs');
    }

    const {
      page = 1,
      limit = 20,
      action,
      actorId,
      entityType,
      entityId,
      startDate,
      endDate,
      search,
    } = filters;

    const where = {
      organizationId,
    };

    if (action) {
      where.action = action;
    }
    if (actorId) {
      where.userId = actorId;
    }
    if (entityType) {
      where.entityType = entityType;
    }
    if (entityId) {
      where.entityId = entityId;
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    if (search) {
      where.OR = [
        { action: { contains: search } },
        { entityType: { contains: search } },
        { entityId: { contains: search } },
      ];
    }

    const total = await this.db.auditLog.count({ where });
    const skip = (page - 1) * limit;

    const logs = await this.db.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });

    return {
      logs: logs.map(formatAuditLogResponse),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Exports audit logs as CSV or JSON.
   *
   * @param {string} organizationId
   * @param {object} [filters]
   * @param {'json'|'csv'} [format='json']
   * @returns {Promise<{ data: string|object[]; contentType: string; filename: string }>}
   */
  async exportLogs(organizationId, filters = {}, format = 'json') {
    if (!organizationId) {
      throw new Error('organizationId is required to export audit logs');
    }

    const { action, actorId, entityType, entityId, startDate, endDate, search } = filters;

    const where = {
      organizationId,
    };

    if (action) where.action = action;
    if (actorId) where.userId = actorId;
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    if (search) {
      where.OR = [
        { action: { contains: search } },
        { entityType: { contains: search } },
        { entityId: { contains: search } },
      ];
    }

    const logs = await this.db.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 5000,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });

    const formatted = logs.map(formatAuditLogResponse);
    const timestamp = Date.now();

    if (format === 'csv') {
      const csvData = toCsv(formatted);
      return {
        data: csvData,
        contentType: 'text/csv; charset=utf-8',
        filename: `audit-logs-${organizationId}-${timestamp}.csv`,
      };
    }

    return {
      data: formatted,
      contentType: 'application/json; charset=utf-8',
      filename: `audit-logs-${organizationId}-${timestamp}.json`,
    };
  }
}

export function createAuditService(options = {}) {
  return new AuditService(options);
}
