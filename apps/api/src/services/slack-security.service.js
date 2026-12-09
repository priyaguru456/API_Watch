import crypto from 'node:crypto';

const DEFAULT_MAX_AGE_SECONDS = 300; // 5 minutes replay window

/**
 * Verifies Slack request signature (v0=HMAC-SHA256) and timestamp freshness.
 * Rejects stale or future timestamps (> 5 min) to prevent replay attacks.
 *
 * @param {object} params
 * @param {Buffer|string} params.rawBody
 * @param {string|number} params.timestampHeader
 * @param {string} params.signatureHeader
 * @param {string} params.signingSecret
 * @param {number} [params.nowSeconds]
 * @param {number} [params.maxAgeSeconds=300]
 * @returns {{ valid: boolean, reason?: string, code?: string }}
 */
export function verifySlackSignature({
  rawBody,
  timestampHeader,
  signatureHeader,
  signingSecret = process.env.SLACK_SIGNING_SECRET,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = DEFAULT_MAX_AGE_SECONDS,
}) {
  if (!signingSecret) {
    return {
      valid: false,
      code: 'MISSING_SIGNING_SECRET',
      reason: 'Slack signing secret is not configured',
    };
  }
  if (!timestampHeader || !signatureHeader) {
    return {
      valid: false,
      code: 'MISSING_HEADERS',
      reason: 'Missing Slack signature or timestamp headers',
    };
  }

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || ts <= 0) {
    return { valid: false, code: 'INVALID_TIMESTAMP', reason: 'Invalid Slack request timestamp' };
  }

  if (Math.abs(nowSeconds - ts) > maxAgeSeconds) {
    return {
      valid: false,
      code: 'REPLAY_REJECTED',
      reason: 'Slack request timestamp outside replay window',
    };
  }

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody ?? '');
  const baseString = `v0:${ts}:${bodyStr}`;
  const expectedSig = `v0=${crypto.createHmac('sha256', signingSecret).update(baseString, 'utf8').digest('hex')}`;

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const actualBuf = Buffer.from(String(signatureHeader), 'utf8');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { valid: false, code: 'INVALID_SIGNATURE', reason: 'Slack signature mismatch' };
  }

  return { valid: true };
}

/**
 * Helper to compute a valid Slack signature (useful for tests and internal signing).
 */
export function signSlackRequest({ rawBody, timestamp, signingSecret }) {
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody ?? '');
  return `v0=${crypto.createHmac('sha256', signingSecret).update(`v0:${timestamp}:${bodyStr}`, 'utf8').digest('hex')}`;
}

/**
 * Per-workspace and per-user sliding-window rate limiter for Slack webhooks/commands.
 */
export function createSlackRateLimiter({ userLimitPerMin = 30, teamLimitPerMin = 120 } = {}) {
  const userWindows = new Map();
  const teamWindows = new Map();

  function checkWindow(store, key, limit, nowMs) {
    const cutoff = nowMs - 60_000;
    const list = (store.get(key) || []).filter((t) => t > cutoff);
    if (list.length >= limit) {
      store.set(key, list);
      return { allowed: false, remaining: 0, limit };
    }
    list.push(nowMs);
    store.set(key, list);
    return { allowed: true, remaining: limit - list.length, limit };
  }

  return {
    check({ teamId = 'default', userId = 'unknown', nowMs = Date.now() } = {}) {
      const teamRes = checkWindow(teamWindows, `team:${teamId}`, teamLimitPerMin, nowMs);
      if (!teamRes.allowed) {
        return { allowed: false, scope: 'team', ...teamRes };
      }
      const userRes = checkWindow(userWindows, `user:${teamId}:${userId}`, userLimitPerMin, nowMs);
      if (!userRes.allowed) {
        return { allowed: false, scope: 'user', ...userRes };
      }
      return { allowed: true, remaining: Math.min(teamRes.remaining, userRes.remaining) };
    },
    reset() {
      userWindows.clear();
      teamWindows.clear();
    },
  };
}

/**
 * Creates a short-lived HMAC-signed token for the safe Slack user link flow.
 */
export function createSafeLinkToken({
  slackTeamId,
  slackUserId,
  organizationId,
  secret = process.env.JWT_SECRET ||
    process.env.SLACK_SIGNING_SECRET ||
    'apiwatch-slack-link-secret',
  ttlSeconds = 900,
}) {
  const payload = {
    slackTeamId,
    slackUserId,
    organizationId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

/**
 * Verifies a safe link token and returns its payload or null if invalid/expired.
 */
export function verifySafeLinkToken(
  token,
  secret = process.env.JWT_SECRET ||
    process.env.SLACK_SIGNING_SECRET ||
    'apiwatch-slack-link-secret'
) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
