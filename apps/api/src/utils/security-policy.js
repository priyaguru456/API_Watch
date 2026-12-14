import { parseIpv4Octets } from '@apiwatch/ssrf-guard';
import { BadRequestError } from '@apiwatch/shared';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Extracts and normalizes the client IP address from an Express request.
 * Strips IPv4-mapped IPv6 prefix (::ffff:).
 * @param {import('express').Request} req
 * @returns {string}
 */
export function normalizeClientIp(req) {
  const xff = req?.headers?.['x-forwarded-for'];
  let raw =
    (typeof xff === 'string' && xff.split(',')[0].trim()) ||
    req?.ip ||
    req?.socket?.remoteAddress ||
    '';
  if (raw.startsWith('::ffff:')) {
    raw = raw.slice(7);
  }
  return raw;
}

function ipv4ToInt(ip) {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

/**
 * Checks if a client IP matches any entry in an IP allowlist (exact IP or IPv4 CIDR).
 * @param {string} clientIp
 * @param {string[]} allowlist
 * @returns {boolean}
 */
export function isIpInAllowlist(clientIp, allowlist) {
  if (!Array.isArray(allowlist) || allowlist.length === 0) return true;
  if (!clientIp) return false;

  const normalizedIp = clientIp.startsWith('::ffff:') ? clientIp.slice(7) : clientIp;

  for (const entry of allowlist) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;

    if (trimmed.includes('/')) {
      const [baseIp, prefixStr] = trimmed.split('/');
      const prefix = Number(prefixStr);
      if (
        parseIpv4Octets(baseIp) &&
        parseIpv4Octets(normalizedIp) &&
        Number.isInteger(prefix) &&
        prefix >= 0 &&
        prefix <= 32
      ) {
        const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
        const baseInt = ipv4ToInt(baseIp);
        const ipInt = ipv4ToInt(normalizedIp);
        if (baseInt !== null && ipInt !== null && (baseInt & mask) === (ipInt & mask)) {
          return true;
        }
      }
    } else {
      const normalizedEntry = trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
      if (normalizedIp === normalizedEntry) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Validates a password against the organization or platform password policy.
 * @param {string} password
 * @param {object} [policy]
 * @param {number} [policy.minLength=12]
 */
export function validatePasswordPolicy(password, { minLength = 12 } = {}) {
  if (typeof password !== 'string' || password.length < minLength) {
    throw new BadRequestError(`Password must be at least ${minLength} characters long`);
  }
  if (!/[A-Z]/.test(password)) {
    throw new BadRequestError('Password must contain at least one uppercase letter');
  }
  if (!/[a-z]/.test(password)) {
    throw new BadRequestError('Password must contain at least one lowercase letter');
  }
  if (!/[0-9]/.test(password)) {
    throw new BadRequestError('Password must contain at least one number');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    throw new BadRequestError('Password must contain at least one special character');
  }
}

/**
 * Computes API key expiry and rotation reminders.
 * @param {object[]} keys
 * @param {object} [options]
 */
export function getApiKeyRotationReminders(
  keys,
  { reminderDays = 14, maxAgeDays = null, now = new Date() } = {}
) {
  const reminders = [];
  for (const k of keys) {
    if (k.isRevoked) continue;
    const ageDays = Math.max(
      0,
      Math.floor((now.getTime() - new Date(k.createdAt).getTime()) / MS_PER_DAY)
    );
    const expiresAt = k.expiresAt ? new Date(k.expiresAt) : null;
    const daysUntilExpiry = expiresAt
      ? Math.ceil((expiresAt.getTime() - now.getTime()) / MS_PER_DAY)
      : null;

    const isExpired = daysUntilExpiry !== null && daysUntilExpiry <= 0;
    const isExpiringSoon =
      daysUntilExpiry !== null && daysUntilExpiry > 0 && daysUntilExpiry <= reminderDays;
    const exceedsMaxAge = maxAgeDays !== null && ageDays >= maxAgeDays;

    if (isExpired || isExpiringSoon || exceedsMaxAge) {
      reminders.push({
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        ageDays,
        expiresAt: k.expiresAt,
        daysUntilExpiry,
        reason: isExpired ? 'EXPIRED' : isExpiringSoon ? 'EXPIRING_SOON' : 'MAX_AGE_EXCEEDED',
      });
    }
  }
  return reminders;
}
