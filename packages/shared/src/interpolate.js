import { resolveJsonPath } from './assertions.js';

/**
 * Interpolates {{variable}} expressions within strings, arrays, or objects
 * using the provided variables dictionary.
 *
 * @param {any} target - String, Array, or Object to interpolate
 * @param {Record<string, any>} [variables={}] - Variable context
 * @returns {any} Interpolated copy of target
 */
export function interpolateVariables(target, variables = {}) {
  if (target === null || target === undefined) return target;

  if (typeof target === 'string') {
    // If the entire string is exactly '{{varName}}', return the raw typed value (e.g. number or object)
    const singleMatch = target.match(/^\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}$/);
    if (singleMatch) {
      const key = singleMatch[1];
      const val = resolveJsonPath(variables, key) ?? variables[key];
      if (val !== undefined && val !== null) return val;
    }

    // Otherwise replace all {{varName}} occurrences with stringified values
    return target.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key) => {
      const val = resolveJsonPath(variables, key) ?? variables[key];
      return val !== undefined && val !== null ? String(val) : match;
    });
  }

  if (Array.isArray(target)) {
    return target.map((item) => interpolateVariables(item, variables));
  }

  if (typeof target === 'object') {
    const result = {};
    for (const [key, value] of Object.entries(target)) {
      const interpolatedKey = interpolateVariables(key, variables);
      result[interpolatedKey] = interpolateVariables(value, variables);
    }
    return result;
  }

  return target;
}
