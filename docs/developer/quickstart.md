# APIWatch Developer Quickstart

Welcome to the APIWatch Platform API (`/v1`).

## Base URL & Interactive Docs

- **Base URL**: `https://api.apiwatch.dev/v1` (local: `http://localhost:3000/v1`)
- **OpenAPI 3.1 Spec**: `GET /v1/openapi.json`
- **Interactive Explorer**: `GET /v1/docs`

## 1. Create a Service

```bash
curl -X POST http://localhost:3000/v1/services \
  -H "X-API-Key: $APIWATCH_API_KEY" \
  -H "Idempotency-Key: svc-create-001" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Payments API",
    "url": "https://api.example.com/health",
    "method": "GET",
    "environment": "prod",
    "intervalSeconds": 60
  }'
```

## 2. List Services with Cursor Pagination & ETags

```bash
curl -i "http://localhost:3000/v1/services?limit=20" \
  -H "X-API-Key: $APIWATCH_API_KEY"
```

Pass the returned `ETag` in `If-None-Match` to receive `304 Not Modified` when unchanged, and pass `pagination.nextCursor` as `?cursor=...` for the next page.

## 3. Use the Generated Typed Client

```js
import { APIWatchClient } from '@apiwatch/client';

const client = new APIWatchClient({
  baseUrl: 'http://localhost:3000/v1',
  apiKey: process.env.APIWATCH_API_KEY,
});

const { data: service } = await client.createService(
  { name: 'Checkout API', url: 'https://checkout.example.com/health' },
  { idempotencyKey: 'checkout-init-1' }
);
console.log('Created service:', service.id);
```
