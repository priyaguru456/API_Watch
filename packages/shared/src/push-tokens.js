import crypto from 'node:crypto';
import { env } from './env.js';

const PUSH_TOKEN_PURPOSE = 'push_action';
const DEFAULT_TTL_SECONDS = 15 * 60; // 15 minutes

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function resolveSigningSecret(secret) {
  return secret || process.env.JWT_SECRET || env.JWT_SECRET;
}

/**
 * Generates a short-lived HMAC-SHA256 signed token for push notification actions
 * (e.g. Acknowledge, Open) without embedding any sensitive data.
 *
 * @param {object} params
 * @param {string} params.incidentId
 * @param {string} params.organizationId
 * @param {string} [params.userId]
 * @param {'acknowledge'|'open'} [params.action='acknowledge']
 * @param {number} [params.expiresInSeconds=900]
 * @param {number} [params.nowMs]
 * @param {string} [params.secret]
 * @returns {string}
 */
export function generatePushActionToken({
  incidentId,
  organizationId,
  userId = null,
  action = 'acknowledge',
  expiresInSeconds = DEFAULT_TTL_SECONDS,
  nowMs = Date.now(),
  secret = null,
}) {
  if (!incidentId || !organizationId) {
    throw new Error('incidentId and organizationId are required for push action token');
  }

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + Math.max(1, Math.floor(expiresInSeconds));

  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'APW-PUSH' }));
  const payload = toBase64Url(
    JSON.stringify({
      purpose: PUSH_TOKEN_PURPOSE,
      incidentId,
      organizationId,
      userId,
      action,
      iat,
      exp,
      jti: crypto.randomUUID(),
    })
  );

  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac('sha256', resolveSigningSecret(secret))
    .update(signingInput)
    .digest();

  return `${signingInput}.${toBase64Url(sig)}`;
}

/**
 * Verifies a short-lived push action token signature, purpose, and expiration.
 *
 * @param {string} token
 * @param {object} [options]
 * @param {number} [options.nowMs]
 * @param {string} [options.secret]
 * @param {string} [options.expectedAction]
 * @returns {{ purpose: string, incidentId: string, organizationId: string, userId: string|null, action: string, iat: number, exp: number, jti: string }}
 */
export function verifyPushActionToken(
  token,
  { nowMs = Date.now(), secret = null, expectedAction = null } = {}
) {
  if (!token || typeof token !== 'string') {
    throw new Error('Push action token is required');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed push action token');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const signingInput = `${headerB64}.${payloadB64}`;

  const expectedSig = crypto
    .createHmac('sha256', resolveSigningSecret(secret))
    .update(signingInput)
    .digest();

  const providedSigPadded =
    sigB64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((sigB64.length + 3) % 4);
  const providedSig = Buffer.from(providedSigPadded, 'base64');

  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    throw new Error('Invalid push action token signature');
  }

  let payload;
  try {
    payload = JSON.parse(fromBase64Url(payloadB64));
  } catch {
    throw new Error('Invalid push action token payload');
  }

  if (payload.purpose !== PUSH_TOKEN_PURPOSE) {
    throw new Error('Invalid push action token purpose');
  }

  if (expectedAction && payload.action !== expectedAction) {
    throw new Error(`Invalid push action token action: expected ${expectedAction}`);
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(payload.exp) || nowSec >= payload.exp) {
    throw new Error('Push action token expired');
  }

  if (!payload.incidentId || !payload.organizationId) {
    throw new Error('Push action token missing incident or organization scope');
  }

  return payload;
}

/**
 * Builds a sanitized, secret-free Web Push notification payload for an incident.
 * Never includes secrets, tokens other than short-lived action token, PII, or stack traces.
 *
 * @param {object} params
 * @param {object} params.incident
 * @param {object} [params.service]
 * @param {string} params.ackToken
 * @param {string} [params.apiBaseUrl]
 * @param {string} [params.appBaseUrl]
 * @returns {object}
 */
export function buildSafePushPayload({
  incident,
  service = null,
  ackToken,
  apiBaseUrl = '',
  appBaseUrl = '',
}) {
  const cleanApiBase = (apiBaseUrl || '').replace(/\/+$/, '');
  const cleanAppBase = (appBaseUrl || '').replace(/\/+$/, '');
  const severity = incident?.severity || 'SEV2';
  const shortCode =
    incident?.shortCode || (incident?.id ? incident.id.slice(0, 8).toUpperCase() : 'INC');
  const serviceName = service?.name || 'Monitored Service';
  const titleText = String(incident?.title || 'Incident Detected').slice(0, 100);

  return {
    type: 'incident.alert',
    incidentId: incident.id,
    shortCode,
    severity,
    status: incident.status || 'DETECTED',
    serviceName,
    title: `[${severity}] ${shortCode}: ${titleText}`,
    body: `${serviceName} • Tap Acknowledge or Open`,
    tag: `apiwatch-incident-${incident.id}`,
    requireInteraction: severity === 'SEV1',
    timestamp: Date.now(),
    openUrl: `${cleanAppBase}/incidents/${incident.id}?mobile=1`,
    ackUrl: `${cleanApiBase}/api/v1/incidents/push-ack`,
    ackToken,
    actions: [
      { action: 'acknowledge', title: 'Acknowledge' },
      { action: 'open', title: 'Open' },
    ],
  };
}
