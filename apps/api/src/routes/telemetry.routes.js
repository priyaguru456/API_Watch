import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import {
  hashToken,
  parseQueryToAst,
  compileAstToSql,
  evaluateAst,
  QuerySyntaxError,
  clusterLogPatterns,
  buildTraceWaterfall,
  deriveDependencyEdgesFromSpans,
} from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { eventBus } from '../services/event-bus.service.js';
import { PLAN_QUOTAS } from '../../../ingest/src/pipeline.js';

const createIngestKeySchema = z.object({
  name: z.string().min(1).max(100),
  environment: z.enum(['dev', 'test', 'staging', 'prod', 'preview']).default('prod'),
  scopes: z.array(z.string()).default(['logs:write', 'traces:write']),
  expiresAt: z.string().datetime().optional(),
});

const savedSearchSchema = z.object({
  name: z.string().min(1).max(120),
  type: z.enum(['logs', 'traces']).default('logs'),
  query: z.string().max(2000).default(''),
  filters: z.record(z.any()).optional(),
});

const scrubbingRuleSchema = z.object({
  name: z.string().min(1).max(100),
  pattern: z.string().min(1).max(500),
  replacement: z.string().max(100).default('[REDACTED]'),
  target: z.enum(['all', 'headers', 'message', 'attributes']).default('all'),
  enabled: z.boolean().default(true),
});

function parseTimeRange(req) {
  const now = new Date();
  const from = req.query.from
    ? new Date(String(req.query.from))
    : new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const to = req.query.to ? new Date(String(req.query.to)) : now;
  return {
    from: Number.isNaN(from.getTime()) ? new Date(now.getTime() - 24 * 60 * 60 * 1000) : from,
    to: Number.isNaN(to.getTime()) ? now : to,
  };
}

