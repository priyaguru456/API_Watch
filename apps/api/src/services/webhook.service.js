import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import { validateUrl, safeFetch } from '@apiwatch/ssrf-guard';
import { NotFoundError, BadRequestError } from '@apiwatch/shared';
import { eventBus } from './event-bus.service.js';

// Exponential backoff schedule (in seconds) within a 24-hour retry window
export const RETRY_DELAYS_SECONDS = [60, 300, 900, 3600, 10800, 21600, 43200];
export const MAX_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_CONSECUTIVE_FAILURES = 5;

/**
 * Generates a cryptographically random webhook signing secret.
 * @returns {string}
 */
export function generateWebhookSecret() {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

/**
 * Signs a webhook payload with one or two active secrets using HMAC-SHA256.
 * Header format: `t=<unix_seconds>,v1=<hex_primary>[,v1=<hex_secondary>]`
 *
 * @param {string} payloadString
 * @param {number} timestampSeconds
 * @param {string[]} secrets
 * @returns {string}
 */
export function signWebhookPayload(payloadString, timestampSeconds, secrets) {
  const activeSecrets = (Array.isArray(secrets) ? secrets : [secrets]).filter(Boolean);
  const sigs = activeSecrets.map((secret) => {
    const mac = crypto
      .createHmac('sha256', secret)
      .update(`${timestampSeconds}.${payloadString}`)
      .digest('hex');
    return `v1=${mac}`;
  });
  return `t=${timestampSeconds},${sigs.join(',')}`;
}

/**
 * Verifies an X-APIWatch-Signature header against a secret (supports two-secret rotation).
 *
 * @param {string} payloadString
 * @param {string} signatureHeader
 * @param {string} secret
 * @param {number} [toleranceSeconds=300]
 * @returns {boolean}
 */
export function verifyWebhookSignature(
  payloadString,
  signatureHeader,
  secret,
  toleranceSeconds = 300
) {
  if (!signatureHeader || !secret || typeof signatureHeader !== 'string') {
    return false;
  }

  const parts = signatureHeader.split(',').map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const v1Parts = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));

  if (!timestampPart || v1Parts.length === 0) {
    return false;
  }

  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp)) {
    return false;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${payloadString}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');

  return v1Parts.some((candidate) => {
    const candidateBuf = Buffer.from(candidate, 'utf8');
    if (candidateBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(candidateBuf, expectedBuf);
  });
}

/**
 * Sanitizes a WebhookEndpoint record for API responses (never exposes raw secrets).
 */
export function sanitizeWebhookEndpoint(endpoint) {
  if (!endpoint) return null;
  const { primarySecret, secondarySecret, ...rest } = endpoint;
  return {
    ...rest,
    hasPrimarySecret: Boolean(primarySecret),
    hasSecondarySecret: Boolean(secondarySecret),
    secretPreview: primarySecret ? `${primarySecret.slice(0, 10)}...` : null,
  };
}

/**
 * Registers a new outgoing webhook endpoint after SSRF validation.
 */
export async function registerWebhookEndpoint({
  db = prisma,
  organizationId,
  name,
  url,
  description = null,
  eventTypes = ['*'],
}) {
  await validateUrl(url);
  const primarySecret = generateWebhookSecret();

  const endpoint = await db.webhookEndpoint.create({
    data: {
      organizationId,
      name,
      url,
      description,
      eventTypes,
      primarySecret,
      secondarySecret: null,
      isActive: true,
      consecutiveFailures: 0,
    },
  });

  return {
    endpoint: sanitizeWebhookEndpoint(endpoint),
    signingSecret: primarySecret,
  };
}

/**
 * Rotates signing secrets on a webhook endpoint, keeping two active secrets
 * simultaneously so consumers can transition without downtime.
 */
export async function rotateWebhookSecret({
  db = prisma,
  organizationId,
  endpointId,
  retireSecondary = false,
}) {
  const endpoint = await db.webhookEndpoint.findUnique({ where: { id: endpointId } });
  if (!endpoint || endpoint.organizationId !== organizationId) {
    throw new NotFoundError('Webhook endpoint not found');
  }

  if (retireSecondary) {
    const updated = await db.webhookEndpoint.update({
      where: { id: endpointId },
      data: { secondarySecret: null },
    });
    return { endpoint: sanitizeWebhookEndpoint(updated), retiredSecondary: true };
  }

  const newPrimary = generateWebhookSecret();
  const updated = await db.webhookEndpoint.update({
    where: { id: endpointId },
    data: {
      primarySecret: newPrimary,
      secondarySecret: endpoint.primarySecret,
    },
  });

  return {
    endpoint: sanitizeWebhookEndpoint(updated),
    primarySecret: newPrimary,
    hasTwoActiveSecrets: true,
  };
}

/**
 * Computes the next retry timestamp using exponential backoff, or null if 24h window exceeded.
 */
export function computeNextRetryAt(attemptCount, createdAt, now = new Date()) {
  const elapsedMs = now.getTime() - new Date(createdAt).getTime();
  if (elapsedMs >= MAX_RETRY_WINDOW_MS) {
    return null;
  }
  const idx = Math.min(Math.max(attemptCount - 1, 0), RETRY_DELAYS_SECONDS.length - 1);
  const delayMs = RETRY_DELAYS_SECONDS[idx] * 1000;
  const candidate = new Date(now.getTime() + delayMs);
  if (candidate.getTime() - new Date(createdAt).getTime() > MAX_RETRY_WINDOW_MS) {
    return null;
  }
  return candidate;
}

/**
 * Executes a single delivery attempt for a WebhookDelivery record.
 */
export async function deliverWebhook({
  db = prisma,
  delivery,
  endpoint,
  fetchFn = safeFetch,
  maxConsecutiveFailures = MAX_CONSECUTIVE_FAILURES,
}) {
  const now = new Date();
  const timestamp = Math.floor(now.getTime() / 1000);
  const payloadObj = {
    id: delivery.eventId,
    type: delivery.eventType,
    createdAt:
      delivery.createdAt instanceof Date ? delivery.createdAt.toISOString() : delivery.createdAt,
    data: delivery.payload,
  };
  const payloadString = JSON.stringify(payloadObj);
  const signature = signWebhookPayload(payloadString, timestamp, [
    endpoint.primarySecret,
    endpoint.secondarySecret,
  ]);

  const requestSummary = {
    method: 'POST',
    url: endpoint.url,
    headers: {
      'Content-Type': 'application/json',
      'X-APIWatch-Event': delivery.eventType,
      'X-APIWatch-Delivery': delivery.id,
      'X-APIWatch-Timestamp': String(timestamp),
      'X-APIWatch-Signature': signature,
    },
    bodyBytes: Buffer.byteLength(payloadString, 'utf8'),
  };

  const startedAt = Date.now();
  let responseStatus = null;
  let responsePreview = null;
  let errorMessage = null;
  let success = false;

  try {
    await validateUrl(endpoint.url);
    const response = await fetchFn(endpoint.url, {
      method: 'POST',
      headers: requestSummary.headers,
      body: payloadString,
    });
    responseStatus = response.statusCode ?? response.status;
    const text =
      typeof response.text === 'function'
        ? await response.text()
        : typeof response.body === 'string'
          ? response.body
          : '';
    responsePreview = text.slice(0, 500);
    success = response.ok || (responseStatus >= 200 && responseStatus < 300);
    if (!success) {
      errorMessage = `HTTP ${responseStatus}`;
    }
  } catch (err) {
    errorMessage = err.message || 'Webhook delivery error';
  }

  const durationMs = Date.now() - startedAt;
  const responseSummary = {
    status: responseStatus,
    durationMs,
    bodyPreview: responsePreview,
  };

  const nextAttemptCount = (delivery.attemptCount || 0) + 1;

  if (success) {
    const updatedDelivery = await db.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'DELIVERED',
        attemptCount: nextAttemptCount,
        lastAttemptAt: now,
        nextRetryAt: null,
        responseStatus,
        requestSummary,
        responseSummary,
        errorMessage: null,
      },
    });

    await db.webhookEndpoint.update({
      where: { id: endpoint.id },
      data: {
        consecutiveFailures: 0,
        lastSuccessAt: now,
      },
    });

    return updatedDelivery;
  }

  // Failure path: schedule exponential backoff retry (up to 24h) or mark DEAD
  const nextRetryAt = computeNextRetryAt(nextAttemptCount, delivery.createdAt, now);
  const newStatus = nextRetryAt ? 'FAILED' : 'DEAD';

  const updatedDelivery = await db.webhookDelivery.update({
    where: { id: delivery.id },
    data: {
      status: newStatus,
      attemptCount: nextAttemptCount,
      lastAttemptAt: now,
      nextRetryAt,
      responseStatus,
      requestSummary,
      responseSummary,
      errorMessage,
    },
  });

  const newConsecutive = (endpoint.consecutiveFailures || 0) + 1;
  const shouldDisable = newConsecutive >= maxConsecutiveFailures;

  await db.webhookEndpoint.update({
    where: { id: endpoint.id },
    data: {
      consecutiveFailures: newConsecutive,
      lastFailureAt: now,
      ...(shouldDisable
        ? {
            isActive: false,
            disabledReason: `Automatically disabled after ${newConsecutive} consecutive delivery failures`,
          }
        : {}),
    },
  });

  if (shouldDisable) {
    // Emit notification & audit trail for automatic disabling
    try {
      eventBus.emit('webhook.endpoint_disabled', {
        organizationId: endpoint.organizationId,
        endpointId: endpoint.id,
        endpointName: endpoint.name,
        url: endpoint.url,
        consecutiveFailures: newConsecutive,
      });
      if (db.auditLog?.create) {
        await db.auditLog.create({
          data: {
            organizationId: endpoint.organizationId,
            action: 'WEBHOOK_AUTO_DISABLED',
            resourceType: 'WebhookEndpoint',
            resourceId: endpoint.id,
            metadata: {
              url: endpoint.url,
              consecutiveFailures: newConsecutive,
              lastError: errorMessage,
            },
          },
        });
      }
    } catch {
      // Non-fatal notification failure
    }
  }

  return updatedDelivery;
}

