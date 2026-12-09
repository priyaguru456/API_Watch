# OpenTelemetry SDK Integration Guide for APIWatch

APIWatch accepts standard **OTLP/HTTP** telemetry (`application/x-protobuf` and `application/json`, with optional `gzip` compression) at:

- `POST http://<ingest-host>:5001/v1/traces`
- `POST http://<ingest-host>:5001/v1/logs`

## 1. Create a Scoped Ingest API Key

Generate an organization- and environment-scoped ingest key from **Settings** or via the API:

```bash
curl -X POST http://localhost:3001/api/v1/telemetry/ingest-keys \
  -H "Authorization: Bearer <YOUR_USER_JWT>" \
  -H "X-Organization-Id: <ORG_ID>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "prod-checkout-otel",
    "environment": "prod",
    "scopes": ["logs:write", "traces:write"]
  }'
```

The returned `rawKey` (e.g., `ak_ingest_prod_...`) is hashed at rest with SHA-256 and shown once.

## 2. Configure Any OpenTelemetry SDK

Set the standard OpenTelemetry environment variables:

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT="http://localhost:5001"
export OTEL_EXPORTER_OTLP_PROTOCOL="http/protobuf"   # or http/json
export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer ak_ingest_prod_..."
export OTEL_SERVICE_NAME="payment"
export OTEL_RESOURCE_ATTRIBUTES="deployment.environment=prod"
```

### Node.js (`@opentelemetry/sdk-node`)

```js
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';

const sdk = new NodeSDK({
  serviceName: 'payment',
  traceExporter: new OTLPTraceExporter({
    url: 'http://localhost:5001/v1/traces',
    headers: { Authorization: `Bearer ${process.env.APIWATCH_INGEST_KEY}` },
  }),
});
sdk.start();
```

### Python (`opentelemetry-sdk`)

```bash
opentelemetry-instrument \
  --traces_exporter otlp \
  --logs_exporter otlp \
  --exporter_otlp_endpoint http://localhost:5001 \
  --exporter_otlp_headers "Authorization=Bearer ak_ingest_prod_..." \
  python app.py
```

### OpenTelemetry Collector (`otel-collector-config.yaml`)

```yaml
exporters:
  otlphttp/apiwatch:
    endpoint: http://ingest:5001
    headers:
      Authorization: 'Bearer ${APIWATCH_INGEST_KEY}'
    compression: gzip
```

## 3. Sensitive Data Scrubbing & Quotas

Before buffering in Redis Streams and batch-inserting into partitioned Postgres tables (`logs`, `spans`), `apps/ingest` automatically scrubs:

- Sensitive headers (`Authorization`, `Cookie`, `Set-Cookie`, `X-Api-Key`)
- Emails, Bearer/JWT tokens, 64-char hex keys
- Luhn-validated credit/debit card numbers
- Custom per-organization regex `ScrubbingRule`s

Under load or quota exhaustion:

- `429 Too Many Requests` + `Retry-After` when daily `eventsPerDay` or `bytesPerDay` plan quota is exceeded.
- `503 Service Unavailable` + `Retry-After` when Redis stream backpressure is active.

## 4. Query Language Reference

Search logs and traces in **Logs Explorer** or **Traces** using AST-compiled parameterized queries:

```text
service=payment AND level>=ERROR AND attr.http.status_code=500 AND text:'timeout'
(service=api-gateway OR service=payment) AND duration>250ms AND status=ERROR
```

## 5. Running the Docker Compose Demo

```bash
docker compose up -d postgres redis ingest otel-demo
```

`otel-demo` emits normal and failing multi-service traces (`api-gateway` -> `payment` -> PostgreSQL + external PSP) and correlated error logs every 5 seconds.
