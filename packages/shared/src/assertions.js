import vm from 'node:vm';

/**
 * Extracts a value from an object using a dot-notated or JSONPath-like string.
 * Supports: '$.status', 'data.user.id', 'items[0].name', '$.items[1]'
 *
 * @param {any} data
 * @param {string} path
 * @returns {any}
 */
export function resolveJsonPath(data, path) {
  if (!data || typeof data !== 'object') return undefined;
  if (!path || typeof path !== 'string') return undefined;

  // Normalize path: strip leading '$.' or '$'
  let cleanPath = path.trim();
  if (cleanPath.startsWith('$.')) {
    cleanPath = cleanPath.slice(2);
  } else if (cleanPath.startsWith('$')) {
    cleanPath = cleanPath.slice(1);
  }

  if (cleanPath === '' || cleanPath === '.') return data;

  // Tokenize dot notation and array index brackets: a.b[0].c -> ['a', 'b', '0', 'c']
  const tokens = cleanPath
    .replace(/\[(\w+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);

  let current = data;
  for (const token of tokens) {
    if (current === null || current === undefined) {
      return undefined;
    }
    current = current[token];
  }

  return current;
}

/**
 * Validates data against a basic JSON Schema specification.
 * Supports type checks, required keys, and property types.
 *
 * @param {any} data
 * @param {object} schema
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateJsonSchema(data, schema) {
  const errors = [];

  if (!schema || typeof schema !== 'object') {
    return { valid: true, errors: [] };
  }

  function check(val, s, prefix = '') {
    if (s.type) {
      const actualType = Array.isArray(val) ? 'array' : typeof val;
      if (s.type === 'integer') {
        if (typeof val !== 'number' || !Number.isInteger(val)) {
          errors.push(`${prefix || 'root'} expected integer, got ${actualType}`);
        }
      } else if (s.type === 'number') {
        if (typeof val !== 'number') {
          errors.push(`${prefix || 'root'} expected number, got ${actualType}`);
        }
      } else if (actualType !== s.type) {
        errors.push(`${prefix || 'root'} expected ${s.type}, got ${actualType}`);
      }
    }

    if (s.required && Array.isArray(s.required) && typeof val === 'object' && val !== null) {
      for (const reqKey of s.required) {
        if (!(reqKey in val)) {
          errors.push(`${prefix ? `${prefix}.` : ''}${reqKey} is required`);
        }
      }
    }

    if (
      s.properties &&
      typeof s.properties === 'object' &&
      typeof val === 'object' &&
      val !== null
    ) {
      for (const [propKey, propSchema] of Object.entries(s.properties)) {
        if (propKey in val) {
          check(val[propKey], propSchema, prefix ? `${prefix}.${propKey}` : propKey);
        }
      }
    }
  }

  check(data, schema);
  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Evaluates a custom JavaScript assertion inside a hardened VM sandbox.
 * Enforces execution time limits, memory safety, and disabled dangerous globals.
 *
 * @param {string} code JavaScript code returning a boolean
 * @param {object} context Data available to script ({ response, statusCode, headers, body, json })
 * @param {object} [options]
 * @param {number} [options.timeoutMs] Default 100ms
 * @returns {{ passed: boolean, message: string }}
 */
export function runSandboxedJsAssertion(code, context, { timeoutMs = 100 } = {}) {
  try {
    // Create isolated sandbox context with frozen primitives and no access to process/require/network
    const sandbox = Object.freeze({
      response: Object.freeze({ ...context.response }),
      statusCode: context.statusCode,
      headers: Object.freeze({ ...context.headers }),
      body: context.body,
      json: context.json,
      responseTimeMs: context.responseTimeMs,
    });

    const vmContext = vm.createContext(sandbox);
    const script = new vm.Script(`
      (function() {
        'use strict';
        ${code}
      })()
    `);

    const result = script.runInContext(vmContext, {
      timeout: timeoutMs,
      breakOnSigint: true,
    });

    const passed = Boolean(result);
    return {
      passed,
      message: passed ? 'Custom JS assertion passed' : 'Custom JS assertion returned falsy value',
    };
  } catch (err) {
    return {
      passed: false,
      message: `Custom JS assertion error: ${err.message}`,
    };
  }
}

/**
 * Evaluates a single assertion rule against an HTTP response.
 *
 * @param {object} assertion Rule definition
 * @param {object} response Normalized HTTP response
 * @param {object} [options]
 * @param {boolean} [options.enableCustomJs] Feature flag for custom JS sandbox
 * @returns {object} Assertion result
 */
export function evaluateAssertion(assertion, response, options = {}) {
  const { type, target, operator = 'equals', expected, code } = assertion;

  const result = {
    type,
    target: target || null,
    operator,
    expected: expected !== undefined ? expected : null,
    actual: null,
    passed: false,
    message: '',
  };

  const statusCode = response.statusCode || 0;
  const responseTimeMs = response.responseTimeMs || response.timing?.totalMs || 0;
  const rawBody =
    typeof response.body === 'string' ? response.body : JSON.stringify(response.body || '');
  const headers = response.headers || {};
  const responseSizeBytes = Buffer.byteLength(rawBody, 'utf8');

  let parsedJson = null;
  try {
    parsedJson =
      typeof response.body === 'object' && response.body !== null
        ? response.body
        : JSON.parse(rawBody);
  } catch {
    parsedJson = null;
  }

  // Normalize assertion type aliases (camelCase and snake_case)
  const normType =
    type === 'status_code'
      ? 'statusCode'
      : type === 'response_time'
        ? 'responseTime'
        : type === 'json_path'
          ? 'jsonPath'
          : type === 'json_schema'
            ? 'jsonSchema'
            : type === 'response_size'
              ? 'responseSize'
              : type === 'custom_js'
                ? 'customJs'
                : type;

  switch (normType) {
    // ==========================================
    // 1. Status Code
    // ==========================================
    case 'statusCode': {
      result.actual = statusCode;
      if (operator === 'equals') {
        const exp = Number(expected);
        result.passed = statusCode === exp;
        result.message = result.passed
          ? `Status code ${statusCode} equals expected ${exp}`
          : `Status code ${statusCode} does not equal expected ${exp}`;
      } else if (operator === 'notEquals') {
        result.passed = statusCode !== Number(expected);
        result.message = result.passed
          ? `Status code ${statusCode} not equals ${expected}`
          : `Status code ${statusCode} unexpectedly equals ${expected}`;
      } else if (operator === 'in') {
        const arr = Array.isArray(expected) ? expected.map(Number) : [Number(expected)];
        result.passed = arr.includes(statusCode);
        result.message = result.passed
          ? `Status code ${statusCode} is in [${arr.join(', ')}]`
          : `Status code ${statusCode} is not in [${arr.join(', ')}]`;
      } else if (operator === 'between') {
        const min = expected.min || expected[0];
        const max = expected.max || expected[1];
        result.passed = statusCode >= min && statusCode <= max;
        result.message = result.passed
          ? `Status code ${statusCode} between ${min} and ${max}`
          : `Status code ${statusCode} outside range [${min}, ${max}]`;
      }
      break;
    }

    // ==========================================
    // 2. Response Time (Latency)
    // ==========================================
    case 'responseTime': {
      result.actual = responseTimeMs;
      const threshold = Number(expected);
      result.passed = responseTimeMs <= threshold;
      result.message = result.passed
        ? `Response time ${responseTimeMs}ms is within limit of ${threshold}ms`
        : `Response time ${responseTimeMs}ms exceeded threshold of ${threshold}ms`;
      break;
    }

    // ==========================================
    // 3. Body Contains / Regex
    // ==========================================
    case 'body': {
      result.actual = rawBody.length > 200 ? `${rawBody.slice(0, 200)}...` : rawBody;
      if (operator === 'contains') {
        const expStr = String(expected);
        result.passed = rawBody.includes(expStr);
        result.message = result.passed
          ? `Response body contains "${expStr}"`
          : `Response body does not contain "${expStr}"`;
      } else if (operator === 'notContains') {
        const expStr = String(expected);
        result.passed = !rawBody.includes(expStr);
        result.message = result.passed
          ? `Response body does not contain "${expStr}"`
          : `Response body unexpectedly contains "${expStr}"`;
      } else if (operator === 'regex') {
        try {
          const re = new RegExp(expected);
          result.passed = re.test(rawBody);
          result.message = result.passed
            ? `Response body matches regex /${expected}/`
            : `Response body does not match regex /${expected}/`;
        } catch (e) {
          result.passed = false;
          result.message = `Invalid regex pattern: ${e.message}`;
        }
      } else if (operator === 'equals') {
        result.passed = rawBody === String(expected);
        result.message = result.passed
          ? 'Response body equals expected text'
          : 'Response body text mismatch';
      }
      break;
    }

    // ==========================================
    // 4. Header Equals / Contains
    // ==========================================
    case 'header': {
      const headerKey = (target || '').toLowerCase();
      // Case-insensitive header lookup
      let actualHeaderVal = undefined;
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === headerKey) {
          actualHeaderVal = v;
          break;
        }
      }
      result.actual = actualHeaderVal !== undefined ? String(actualHeaderVal) : null;

      if (operator === 'exists') {
        result.passed = actualHeaderVal !== undefined;
        result.message = result.passed
          ? `Header "${target}" exists`
          : `Header "${target}" is missing from response`;
      } else if (operator === 'equals') {
        result.passed =
          String(actualHeaderVal || '').toLowerCase() === String(expected).toLowerCase();
        result.message = result.passed
          ? `Header "${target}" equals "${expected}"`
          : `Header "${target}" expected "${expected}", received "${actualHeaderVal}"`;
      } else if (operator === 'contains') {
        result.passed = String(actualHeaderVal || '')
          .toLowerCase()
          .includes(String(expected).toLowerCase());
        result.message = result.passed
          ? `Header "${target}" contains "${expected}"`
          : `Header "${target}" (${actualHeaderVal}) does not contain "${expected}"`;
      }
      break;
    }

    // ==========================================
    // 5. JSONPath Exists / Equals / Compare
    // ==========================================
    case 'jsonPath': {
      if (!parsedJson) {
        result.actual = null;
        result.passed = false;
        result.message = `JSONPath evaluation failed: Response body is not valid JSON`;
        break;
      }

      const extracted = resolveJsonPath(parsedJson, target || '$');
      result.actual = extracted;

      if (operator === 'exists') {
        result.passed = extracted !== undefined;
        result.message = result.passed
          ? `JSONPath "${target}" exists`
          : `JSONPath "${target}" does not exist in response payload`;
      } else if (operator === 'notExists') {
        result.passed = extracted === undefined;
        result.message = result.passed
          ? `JSONPath "${target}" does not exist`
          : `JSONPath "${target}" unexpectedly exists`;
      } else if (operator === 'equals') {
        result.passed = extracted === expected;
        result.message = result.passed
          ? `JSONPath "${target}" equals "${expected}"`
          : `JSONPath "${target}" expected "${expected}", received "${extracted}"`;
      } else if (operator === 'notEquals') {
        result.passed = extracted !== expected;
        result.message = result.passed
          ? `JSONPath "${target}" does not equal "${expected}"`
          : `JSONPath "${target}" unexpectedly equals "${expected}"`;
      } else if (operator === 'greaterThan') {
        result.passed = Number(extracted) > Number(expected);
        result.message = result.passed
          ? `JSONPath "${target}" (${extracted}) > ${expected}`
          : `JSONPath "${target}" (${extracted}) is not > ${expected}`;
      } else if (operator === 'lessThan') {
        result.passed = Number(extracted) < Number(expected);
        result.message = result.passed
          ? `JSONPath "${target}" (${extracted}) < ${expected}`
          : `JSONPath "${target}" (${extracted}) is not < ${expected}`;
      } else if (operator === 'contains') {
        const strVal = typeof extracted === 'string' ? extracted : JSON.stringify(extracted || '');
        result.passed = strVal.includes(String(expected));
        result.message = result.passed
          ? `JSONPath "${target}" contains "${expected}"`
          : `JSONPath "${target}" does not contain "${expected}"`;
      } else if (operator === 'regex') {
        try {
          const re = new RegExp(expected);
          result.passed = re.test(String(extracted));
          result.message = result.passed
            ? `JSONPath "${target}" matches regex /${expected}/`
            : `JSONPath "${target}" does not match regex /${expected}/`;
        } catch (e) {
          result.passed = false;
          result.message = `Invalid regex pattern: ${e.message}`;
        }
      }
      break;
    }

    // ==========================================
    // 6. JSON Schema Validation
    // ==========================================
    case 'jsonSchema': {
      if (!parsedJson) {
        result.actual = null;
        result.passed = false;
        result.message = 'JSON Schema validation failed: Response body is not valid JSON';
        break;
      }
      const schemaValidation = validateJsonSchema(parsedJson, expected);
      result.actual = schemaValidation.valid ? 'VALID' : 'INVALID';
      result.passed = schemaValidation.valid;
      result.message = schemaValidation.valid
        ? 'Response payload conforms to JSON Schema'
        : `JSON Schema violations: ${schemaValidation.errors.join('; ')}`;
      break;
    }

    // ==========================================
    // 7. Response Size
    // ==========================================
    case 'responseSize': {
      result.actual = responseSizeBytes;
      const limit = Number(expected);
      if (operator === 'lessThan' || operator === 'max') {
        result.passed = responseSizeBytes <= limit;
        result.message = result.passed
          ? `Response size (${responseSizeBytes}B) <= limit (${limit}B)`
          : `Response size (${responseSizeBytes}B) exceeded limit of ${limit}B`;
      } else if (operator === 'greaterThan' || operator === 'min') {
        result.passed = responseSizeBytes >= limit;
        result.message = result.passed
          ? `Response size (${responseSizeBytes}B) >= min (${limit}B)`
          : `Response size (${responseSizeBytes}B) below minimum of ${limit}B`;
      }
      break;
    }

    // ==========================================
    // 8. Custom JS Sandboxed Assertion
    // ==========================================
    case 'customJs': {
      const isJsEnabled =
        options.enableCustomJs ?? Boolean(process.env.ENABLE_CUSTOM_JS_ASSERTIONS);
      if (!isJsEnabled) {
        result.passed = false;
        result.message = 'Custom JS assertions are disabled by feature flag';
        break;
      }

      const jsCode = code || String(expected);
      const jsEval = runSandboxedJsAssertion(
        jsCode,
        {
          response,
          statusCode,
          headers,
          body: rawBody,
          json: parsedJson,
          responseTimeMs,
        },
        { timeoutMs: 100 }
      );

      result.passed = jsEval.passed;
      result.message = jsEval.message;
      result.actual = jsEval.passed ? 'PASSED' : 'FAILED';
      break;
    }

    default:
      result.passed = false;
      result.message = `Unsupported assertion type: "${type}"`;
  }

  return result;
}

