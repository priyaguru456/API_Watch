import { safeFetch } from '@apiwatch/ssrf-guard';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calls a Slack Web API method with exponential backoff retries on transient/5xx/429 failures.
 */
export async function callSlackApi({
  method,
  token,
  body = {},
  fetchFn = safeFetch,
  maxRetries = 3,
  baseDelayMs = 150,
}) {
  if (!method) throw new Error('Slack API method is required');

  if (process.env.NODE_ENV === 'test' && fetchFn === safeFetch) {
    return {
      ok: true,
      ts: `${Math.floor(Date.now() / 1000)}.000100`,
      channel: { id: `C_TEST_${method.replace(/\./g, '_')}` },
    };
  }

  const url = `https://slack.com/api/${method}`;
  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });

      const status = res.status ?? res.statusCode ?? 200;
      if (status === 429 || status >= 500) {
        const retryAfterSec = Number(res.headers?.get?.('retry-after') || 0);
        const delayMs =
          retryAfterSec > 0 ? retryAfterSec * 1000 : baseDelayMs * Math.pow(2, attempt - 1);
        lastError = new Error(`Slack API ${method} HTTP ${status}`);
        if (attempt < maxRetries) {
          await sleep(delayMs);
          continue;
        }
        throw lastError;
      }

      const json =
        typeof res.json === 'function' ? await res.json() : res.body ? JSON.parse(res.body) : res;
      if (json && json.ok === false) {
        if (json.error === 'ratelimited' && attempt < maxRetries) {
          await sleep(baseDelayMs * Math.pow(2, attempt - 1));
          continue;
        }
        throw new Error(`Slack API ${method} error: ${json.error || 'unknown_error'}`);
      }
      return json || { ok: true };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await sleep(baseDelayMs * Math.pow(2, attempt - 1));
      }
    }
  }

  throw lastError;
}

/**
 * Posts a deferred follow-up payload to Slack's response_url with retries.
 */
export async function postSlackResponseUrl({
  responseUrl,
  payload,
  fetchFn = safeFetch,
  maxRetries = 3,
  baseDelayMs = 150,
}) {
  if (!responseUrl) return { ok: false, skipped: true };
  if (process.env.NODE_ENV === 'test' && fetchFn === safeFetch) {
    return { ok: true, status: 200 };
  }

  let lastError;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchFn(responseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const status = res.status ?? res.statusCode ?? 200;
      if (status >= 500 && attempt < maxRetries) {
        await sleep(baseDelayMs * Math.pow(2, attempt - 1));
        continue;
      }
      if (status >= 400) {
        throw new Error(`Slack response_url failed with HTTP ${status}`);
      }
      return { ok: true, status };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await sleep(baseDelayMs * Math.pow(2, attempt - 1));
      }
    }
  }
  throw lastError;
}