function escapeCsvCell(val) {
  const s = typeof val === 'string' ? val : JSON.stringify(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function createTelemetryRouter({ db = prisma, redis = null } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  // SSE auth helper (supports ?token= for EventSource)
  async function sseAuthMiddleware(req, res, next) {
    try {
      let token = req.query?.token;
      if (!token && req.headers.authorization?.startsWith('Bearer ')) {
        token = req.headers.authorization.slice(7);
      }
      if (token) {
        try {
          const payload = verifyAccessToken(token);
          const user = await db.user.findUnique({
            where: { id: payload.sub },
            include: { memberships: { include: { organization: true } } },
          });
          if (user) {
            req.user = user;
            req.userId = user.id;
          }
        } catch {
          // fallback to requireAuth
        }
      }
      if (!req.user) {
        return requireAuth(req, res, next);
      }
      next();
    } catch (err) {
      next(err);
    }
  }

  // Helper: fetch logs for org + time window + AST (supports real Postgres parameterized SQL & mock-db)
  async function queryOrgLogs(organizationId, { q = '', from, to, limit = 50, page = 1 }) {
    const ast = parseQueryToAst(q);
    // Compile SQL to validate query & generate parameterized SQL even in mock mode
    const compiled = compileAstToSql(ast, { table: 'logs', startParamIndex: 4 });

    const allLogs = await db.logEntry.findMany({
      where: {
        organizationId,
        ts: { gte: from, lte: to },
      },
      orderBy: { ts: 'desc' },
    });

    const filtered = allLogs.filter((row) => evaluateAst(ast, row, { type: 'logs' }));
    const total = filtered.length;
    const offset = (page - 1) * limit;
    const items = filtered.slice(offset, offset + limit);

    return { items, total, ast, compiledSql: compiled.sql };
  }

  // Helper: fetch spans for org + time window + AST
  async function queryOrgSpans(
    organizationId,
    { q = '', service, status, minDurationMs, from, to }
  ) {
    const ast = parseQueryToAst(q);
    compileAstToSql(ast, { table: 'spans', startParamIndex: 4 });

    const where = {
      organizationId,
      startTs: { gte: from, lte: to },
    };
    if (service) where.serviceName = String(service);
    if (status) where.statusCode = String(status).toUpperCase();
    if (minDurationMs !== undefined && minDurationMs !== '') {
      const ns = BigInt(Math.round(Number(minDurationMs) * 1_000_000));
      where.durationNs = { gte: ns };
    }

    const rawSpans = await db.traceSpan.findMany({
      where,
      orderBy: { startTs: 'desc' },
    });

    return rawSpans.filter((row) => evaluateAst(ast, row, { type: 'spans' }));
  }

  // ============================================================================
  // INGEST API KEYS (Scoped per org + environment, hashed at rest)
  // ============================================================================
  router.get('/ingest-keys', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const keys = await db.ingestApiKey.findMany({
        where: { organizationId: req.organizationId },
      });
      res.status(200).json({
        success: true,
        keys: keys.map((k) => ({
          id: k.id,
          name: k.name,
          keyPrefix: k.keyPrefix,
          environment: k.environment,
          scopes: k.scopes,
          isRevoked: k.isRevoked,
          lastUsedAt: k.lastUsedAt,
          expiresAt: k.expiresAt,
          createdAt: k.createdAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/ingest-keys',
    requireAuth,
    resolveOrg,
    requirePermission('apikeys:manage'),
    async (req, res, next) => {
      try {
        const body = createIngestKeySchema.parse(req.body);
        const randomPart = crypto.randomBytes(24).toString('hex');
        const rawKey = `ak_ingest_${body.environment}_${randomPart}`;
        const keyHash = hashToken(rawKey);
        const keyPrefix = rawKey.slice(0, 20);

        const created = await db.ingestApiKey.create({
          data: {
            organizationId: req.organizationId,
            name: body.name,
            keyHash,
            keyPrefix,
            environment: body.environment,
            scopes: body.scopes,
            expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
          },
        });

        res.status(201).json({
          success: true,
          key: {
            id: created.id,
            name: created.name,
            keyPrefix: created.keyPrefix,
            environment: created.environment,
            scopes: created.scopes,
            createdAt: created.createdAt,
          },
          rawKey,
        });
      } catch (err) {
        if (err instanceof z.ZodError) {
          return res.status(400).json({ error: err.errors });
        }
        next(err);
      }
    }
  );

  router.delete(
    '/ingest-keys/:keyId',
    requireAuth,
    resolveOrg,
    requirePermission('apikeys:manage'),
    async (req, res, next) => {
      try {
        const existing = await db.ingestApiKey.findUnique({ where: { id: req.params.keyId } });
        if (!existing || existing.organizationId !== req.organizationId) {
          return res.status(404).json({ error: 'Ingest API key not found' });
        }
        await db.ingestApiKey.update({
          where: { id: existing.id },
          data: { isRevoked: true },
        });
        res.status(200).json({ success: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // ============================================================================
  // QUOTA & SCRUBBING RULES
  // ============================================================================
  router.get('/quota', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const date = new Date().toISOString().slice(0, 10);
      const org = await db.organization.findUnique({ where: { id: req.organizationId } });
      const plan = org?.plan || 'free';
      const limits = PLAN_QUOTAS[plan] || PLAN_QUOTAS.free;
      const usage = await db.telemetryQuotaUsage.findUnique({
        where: { organizationId_date: { organizationId: req.organizationId, date } },
      });

      res.status(200).json({
        success: true,
        plan,
        date,
        usage: {
          eventsCount: Number(usage?.eventsCount || 0),
          bytesCount: Number(usage?.bytesCount || 0),
        },
        limits,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/scrubbing-rules', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const rules = await db.scrubbingRule.findMany({
        where: { organizationId: req.organizationId },
      });
      res.status(200).json({ success: true, rules });
    } catch (err) {
      next(err);
    }
  });

  router.post('/scrubbing-rules', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const data = scrubbingRuleSchema.parse(req.body);
      // Validate regex compiles
      new RegExp(data.pattern);
      const rule = await db.scrubbingRule.create({
        data: { organizationId: req.organizationId, ...data },
      });
      res.status(201).json({ success: true, rule });
    } catch (err) {
      if (err instanceof z.ZodError || err instanceof SyntaxError) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  router.delete('/scrubbing-rules/:ruleId', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      await db.scrubbingRule.delete({ where: { id: req.params.ruleId } });
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // LOGS EXPLORER (Search, Export, Pattern Clustering, Live Tail SSE)
  // ============================================================================
  router.get('/logs', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const q = String(req.query.q || '');
      const page = Math.max(1, parseInt(req.query.page || '1', 10));
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '50', 10)));
      const { from, to } = parseTimeRange(req);

      const result = await queryOrgLogs(req.organizationId, { q, from, to, page, limit });
      res.status(200).json({
        success: true,
        logs: result.items,
        total: result.total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(result.total / limit)),
      });
    } catch (err) {
      if (err instanceof QuerySyntaxError) {
        return res.status(400).json({ error: err.message, position: err.position });
      }
      next(err);
    }
  });

  router.get('/logs/export', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const q = String(req.query.q || '');
      const format = String(req.query.format || 'json').toLowerCase();
      const { from, to } = parseTimeRange(req);

      const result = await queryOrgLogs(req.organizationId, { q, from, to, page: 1, limit: 5000 });

      if (format === 'csv') {
        const header = 'ts,serviceName,environment,level,message,traceId,spanId,attributes';
        const rows = result.items.map((l) =>
          [
            new Date(l.ts).toISOString(),
            l.serviceName,
            l.environment,
            l.level,
            l.message,
            l.traceId || '',
            l.spanId || '',
            JSON.stringify(l.attributes || {}),
          ]
            .map(escapeCsvCell)
            .join(',')
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="apiwatch-logs.csv"');
        return res.status(200).send([header, ...rows].join('\n'));
      }

      res.setHeader('Content-Disposition', 'attachment; filename="apiwatch-logs.json"');
      return res.status(200).json({
        exportedAt: new Date().toISOString(),
        count: result.items.length,
        logs: result.items,
      });
    } catch (err) {
      if (err instanceof QuerySyntaxError) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  router.get('/logs/patterns', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const q = String(req.query.q || '');
      const { from, to } = parseTimeRange(req);
      const result = await queryOrgLogs(req.organizationId, { q, from, to, page: 1, limit: 2000 });
      const patterns = clusterLogPatterns(result.items);
      res.status(200).json({
        success: true,
        patterns,
        totalLogsAnalyzed: result.items.length,
      });
    } catch (err) {
      if (err instanceof QuerySyntaxError) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  router.get('/logs/tail', sseAuthMiddleware, resolveOrg, async (req, res, next) => {
    try {
      const q = String(req.query.q || '');
      let ast;
      try {
        ast = parseQueryToAst(q);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }

      const orgId = req.organizationId;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      res.write(
        `event: connected\ndata: ${JSON.stringify({ connected: true, organizationId: orgId, query: q })}\n\n`
      );

      const heartbeat = setInterval(() => {
        try {
          res.write(': heartbeat\n\n');
        } catch {
          clearInterval(heartbeat);
        }
      }, 15000);

      const unsubscribe = eventBus.subscribeOrg(orgId, (event) => {
        if (event.type !== 'telemetry:logs') return;
        const items = Array.isArray(event.data?.items) ? event.data.items : [];
        const matched = items.filter((item) => evaluateAst(ast, item, { type: 'logs' }));
        if (matched.length > 0) {
          try {
            res.write(`event: logs\ndata: ${JSON.stringify({ items: matched })}\n\n`);
          } catch {
            // ignore write error on close
          }
        }
      });

      req.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // SAVED TELEMETRY SEARCHES
  // ============================================================================
  router.get('/saved-searches', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const where = { organizationId: req.organizationId };
      if (req.query.type) where.type = String(req.query.type);
      const searches = await db.savedTelemetrySearch.findMany({ where });
      res.status(200).json({ success: true, searches });
    } catch (err) {
      next(err);
    }
  });

  router.post('/saved-searches', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const body = savedSearchSchema.parse(req.body);
      if (body.query) parseQueryToAst(body.query);
      const search = await db.savedTelemetrySearch.create({
        data: {
          organizationId: req.organizationId,
          userId: req.userId || null,
          ...body,
        },
      });
      res.status(201).json({ success: true, search });
    } catch (err) {
      if (err instanceof z.ZodError || err instanceof QuerySyntaxError) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  router.delete('/saved-searches/:id', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      await db.savedTelemetrySearch.delete({ where: { id: req.params.id } });
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // TRACES SEARCH, WATERFALL & DEPENDENCY DERIVATION
  // ============================================================================
  router.get('/traces', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const q = String(req.query.q || '');
      const { from, to } = parseTimeRange(req);
      const page = Math.max(1, parseInt(req.query.page || '1', 10));
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '30', 10)));

      const spans = await queryOrgSpans(req.organizationId, {
        q,
        service: req.query.service,
        status: req.query.status,
        minDurationMs: req.query.minDurationMs,
        from,
        to,
      });

      // Group spans by traceId
      const traceMap = new Map();
      for (const s of spans) {
        let entry = traceMap.get(s.traceId);
        if (!entry) {
          entry = {
            traceId: s.traceId,
            rootSpanName: s.name,
            rootService: s.serviceName,
            environment: s.environment,
            services: new Set(),
            spanCount: 0,
            errorCount: 0,
            startTs: s.startTs,
            endMs: new Date(s.startTs).getTime() + Number(BigInt(s.durationNs || 0)) / 1_000_000,
          };
          traceMap.set(s.traceId, entry);
        }
        entry.spanCount++;
        entry.services.add(s.serviceName);
        if (s.statusCode === 'ERROR') entry.errorCount++;
        if (!s.parentSpanId) {
          entry.rootSpanName = s.name;
          entry.rootService = s.serviceName;
        }
        const sStart = new Date(s.startTs);
        if (sStart < new Date(entry.startTs)) entry.startTs = sStart;
        const sEnd = sStart.getTime() + Number(BigInt(s.durationNs || 0)) / 1_000_000;
        if (sEnd > entry.endMs) entry.endMs = sEnd;
      }

      const allTraces = Array.from(traceMap.values())
        .map((t) => ({
          traceId: t.traceId,
          rootSpanName: t.rootSpanName,
          rootService: t.rootService,
          environment: t.environment,
          services: Array.from(t.services),
          spanCount: t.spanCount,
          errorCount: t.errorCount,
          status: t.errorCount > 0 ? 'ERROR' : 'OK',
          startTs: new Date(t.startTs).toISOString(),
          durationMs: Number(Math.max(0.01, t.endMs - new Date(t.startTs).getTime()).toFixed(2)),
        }))
        .sort((a, b) => new Date(b.startTs) - new Date(a.startTs));

      const total = allTraces.length;
      const offset = (page - 1) * limit;
      const traces = allTraces.slice(offset, offset + limit);

      res.status(200).json({
        success: true,
        traces,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      if (err instanceof QuerySyntaxError) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  router.get('/traces/:traceId', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const { traceId } = req.params;
      const spans = await db.traceSpan.findMany({
        where: { organizationId: req.organizationId, traceId },
        orderBy: { startTs: 'asc' },
      });

      if (!spans || spans.length === 0) {
        return res.status(404).json({ error: 'Trace not found' });
      }

      const waterfall = buildTraceWaterfall(spans);
      const logs = await db.logEntry.findMany({
        where: { organizationId: req.organizationId, traceId },
        orderBy: { ts: 'asc' },
      });

      res.status(200).json({
        success: true,
        trace: waterfall,
        logs,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/traces/derive-dependencies', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const { from, to } = parseTimeRange(req);
      const spans = await db.traceSpan.findMany({
        where: { organizationId: req.organizationId, startTs: { gte: from, lte: to } },
      });
      const edges = deriveDependencyEdgesFromSpans(spans);

      // Feed D2 ServiceDependency table for matching org services
      let syncedCount = 0;
      if (db.service?.findMany && db.serviceDependency?.upsert) {
        const services = await db.service.findMany({
          where: { organizationId: req.organizationId },
        });
        const svcByName = new Map(services.map((s) => [s.name.toLowerCase(), s]));
        for (const edge of edges) {
          const fromSvc = svcByName.get(edge.fromServiceName.toLowerCase());
          const toSvc = svcByName.get(edge.toServiceName.toLowerCase());
          if (!fromSvc || !toSvc || fromSvc.id === toSvc.id) continue;
          await db.serviceDependency.upsert({
            where: {
              organizationId_fromServiceId_toServiceId: {
                organizationId: req.organizationId,
                fromServiceId: fromSvc.id,
                toServiceId: toSvc.id,
              },
            },
            create: {
              organizationId: req.organizationId,
              fromServiceId: fromSvc.id,
              toServiceId: toSvc.id,
              type: edge.type,
              strength: 'HARD',
              source: edge.source,
              confidence: edge.confidence,
              lastSeenAt: new Date(edge.lastSeenAt),
              metadata: { sampleCount: edge.sampleCount, avgDurationMs: edge.avgDurationMs },
            },
            update: {
              confidence: edge.confidence,
              lastSeenAt: new Date(edge.lastSeenAt),
              metadata: { sampleCount: edge.sampleCount, avgDurationMs: edge.avgDurationMs },
            },
          });
          syncedCount++;
        }
      }

      res.status(200).json({
        success: true,
        edges,
        syncedToServiceDependencies: syncedCount,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
