import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import { validateUrl, safeRequest } from '@apiwatch/ssrf-guard';
import { createVaultService } from '@apiwatch/vault';
import {
  createServiceSchema,
  updateServiceSchema,
  serviceQuerySchema,
  cloneServiceSchema,
  evaluateAllAssertions,
  PLAN_LIMITS,
  PlanLimitError,
  NotFoundError,
  BadRequestError,
  correlateIncidentWithDeployments,
  redactSensitiveData,
} from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { eventBus } from '../services/event-bus.service.js';
import { applyQuotaHeaders } from '../middleware/entitlements.js';

/**
 * Resolves active plan limits for an organization request.
 * Uses DB-backed entitlements (`req.entitlementsContext`) by default so DB plan changes
 * take effect immediately, while preserving test header overrides.
 */
export function resolvePlanLimits(req, customLimits = null) {
  if (customLimits) return customLimits;

  // Check header overrides (useful in testing and tenant tier evaluation)
  const tierHeader = req.headers['x-plan']?.toLowerCase();
  if (tierHeader && PLAN_LIMITS[tierHeader]) {
    return PLAN_LIMITS[tierHeader];
  }

  const minIntervalHeader = req.headers['x-plan-min-interval'];
  const maxServicesHeader = req.headers['x-plan-max-services'];
  if (minIntervalHeader || maxServicesHeader) {
    return {
      minInterval: minIntervalHeader ? parseInt(minIntervalHeader, 10) : 10,
      maxServices: maxServicesHeader ? parseInt(maxServicesHeader, 10) : 100,
    };
  }

  // DB-backed entitlements resolved by createResolveOrgMiddleware
  if (req.entitlementsContext?.entitlements) {
    return {
      minInterval: req.entitlementsContext.entitlements.minIntervalSeconds,
      maxServices: req.entitlementsContext.entitlements.maxServices,
      maxRegions: req.entitlementsContext.entitlements.maxRegions,
      isInGracePeriod: req.entitlementsContext.isInGracePeriod,
    };
  }

  // Default fallback
  return {
    minInterval: 60,
    maxServices: 10,
  };
}

/**
 * Strips encrypted credentials and attaches hasCredentials indicator.
 */
export function sanitizeService(service) {
  if (!service) return null;
  const { encryptedCredentials, ...rest } = service;
  return {
    ...rest,
    ...(rest.headers ? { headers: redactSensitiveData(rest.headers) } : {}),
    hasCredentials: Boolean(encryptedCredentials),
  };
}

/**
 * Simple, robust CSV parser for bulk service imports.
 */
export function parseServicesCsv(csvContent) {
  if (!csvContent || typeof csvContent !== 'string') {
    throw new BadRequestError('CSV content is required');
  }

  const lines = csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length < 2) {
    throw new BadRequestError('CSV must contain a header row and at least one data row');
  }

  // Parse header
  const parseRow = (line) => {
    const fields = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        fields.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    fields.push(current.trim());
    return fields;
  };

  const headers = parseRow(lines[0]).map((h) => h.toLowerCase());
  const rows = [];

  for (let idx = 1; idx < lines.length; idx++) {
    const values = parseRow(lines[idx]);
    if (values.length === 0 || (values.length === 1 && !values[0])) continue;

    const rowObj = {};
    headers.forEach((header, i) => {
      const val = values[i];
      if (val !== undefined && val !== '') {
        rowObj[header] = val;
      }
    });

    // Type coercion for common fields
    const formatted = {
      name: rowObj.name,
      url: rowObj.url,
      method: rowObj.method?.toUpperCase() || 'GET',
      environment: rowObj.environment?.toLowerCase() || 'prod',
      authType: rowObj.authtype || rowObj.auth_type || 'none',
      expectedStatus:
        rowObj.expectedstatus || rowObj.expected_status
          ? parseInt(rowObj.expectedstatus || rowObj.expected_status, 10)
          : 200,
      timeout: rowObj.timeout ? parseInt(rowObj.timeout, 10) : 30,
      interval: rowObj.interval ? parseInt(rowObj.interval, 10) : 60,
      retries: rowObj.retries ? parseInt(rowObj.retries, 10) : 0,
      criticality: rowObj.criticality?.toUpperCase() || 'MEDIUM',
      owner: rowObj.owner || null,
      team: rowObj.team || null,
      tags: rowObj.tags
        ? rowObj.tags
            .split(';')
            .map((t) => t.trim())
            .filter(Boolean)
        : [],
    };

    rows.push(formatted);
  }

  return rows;
}

