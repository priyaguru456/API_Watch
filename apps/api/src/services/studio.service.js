import { safeRequest } from '@apiwatch/ssrf-guard';
import {
  evaluateAllAssertions,
  interpolateVariables,
  RateLimitError,
  NotFoundError,
  BadRequestError,
} from '@apiwatch/shared';
import { createVaultService } from '@apiwatch/vault';
import { logger } from '../config/logger.js';

// In-memory sliding window rate limiter per organization
const orgRequestTimestamps = new Map();

/**
 * Checks per-organization rate limits for server-side Studio requests.
 * @param {string} organizationId
 * @param {number} [limit=120] Max requests per minute
 * @param {number} [windowMs=60000] Window size in ms
 */
export function checkOrgRateLimit(organizationId, limit = 120, windowMs = 60000) {
  const now = Date.now();
  let timestamps = orgRequestTimestamps.get(organizationId);
  if (!timestamps) {
    timestamps = [];
    orgRequestTimestamps.set(organizationId, timestamps);
  }

  // Remove timestamps outside window
  const windowStart = now - windowMs;
  while (timestamps.length > 0 && timestamps[0] < windowStart) {
    timestamps.shift();
  }

  if (timestamps.length >= limit) {
    throw new RateLimitError(
      `Organization rate limit exceeded: maximum ${limit} requests per minute.`
    );
  }

  timestamps.push(now);
}

/**
 * Normalizes headers array or object into a clean lowercase-key dictionary.
 */
function normalizeHeaders(headersInput) {
  const result = {};
  if (!headersInput) return result;

  if (Array.isArray(headersInput)) {
    for (const h of headersInput) {
      if (h && h.key && (h.enabled === undefined || h.enabled === true)) {
        result[h.key.toLowerCase()] = String(h.value ?? '');
      }
    }
  } else if (typeof headersInput === 'object') {
    for (const [k, v] of Object.entries(headersInput)) {
      if (k && v !== undefined && v !== null) {
        result[k.toLowerCase()] = String(v);
      }
    }
  }

  return result;
}

/**
 * Normalizes query parameters into a clean URL query string / dict.
 */
function normalizeParams(paramsInput) {
  const result = {};
  if (!paramsInput) return result;

  if (Array.isArray(paramsInput)) {
    for (const p of paramsInput) {
      if (p && p.key && (p.enabled === undefined || p.enabled === true)) {
        result[p.key] = String(p.value ?? '');
      }
    }
  } else if (typeof paramsInput === 'object') {
    Object.assign(result, paramsInput);
  }

  return result;
}

/**
 * Executes a server-side request through ssrf-guard with rate limits, variable interpolation,
 * assertions evaluation, and history logging.
 */
