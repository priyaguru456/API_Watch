import { safeRequest } from '@apiwatch/ssrf-guard';
import { createVaultService } from '@apiwatch/vault';
import { evaluateAllAssertions } from '@apiwatch/shared';
import { IncidentEngine } from './incidents/incident-engine.js';
import { logger } from './logger.js';
import { assertServiceOwnership } from './security/ownership.js';
import {
  runSslCheck,
  runDnsCheck,
  runTcpCheck,
  runRedirectCheck,
  runSecurityHeadersCheck,
} from './security/check-runners.js';

/**
 * Classifies errors into stable observability categories.
 * @param {any} err
 * @param {number} [statusCode]
 * @returns {string}
 */
export function classifyError(err, statusCode = 0) {
  if (!err && statusCode >= 200 && statusCode < 400) return null;

  if (err?.name === 'SsrfError' || err?.code === 'SSRF_BLOCKED') {
    return 'SSRF_BLOCKED';
  }

  const msg = (err?.message || '').toLowerCase();
  const code = (err?.code || '').toUpperCase();

  if (
    code === 'ENOTFOUND' ||
    msg.includes('dns resolution failed') ||
    msg.includes('getaddrinfo')
  ) {
    return 'DNS_RESOLUTION_FAILED';
  }
  if (code === 'ECONNREFUSED' || msg.includes('econnrefused')) {
    return 'CONNECTION_REFUSED';
  }
  if (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    msg.includes('timeout') ||
    msg.includes('timed out')
  ) {
    return 'TIMEOUT';
  }
  if (code === 'ECONNRESET' || msg.includes('econnreset') || msg.includes('socket hang up')) {
    return 'CONNECTION_RESET';
  }
  if (code === 'CERT_HAS_EXPIRED' || msg.includes('ssl') || msg.includes('certificate')) {
    return 'TLS_CERT_ERROR';
  }

  if (statusCode >= 500) {
    return 'SERVER_ERROR';
  }
  if (statusCode >= 400) {
    return 'HTTP_STATUS_MISMATCH';
  }

  return 'NETWORK_ERROR';
}

/**
 * Determines whether an error is transient and eligible for retry with backoff.
 * @param {string} errorType
 * @param {number} statusCode
 * @returns {boolean}
 */
export function isTransientError(errorType, statusCode = 0) {
  // Non-transient errors (SSRF block, auth failures, 4xx responses) should not be blindly retried
  if (errorType === 'SSRF_BLOCKED') return false;
  if (statusCode === 400 || statusCode === 401 || statusCode === 403 || statusCode === 404)
    return false;

  // Transient network glitches and 5xx server issues
  if (['TIMEOUT', 'CONNECTION_RESET', 'CONNECTION_REFUSED', 'SERVER_ERROR'].includes(errorType)) {
    return true;
  }
  if ([502, 503, 504].includes(statusCode)) {
    return true;
  }

  return false;
}

/**
 * Executes a single scheduled check for a service endpoint.
 *
 * @param {object} job BullMQ Job instance
 * @param {object} context
 * @param {any} context.db Database client
 * @param {any} [context.vault] VaultService instance
 * @param {any} [context.dlq] DeadLetterQueueManager instance
 * @param {string} [context.region] Region of worker
 */