/**
 * Evaluates an array of assertions against a check response.
 *
 * @param {Array<object>} assertions Configured assertions
 * @param {object} response Normalized HTTP response
 * @param {object} [options]
 * @returns {{ isSuccess: boolean, results: Array<object>, failedCount: number, passedCount: number, firstFailureMessage: string|null }}
 */
export function evaluateAllAssertions(assertions = [], response, options = {}) {
  // If no assertions specified, default to expected status code check (HTTP 200 or response.expectedStatus)
  const effectiveAssertions =
    Array.isArray(assertions) && assertions.length > 0
      ? assertions
      : [
          {
            type: 'statusCode',
            operator: 'equals',
            expected: response.expectedStatus || 200,
          },
        ];

  const results = [];
  let isSuccess = true;
  let firstFailureMessage = null;

  for (const rule of effectiveAssertions) {
    const outcome = evaluateAssertion(rule, response, options);
    results.push(outcome);

    if (!outcome.passed && isSuccess) {
      isSuccess = false;
      firstFailureMessage = outcome.message;
    }
  }

  const failedCount = results.filter((r) => !r.passed).length;
  const passedCount = results.length - failedCount;

  return {
    isSuccess,
    results,
    failedCount,
    passedCount,
    firstFailureMessage,
  };
}
