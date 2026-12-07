import { redactSensitiveData, sanitizeString, isSensitiveKey } from '@apiwatch/shared';

export const DATA_USE_NOTICE =
  'AI Investigation Copilot sends redacted, allowlisted incident metadata (excluding secrets, auth headers, and raw request bodies) to the configured Anthropic Claude model only when enabled for your organization. Outputs are AI-generated suggestions and never confirmed root causes.';

const EXTRA_SECRET_PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]{10,}/g,
  /sk_(?:live|test)_[A-Za-z0-9]{10,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /gh[pousr]_[A-Za-z0-9_]{16,}/g,
  /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----[\s\S]*?-----END\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/g,
  /(?:x-api-key|set-cookie|cookie|authorization|anthropic-api-key)\s*[:=]\s*[^\s,;]+/gi,
];

const FORBIDDEN_RAW_KEYS = new Set([
  'requestbody',
  'rawrequestbody',
  'rawbody',
  'responsebody',
  'rawresponsebody',
  'headers',
  'requestheaders',
  'responseheaders',
  'encryptedauth',
  'authtoken',
  'authheader',
  'authorization',
  'cookie',
  'cookies',
  'setcookie',
  'secret',
  'secrets',
  'apikey',
  'api_key',
  'password',
  'privatekey',
  'private_key',
  'credentials',
]);

/**
 * Sanitizes a string using shared redaction plus AI-specific secret patterns.
 * @param {string} str
 * @returns {string}
 */
export function sanitizeEvidenceString(str) {
  if (typeof str !== 'string') return str;
  let out = sanitizeString(str);
  for (const pattern of EXTRA_SECRET_PATTERNS) {
    out = out.replace(pattern, '[REDACTED]');
  }
  return out;
}

/**
 * Recursively redacts secrets, auth headers, and raw request/response bodies.
 * @param {any} value
 * @returns {any}
 */
export function sanitizeAndRedact(value) {
  const baseRedacted = redactSensitiveData(value);
  return deepSanitize(baseRedacted);
}

function deepSanitize(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeEvidenceString(value);
  if (typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => deepSanitize(item, seen));
  }

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (FORBIDDEN_RAW_KEYS.has(normalizedKey) || isSensitiveKey(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = deepSanitize(val, seen);
    }
  }
  return out;
}

/**
 * Picks only explicitly allowlisted keys from an object, then redacts values.
 * @param {Record<string, any>} obj
 * @param {string[]} allowedKeys
 * @returns {Record<string, any>}
 */
export function allowlistFields(obj, allowedKeys) {
  if (!obj || typeof obj !== 'object') return {};
  const picked = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined) {
      picked[key] = obj[key];
    }
  }
  return sanitizeAndRedact(picked);
}

/**
 * Escapes closing untrusted_data tags to prevent delimiter breakout prompt injection.
 * @param {string} text
 * @returns {string}
 */
export function escapeUntrustedText(text) {
  const str = typeof text === 'string' ? text : JSON.stringify(text ?? '');
  return sanitizeEvidenceString(str)
    .replace(/<\/?untrusted_data\b[^>]*>/gi, '[ESCAPED_TAG]')
    .replace(/<\/?system\b[^>]*>/gi, '[ESCAPED_TAG]');
}

/**
 * Wraps untrusted content (logs, comments, response snippets) in a delimited data block.
 * @param {string} id
 * @param {string} type
 * @param {any} content
 * @returns {string}
 */
export function wrapUntrustedDataBlock(id, type, content) {
  const escaped = escapeUntrustedText(content);
  return `<untrusted_data id="${String(id).replace(/"/g, '')}" type="${String(type).replace(/"/g, '')}">\n${escaped}\n</untrusted_data>`;
}

/**
 * Escapes HTML special characters so model output is never rendered as raw HTML.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
