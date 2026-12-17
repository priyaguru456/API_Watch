import zlib from 'node:zlib';
import express from 'express';
import { z } from 'zod';
import {
  createServiceMetrics,
  decodeOtlpLogs,
  decodeOtlpMetrics,
  decodeOtlpTraces,
  handleMetricsRequest,
  hashToken,
  httpMetricsMiddleware,
  sampleDbPoolMetrics,
  sampleRedisLatency,
  setActiveMetrics,
} from '@apiwatch/shared';
import { TelemetryPipeline, PLAN_QUOTAS } from './pipeline.js';

const ingestCheckResultSchema = z.object({
  monitorId: z.string().uuid(),
  statusCode: z.number().int().min(100).max(599),
  responseTimeMs: z.number().int().min(0),
  isSuccess: z.boolean(),
  errorMessage: z.string().nullable().optional(),
  timing: z.record(z.any()).optional(),
  headers: z.record(z.any()).optional(),
  region: z.string().default('us-east-1'),
});

const DEFAULT_MAX_PAYLOAD_BYTES = 4 * 1024 * 1024; // 4 MB

function extractIngestKey(req) {
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const apiKeyHeader = req.headers['x-api-key'] || req.headers['x-ingest-key'];
  if (typeof apiKeyHeader === 'string' && apiKeyHeader.trim()) {
    return apiKeyHeader.trim();
  }
  return null;
}

