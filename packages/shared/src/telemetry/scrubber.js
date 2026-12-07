import { isSensitiveKey, sanitizeString } from '../redact.js';

/**
 * Sensitive Data Scrubber for OpenTelemetry Logs and Spans
 * Configurable rules for:
 *   - Sensitive headers (Authorization, Cookie, Set-Cookie, X-Api-Key, etc.)
 *   - Emails
 *   - Tokens (Bearer, JWT, API keys, hex keys)
 *   - Card-like numbers (13-19 digits, Luhn-validated)
 *   - Custom organization ScrubbingRule regex patterns
 */

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const CARD_CANDIDATE_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;
const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-csrf-token',
  'x-amz-security-token',
  'http.request.header.authorization',
  'http.request.header.cookie',
  'http.request.header.x-api-key',
  'http.response.header.set-cookie',
]);

function passesLuhn(digits) {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i], 10);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function scrubCardNumbers(str) {
  if (typeof str !== 'string') return str;
  return str.replace(CARD_CANDIDATE_REGEX, (match) => {
    const digits = match.replace(/[^0-9]/g, '');
    if (digits.length >= 13 && digits.length <= 19 && passesLuhn(digits)) {
      return '[REDACTED_CARD]';
    }
    return match;
  });
}

export function scrubEmails(str) {
  if (typeof str !== 'string') return str;
  return str.replace(EMAIL_REGEX, '[REDACTED_EMAIL]');
}

/**
 * Scrubs a string using built-in rules + custom organization regex rules.
 */
export function scrubTelemetryString(str, { customRules = [], target = 'all' } = {}) {
  if (typeof str !== 'string' || str.length === 0) return str;
  let out = sanitizeString(str);
  out = scrubEmails(out);
  out = scrubCardNumbers(out);

  for (const rule of customRules) {
    if (!rule || rule.enabled === false) continue;
    if (rule.target && rule.target !== 'all' && rule.target !== target) continue;
    try {
      const re = new RegExp(rule.pattern, 'gi');
      out = out.replace(re, rule.replacement || '[REDACTED]');
    } catch {
      // Ignore malformed custom regex
    }
  }
  return out;
}

function isSensitiveHeaderOrKey(key) {
  if (typeof key !== 'string') return false;
  const lower = key.toLowerCase();
  if (SENSITIVE_HEADER_KEYS.has(lower)) return true;
  if (lower.startsWith('http.request.header.') || lower.startsWith('http.response.header.')) {
    const headerName = lower.split('.').pop();
    if (SENSITIVE_HEADER_KEYS.has(headerName) || isSensitiveKey(headerName)) return true;
  }
  return isSensitiveKey(key);
}

/**
 * Recursively scrubs an attributes/headers object.
 */
export function scrubAttributes(attrs, options = {}, seen = new WeakSet()) {
  if (attrs === null || attrs === undefined) return attrs;
  if (typeof attrs === 'string') {
    return scrubTelemetryString(attrs, { ...options, target: 'attributes' });
  }
  if (typeof attrs !== 'object') return attrs;
  if (seen.has(attrs)) return '[CIRCULAR]';
  seen.add(attrs);

  if (Array.isArray(attrs)) {
    return attrs.map((item) => scrubAttributes(item, options, seen));
  }

  const out = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (isSensitiveHeaderOrKey(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      out[k] = scrubTelemetryString(v, { ...options, target: 'attributes' });
    } else if (v && typeof v === 'object') {
      out[k] = scrubAttributes(v, options, seen);
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Scrubs a normalized log record.
 */
export function scrubLogRecord(log, options = {}) {
  return {
    ...log,
    message: scrubTelemetryString(log.message || '', { ...options, target: 'message' }),
    attributes: scrubAttributes(log.attributes || {}, options),
  };
}

/**
 * Scrubs a normalized span record.
 */
export function scrubSpanRecord(span, options = {}) {
  return {
    ...span,
    statusMessage: span.statusMessage
      ? scrubTelemetryString(span.statusMessage, { ...options, target: 'message' })
      : null,
    attributes: scrubAttributes(span.attributes || {}, options),
    events: Array.isArray(span.events)
      ? span.events.map((ev) => ({
          ...ev,
          attributes: scrubAttributes(ev.attributes || {}, options),
        }))
      : [],
  };
}
