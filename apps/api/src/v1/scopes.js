import { ForbiddenError } from '@apiwatch/shared';
import { matchesPermission } from '../middleware/auth.js';

/**
 * Canonical Public API v1 Scopes.
 */
export const V1_SCOPES = [
  'services:read',
  'services:write',
  'incidents:read',
  'incidents:write',
  'deployments:read',
  'deployments:write',
  'slos:read',
  'slos:write',
  'analytics:read',
  'webhooks:read',
  'webhooks:write',
  'integrations:read',
  'integrations:write',
  'reports:read',
  'reports:write',
  'sync:read',
  'sync:write',
  'secrets:read',
  'secrets:write',
  'gate:read',
  'gate:write',
];

/**
 * Enforces an API-key / RBAC scope on a /v1 endpoint.
 * Note: For API keys, `services:write` does NOT imply `services:read` unless both are granted
 * (or `services:*` / `*` is granted), ensuring strict least-privilege enforcement.
 *
 * @param {string} requiredScope
 */
export function requireScope(requiredScope) {
  return (req, _res, next) => {
    const permissions = Array.isArray(req.permissions) ? req.permissions : [];
    const granted = permissions.some((p) => matchesPermission(p, requiredScope));

    if (!granted) {
      return next(
        new ForbiddenError(`Insufficient scope: '${requiredScope}' is required for this endpoint.`)
      );
    }

    return next();
  };
}
