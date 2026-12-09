import yaml from 'js-yaml';
import { apiwatchConfigSchema, validateConfigSemantics } from './schema.js';

/**
 * Builds a map from dot/bracket path (e.g. "services[0].url") to 1-based { line, column }
 * by scanning indentation and sequence items in raw YAML text.
 *
 * @param {string} yamlText
 * @returns {Map<string, { line: number, column: number }>}
 */
export function buildYamlLineIndex(yamlText) {
  const index = new Map();
  if (typeof yamlText !== 'string') return index;

  const lines = yamlText.split(/\r?\n/);
  // Stack entries: { indent: number, path: string, isArray?: boolean, arrayIndex?: number }
  const stack = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const lineNum = i + 1;

    // Strip comments (outside quotes, simple heuristic) and skip blank lines
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed === '---' || trimmed === '...') {
      continue;
    }

    const indent = rawLine.search(/\S/);
    const isSeqItem = /^-\s*/.test(trimmed);

    if (isSeqItem) {
      // Pop frames deeper than or equal to current sequence item indent (unless it's the parent key)
      while (stack.length > 0 && stack[stack.length - 1].indent > indent) {
        stack.pop();
      }
      // If top of stack is at same indent and is an array marker, increment it
      const top = stack[stack.length - 1];
      let itemPath;
      if (top && top.isArray && top.indent <= indent) {
        top.arrayIndex += 1;
        itemPath = `${top.path}[${top.arrayIndex}]`;
      } else if (top) {
        // Nested sequence under a key
        const arrKey = top.path;
        const nextIdx = top.childArrayIndex !== undefined ? top.childArrayIndex + 1 : 0;
        top.childArrayIndex = nextIdx;
        itemPath = `${arrKey}[${nextIdx}]`;
      } else {
        itemPath = `[0]`;
      }

      index.set(itemPath, { line: lineNum, column: indent + 1 });

      // Check if `- key: val` is on the same line
      const afterDash = trimmed.slice(1).trim();
      const dashColOffset = rawLine.indexOf('-') + 1;
      const keyMatch = afterDash.match(/^([A-Za-z0-9_.-]+)\s*:(.*)$/);
      if (keyMatch) {
        const key = keyMatch[1];
        const valPart = keyMatch[2].trim();
        const keyPath = `${itemPath}.${key}`;
        const keyCol = rawLine.indexOf(key, dashColOffset) + 1;
        index.set(keyPath, { line: lineNum, column: keyCol > 0 ? keyCol : indent + 3 });

        stack.push({ indent: indent + 1, path: itemPath, isObjectItem: true });
        if (valPart === '' || valPart.startsWith('#')) {
          stack.push({ indent: indent + 2, path: keyPath, isArray: false, childArrayIndex: -1 });
        }
      } else {
        stack.push({ indent: indent + 1, path: itemPath, isObjectItem: true });
      }
      continue;
    }

    // Regular `key: value` line
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }

    const keyMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\s*:(.*)$/);
    if (keyMatch) {
      const key = keyMatch[1];
      const valPart = keyMatch[2].trim();
      const parent = stack[stack.length - 1];
      const fullPath = parent ? `${parent.path}.${key}` : key;
      index.set(fullPath, { line: lineNum, column: indent + 1 });

      if (valPart === '' || valPart.startsWith('#')) {
        stack.push({ indent, path: fullPath, isArray: true, arrayIndex: -1, childArrayIndex: -1 });
      }
    }
  }

  return index;
}

/**
 * Converts a Zod path array like ['services', 0, 'url'] into 'services[0].url'.
 * @param {Array<string | number>} pathArr
 * @returns {string}
 */
export function formatPath(pathArr) {
  let out = '';
  for (const seg of pathArr) {
    if (typeof seg === 'number') {
      out += `[${seg}]`;
    } else {
      out += out ? `.${seg}` : String(seg);
    }
  }
  return out;
}

/**
 * Looks up the closest line/column in the line index for a Zod path.
 * @param {Map<string, { line: number, column: number }>} lineIndex
 * @param {Array<string | number>} pathArr
 * @returns {{ line: number, column: number }}
 */
function resolveLineForPath(lineIndex, pathArr) {
  for (let len = pathArr.length; len >= 1; len--) {
    const key = formatPath(pathArr.slice(0, len));
    if (lineIndex.has(key)) {
      return lineIndex.get(key);
    }
  }
  return { line: 1, column: 1 };
}