export async function processServiceCheck(
  job,
  {
    db,
    vault = createVaultService({ db }),
    dlq = null,
    region = process.env.WORKER_REGION || 'us-east-1',
    enableCustomJs = null,
    escalationEngine = null,
    alertQueue = null,
  } = {}
) {
  const { serviceId, organizationId } = job.data;

  if (!organizationId || !serviceId) {
    throw new Error('Missing organizationId or serviceId in job payload');
  }

  // 1. Strictly scope service lookup by organizationId (Tenant Isolation)
  const service = await db.service.findFirst({
    where: {
      id: serviceId,
      organizationId,
    },
  });

  if (!service) {
    logger.warn({ serviceId, organizationId }, 'Service not found or tenant mismatch; skipping');
    return { status: 'skipped', reason: 'service_not_found' };
  }

  if (service.status === 'PAUSED') {
    logger.info({ serviceId, organizationId }, 'Service is paused; skipping check');
    return { status: 'skipped', reason: 'service_paused' };
  }

  // 2. Prepare request options and headers
  const headers = {
    ...(service.headers && typeof service.headers === 'object' ? service.headers : {}),
  };

  // Decrypt credentials via packages/vault if configured
  if (service.authType !== 'none' && service.encryptedCredentials) {
    try {
      const decryptedSecret = await vault.decrypt(organizationId, service.encryptedCredentials);
      if (service.authType === 'bearer') {
        headers['Authorization'] = `Bearer ${decryptedSecret}`;
      } else if (service.authType === 'basic') {
        const credString = decryptedSecret.includes(':')
          ? Buffer.from(decryptedSecret).toString('base64')
          : Buffer.from(`${decryptedSecret}:`).toString('base64');
        headers['Authorization'] = `Basic ${credString}`;
      } else if (service.authType === 'apiKey') {
        headers['X-API-Key'] = decryptedSecret;
      } else if (service.authType === 'custom' || service.authType === 'oauth2') {
        // If JSON object or token
        try {
          const parsed = JSON.parse(decryptedSecret);
          if (parsed.header && parsed.value) {
            headers[parsed.header] = parsed.value;
          } else {
            headers['Authorization'] = `Bearer ${parsed.token || decryptedSecret}`;
          }
        } catch {
          headers['Authorization'] = `Bearer ${decryptedSecret}`;
        }
      }
    } catch (vaultErr) {
      logger.error({ vaultErr, serviceId }, 'Failed to decrypt service credentials');
    }
  }

  // Handle Query parameters
  let targetUrl = service.url;
  if (service.query) {
    try {
      const urlObj = new URL(service.url);
      if (typeof service.query === 'object') {
        for (const [k, v] of Object.entries(service.query)) {
          urlObj.searchParams.append(k, String(v));
        }
      } else if (typeof service.query === 'string') {
        urlObj.search = service.query.startsWith('?') ? service.query : `?${service.query}`;
      }
      targetUrl = urlObj.toString();
    } catch {
      // Keep original url
    }
  }

  const timeoutMs = (service.timeout || 30) * 1000;
  const expectedStatus = service.expectedStatus || 200;
  const maxRetries = service.retries || 0;
  const attemptsMade = job.attemptsMade || 0;
  const checkType = service.checkType || 'HTTP';
  const isSecurityCheck = [
    'SSL_CERT',
    'DNS_RESOLUTION',
    'TCP_CONNECT',
    'REDIRECT_VALIDATION',
    'SECURITY_HEADERS',
  ].includes(checkType);

  // Enforce domain ownership verification for security checks or when explicitly demanded
  if (isSecurityCheck || service.requireOwnershipVerification) {
    try {
      await assertServiceOwnership(service, { db });
    } catch (ownershipErr) {
      const failMessage = ownershipErr.message || 'Domain ownership verification required';
      const checkResult = await db.checkResult.create({
        data: {
          organizationId,
          serviceId: service.id,
          statusCode: 403,
          responseTimeMs: 0,
          isSuccess: false,
          errorMessage: failMessage,
          errorType: 'OWNERSHIP_NOT_VERIFIED',
          region: region || (service.regions && service.regions[0]) || 'us-east-1',
          assertionResults: [
            {
              type: 'ownership_verification',
              target: service.url,
              passed: false,
              message: failMessage,
            },
          ],
          checkedAt: new Date(),
        },
      });

      return {
        success: false,
        statusCode: 403,
        responseTimeMs: 0,
        errorType: 'OWNERSHIP_NOT_VERIFIED',
        errorMessage: failMessage,
        assertionResults: checkResult.assertionResults,
        checkResultId: checkResult.id,
      };
    }
  }

  let statusCode = 0;
  let responseTimeMs = 0;
  let timing = null;
  let responseHeaders = null;
  let isSuccess = false;
  let errorMessage = null;
  let errorType = null;
  let assertionResults = [];

  try {
    if (checkType === 'SSL_CERT') {
      const sslRes = await runSslCheck(service, { db, mockCert: job.data?.mockCert });
      statusCode = sslRes.statusCode;
      responseTimeMs = sslRes.responseTimeMs;
      isSuccess = sslRes.isSuccess;
      errorMessage = sslRes.errorMessage;
      errorType = sslRes.errorType;
      assertionResults = sslRes.assertionResults;
    } else if (checkType === 'DNS_RESOLUTION') {
      const dnsRes = await runDnsCheck(service, { db, dnsResolver: job.data?.dnsResolver });
      statusCode = dnsRes.statusCode;
      responseTimeMs = dnsRes.responseTimeMs;
      isSuccess = dnsRes.isSuccess;
      errorMessage = dnsRes.errorMessage;
      errorType = dnsRes.errorType;
      assertionResults = dnsRes.assertionResults;
    } else if (checkType === 'TCP_CONNECT') {
      const tcpRes = await runTcpCheck(service, { db, tcpConnector: job.data?.tcpConnector });
      statusCode = tcpRes.statusCode;
      responseTimeMs = tcpRes.responseTimeMs;
      isSuccess = tcpRes.isSuccess;
      errorMessage = tcpRes.errorMessage;
      errorType = tcpRes.errorType;
      assertionResults = tcpRes.assertionResults;
    } else if (checkType === 'REDIRECT_VALIDATION') {
      const redRes = await runRedirectCheck(service, { db });
      statusCode = redRes.statusCode;
      responseTimeMs = redRes.responseTimeMs;
      isSuccess = redRes.isSuccess;
      errorMessage = redRes.errorMessage;
      errorType = redRes.errorType;
      assertionResults = redRes.assertionResults;
    } else if (checkType === 'SECURITY_HEADERS') {
      const secRes = await runSecurityHeadersCheck(service, {
        db,
        mockHeaders: job.data?.mockHeaders,
      });
      statusCode = secRes.statusCode;
      responseTimeMs = secRes.responseTimeMs;
      isSuccess = secRes.isSuccess;
      errorMessage = secRes.errorMessage;
      errorType = secRes.errorType;
      assertionResults = secRes.assertionResults;
    } else {
      // 3. Execute HTTP/HTTPS request strictly through SSRF-guarded safeRequest
      const result = await safeRequest(targetUrl, {
        method: service.method || 'GET',
        headers,
        body: service.body
          ? typeof service.body === 'object'
            ? JSON.stringify(service.body)
            : String(service.body)
          : null,
        timeoutMs,
      });

      statusCode = result.statusCode;
      responseTimeMs = result.timing?.totalMs || 0;
      timing = result.timing;
      responseHeaders = result.headers;
      const responseBody = result.body || '';

      // 4. Per-service assertions evaluation:
      const assertionEval = evaluateAllAssertions(
        service.assertions,
        {
          statusCode,
          responseTimeMs,
          timing,
          headers: responseHeaders,
          body: responseBody,
          expectedStatus: service.expectedStatus || 200,
        },
        {
          enableCustomJs: enableCustomJs ?? Boolean(process.env.ENABLE_CUSTOM_JS_ASSERTIONS),
        }
      );

      assertionResults = assertionEval.results;
      isSuccess = assertionEval.isSuccess;

      if (!isSuccess) {
        errorMessage = assertionEval.firstFailureMessage || `Assertion failed`;
        errorType = 'ASSERTION_FAILED';
      }
    }
  } catch (err) {
    statusCode = 0;
    responseTimeMs = 0;
    errorMessage = err.message || 'Check request failed';
    errorType = classifyError(err, statusCode);
    isSuccess = false;
    assertionResults = [
      {
        type: 'network',
        target: service.url,
        passed: false,
        message: errorMessage,
      },
    ];
  }

  // 5. Retry handling for transient errors with backoff
  if (!isSuccess && isTransientError(errorType, statusCode) && attemptsMade < maxRetries) {
    logger.warn(
      {
        serviceId,
        attempt: attemptsMade + 1,
        maxRetries,
        errorType,
        errorMessage,
      },
      'Transient check failure; triggering backoff retry'
    );
    // Throw error to let BullMQ handle exponential backoff retry
    throw new Error(`Transient error (${errorType}): ${errorMessage}`);
  }

  // 6. If retries exhausted and check failed, forward to Dead-Letter Queue
  if (!isSuccess && dlq && attemptsMade >= maxRetries) {
    await dlq.sendToDlq({
      job,
      error: errorMessage,
      errorType,
    });
  }

  // 7. Persist CheckResult time-series data with per-assertion results
  const checkResult = await db.checkResult.create({
    data: {
      organizationId,
      serviceId: service.id,
      statusCode,
      responseTimeMs,
      isSuccess,
      errorMessage,
      errorType,
      timing: timing || undefined,
      headers: responseHeaders || undefined,
      region: region || (service.regions && service.regions[0]) || 'us-east-1',
      assertionResults,
      checkedAt: new Date(),
    },
  });

  // 8. Update Service health state and drive Incident Lifecycle (Quorum, Hysteresis, Deduplication)
  const incidentEngine = new IncidentEngine({ db, escalationEngine, alertQueue });
  const healthOutcome = await incidentEngine.processCheckResult(service, {
    ...checkResult,
    assertionResults,
  });

  return {
    success: isSuccess,
    statusCode,
    responseTimeMs,
    errorType,
    assertionResults,
    serviceStatus: healthOutcome.serviceStatus,
    incident: healthOutcome.incident,
    action: healthOutcome.action,
    checkResultId: checkResult.id,
  };
}
