import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import { buildProblemDetails } from './problem-details.js';

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Computes a deterministic SHA-256 hash of the request method, path, and body.
 */
function hashRequest(req) {
  const payload = JSON.stringify({
    method: req.method,
    path: req.baseUrl + req.path,
    body: req.body ?? null,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Middleware implementing Idempotency-Key support for mutating /v1 endpoints.
 * Repeats with the same key & payload return the original status & body with
 * `Idempotent-Replayed: true`. Reusing a key with a different payload returns 422.
 *
 * @param {object} [options]
 * @param {import('@prisma/client').PrismaClient} [options.db]
 */
export function createIdempotencyMiddleware(options = {}) {
  const db = options.db || prisma;

  return async (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH'].includes(req.method)) {
      return next();
    }

    const rawKey = req.headers['idempotency-key'];
    if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
      return next();
    }

    const idempotencyKey = rawKey.trim();
    const organizationId = req.organizationId;
    if (!organizationId) {
      return next();
    }

    const requestHash = hashRequest(req);

    try {
      const existing = await db.idempotencyRecord.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey,
          },
        },
      });

      if (existing && new Date(existing.expiresAt) > new Date()) {
        if (existing.requestHash !== requestHash) {
          const problem = buildProblemDetails({
            status: 422,
            title: 'Idempotency Key Mismatch',
            detail:
              'The Idempotency-Key was already used with a different request method, path, or payload.',
            type: 'https://apiwatch.dev/errors/idempotency-mismatch',
            instance: req.originalUrl,
            requestId: req.id,
          });
          return res.status(422).type('application/problem+json').json(problem);
        }

        res.setHeader('Idempotent-Replayed', 'true');
        if (existing.responseHeaders && typeof existing.responseHeaders === 'object') {
          for (const [k, v] of Object.entries(existing.responseHeaders)) {
            if (v !== undefined && v !== null) {
              res.setHeader(k, String(v));
            }
          }
        }
        return res.status(existing.statusCode).json(existing.responseBody);
      }

      // Intercept res.json to capture and persist the response
      const originalJson = res.json.bind(res);
      res.json = (body) => {
        const statusCode = res.statusCode || 200;
        // Persist successful and client-deterministic responses (2xx / 4xx except 429/5xx)
        if (statusCode < 500 && statusCode !== 429) {
          const headersToSave = {};
          const etag = res.getHeader('ETag');
          if (etag) headersToSave.ETag = String(etag);
          const location = res.getHeader('Location');
          if (location) headersToSave.Location = String(location);

          db.idempotencyRecord
            .create({
              data: {
                organizationId,
                idempotencyKey,
                method: req.method,
                path: req.baseUrl + req.path,
                requestHash,
                statusCode,
                responseHeaders: headersToSave,
                responseBody: body,
                expiresAt: new Date(Date.now() + DEFAULT_TTL_MS),
              },
            })
            .catch(() => {});
        }
        return originalJson(body);
      };

      return next();
    } catch (err) {
      return next(err);
    }
  };
}