/**
 * Parses and validates an `apiwatch.yml` string.
 * Returns precise 1-based line and column numbers for both YAML syntax errors
 * and schema/semantic validation errors.
 *
 * @param {string} yamlText
 * @returns {{
 *   valid: boolean,
 *   config: object | null,
 *   errors: Array<{ line: number, column: number, path: string, message: string }>
 * }}
 */
export function parseApiwatchYaml(yamlText) {
  if (typeof yamlText !== 'string' || !yamlText.trim()) {
    return {
      valid: false,
      config: null,
      errors: [{ line: 1, column: 1, path: '', message: 'YAML content is empty' }],
    };
  }

  let parsed;
  try {
    parsed = yaml.load(yamlText, { schema: yaml.JSON_SCHEMA });
  } catch (err) {
    const line = typeof err?.mark?.line === 'number' ? err.mark.line + 1 : 1;
    const column = typeof err?.mark?.column === 'number' ? err.mark.column + 1 : 1;
    return {
      valid: false,
      config: null,
      errors: [
        {
          line,
          column,
          path: '',
          message: err?.reason || err?.message || 'Invalid YAML syntax',
        },
      ],
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      config: null,
      errors: [
        {
          line: 1,
          column: 1,
          path: '',
          message: 'Root of apiwatch.yml must be a YAML mapping/object',
        },
      ],
    };
  }

  const lineIndex = buildYamlLineIndex(yamlText);
  const schemaResult = apiwatchConfigSchema.safeParse(parsed);

  if (!schemaResult.success) {
    const errors = schemaResult.error.issues.map((issue) => {
      const pos = resolveLineForPath(lineIndex, issue.path);
      return {
        line: pos.line,
        column: pos.column,
        path: formatPath(issue.path),
        message: issue.message,
      };
    });
    return { valid: false, config: null, errors };
  }

  const semanticIssues = validateConfigSemantics(schemaResult.data);
  if (semanticIssues.length > 0) {
    const errors = semanticIssues.map((issue) => {
      const pos = resolveLineForPath(lineIndex, issue.path);
      return {
        line: pos.line,
        column: pos.column,
        path: formatPath(issue.path),
        message: issue.message,
      };
    });
    return { valid: false, config: null, errors };
  }

  return {
    valid: true,
    config: schemaResult.data,
    errors: [],
  };
}

/**
 * Merges top-level `assertions` into their referenced service's `assertions` array.
 * @param {object} config
 * @returns {object}
 */
export function normalizeConfig(config) {
  const services = (config.services || []).map((svc) => ({
    ...svc,
    assertions: [...(svc.assertions || [])],
  }));

  const byKey = new Map(services.map((s) => [s.key, s]));
  for (const a of config.assertions || []) {
    const svc = byKey.get(a.serviceKey);
    if (svc) {
      const { key: _k, serviceKey: _sk, ...assertionBody } = a;
      svc.assertions.push(assertionBody);
    }
  }

  return {
    ...config,
    services,
    assertions: [],
  };
}

/**
 * Serializes a config object to formatted `apiwatch.yml` with schema header.
 * @param {object} config
 * @param {{ schemaUrl?: string }} [options]
 * @returns {string}
 */
export function dumpApiwatchYaml(config, options = {}) {
  const schemaUrl = options.schemaUrl || 'https://apiwatch.dev/schemas/apiwatch.schema.json';
  const header = `# yaml-language-server: $schema=${schemaUrl}\n`;
  const clean = {};
  clean.version = config.version ?? 1;
  if (config.sourceRepo) clean.sourceRepo = config.sourceRepo;
  if (config.groups?.length) clean.groups = config.groups;
  if (config.services?.length) clean.services = config.services;
  if (config.assertions?.length) clean.assertions = config.assertions;
  if (config.workflows?.length) clean.workflows = config.workflows;
  if (config.escalationPolicies?.length) clean.escalationPolicies = config.escalationPolicies;
  if (config.alertRules?.length) clean.alertRules = config.alertRules;
  if (config.slos?.length) clean.slos = config.slos;
  if (config.statusPageComponents?.length) {
    clean.statusPageComponents = config.statusPageComponents;
  }

  const body = yaml.dump(clean, {
    noRefs: true,
    sortKeys: false,
    lineWidth: 120,
    quotingType: '"',
  });
  return `${header}${body}`;
}
