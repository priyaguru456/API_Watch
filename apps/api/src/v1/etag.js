import crypto from 'node:crypto';
import { buildProblemDetails } from './problem-details.js';

/**
 * Computes a strong ETag for a JSON-serializable payload.
 * @param {any} payload
 * @returns {string}
 */
export function computeEtag(payload) {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const hash = crypto.createHash('sha256').update(serialized).digest('hex').slice(0, 24);
  return `"${hash}"`;
}

/**
 * Checks whether an If-None-Match header matches the current ETag.
 * @param {string|undefined} header
 * @param {string} etag
 * @returns {boolean}
 */
export function matchesIfNoneMatch(header, etag) {
  if (!header || typeof header !== 'string') return false;
  if (header.trim() === '*') return true;
  const normalizedTarget = etag.replace(/^W\//, '').trim();
  const candidates = header.split(',').map((s) => s.replace(/^W\//, '').trim());
  return candidates.includes(normalizedTarget);
}

/**
 * Express middleware that attaches ETag headers to GET/HEAD JSON responses
 * and returns 304 Not Modified when If-None-Match matches.
 */
export function etagMiddleware(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 200 && res.statusCode < 300 && body !== undefined) {
      const etag = computeEtag(body);
      res.setHeader('ETag', etag);

      const ifNoneMatch = req.headers['if-none-match'];
      if (matchesIfNoneMatch(ifNoneMatch, etag)) {
        res.status(304);
        return res.end();
      }
    }
    return originalJson(body);
  };

  return next();
}

/**
 * Validates If-Match precondition on write operations if the header is supplied.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {any} currentResource
 * @returns {boolean} true if precondition passed (or header absent), false if 412 was sent
 */
export function enforceIfMatch(req, res, currentResource) {
  const ifMatch = req.headers['if-match'];
  if (!ifMatch) return true;

  const currentEtag = computeEtag(currentResource);
  if (!matchesIfNoneMatch(ifMatch, currentEtag)) {
    const problem = buildProblemDetails({
      status: 412,
      title: 'Precondition Failed',
      detail: 'The resource has been modified since your last read (If-Match ETag mismatch).',
      instance: req.originalUrl,
      requestId: req.id,
    });
    res.status(412).type('application/problem+json').json(problem);
    return false;
  }
  return true;
}