export function createIngestApp({
  db = null,
  redis = null,
  pipeline = null,
  maxPayloadBytes = DEFAULT_MAX_PAYLOAD_BYTES,
  maxQueueDepth = 10_000,
  planQuotas = PLAN_QUOTAS,
  autoFlush = false,
  onLiveTelemetry = null,
  metrics = null,
} = {}) {
  const app = express();
  const ingestMetrics = metrics || createServiceMetrics('apiwatch-ingest');
  setActiveMetrics(ingestMetrics);
  app.metrics = ingestMetrics;
  app.use(httpMetricsMiddleware(ingestMetrics));

  const activePipeline =
    pipeline ||
    new TelemetryPipeline({
      db,
      redis,
      maxQueueDepth,
      planQuotas,
      onLiveTelemetry,
      metrics: ingestMetrics,
    });

  if (autoFlush) {
    activePipeline.start();
  }
  app.pipeline = activePipeline;

  // Health endpoint
  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'ingest',
      stats: activePipeline.stats,
    });
  });

  // Prometheus metrics endpoint
  app.get('/metrics', async (req, res) => {
    await handleMetricsRequest(ingestMetrics, req, res, {
      onBeforeScrape: async () => {
        const depth = await activePipeline.getQueueDepth();
        ingestMetrics.ingestQueueDepth.set(depth);
        await Promise.all([
          sampleDbPoolMetrics(db, ingestMetrics),
          sampleRedisLatency(redis, ingestMetrics),
        ]);
      },
    });
  });

  // ============================================================================
  // OTLP/HTTP Ingestion Middleware & Handlers (/v1/traces, /v1/logs)
  // ============================================================================
  function createRawOtlpParser() {
    return (req, res, next) => {
      if (Buffer.isBuffer(req.body)) return next();
      const chunks = [];
      let total = 0;
      let aborted = false;

      req.on('data', (chunk) => {
        if (aborted) return;
        total += chunk.length;
        if (total > maxPayloadBytes) {
          aborted = true;
          res
            .status(413)
            .json({ error: `Payload exceeds maximum limit of ${maxPayloadBytes} bytes` });
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        req.body = Buffer.concat(chunks);
        next();
      });
      req.on('error', (err) => {
        if (!aborted) next(err);
      });
    };
  }

  async function authenticateIngestKey(req, res, requiredScope) {
    const rawKey = extractIngestKey(req);
    if (!rawKey) {
      ingestMetrics.ingestRejectionsTotal.inc({ reason: 'auth' });
      res.status(401).json({ error: 'Missing ingest API key (Bearer token or X-API-Key)' });
      return null;
    }

    if (!db?.ingestApiKey?.findUnique) {
      res.status(500).json({ error: 'Database not configured for ingest key verification' });
      return null;
    }

    const keyHash = hashToken(rawKey);
    const keyRecord = await db.ingestApiKey.findUnique({ where: { keyHash } });

    if (!keyRecord || keyRecord.isRevoked) {
      ingestMetrics.ingestRejectionsTotal.inc({ reason: 'auth' });
      res.status(401).json({ error: 'Invalid or revoked ingest API key' });
      return null;
    }

    if (keyRecord.expiresAt && new Date(keyRecord.expiresAt) < new Date()) {
      ingestMetrics.ingestRejectionsTotal.inc({ reason: 'auth' });
      res.status(401).json({ error: 'Ingest API key has expired' });
      return null;
    }

    const scopes = Array.isArray(keyRecord.scopes) ? keyRecord.scopes : [];
    if (requiredScope && !scopes.includes(requiredScope) && !scopes.includes('*')) {
      ingestMetrics.ingestRejectionsTotal.inc({ reason: 'auth' });
      res.status(403).json({
        error: `Ingest API key lacks required scope: ${requiredScope}`,
      });
      return null;
    }

    return keyRecord;
  }

  function parseBodyBuffer(req) {
    let rawBuf = Buffer.isBuffer(req.body)
      ? req.body
      : typeof req.body === 'string'
        ? Buffer.from(req.body)
        : Buffer.from(JSON.stringify(req.body || {}));

    if (rawBuf.length > maxPayloadBytes) {
      const err = new Error(`Payload exceeds maximum limit of ${maxPayloadBytes} bytes`);
      err.status = 413;
      throw err;
    }

    const encoding = String(req.headers['content-encoding'] || '').toLowerCase();
    if (encoding === 'gzip') {
      rawBuf = zlib.gunzipSync(rawBuf);
      if (rawBuf.length > maxPayloadBytes) {
        const err = new Error(
          `Decompressed payload exceeds maximum limit of ${maxPayloadBytes} bytes`
        );
        err.status = 413;
        throw err;
      }
    }

    return rawBuf;
  }

  async function handleOtlpIngest(req, res, type) {
    try {
      const requiredScope =
        type === 'traces' ? 'traces:write' : type === 'metrics' ? 'metrics:write' : 'logs:write';
      const keyRecord = await authenticateIngestKey(req, res, requiredScope);
      if (!keyRecord) return;

      const buf = parseBodyBuffer(req);
      const contentType = String(req.headers['content-type'] || 'application/json').toLowerCase();
      const isProtobuf =
        contentType.includes('application/x-protobuf') ||
        contentType.includes('application/protobuf');

      let items;
      try {
        items =
          type === 'traces'
            ? decodeOtlpTraces(buf, { isProtobuf, defaultEnv: keyRecord.environment })
            : type === 'metrics'
              ? decodeOtlpMetrics(buf, { isProtobuf, defaultEnv: keyRecord.environment })
              : decodeOtlpLogs(buf, { isProtobuf, defaultEnv: keyRecord.environment });
      } catch (decodeErr) {
        ingestMetrics.ingestRejectionsTotal.inc({ reason: 'validation' });
        return res.status(400).json({
          error: `Invalid OTLP ${type} payload: ${decodeErr.message}`,
        });
      }

      if (items.length === 0) {
        return res.status(200).json({ partialSuccess: {} });
      }

      const result = await activePipeline.ingest({
        organizationId: keyRecord.organizationId,
        environment: keyRecord.environment,
        type,
        items,
        byteSize: buf.length,
      });

      if (result.httpStatus === 503 || result.httpStatus === 429) {
        res.set('Retry-After', String(result.retryAfterSeconds || 5));
        return res.status(result.httpStatus).json({
          error:
            result.status === 'backpressure'
              ? 'Ingest pipeline backpressure'
              : 'Organization daily telemetry quota exceeded',
          status: result.status,
          retryAfterSeconds: result.retryAfterSeconds,
        });
      }

      const droppedCardinalityCount = result.droppedCardinalityCount || 0;
      const partialSuccess =
        droppedCardinalityCount > 0 ? { rejectedDataPoints: droppedCardinalityCount } : {};

      return res.status(200).json({
        partialSuccess,
        acceptedCount: result.acceptedCount,
        ...(droppedCardinalityCount > 0 ? { droppedCardinalityCount } : {}),
      });
    } catch (err) {
      if (err.status === 413) {
        ingestMetrics.ingestRejectionsTotal.inc({ reason: 'payload_too_large' });
        return res.status(413).json({ error: err.message });
      }
      if (err.type === 'entity.too.large') {
        ingestMetrics.ingestRejectionsTotal.inc({ reason: 'payload_too_large' });
        return res
          .status(413)
          .json({ error: `Payload exceeds maximum limit of ${maxPayloadBytes} bytes` });
      }
      return res.status(500).json({ error: err.message || 'Internal ingest error' });
    }
  }

  const rawOtlp = createRawOtlpParser();
  app.post('/v1/traces', rawOtlp, (req, res) => handleOtlpIngest(req, res, 'traces'));
  app.post('/v1/logs', rawOtlp, (req, res) => handleOtlpIngest(req, res, 'logs'));
  app.post('/v1/metrics', rawOtlp, (req, res) => handleOtlpIngest(req, res, 'metrics'));
  app.post('/otlp/v1/traces', rawOtlp, (req, res) => handleOtlpIngest(req, res, 'traces'));
  app.post('/otlp/v1/logs', rawOtlp, (req, res) => handleOtlpIngest(req, res, 'logs'));
  app.post('/otlp/v1/metrics', rawOtlp, (req, res) => handleOtlpIngest(req, res, 'metrics'));

  // Handle body-parser 413 errors cleanly
  app.use((err, _req, res, next) => {
    if (err && (err.status === 413 || err.type === 'entity.too.large')) {
      return res
        .status(413)
        .json({ error: `Payload exceeds maximum limit of ${maxPayloadBytes} bytes` });
    }
    next(err);
  });

  // ============================================================================
  // Existing Synthetic Check Result Ingest Endpoint
  // ============================================================================
  app.post('/api/v1/ingest/results', express.json({ limit: '1mb' }), async (req, res, next) => {
    try {
      const orgId = req.headers['x-organization-id'];
      if (!orgId) {
        return res.status(400).json({ success: false, error: 'Missing X-Organization-Id header' });
      }

      const body = Array.isArray(req.body) ? req.body : [req.body];
      const parsedResults = body.map((item) => ingestCheckResultSchema.parse(item));

      if (db) {
        await db.checkResult.createMany({
          data: parsedResults.map((r) => ({
            organizationId: orgId,
            monitorId: r.monitorId,
            statusCode: r.statusCode,
            responseTimeMs: r.responseTimeMs,
            isSuccess: r.isSuccess,
            errorMessage: r.errorMessage || null,
            timing: r.timing || null,
            headers: r.headers || null,
            region: r.region,
          })),
        });
      }

      res.status(202).json({
        success: true,
        acceptedCount: parsedResults.length,
      });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ success: false, error: err.errors });
      }
      next(err);
    }
  });

  return app;
}