export function createServiceRouter({
  db = prisma,
  vault = createVaultService({ db }),
  auditService = createAuditService({ db }),
  planLimits = null,
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  // ==========================================
  // LIST SERVICES (Pagination, Filtering, Tags)
  // ==========================================
  async function listServicesHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const filters = serviceQuerySchema.parse(req.query);

      const page = filters.page || 1;
      const limit = filters.limit || 20;
      const skip = (page - 1) * limit;

      const where = {
        organizationId,
      };

      if (filters.environment) where.environment = filters.environment;
      if (filters.status) where.status = filters.status;
      if (filters.criticality) where.criticality = filters.criticality;
      if (filters.serviceGroupId) where.serviceGroupId = filters.serviceGroupId;
      if (filters.team) where.team = filters.team;
      if (filters.owner) where.owner = filters.owner;

      // Tag filtering (supports single tag or array of tags)
      if (filters.tag) {
        where.tags = { has: filters.tag };
      } else if (filters.tags) {
        const tagList = Array.isArray(filters.tags) ? filters.tags : [filters.tags];
        if (tagList.length > 0) {
          where.tags = { hasSome: tagList };
        }
      }

      // Name or URL substring search
      if (filters.search) {
        where.OR = [
          { name: { contains: filters.search, mode: 'insensitive' } },
          { url: { contains: filters.search, mode: 'insensitive' } },
        ];
      }

      const [total, services] = await Promise.all([
        db.service.count({ where }),
        db.service.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            serviceGroup: {
              select: { id: true, name: true },
            },
          },
        }),
      ]);

      res.status(200).json({
        success: true,
        services: services.map(sanitizeService),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // CREATE SERVICE
  // ==========================================
  async function createServiceHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const data = createServiceSchema.parse(req.body);

      // 1. SSRF Validation
      await validateUrl(data.url);

      // 2. Plan Limits Enforcement & Graceful Degradation
      const limits = resolvePlanLimits(req, planLimits);
      if (limits.isInGracePeriod) {
        throw new PlanLimitError(
          'Organization is in a grace period: existing checks remain active, but creating new services is paused.',
          { resource: 'services', gracePeriodActive: true },
          'GRACE_PERIOD_RESTRICTED'
        );
      }

      if (data.interval < limits.minInterval) {
        throw new PlanLimitError(
          `Plan limit exceeded: Minimum check interval is ${limits.minInterval} seconds (requested: ${data.interval}s)`
        );
      }

      if (
        limits.maxRegions &&
        Array.isArray(data.regions) &&
        data.regions.length > limits.maxRegions
      ) {
        throw new PlanLimitError(
          `Plan limit exceeded: Maximum regions per service is ${limits.maxRegions} (requested: ${data.regions.length})`
        );
      }

      const currentServiceCount = await db.service.count({
        where: { organizationId },
      });

      const pct =
        limits.maxServices > 0
          ? Math.round((currentServiceCount / limits.maxServices) * 1000) / 10
          : 100;
      applyQuotaHeaders(res, {
        resource: 'services',
        limit: limits.maxServices,
        current: currentServiceCount,
        remaining: Math.max(0, limits.maxServices - currentServiceCount),
        percentUsed: pct,
        warningLevel: pct >= 100 ? '100%' : pct >= 80 ? '80%' : null,
        gracePeriodActive: Boolean(limits.isInGracePeriod),
      });

      if (currentServiceCount >= limits.maxServices) {
        throw new PlanLimitError(
          `Plan limit exceeded: Maximum services reached for organization (${limits.maxServices})`
        );
      }

      // 3. Encrypt credentials via packages/vault
      let encryptedCredentials = null;
      if (data.credentials) {
        encryptedCredentials = await vault.encrypt(organizationId, data.credentials);
      }

      // 4. Create Service
      const service = await db.service.create({
        data: {
          organizationId,
          serviceGroupId: data.serviceGroupId || null,
          name: data.name,
          url: data.url,
          method: data.method,
          headers: data.headers || {},
          query: data.query || undefined,
          body: data.body || undefined,
          authType: data.authType,
          encryptedCredentials,
          expectedStatus: data.expectedStatus,
          timeout: data.timeout,
          interval: data.interval,
          retries: data.retries,
          tags: data.tags,
          owner: data.owner || null,
          team: data.team || null,
          criticality: data.criticality,
          environment: data.environment,
          regions: data.regions,
          failureThreshold: data.failureThreshold,
          successThreshold: data.successThreshold,
          quorumCount: data.quorumCount,
          assertions: data.assertions,
          status: 'ACTIVE',
        },
      });

      // 5. Audit Logging (redacted - no credentials)
      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service.create',
        target: { type: 'service', id: service.id },
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: {
          name: service.name,
          url: service.url,
          environment: service.environment,
        },
      });

      res.status(201).json({
        success: true,
        service: sanitizeService(service),
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // GET SINGLE SERVICE
  // ==========================================
  async function getServiceHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const service = await db.service.findUnique({
        where: { id },
        include: {
          serviceGroup: {
            select: { id: true, name: true },
          },
        },
      });

      if (!service || service.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      res.status(200).json({
        success: true,
        service: sanitizeService(service),
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // UPDATE SERVICE
  // ==========================================
  async function updateServiceHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const data = updateServiceSchema.parse(req.body);

      const existing = await db.service.findUnique({
        where: { id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      // SSRF validation if URL changed
      if (data.url && data.url !== existing.url) {
        await validateUrl(data.url);
      }

      // Check minInterval limit if interval changed
      if (data.interval !== undefined) {
        const limits = resolvePlanLimits(req, planLimits);
        if (data.interval < limits.minInterval) {
          throw new PlanLimitError(
            `Plan limit exceeded: Minimum check interval is ${limits.minInterval} seconds (requested: ${data.interval}s)`
          );
        }
      }

      // Re-encrypt credentials if provided
      let encryptedCredentials = existing.encryptedCredentials;
      if (data.credentials !== undefined) {
        encryptedCredentials = data.credentials
          ? await vault.encrypt(organizationId, data.credentials)
          : null;
      }

      const updateData = {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.url !== undefined ? { url: data.url } : {}),
        ...(data.method !== undefined ? { method: data.method } : {}),
        ...(data.headers !== undefined ? { headers: data.headers } : {}),
        ...(data.query !== undefined ? { query: data.query } : {}),
        ...(data.body !== undefined ? { body: data.body } : {}),
        ...(data.authType !== undefined ? { authType: data.authType } : {}),
        ...(data.credentials !== undefined ? { encryptedCredentials } : {}),
        ...(data.expectedStatus !== undefined ? { expectedStatus: data.expectedStatus } : {}),
        ...(data.timeout !== undefined ? { timeout: data.timeout } : {}),
        ...(data.interval !== undefined ? { interval: data.interval } : {}),
        ...(data.retries !== undefined ? { retries: data.retries } : {}),
        ...(data.tags !== undefined ? { tags: data.tags } : {}),
        ...(data.owner !== undefined ? { owner: data.owner } : {}),
        ...(data.team !== undefined ? { team: data.team } : {}),
        ...(data.criticality !== undefined ? { criticality: data.criticality } : {}),
        ...(data.environment !== undefined ? { environment: data.environment } : {}),
        ...(data.regions !== undefined ? { regions: data.regions } : {}),
        ...(data.serviceGroupId !== undefined ? { serviceGroupId: data.serviceGroupId } : {}),
      };

      const updated = await db.service.update({
        where: { id },
        data: updateData,
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service.update',
        target: { type: 'service', id: updated.id },
        before: sanitizeService(existing),
        after: sanitizeService(updated),
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: { name: updated.name },
      });

      res.status(200).json({
        success: true,
        service: sanitizeService(updated),
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // DELETE SERVICE
  // ==========================================
  async function deleteServiceHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const existing = await db.service.findUnique({
        where: { id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      await db.service.delete({
        where: { id },
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service.delete',
        target: { type: 'service', id: existing.id },
        before: sanitizeService(existing),
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: { name: existing.name },
      });

      res.status(200).json({
        success: true,
        message: 'Service deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // PAUSE SERVICE
  // ==========================================
  async function pauseServiceHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const existing = await db.service.findUnique({
        where: { id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      const updated = await db.service.update({
        where: { id },
        data: { status: 'PAUSED' },
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service.pause',
        target: { type: 'service', id: updated.id },
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: { name: updated.name, status: 'PAUSED' },
      });

      res.status(200).json({
        success: true,
        service: sanitizeService(updated),
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // RESUME SERVICE
  // ==========================================
  async function resumeServiceHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const existing = await db.service.findUnique({
        where: { id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      const updated = await db.service.update({
        where: { id },
        data: { status: 'ACTIVE' },
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service.resume',
        target: { type: 'service', id: updated.id },
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: { name: updated.name, status: 'ACTIVE' },
      });

      res.status(200).json({
        success: true,
        service: sanitizeService(updated),
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // CLONE SERVICE
  // ==========================================
  async function cloneServiceHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const cloneData = cloneServiceSchema.parse(req.body || {});

      const existing = await db.service.findUnique({
        where: { id },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      // Check plan limits
      const limits = resolvePlanLimits(req, planLimits);
      const currentServiceCount = await db.service.count({
        where: { organizationId },
      });

      if (currentServiceCount >= limits.maxServices) {
        throw new PlanLimitError(
          `Plan limit exceeded: Maximum services reached for organization (${limits.maxServices})`
        );
      }

      const cloned = await db.service.create({
        data: {
          organizationId,
          serviceGroupId: existing.serviceGroupId,
          name: cloneData.name || `${existing.name} (Clone)`,
          url: existing.url,
          method: existing.method,
          headers: existing.headers,
          query: existing.query,
          body: existing.body,
          authType: existing.authType,
          encryptedCredentials: existing.encryptedCredentials,
          expectedStatus: existing.expectedStatus,
          timeout: existing.timeout,
          interval: existing.interval,
          retries: existing.retries,
          tags: [...existing.tags],
          owner: existing.owner,
          team: existing.team,
          criticality: existing.criticality,
          environment: cloneData.environment || existing.environment,
          regions: [...existing.regions],
          status: 'ACTIVE',
        },
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service.clone',
        target: { type: 'service', id: cloned.id },
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: {
          originalId: existing.id,
          clonedId: cloned.id,
          name: cloned.name,
        },
      });

      res.status(201).json({
        success: true,
        service: sanitizeService(cloned),
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // BULK IMPORT SERVICES (CSV)
  // ==========================================
  async function bulkImportHandler(req, res, next) {
    try {
      const { organizationId } = req;

      let rawRows = [];
      if (typeof req.body === 'string') {
        rawRows = parseServicesCsv(req.body);
      } else if (req.body?.csv) {
        rawRows = parseServicesCsv(req.body.csv);
      } else if (Array.isArray(req.body?.services)) {
        rawRows = req.body.services;
      } else {
        throw new BadRequestError(
          'Invalid bulk import format. Provide CSV text or { csv: string }'
        );
      }

      if (rawRows.length === 0) {
        throw new BadRequestError('No valid services found to import');
      }

      const limits = resolvePlanLimits(req, planLimits);
      const currentServiceCount = await db.service.count({
        where: { organizationId },
      });

      if (currentServiceCount + rawRows.length > limits.maxServices) {
        throw new PlanLimitError(
          `Plan limit exceeded: Importing ${rawRows.length} services would exceed limit (${limits.maxServices}). Currently using ${currentServiceCount}.`
        );
      }

      const imported = [];
      for (const row of rawRows) {
        const validated = createServiceSchema.parse(row);

        // SSRF check
        await validateUrl(validated.url);

        // Check interval limit
        if (validated.interval < limits.minInterval) {
          throw new PlanLimitError(
            `Plan limit exceeded in item "${validated.name}": Interval ${validated.interval}s is less than minimum ${limits.minInterval}s`
          );
        }

        let encryptedCredentials = null;
        if (validated.credentials) {
          encryptedCredentials = await vault.encrypt(organizationId, validated.credentials);
        }

        const created = await db.service.create({
          data: {
            organizationId,
            serviceGroupId: validated.serviceGroupId || null,
            name: validated.name,
            url: validated.url,
            method: validated.method,
            headers: validated.headers || {},
            query: validated.query || undefined,
            body: validated.body || undefined,
            authType: validated.authType,
            encryptedCredentials,
            expectedStatus: validated.expectedStatus,
            timeout: validated.timeout,
            interval: validated.interval,
            retries: validated.retries,
            tags: validated.tags,
            owner: validated.owner || null,
            team: validated.team || null,
            criticality: validated.criticality,
            environment: validated.environment,
            regions: validated.regions,
            status: 'ACTIVE',
          },
        });

        imported.push(sanitizeService(created));
      }

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'service.bulk_import',
        target: { type: 'service' },
        ipAddress: req.ip || req.headers['x-forwarded-for'],
        userAgent: req.headers['user-agent'],
        details: { count: imported.length },
      });

      res.status(201).json({
        success: true,
        count: imported.length,
        services: imported,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // LIVE TEST REQUEST HANDLER
  // ==========================================
  async function testRequestHandler(req, res, next) {
    try {
      const { url, method = 'GET', headers = {}, body, timeout = 10, assertions = [] } = req.body;
      if (!url) {
        throw new BadRequestError('URL is required for test request');
      }

      let statusCode = 0;
      let responseHeaders = {};
      let responseBody = null;
      let bodyText = '';
      let isSuccess = false;
      let errorMessage = null;
      let errorType = null;
      const startTime = performance.now();

      try {
        await validateUrl(url);

        const response = await safeRequest(url, {
          method,
          headers,
          data: body,
          timeout: (timeout || 10) * 1000,
          validateStatus: () => true,
        });

        statusCode = response.status;
        responseHeaders = response.headers || {};
        responseBody = response.data;
        bodyText =
          typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
        isSuccess = statusCode >= 200 && statusCode < 400;
      } catch (err) {
        errorMessage = err.message || 'Request failed';
        errorType =
          err.name === 'SsrfError' || err.code === 'SSRF_BLOCKED'
            ? 'SSRF_BLOCKED'
            : 'NETWORK_ERROR';
        isSuccess = false;
      }

      const responseTimeMs = Math.round(performance.now() - startTime);

      const assertionOutcome = evaluateAllAssertions(assertions || [], {
        statusCode,
        responseTimeMs,
        headers: responseHeaders,
        body: responseBody,
        bodyText,
        responseSize: bodyText.length,
      });

      const assertionResults = assertionOutcome.results || [];
      const overallSuccess = isSuccess && assertionOutcome.isSuccess;

      res.status(200).json({
        success: true,
        testResult: {
          statusCode,
          responseTimeMs,
          isSuccess: overallSuccess,
          errorType,
          errorMessage: errorMessage || assertionOutcome.firstFailureMessage,
          headers: responseHeaders,
          assertionResults,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // SIMULATE FLIP HANDLER (FOR LIVE SSE DEMO)
  // ==========================================
  async function simulateFlipHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const service = await db.service.findUnique({ where: { id } });
      if (!service || service.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      const targetStatus = req.body?.status || (service.status === 'DOWN' ? 'OPERATIONAL' : 'DOWN');
      const isDown = targetStatus === 'DOWN';

      const updated = await db.service.update({
        where: { id },
        data: {
          status: targetStatus,
          consecutiveFailures: isDown ? Math.max((service.consecutiveFailures || 0) + 1, 3) : 0,
          consecutiveSuccesses: isDown ? 0 : 2,
          lastCheckedAt: new Date(),
        },
      });

      const checkResult = await db.checkResult.create({
        data: {
          organizationId,
          serviceId: service.id,
          statusCode: isDown ? 503 : 200,
          responseTimeMs: isDown ? 1250 : 85,
          isSuccess: !isDown,
          errorMessage: isDown
            ? 'Service returned 503 Service Unavailable (Simulated Outage)'
            : null,
          errorType: isDown ? 'HTTP_STATUS_MISMATCH' : null,
          region: (service.regions && service.regions[0]) || 'us-east-1',
          assertionResults: isDown
            ? [{ type: 'statusCode', expected: 200, actual: 503, passed: false }]
            : [{ type: 'statusCode', expected: 200, actual: 200, passed: true }],
          checkedAt: new Date(),
        },
      });

      let incident = null;
      if (isDown) {
        incident = await db.incident.create({
          data: {
            organizationId,
            serviceId: service.id,
            status: 'DETECTED',
            severity: service.criticality === 'CRITICAL' ? 'SEV1' : 'SEV2',
            title: `Outage: Service ${service.name} is DOWN`,
            summary: `Automated health check failed with 503 in region ${(service.regions && service.regions[0]) || 'us-east-1'}.`,
            startedAt: new Date(),
            detectedAt: new Date(),
          },
        });

        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: incident.id,
            type: 'STATUS_CHANGE',
            toStatus: 'DETECTED',
            description: `Incident detected: ${service.name} entered DOWN state.`,
            actorId: req.user?.id || null,
          },
        });

        await correlateIncidentWithDeployments({ db, incident }).catch(() => []);

        await eventBus.broadcastEvent(organizationId, 'incident:created', {
          incidentId: incident.id,
          serviceId: service.id,
          serviceName: service.name,
          title: incident.title,
          severity: incident.severity,
          status: incident.status,
          detectedAt: incident.detectedAt,
        });
      } else {
        const activeIncident = await db.incident.findFirst({
          where: { serviceId: service.id, status: { notIn: ['RESOLVED'] } },
        });
        if (activeIncident) {
          const resolvedAt = new Date();
          const detectedAt = new Date(activeIncident.detectedAt || activeIncident.createdAt);
          const mttrSeconds = Math.max(0, Math.round((resolvedAt - detectedAt) / 1000));

          incident = await db.incident.update({
            where: { id: activeIncident.id },
            data: { status: 'RESOLVED', resolvedAt, mttrSeconds },
          });

          await db.incidentEvent.create({
            data: {
              organizationId,
              incidentId: incident.id,
              type: 'STATUS_CHANGE',
              fromStatus: activeIncident.status,
              toStatus: 'RESOLVED',
              description: `Incident auto-resolved: Service ${service.name} recovered to OPERATIONAL.`,
              actorId: req.user?.id || null,
            },
          });

          await eventBus.broadcastEvent(organizationId, 'incident:resolved', {
            incidentId: incident.id,
            serviceId: service.id,
            serviceName: service.name,
            status: 'RESOLVED',
          });
        }
      }

      await eventBus.broadcastEvent(organizationId, 'service:status', {
        serviceId: service.id,
        name: service.name,
        status: targetStatus,
        previousStatus: service.status,
        checkResultId: checkResult.id,
        timestamp: new Date().toISOString(),
      });

      res.status(200).json({
        success: true,
        service: sanitizeService(updated),
        incident,
        checkResult,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // SERVICE CHECKS HISTORY HANDLER
  // ==========================================
  async function listServiceChecksHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);

      const service = await db.service.findUnique({ where: { id } });
      if (!service || service.organizationId !== organizationId) {
        throw new NotFoundError('Service not found');
      }

      const checks = await db.checkResult.findMany({
        where: { serviceId: id, organizationId },
        orderBy: { checkedAt: 'desc' },
        take: limit,
      });

      res.status(200).json({
        success: true,
        checks,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // BULK ACTIONS HANDLER
  // ==========================================
  async function bulkActionsHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { action, serviceIds } = req.body;

      if (!action || !Array.isArray(serviceIds) || serviceIds.length === 0) {
        throw new BadRequestError('action and non-empty serviceIds array are required');
      }

      let affectedCount = 0;

      if (action === 'pause' || action === 'resume') {
        const newStatus = action === 'pause' ? 'PAUSED' : 'OPERATIONAL';
        for (const sid of serviceIds) {
          const s = await db.service.findUnique({ where: { id: sid } });
          if (s && s.organizationId === organizationId) {
            await db.service.update({ where: { id: sid }, data: { status: newStatus } });
            affectedCount++;
          }
        }
        await eventBus.broadcastEvent(organizationId, `services:bulk_${action}`, { serviceIds });
      } else if (action === 'delete') {
        for (const sid of serviceIds) {
          const s = await db.service.findUnique({ where: { id: sid } });
          if (s && s.organizationId === organizationId) {
            await db.service.delete({ where: { id: sid } });
            affectedCount++;
          }
        }
        await eventBus.broadcastEvent(organizationId, 'services:bulk_delete', { serviceIds });
      } else {
        throw new BadRequestError(`Unsupported bulk action: ${action}`);
      }

      res.status(200).json({
        success: true,
        action,
        count: affectedCount,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // ROUTE REGISTRATIONS
  // ==========================================
  router.get('/', requireAuth, resolveOrg, requirePermission('services:read'), listServicesHandler);
  router.post(
    '/',
    requireAuth,
    resolveOrg,
    requirePermission('services:create'),
    createServiceHandler
  );
  router.post(
    '/bulk-import',
    requireAuth,
    resolveOrg,
    requirePermission('services:create'),
    bulkImportHandler
  );
  router.post(
    '/bulk-actions',
    requireAuth,
    resolveOrg,
    requirePermission('services:update'),
    bulkActionsHandler
  );
  router.post('/test-request', requireAuth, resolveOrg, testRequestHandler);

  router.get(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('services:read'),
    getServiceHandler
  );
  router.get(
    '/:id/checks',
    requireAuth,
    resolveOrg,
    requirePermission('services:read'),
    listServiceChecksHandler
  );
  router.put(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('services:update'),
    updateServiceHandler
  );
  router.patch(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('services:update'),
    updateServiceHandler
  );
  router.delete(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('services:delete'),
    deleteServiceHandler
  );

  router.post(
    '/:id/pause',
    requireAuth,
    resolveOrg,
    requirePermission('services:update'),
    pauseServiceHandler
  );
  router.post(
    '/:id/resume',
    requireAuth,
    resolveOrg,
    requirePermission('services:update'),
    resumeServiceHandler
  );
  router.post(
    '/:id/clone',
    requireAuth,
    resolveOrg,
    requirePermission('services:create'),
    cloneServiceHandler
  );
  router.post(
    '/:id/simulate-flip',
    requireAuth,
    resolveOrg,
    requirePermission('services:update'),
    simulateFlipHandler
  );

  return router;
}
