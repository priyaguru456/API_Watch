import { BadRequestError } from '../errors.js';

export const SECRET_REF_REGEX = /\$\{secrets\.([A-Za-z_][A-Za-z0-9_]*)\}/g;

/**
 * Checks whether a value contains at least one `${secrets.NAME}` reference.
 * @param {unknown} value
 * @returns {boolean}
 */
export function hasSecretRef(value) {
  if (typeof value === 'string') {
    SECRET_REF_REGEX.lastIndex = 0;
    return SECRET_REF_REGEX.test(value);
  }
  if (Array.isArray(value)) {
    return value.some(hasSecretRef);
  }
  if (value && typeof value === 'object') {
    return Object.values(value).some(hasSecretRef);
  }
  return false;
}

/**
 * Extracts all unique secret names referenced via `${secrets.NAME}` in an object.
 * @param {unknown} value
 * @returns {string[]}
 */
export function extractSecretRefs(value) {
  const refs = new Set();

  function walk(node) {
    if (typeof node === 'string') {
      SECRET_REF_REGEX.lastIndex = 0;
      let match;
      while ((match = SECRET_REF_REGEX.exec(node)) !== null) {
        refs.add(match[1]);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node && typeof node === 'object') {
      for (const val of Object.values(node)) walk(val);
    }
  }

  walk(value);
  return Array.from(refs).sort();
}

/**
 * Recursively resolves `${secrets.NAME}` placeholders using `secretValues`.
 * Throws if any referenced secret is missing when `strict` is true.
 *
 * @param {unknown} value
 * @param {Record<string, string>} secretValues
 * @param {{ strict?: boolean }} [options]
 * @returns {any}
 */
export function resolveSecretRefs(value, secretValues = {}, options = {}) {
  const { strict = true } = options;
  const missing = new Set();

  function walk(node) {
    if (typeof node === 'string') {
      SECRET_REF_REGEX.lastIndex = 0;
      return node.replace(SECRET_REF_REGEX, (full, name) => {
        if (
          Object.prototype.hasOwnProperty.call(secretValues, name) &&
          secretValues[name] !== undefined
        ) {
          return String(secretValues[name]);
        }
        missing.add(name);
        return full;
      });
    }
    if (Array.isArray(node)) {
      return node.map(walk);
    }
    if (node && typeof node === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(node)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  }

  const resolved = walk(value);
  if (strict && missing.size > 0) {
    const names = Array.from(missing).sort().join(', ');
    throw new BadRequestError(`Missing required secret(s): ${names}`);
  }
  return resolved;
}

/**
 * Defense-in-depth sanitizer that scrubs any known plaintext secret values
 * from an arbitrary object or string before returning plan/export output.
 *
 * @param {unknown} value
 * @param {string[]} secretValues
 * @returns {any}
 */
export function scrubSecretValues(value, secretValues = []) {
  const nonEmpty = secretValues.filter((s) => typeof s === 'string' && s.length >= 4);
  if (nonEmpty.length === 0) return value;

  function walk(node) {
    if (typeof node === 'string') {
      let out = node;
      for (const sec of nonEmpty) {
        if (out.includes(sec)) {
          out = out.split(sec).join('[REDACTED]');
        }
      }
      return out;
    }
    if (Array.isArray(node)) {
      return node.map(walk);
    }
    if (node && typeof node === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(node)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  }

  return walk(value);
}
