import { buildProblemDetails } from './problem-details.js';

/**
 * Rate-limit middleware for /v1 Public REST API.
 * Emits standard rate-limit headers on every response:
 *   X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset
 *   RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset
 *
 * @param {object} [options]
 * @param {number} [options.limit=120]
 * @param {number} [options.windowMs=60000]
 */
export function createV1RateLimitMiddleware(options = {}) {
  const limit = options.limit ?? 120;
  const windowMs = options.windowMs ?? 60_000;
  const buckets = new Map();

  return (req, res, next) => {
    const key =
      req.apiKey?.id ||
      req.organizationId ||
      req.user?.id ||
      req.ip ||
      'anonymous';

    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, limit - bucket.count);
    const resetEpoch = Math.ceil(bucket.resetAt / 1000);

    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetEpoch));
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.max(0, Math.ceil((bucket.resetAt - now) / 1000))));

    if (bucket.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      const problem = buildProblemDetails({
        status: 429,
        title: 'Too Many Requests',
        detail: `API rate limit of ${limit} requests per ${Math.round(windowMs / 1000)}s exceeded.`,
        instance: req.originalUrl,
        requestId: req.id,
      });
      return res.status(429).type('application/problem+json').json(problem);
    }

    return next();
  };
}
