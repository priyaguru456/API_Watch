import crypto from 'node:crypto';
import http from 'node:http';

const INGEST_ENDPOINT = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://ingest:5001').replace(
  /\/$/,
  ''
);
const INGEST_API_KEY = process.env.APIWATCH_INGEST_KEY || 'ak_ingest_prod_demo_key';
const ENVIRONMENT = process.env.OTEL_ENVIRONMENT || 'prod';
const INTERVAL_MS = Number(process.env.DEMO_INTERVAL_MS || 5000);
const PORT = Number(process.env.PORT || 8090);

function randomHex(bytes) {
  return crypto.randomBytes(bytes).toString('hex');
}

function nowNs() {
  return BigInt(Date.now()) * 1_000_000n;
}

function kv(key, value) {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return { key, value: { intValue: String(value) } };
  }
  if (typeof value === 'boolean') {
    return { key, value: { boolValue: value } };
  }
  return { key, value: { stringValue: String(value) } };
}

export function buildDemoTelemetryBatch({ failing = false } = {}) {
  const traceId = randomHex(16);
  const gatewaySpanId = randomHex(8);
  const paymentClientSpanId = randomHex(8);
  const paymentServerSpanId = randomHex(8);
  const dbSpanId = randomHex(8);
  const extSpanId = randomHex(8);

  const t0 = nowNs();
  const dbDur = failing ? 420_000_000n : 18_000_000n;
  const extDur = failing ? 850_000_000n : 45_000_000n;
  const payDur = dbDur + extDur + 15_000_000n;
  const gwDur = payDur + 12_000_000n;

  const resourceSpans = [
    {
      resource: {
        attributes: [kv('service.name', 'api-gateway'), kv('deployment.environment', ENVIRONMENT)],
      },
      scopeSpans: [
        {
          scope: { name: 'apiwatch-demo', version: '1.0.0' },
          spans: [
            {
              traceId,
              spanId: gatewaySpanId,
              name: 'POST /checkout',
              kind: 2, // SERVER
              startTimeUnixNano: String(t0),
              endTimeUnixNano: String(t0 + gwDur),
              attributes: [
                kv('http.method', 'POST'),
                kv('http.route', '/checkout'),
                kv('http.status_code', failing ? 500 : 200),
              ],
              status: failing ? { code: 2, message: 'Upstream payment timeout' } : { code: 1 },
            },
            {
              traceId,
              spanId: paymentClientSpanId,
              parentSpanId: gatewaySpanId,
              name: 'HTTP POST payment/charge',
              kind: 3, // CLIENT
              startTimeUnixNano: String(t0 + 5_000_000n),
              endTimeUnixNano: String(t0 + 5_000_000n + payDur),
              attributes: [
                kv('peer.service', 'payment'),
                kv('http.status_code', failing ? 500 : 200),
              ],
              status: failing ? { code: 2, message: 'HTTP 500 from payment' } : { code: 1 },
            },
          ],
        },
      ],
    },
    {
      resource: {
        attributes: [kv('service.name', 'payment'), kv('deployment.environment', ENVIRONMENT)],
      },
      scopeSpans: [
        {
          scope: { name: 'apiwatch-demo', version: '1.0.0' },
          spans: [
            {
              traceId,
              spanId: paymentServerSpanId,
              parentSpanId: paymentClientSpanId,
              name: 'PaymentService.charge',
              kind: 2, // SERVER
              startTimeUnixNano: String(t0 + 8_000_000n),
              endTimeUnixNano: String(t0 + 8_000_000n + payDur),
              attributes: [
                kv('http.status_code', failing ? 500 : 200),
                kv('order.id', `ord_${randomHex(4)}`),
              ],
              status: failing ? { code: 2, message: 'Gateway timeout charging card' } : { code: 1 },
            },
            {
              traceId,
              spanId: dbSpanId,
              parentSpanId: paymentServerSpanId,
              name: 'SELECT ledger_accounts',
              kind: 3, // CLIENT
              startTimeUnixNano: String(t0 + 12_000_000n),
              endTimeUnixNano: String(t0 + 12_000_000n + dbDur),
              attributes: [
                kv('db.system', 'postgresql'),
                kv('db.statement', 'SELECT balance FROM ledger_accounts WHERE id = $1'),
              ],
              status: { code: 1 },
            },
            {
              traceId,
              spanId: extSpanId,
              parentSpanId: paymentServerSpanId,
              name: 'POST https://psp.example.com/v1/charges',
              kind: 3, // CLIENT
              startTimeUnixNano: String(t0 + 15_000_000n + dbDur),
              endTimeUnixNano: String(t0 + 15_000_000n + dbDur + extDur),
              attributes: [
                kv('http.url', 'https://psp.example.com/v1/charges'),
                kv('http.status_code', failing ? 504 : 200),
              ],
              status: failing
                ? { code: 2, message: 'PSP upstream timeout after 850ms' }
                : { code: 1 },
            },
          ],
        },
      ],
    },
  ];

  const resourceLogs = [
    {
      resource: {
        attributes: [kv('service.name', 'payment'), kv('deployment.environment', ENVIRONMENT)],
      },
      scopeLogs: [
        {
          scope: { name: 'apiwatch-demo', version: '1.0.0' },
          logRecords: [
            {
              timeUnixNano: String(t0 + 20_000_000n + dbDur),
              severityNumber: failing ? 17 : 9,
              severityText: failing ? 'ERROR' : 'INFO',
              body: {
                stringValue: failing
                  ? `Payment charge failed: upstream timeout after 850ms for order ${randomHex(4)}`
                  : `Payment charge succeeded in ${Number(payDur / 1_000_000n)}ms for order ${randomHex(4)}`,
              },
              attributes: [
                kv('http.status_code', failing ? 500 : 200),
                kv('user.email', 'demo-customer@example.com'),
              ],
              traceId,
              spanId: paymentServerSpanId,
            },
          ],
        },
      ],
    },
  ];

  return { traceId, tracesPayload: { resourceSpans }, logsPayload: { resourceLogs } };
}

async function postOtlp(path, body) {
  const res = await fetch(`${INGEST_ENDPOINT}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${INGEST_API_KEY}`,
    },
    body: JSON.stringify(body),
  });
  return res.status;
}

async function emitCycle(counter) {
  const failing = counter % 4 === 0;
  const batch = buildDemoTelemetryBatch({ failing });
  try {
    const [tStatus, lStatus] = await Promise.all([
      postOtlp('/v1/traces', batch.tracesPayload),
      postOtlp('/v1/logs', batch.logsPayload),
    ]);
    console.info(
      `[otel-demo] emitted ${failing ? 'FAILING' : 'NORMAL'} trace=${batch.traceId} traces=${tStatus} logs=${lStatus}`
    );
  } catch (err) {
    console.warn(`[otel-demo] emit failed: ${err.message}`);
  }
}

if (process.env.NODE_ENV !== 'test') {
  let count = 0;
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', emitted: count }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(PORT, () => {
    console.info(`[otel-demo] listening on :${PORT}, exporting OTLP to ${INGEST_ENDPOINT}`);
  });
  setInterval(() => {
    count++;
    emitCycle(count);
  }, INTERVAL_MS);
}