/**
 * Dispatches an event to all active matching webhook endpoints for an organization.
 */
export async function dispatchWebhookEvent({
  db = prisma,
  organizationId,
  eventType,
  payload,
  fetchFn = safeFetch,
}) {
  const endpoints = await db.webhookEndpoint.findMany({
    where: { organizationId, isActive: true },
  });

  const matching = endpoints.filter((ep) => {
    const types = Array.isArray(ep.eventTypes) ? ep.eventTypes : [];
    return types.includes('*') || types.includes(eventType);
  });

  const deliveries = [];
  for (const endpoint of matching) {
    const delivery = await db.webhookDelivery.create({
      data: {
        organizationId,
        endpointId: endpoint.id,
        eventId: `evt_${crypto.randomUUID()}`,
        eventType,
        payload,
        status: 'PENDING',
        attemptCount: 0,
      },
    });
    const result = await deliverWebhook({ db, delivery, endpoint, fetchFn });
    deliveries.push(result);
  }

  return deliveries;
}

/**
 * Manually replays a webhook delivery (even if the endpoint was previously disabled,
 * re-enables or attempts delivery directly).
 */
export async function replayWebhookDelivery({
  db = prisma,
  organizationId,
  endpointId,
  deliveryId,
  fetchFn = safeFetch,
}) {
  const endpoint = await db.webhookEndpoint.findUnique({ where: { id: endpointId } });
  if (!endpoint || endpoint.organizationId !== organizationId) {
    throw new NotFoundError('Webhook endpoint not found');
  }

  const delivery = await db.webhookDelivery.findUnique({ where: { id: deliveryId } });
  if (
    !delivery ||
    delivery.organizationId !== organizationId ||
    delivery.endpointId !== endpointId
  ) {
    throw new NotFoundError('Webhook delivery not found');
  }

  return deliverWebhook({ db, delivery, endpoint, fetchFn });
}

/**
 * Processes all due webhook retries (used by worker scheduler).
 */
export async function processDueWebhookRetries({ db = prisma, fetchFn = safeFetch } = {}) {
  const now = new Date();
  const due = await db.webhookDelivery.findMany({
    where: {
      status: 'FAILED',
      nextRetryAt: { lte: now },
    },
  });

  const results = [];
  for (const delivery of due) {
    const endpoint = await db.webhookEndpoint.findUnique({ where: { id: delivery.endpointId } });
    if (!endpoint || !endpoint.isActive) continue;
    const updated = await deliverWebhook({ db, delivery, endpoint, fetchFn });
    results.push(updated);
  }
  return results;
}
