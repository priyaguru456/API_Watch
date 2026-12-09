# Outgoing Webhooks Guide

APIWatch delivers real-time events (`service.created`, `service.updated`, `incident.acknowledged`, `incident.resolved`, `deployment.created`, etc.) to your HTTPS endpoints.

## Security & SSRF Protection

All target URLs are validated through `@apiwatch/ssrf-guard` on registration, update, and every delivery attempt. Private/loopback IPs and link-local metadata endpoints are blocked.

> **Test-only loopback flag**: Integration tests targeting a local mock receiver may set `SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST=true` (or pass `allowLoopbackInTest: true`) when `NODE_ENV !== 'production'`. Setting this flag in `NODE_ENV=production` throws an `SSRF_MISCONFIGURED` error.

## Verifying Signatures (HMAC-SHA256)

Every delivery includes:

- `X-APIWatch-Timestamp`: Unix timestamp in seconds
- `X-APIWatch-Signature`: `t=<timestamp>,v1=<hex_sig>[,v1=<hex_secondary_sig>]`
- `X-APIWatch-Event`: Event type
- `X-APIWatch-Delivery`: Delivery ID

When rotating secrets (`POST /v1/webhooks/:id/rotate-secret`), APIWatch signs payloads with **both** active secrets simultaneously so you can deploy the new secret before retiring the old one.

### Node.js Verification Example

```js
import crypto from 'node:crypto';

export function verifyWebhookSignature(rawBody, signatureHeader, secret, toleranceSeconds = 300) {
  const parts = signatureHeader.split(',').map((p) => p.trim());
  const tPart = parts.find((p) => p.startsWith('t='));
  const sigs = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!tPart || sigs.length === 0) return false;

  const timestamp = Number(tPart.slice(2));
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > toleranceSeconds) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');

  return sigs.some((sig) => {
    if (sig.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  });
}
```

## Retries, Auto-Disable & Replay

- Failed deliveries retry with exponential backoff (`1m`, `5m`, `15m`, `1h`, `3h`, `6h`, `12h`) for up to **24 hours**.
- After **5 consecutive failures**, the endpoint is automatically disabled (`isActive: false`) and a notification event is emitted.
- Inspect request/response summaries via `GET /v1/webhooks/:id/deliveries` and manually replay any delivery via `POST /v1/webhooks/:id/deliveries/:deliveryId/replay`.