export async function executeStudioRequest({
  organizationId,
  method = 'GET',
  url,
  headers = [],
  params = [],
  body = null,
  bodyType = 'none',
  auth = null,
  assertions = [],
  environmentId = null,
  environmentVariables = {},
  requestId = null,
  saveToHistory = true,
  db,
  vault = createVaultService({ db }),
  requestFn = safeRequest,
}) {
  // 1. Enforce per-org rate limits
  checkOrgRateLimit(organizationId);

  // 2. Resolve Environment Variables
  const mergedVariables = { ...environmentVariables };
  if (environmentId) {
    const envRecord = await db.studioEnvironment.findUnique({
      where: { id: environmentId },
    });
    if (envRecord && Array.isArray(envRecord.variables)) {
      for (const v of envRecord.variables) {
        if (v && v.key && (v.enabled === undefined || v.enabled === true)) {
          mergedVariables[v.key] = v.value;
        }
      }
    }
  }

  // 3. Interpolate variables on URL, headers, params, body, and auth
  const interpolatedUrl = String(interpolateVariables(url, mergedVariables));
  const rawHeaders = interpolateVariables(headers, mergedVariables);
  const rawParams = interpolateVariables(params, mergedVariables);
  let interpolatedBody = interpolateVariables(body, mergedVariables);
  const effectiveAuth = interpolateVariables(auth, mergedVariables);

  const requestHeaders = normalizeHeaders(rawHeaders);
  const requestParams = normalizeParams(rawParams);

  // 4. Apply Auth
  if (effectiveAuth) {
    const aType = effectiveAuth.type || effectiveAuth.authType;
    if (aType === 'bearer') {
      const token = effectiveAuth.token || effectiveAuth.bearerToken;
      if (token) requestHeaders['authorization'] = `Bearer ${token}`;
    } else if (aType === 'apiKey') {
      const key = effectiveAuth.key || effectiveAuth.apiKey;
      const headerName = (effectiveAuth.headerName || 'x-api-key').toLowerCase();
      if (key) {
        if (effectiveAuth.addTo === 'query') {
          requestParams[effectiveAuth.headerName || 'apiKey'] = key;
        } else {
          requestHeaders[headerName] = key;
        }
      }
    } else if (aType === 'basic') {
      const user = effectiveAuth.username || '';
      const pass = effectiveAuth.password || '';
      requestHeaders['authorization'] =
        `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
    }
  }

  // Set Content-Type for JSON body if not present
  if (bodyType === 'json' || (typeof interpolatedBody === 'object' && interpolatedBody !== null)) {
    if (!requestHeaders['content-type']) {
      requestHeaders['content-type'] = 'application/json';
    }
  }

  const payloadString =
    typeof interpolatedBody === 'object' && interpolatedBody !== null
      ? JSON.stringify(interpolatedBody)
      : interpolatedBody;

  // 5. Execute safeRequest strictly through ssrf-guard
  const start = Date.now();
  let statusCode = 0;
  let statusText = 'Error';
  let responseHeaders = {};
  let responseBody = '';
  let responseSizeBytes = 0;
  let executionError = null;
  let isSuccess = false;
  let assertionResults = [];

  try {
    const res = await requestFn(interpolatedUrl, {
      method: (method || 'GET').toUpperCase(),
      headers: requestHeaders,
      query: requestParams,
      body: payloadString,
      timeout: 15000,
      maxResponseBytes: 5 * 1024 * 1024,
    });

    statusCode = res.statusCode;
    statusText =
      res.statusText || (statusCode >= 200 && statusCode < 300 ? 'OK' : `HTTP ${statusCode}`);
    responseHeaders = res.headers || {};
    responseBody = typeof res.body === 'string' ? res.body : JSON.stringify(res.body);
    responseSizeBytes = Buffer.byteLength(responseBody, 'utf8');

    // Parse JSON body for assertions if applicable
    let parsedBody = responseBody;
    try {
      parsedBody = JSON.parse(responseBody);
    } catch {
      // Keep as string
    }

    const responseTimeMs = Date.now() - start;

    // Evaluate assertions
    if (Array.isArray(assertions) && assertions.length > 0) {
      const evalRes = evaluateAllAssertions(assertions, {
        statusCode,
        responseTime: responseTimeMs,
        headers: responseHeaders,
        body: parsedBody,
      });
      assertionResults = evalRes.results;
      isSuccess = evalRes.isSuccess;
    } else {
      isSuccess = statusCode >= 200 && statusCode < 400;
    }
  } catch (err) {
    statusCode = err.statusCode || 0;
    statusText = err.code || err.name || 'Request Failed';
    executionError = err.message;
    responseBody = JSON.stringify({ error: err.message, code: err.code || 'REQUEST_FAILED' });
    assertionResults = [
      {
        type: 'network',
        expected: 'reachable',
        actual: err.code || 'FAILED',
        passed: false,
        message: err.message,
      },
    ];
  }

  const responseTimeMs = Date.now() - start;

  // 6. Record Studio History
  let historyRecord = null;
  if (saveToHistory) {
    historyRecord = await db.studioHistory.create({
      data: {
        organizationId,
        requestId: requestId || null,
        method: (method || 'GET').toUpperCase(),
        url: interpolatedUrl,
        headers: requestHeaders,
        body: typeof payloadString === 'string' ? payloadString.slice(0, 5000) : null,
        statusCode,
        statusText,
        responseTimeMs,
        responseSizeBytes,
        responseHeaders,
        responseBody: responseBody.slice(0, 10000), // Cap for history storage
        assertionResults,
        isSuccess,
        errorMessage: executionError,
      },
    });
  }

  return {
    statusCode,
    statusText,
    responseTimeMs,
    responseSizeBytes,
    headers: responseHeaders,
    body: responseBody,
    assertionResults,
    isSuccess,
    error: executionError,
    historyId: historyRecord?.id || null,
  };
}

/**
 * Parses and imports a Postman Collection JSON (v2.0 or v2.1).
 */
export async function importPostmanCollection(postmanJson, { organizationId, db }) {
  const collectionData = typeof postmanJson === 'string' ? JSON.parse(postmanJson) : postmanJson;

  const collectionName = collectionData.info?.name || 'Imported Postman Collection';
  const description = collectionData.info?.description || null;

  // Create StudioCollection
  const collection = await db.studioCollection.create({
    data: {
      organizationId,
      name: collectionName,
      description,
      variables: {},
    },
  });

  const importedRequests = [];

  function processItems(items = []) {
    for (const item of items) {
      if (item.item && Array.isArray(item.item)) {
        // Nested folder
        processItems(item.item);
      } else if (item.request) {
        const req = item.request;
        const name = item.name || 'Untitled Request';
        const method = (req.method || 'GET').toUpperCase();

        // Extract URL
        let url = '';
        const params = [];
        if (typeof req.url === 'string') {
          url = req.url;
        } else if (req.url && typeof req.url === 'object') {
          url = req.url.raw || '';
          if (Array.isArray(req.url.query)) {
            for (const q of req.url.query) {
              params.push({
                key: q.key || '',
                value: q.value || '',
                enabled: !q.disabled,
              });
            }
          }
        }

        // Extract Headers
        const headers = [];
        if (Array.isArray(req.header)) {
          for (const h of req.header) {
            headers.push({
              key: h.key || '',
              value: h.value || '',
              enabled: !h.disabled,
            });
          }
        }

        // Extract Body
        let body = null;
        let bodyType = 'none';
        if (req.body) {
          if (req.body.mode === 'raw') {
            body = req.body.raw;
            bodyType = 'json';
          } else if (req.body.mode === 'urlencoded' && Array.isArray(req.body.urlencoded)) {
            body = req.body.urlencoded.map((u) => ({
              key: u.key,
              value: u.value,
              enabled: !u.disabled,
            }));
            bodyType = 'form';
          }
        }

        // Extract Auth
        let auth = { type: 'none' };
        if (req.auth) {
          const aType = req.auth.type;
          if (aType === 'bearer' && Array.isArray(req.auth.bearer)) {
            const tokenEntry = req.auth.bearer.find((b) => b.key === 'token');
            auth = { type: 'bearer', token: tokenEntry?.value || '' };
          } else if (aType === 'basic' && Array.isArray(req.auth.basic)) {
            const u = req.auth.basic.find((b) => b.key === 'username')?.value || '';
            const p = req.auth.basic.find((b) => b.key === 'password')?.value || '';
            auth = { type: 'basic', username: u, password: p };
          } else if (aType === 'apikey' && Array.isArray(req.auth.apikey)) {
            const k = req.auth.apikey.find((b) => b.key === 'value')?.value || '';
            const h = req.auth.apikey.find((b) => b.key === 'key')?.value || 'x-api-key';
            auth = { type: 'apiKey', key: k, headerName: h };
          }
        }

        const assertions = [{ type: 'status_code', expected: 200 }];

        importedRequests.push({
          collectionId: collection.id,
          name,
          method,
          url,
          headers,
          params,
          body,
          bodyType,
          auth,
          assertions,
        });
      }
    }
  }

  processItems(collectionData.item || []);

  const createdRequests = [];
  for (const r of importedRequests) {
    const saved = await db.studioRequest.create({
      data: {
        organizationId,
        collectionId: collection.id,
        ...r,
      },
    });
    createdRequests.push(saved);
  }

  return {
    collection,
    requests: createdRequests,
    importedRequestsCount: createdRequests.length,
  };
}

/**
 * Parses and imports an OpenAPI 3.0 / 3.1 specification.
 */
export async function importOpenApiSpec(specInput, { organizationId, db }) {
  const spec = typeof specInput === 'string' ? JSON.parse(specInput) : specInput;

  const collectionName = spec.info?.title || 'Imported OpenAPI Spec';
  const description = spec.info?.description || null;
  const baseUrl = (spec.servers && spec.servers[0]?.url) || 'https://api.example.com';

  const collection = await db.studioCollection.create({
    data: {
      organizationId,
      name: collectionName,
      description,
      variables: { baseUrl },
    },
  });

  const createdRequests = [];
  const paths = spec.paths || {};
  const httpMethods = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options'];

  for (const [pathStr, pathItem] of Object.entries(paths)) {
    for (const m of httpMethods) {
      if (pathItem[m]) {
        const op = pathItem[m];
        const name = op.summary || op.operationId || `${m.toUpperCase()} ${pathStr}`;
        const method = m.toUpperCase();
        const url = `{{baseUrl}}${pathStr}`;

        const params = [];
        const headers = [];
        if (Array.isArray(op.parameters)) {
          for (const p of op.parameters) {
            if (p.in === 'query') {
              params.push({ key: p.name, value: p.example || '', enabled: Boolean(p.required) });
            } else if (p.in === 'header') {
              headers.push({ key: p.name, value: p.example || '', enabled: Boolean(p.required) });
            }
          }
        }

        const assertions = [{ type: 'status_code', expected: 200 }];

        const saved = await db.studioRequest.create({
          data: {
            organizationId,
            collectionId: collection.id,
            name,
            method,
            url,
            headers,
            params,
            body: null,
            bodyType: 'none',
            auth: { type: 'none' },
            assertions,
          },
        });
        createdRequests.push(saved);
      }
    }
  }

  return {
    collection,
    requests: createdRequests,
    importedRequestsCount: createdRequests.length,
  };
}

/**
 * Exports a Studio Collection in Postman Collection v2.1.0 format.
 */
export async function exportPostmanCollection(collectionId, { organizationId, db }) {
  const collection = await db.studioCollection.findUnique({
    where: { id: collectionId },
    include: { requests: true },
  });

  if (!collection || collection.organizationId !== organizationId) {
    throw new NotFoundError('Collection not found');
  }

  const requests = await db.studioRequest.findMany({
    where: { collectionId, organizationId },
  });

  const postmanItems = requests.map((req) => {
    return {
      name: req.name,
      request: {
        method: req.method,
        header: Array.isArray(req.headers)
          ? req.headers.map((h) => ({ key: h.key, value: h.value, disabled: !h.enabled }))
          : [],
        url: {
          raw: req.url,
          query: Array.isArray(req.params)
            ? req.params.map((p) => ({ key: p.key, value: p.value, disabled: !p.enabled }))
            : [],
        },
        body: req.body
          ? {
              mode: req.bodyType === 'json' ? 'raw' : 'none',
              raw: typeof req.body === 'object' ? JSON.stringify(req.body, null, 2) : req.body,
            }
          : undefined,
      },
    };
  });

  return {
    info: {
      _postman_id: collection.id,
      name: collection.name,
      description: collection.description || '',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    item: postmanItems,
  };
}

/**
 * Promotes a saved StudioRequest (or raw request params) to an active monitored Service in two clicks!
 * Done when condition: "an imported Postman collection runs and one request becomes a monitor in two clicks."
 */
export async function promoteToMonitor({
  requestId,
  name,
  serviceGroupId = null,
  environment = 'prod',
  interval = 60,
  timeout = 10000,
  criticality = 'MEDIUM',
  tags = ['promoted-from-studio'],
  regions = ['us-east-1'],
  expectedStatus = 200,
  overrides = {},
  organizationId,
  db,
  vault = createVaultService({ db }),
}) {
  let sourceReq = null;
  if (requestId) {
    sourceReq = await db.studioRequest.findUnique({
      where: { id: requestId },
    });
    if (!sourceReq || sourceReq.organizationId !== organizationId) {
      throw new NotFoundError('Studio request not found');
    }
  }

  const finalName = name || sourceReq?.name || overrides.name || 'New Monitored Service';
  const finalUrl = overrides.url || sourceReq?.url;
  const finalMethod = overrides.method || sourceReq?.method || 'GET';
  const finalHeaders = overrides.headers || sourceReq?.headers || [];
  const finalQuery = overrides.query || overrides.params || sourceReq?.params || [];
  const finalBody = overrides.body || sourceReq?.body || null;
  const finalAuth = overrides.auth || sourceReq?.auth || { type: 'none' };
  const finalAssertions = overrides.assertions ||
    sourceReq?.assertions || [{ type: 'status_code', expected: expectedStatus }];

  if (!finalUrl) {
    throw new BadRequestError('URL is required to promote request to monitor');
  }

  // Encrypt auth credentials with vault if provided
  let authType = 'none';
  let encryptedCredentials = null;

  if (finalAuth && finalAuth.type && finalAuth.type !== 'none') {
    authType =
      finalAuth.type === 'bearer' ? 'bearer' : finalAuth.type === 'basic' ? 'basic' : 'apiKey';
    const secretPayload = JSON.stringify(finalAuth);
    const encrypted = await vault.encryptSecret(organizationId, secretPayload);
    encryptedCredentials = encrypted.ciphertext;
  }

  // Create Service in DB
  const service = await db.service.create({
    data: {
      organizationId,
      serviceGroupId,
      name: finalName,
      url: finalUrl,
      method: finalMethod,
      headers: normalizeHeaders(finalHeaders),
      query: normalizeParams(finalQuery),
      body:
        typeof finalBody === 'string' ? finalBody : finalBody ? JSON.stringify(finalBody) : null,
      authType,
      encryptedCredentials,
      expectedStatus: expectedStatus || 200,
      assertionConfig: finalAssertions,
      interval,
      timeout,
      criticality,
      tags: Array.isArray(tags) ? tags : ['promoted-from-studio'],
      regions: Array.isArray(regions) ? regions : ['us-east-1'],
      environment,
      status: 'OPERATIONAL',
    },
  });

  return service;
}
