import crypto from 'node:crypto';

/**
 * Recursively sorts object keys for deterministic JSON serialization.
 * @param {unknown} value
 * @returns {unknown}
 */
export function canonicalize(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      const val = value[key];
      if (val !== undefined) {
        sorted[key] = canonicalize(val);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Computes a deterministic SHA-256 hash for a synced resource specification.
 * Used for idempotency checks and drift detection.
 *
 * @param {string} resourceType
 * @param {object} spec
 * @returns {string}
 */
export function computeSyncHash(resourceType, spec) {
  const payload = JSON.stringify({
    resourceType,
    spec: canonicalize(spec),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}
