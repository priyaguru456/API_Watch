import zlib from 'node:zlib';

function toOtlpAnyValue(val) {
  if (typeof val === 'boolean') return { boolValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { intValue: String(val) } : { doubleValue: val };
  }
  return { stringValue: String(val) };
}

function toOtlpAttributes(obj = {}) {
  return Object.entries(obj).map(([key, value]) => ({
    key,
    value: toOtlpAnyValue(value),
  }));
}

export function buildOtlpMetricsPayload({ resourceAttributes, metrics, timestampMs = Date.now() }) {
  const timeUnixNano = (BigInt(timestampMs) * 1_000_000n).toString();
  const otlpMetrics = metrics.map((m) => {
    const dp = {
      timeUnixNano,
      asDouble: Number(m.value ?? 0),
      attributes: toOtlpAttributes(m.attributes || {}),
    };
    if (m.type === 'sum') {
      return {
        name: m.name,
        unit: m.unit || '1',
        sum: {
          dataPoints: [dp],
          aggregationTemporality: m.temporality === 'DELTA' ? 1 : 2,
          isMonotonic: m.isMonotonic !== false,
        },
      };
    }
    return {
      name: m.name,
      unit: m.unit || '1',
      gauge: {
        dataPoints: [dp],
      },
    };
  });

  return {
    resourceMetrics: [
      {
        resource: {
          attributes: toOtlpAttributes(resourceAttributes),
        },
        scopeMetrics: [
          {
            scope: { name: 'apiwatch-agent', version: '1.0.0' },
            metrics: otlpMetrics,
          },
        ],
      },
    ],
  };
}

/**
 * OTLP/HTTP Metrics Sender with bounded failure ring buffer & backoff.
 */
export class OtlpMetricSender {
  constructor({
    endpoint = 'http://localhost:5001',
    apiKey = '',
    maxBufferBatches = 100,
    gzip = true,
    fetchFn = globalThis.fetch,
  } = {}) {
    this.endpoint = endpoint.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.maxBufferBatches = maxBufferBatches;
    this.gzip = gzip;
    this.fetchFn = fetchFn;
    this.buffer = [];
    this.droppedBatches = 0;
    this.backoffUntilMs = 0;
    this.consecutiveFailures = 0;
  }

  enqueue(payload) {
    if (this.buffer.length >= this.maxBufferBatches) {
      this.buffer.shift();
      this.droppedBatches++;
    }
    this.buffer.push(payload);
  }

  async postPayload(payload) {
    const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
    const body = this.gzip ? zlib.gzipSync(jsonBuf) : jsonBuf;
    const headers = {
      'Content-Type': 'application/json',
      ...(this.gzip ? { 'Content-Encoding': 'gzip' } : {}),
      ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
    };

    const res = await this.fetchFn(`${this.endpoint}/v1/metrics`, {
      method: 'POST',
      headers,
      body,
    });

    if (!res.ok) {
      const retryAfterHeader = res.headers?.get?.('retry-after');
      const err = new Error(`OTLP ingest returned HTTP ${res.status}`);
      err.status = res.status;
      err.retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : null;
      throw err;
    }
    return res.json().catch(() => ({}));
  }

  async sendOrBuffer(payload) {
    this.enqueue(payload);
    return this.flush();
  }

  async flush() {
    if (Date.now() < this.backoffUntilMs) {
      return { sentBatches: 0, bufferedBatches: this.buffer.length, backedOff: true };
    }

    let sentBatches = 0;
    while (this.buffer.length > 0) {
      const next = this.buffer[0];
      try {
        await this.postPayload(next);
        this.buffer.shift();
        sentBatches++;
        this.consecutiveFailures = 0;
      } catch (err) {
        this.consecutiveFailures++;
        const baseBackoffMs = Math.min(60_000, 1000 * 2 ** Math.min(this.consecutiveFailures, 6));
        const retryMs = err.retryAfterSeconds ? err.retryAfterSeconds * 1000 : baseBackoffMs;
        this.backoffUntilMs = Date.now() + retryMs;
        return {
          sentBatches,
          bufferedBatches: this.buffer.length,
          error: err.message,
        };
      }
    }

    return { sentBatches, bufferedBatches: 0 };
  }
}
