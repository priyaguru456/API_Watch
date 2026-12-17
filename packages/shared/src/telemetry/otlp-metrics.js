import crypto from 'node:crypto';
import {
  ProtoReader,
  ProtoWriter,
  decodeKeyValue,
  decodeResource,
  writeKeyValue,
  kvListToObject,
  bytesToHex,
  nanoToDate,
} from './otlp-protobuf.js';

const TEMPORALITY_MAP = {
  0: 'UNSPECIFIED',
  1: 'DELTA',
  2: 'CUMULATIVE',
  AGGREGATION_TEMPORALITY_UNSPECIFIED: 'UNSPECIFIED',
  AGGREGATION_TEMPORALITY_DELTA: 'DELTA',
  AGGREGATION_TEMPORALITY_CUMULATIVE: 'CUMULATIVE',
};

/**
 * Computes a deterministic series hash from metric name and canonicalized attributes.
 * Used for per-org cardinality tracking and rollup grouping.
 */
export function computeSeriesHash(metricName, attributes = {}) {
  const keys = Object.keys(attributes || {}).sort();
  const canonical = keys.map((k) => `${k}=${String(attributes[k])}`).join('|');
  return crypto
    .createHash('sha256')
    .update(`${metricName}\0${canonical}`)
    .digest('hex')
    .slice(0, 32);
}

function decodeExemplarProto(buf) {
  const r = new ProtoReader(buf);
  const ex = {
    timeUnixNano: 0n,
    value: null,
    spanId: null,
    traceId: null,
    filteredAttributes: {},
  };
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 1) ex.timeUnixNano = r.readFixed64Big();
    else if (field === 3 && wire === 1) ex.value = r.readDouble();
    else if (field === 4 && wire === 2) ex.spanId = bytesToHex(r.readBytes());
    else if (field === 5 && wire === 2) ex.traceId = bytesToHex(r.readBytes());
    else if (field === 6 && wire === 1) ex.value = Number(r.readSfixed64Big());
    else if (field === 7 && wire === 2) {
      const kv = decodeKeyValue(r.readBytes());
      if (kv.key !== undefined) ex.filteredAttributes[kv.key] = kv.value;
    } else {
      r.skip(wire);
    }
  }
  return ex;
}

function decodeNumberDataPointProto(buf) {
  const r = new ProtoReader(buf);
  const dp = {
    startTimeUnixNano: 0n,
    timeUnixNano: 0n,
    value: null,
    exemplars: [],
    attributes: {},
  };
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 1) dp.startTimeUnixNano = r.readFixed64Big();
    else if (field === 3 && wire === 1) dp.timeUnixNano = r.readFixed64Big();
    else if (field === 4 && wire === 1) dp.value = r.readDouble();
    else if (field === 5 && wire === 2) dp.exemplars.push(decodeExemplarProto(r.readBytes()));
    else if (field === 6 && wire === 1) dp.value = Number(r.readSfixed64Big());
    else if (field === 7 && wire === 2) {
      const kv = decodeKeyValue(r.readBytes());
      if (kv.key !== undefined) dp.attributes[kv.key] = kv.value;
    } else {
      r.skip(wire);
    }
  }
  return dp;
}

function decodeHistogramDataPointProto(buf) {
  const r = new ProtoReader(buf);
  const dp = {
    startTimeUnixNano: 0n,
    timeUnixNano: 0n,
    count: 0,
    sum: 0,
    min: null,
    max: null,
    bucketCounts: [],
    explicitBounds: [],
    exemplars: [],
    attributes: {},
  };
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 1) dp.startTimeUnixNano = r.readFixed64Big();
    else if (field === 3 && wire === 1) dp.timeUnixNano = r.readFixed64Big();
    else if (field === 4 && wire === 1) dp.count = Number(r.readFixed64Big());
    else if (field === 5 && wire === 1) dp.sum = r.readDouble();
    else if (field === 6 && wire === 1) {
      dp.bucketCounts.push(Number(r.readFixed64Big()));
    } else if (field === 6 && wire === 2) {
      const packed = new ProtoReader(r.readBytes());
      while (!packed.eof()) dp.bucketCounts.push(Number(packed.readFixed64Big()));
    } else if (field === 7 && wire === 1) {
      dp.explicitBounds.push(r.readDouble());
    } else if (field === 7 && wire === 2) {
      const packed = new ProtoReader(r.readBytes());
      while (!packed.eof()) dp.explicitBounds.push(packed.readDouble());
    } else if (field === 8 && wire === 2) {
      dp.exemplars.push(decodeExemplarProto(r.readBytes()));
    } else if (field === 9 && wire === 2) {
      const kv = decodeKeyValue(r.readBytes());
      if (kv.key !== undefined) dp.attributes[kv.key] = kv.value;
    } else if (field === 11 && wire === 1) {
      dp.min = r.readDouble();
    } else if (field === 12 && wire === 1) {
      dp.max = r.readDouble();
    } else {
      r.skip(wire);
    }
  }
  return dp;
}

function decodeGaugeProto(buf) {
  const r = new ProtoReader(buf);
  const dataPoints = [];
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) dataPoints.push(decodeNumberDataPointProto(r.readBytes()));
    else r.skip(wire);
  }
  return { dataPoints };
}

function decodeSumProto(buf) {
  const r = new ProtoReader(buf);
  const dataPoints = [];
  let aggregationTemporality = 0;
  let isMonotonic = false;
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) dataPoints.push(decodeNumberDataPointProto(r.readBytes()));
    else if (field === 2 && wire === 0) aggregationTemporality = r.readVarint();
    else if (field === 3 && wire === 0) isMonotonic = Boolean(r.readVarint());
    else r.skip(wire);
  }
  return { dataPoints, aggregationTemporality, isMonotonic };
}

function decodeHistogramProto(buf) {
  const r = new ProtoReader(buf);
  const dataPoints = [];
  let aggregationTemporality = 0;
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) dataPoints.push(decodeHistogramDataPointProto(r.readBytes()));
    else if (field === 2 && wire === 0) aggregationTemporality = r.readVarint();
    else r.skip(wire);
  }
  return { dataPoints, aggregationTemporality };
}

function decodeMetricProto(buf) {
  const r = new ProtoReader(buf);
  const m = { name: '', description: '', unit: '', gauge: null, sum: null, histogram: null };
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) m.name = r.readString();
    else if (field === 2 && wire === 2) m.description = r.readString();
    else if (field === 3 && wire === 2) m.unit = r.readString();
    else if (field === 5 && wire === 2) m.gauge = decodeGaugeProto(r.readBytes());
    else if (field === 7 && wire === 2) m.sum = decodeSumProto(r.readBytes());
    else if (field === 9 && wire === 2) m.histogram = decodeHistogramProto(r.readBytes());
    else r.skip(wire);
  }
  return m;
}

function decodeScopeMetricsProto(buf) {
  const r = new ProtoReader(buf);
  const metrics = [];
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 2) metrics.push(decodeMetricProto(r.readBytes()));
    else r.skip(wire);
  }
  return { metrics };
}

function decodeResourceMetricsProto(buf) {
  const r = new ProtoReader(buf);
  let resource = { attributes: {} };
  const scopeMetrics = [];
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) resource = decodeResource(r.readBytes());
    else if (field === 2 && wire === 2) scopeMetrics.push(decodeScopeMetricsProto(r.readBytes()));
    else r.skip(wire);
  }
  return { resource, scopeMetrics };
}

function normalizeJsonAttributes(attrs) {
  if (!attrs) return {};
  if (Array.isArray(attrs)) return kvListToObject(attrs);
  if (typeof attrs === 'object') return { ...attrs };
  return {};
}

function normalizeExemplars(exemplars) {
  if (!Array.isArray(exemplars) || exemplars.length === 0) return null;
  const out = [];
  for (const ex of exemplars) {
    const val =
      ex.value !== undefined && ex.value !== null
        ? Number(ex.value)
        : ex.asDouble !== undefined
          ? Number(ex.asDouble)
          : ex.asInt !== undefined
            ? Number(ex.asInt)
            : null;
    const traceId = bytesToHex(ex.traceId) || null;
    const spanId = bytesToHex(ex.spanId) || null;
    if (!traceId && val === null) continue;
    out.push({
      traceId,
      spanId,
      value: val,
      ts: nanoToDate(ex.timeUnixNano).toISOString(),
      filteredAttributes: normalizeJsonAttributes(ex.filteredAttributes),
    });
  }
  return out.length > 0 ? out : null;
}

function normalizeNumberValue(dp) {
  if (dp.value !== undefined && dp.value !== null) return Number(dp.value);
  if (dp.asDouble !== undefined && dp.asDouble !== null) return Number(dp.asDouble);
  if (dp.asInt !== undefined && dp.asInt !== null) return Number(dp.asInt);
  return 0;
}

function normalizeMetricsFromResourceMetrics(resourceMetrics, defaultEnv = 'prod') {
  const points = [];
  for (const rm of resourceMetrics || []) {
    const resAttrs = normalizeJsonAttributes(rm.resource?.attributes);
    const serviceName = String(resAttrs['service.name'] || 'unknown');
    const hostFromRes = resAttrs['host.name'] ? String(resAttrs['host.name']) : null;
    const environment = String(resAttrs['deployment.environment'] || defaultEnv || 'prod');

    const scopes = rm.scopeMetrics || rm.instrumentationLibraryMetrics || [];
    for (const sm of scopes) {
      for (const m of sm.metrics || []) {
        const metricName = String(m.name || '').trim();
        if (!metricName) continue;
        const unit = m.unit ? String(m.unit) : null;

        const pushPoint = (metricType, dp, extra = {}) => {
          const dpAttrs = normalizeJsonAttributes(dp.attributes);
          const mergedAttrs = { ...resAttrs, ...dpAttrs };
          const host = mergedAttrs['host.name']
            ? String(mergedAttrs['host.name'])
            : mergedAttrs.host
              ? String(mergedAttrs.host)
              : hostFromRes;
          const ptService = String(mergedAttrs['service.name'] || serviceName);
          const ptEnv = String(mergedAttrs['deployment.environment'] || environment);

          points.push({
            ts: nanoToDate(dp.timeUnixNano),
            metricName,
            metricType,
            unit,
            host,
            serviceName: ptService,
            environment: ptEnv,
            value: extra.value ?? null,
            isMonotonic: extra.isMonotonic ?? null,
            temporality: extra.temporality ?? null,
            histogramData: extra.histogramData ?? null,
            exemplars: normalizeExemplars(dp.exemplars),
            attributes: mergedAttrs,
            seriesHash: computeSeriesHash(metricName, mergedAttrs),
          });
        };

        if (m.gauge?.dataPoints) {
          for (const dp of m.gauge.dataPoints) {
            pushPoint('GAUGE', dp, { value: normalizeNumberValue(dp) });
          }
        }
        if (m.sum?.dataPoints) {
          const temporality = TEMPORALITY_MAP[m.sum.aggregationTemporality] || 'CUMULATIVE';
          const isMonotonic = Boolean(m.sum.isMonotonic);
          for (const dp of m.sum.dataPoints) {
            pushPoint('SUM', dp, {
              value: normalizeNumberValue(dp),
              isMonotonic,
              temporality,
            });
          }
        }
        if (m.histogram?.dataPoints) {
          const temporality = TEMPORALITY_MAP[m.histogram.aggregationTemporality] || 'CUMULATIVE';
          for (const dp of m.histogram.dataPoints) {
            const bucketCounts = Array.isArray(dp.bucketCounts)
              ? dp.bucketCounts.map((c) => Number(c))
              : [];
            const explicitBounds = Array.isArray(dp.explicitBounds)
              ? dp.explicitBounds.map((b) => Number(b))
              : [];
            const count =
              dp.count !== undefined
                ? Number(dp.count)
                : bucketCounts.reduce((acc, c) => acc + c, 0);
            const sum = dp.sum !== undefined ? Number(dp.sum) : 0;
            const min = dp.min !== undefined && dp.min !== null ? Number(dp.min) : null;
            const max = dp.max !== undefined && dp.max !== null ? Number(dp.max) : null;
            const avg = count > 0 ? sum / count : 0;

            pushPoint('HISTOGRAM', dp, {
              value: avg,
              temporality,
              histogramData: {
                count,
                sum,
                min,
                max,
                bucketCounts,
                explicitBounds,
              },
            });
          }
        }
      }
    }
  }
  return points;
}

/**
 * Decodes an OTLP/HTTP Metrics payload (JSON object/buffer or binary Protobuf Buffer).
 * Supports Gauge, Sum, and Histogram (with Exemplars).
 */
export function decodeOtlpMetrics(payload, { isProtobuf = false, defaultEnv = 'prod' } = {}) {
  if (isProtobuf) {
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    const r = new ProtoReader(buf);
    const resourceMetrics = [];
    while (!r.eof()) {
      const tag = r.readVarint();
      const field = tag >>> 3;
      const wire = tag & 7;
      if (field === 1 && wire === 2) {
        resourceMetrics.push(decodeResourceMetricsProto(r.readBytes()));
      } else {
        r.skip(wire);
      }
    }
    return normalizeMetricsFromResourceMetrics(resourceMetrics, defaultEnv);
  }

  const obj =
    typeof payload === 'string' || Buffer.isBuffer(payload)
      ? JSON.parse(payload.toString())
      : payload;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.resourceMetrics)) {
    throw new Error('Invalid OTLP JSON metrics payload: missing resourceMetrics array');
  }
  return normalizeMetricsFromResourceMetrics(obj.resourceMetrics, defaultEnv);
}

function writeDouble(w, fieldNumber, val) {
  w.writeTag(fieldNumber, 1);
  const b = Buffer.allocUnsafe(8);
  b.writeDoubleLE(Number(val), 0);
  w.chunks.push(b);
}

function writeExemplarProto(w, fieldNumber, ex) {
  w.writeSubmessage(fieldNumber, (ew) => {
    for (const [k, v] of Object.entries(ex.filteredAttributes || {})) {
      writeKeyValue(ew, 7, k, v);
    }
    const tsNano = BigInt(ex.timeUnixNano || BigInt(Date.now()) * 1_000_000n);
    ew.writeFixed64Big(2, tsNano);
    writeDouble(ew, 3, ex.value ?? 0);
    if (ex.spanId) ew.writeBytes(4, Buffer.from(ex.spanId, 'hex'));
    if (ex.traceId) ew.writeBytes(5, Buffer.from(ex.traceId, 'hex'));
  });
}

function writeNumberDataPointProto(w, fieldNumber, dp) {
  w.writeSubmessage(fieldNumber, (dw) => {
    for (const [k, v] of Object.entries(dp.attributes || {})) {
      writeKeyValue(dw, 7, k, v);
    }
    const tsNano = BigInt(dp.timeUnixNano || BigInt(Date.now()) * 1_000_000n);
    dw.writeFixed64Big(3, tsNano);
    writeDouble(dw, 4, dp.value ?? 0);
    for (const ex of dp.exemplars || []) {
      writeExemplarProto(dw, 5, ex);
    }
  });
}

function writeHistogramDataPointProto(w, fieldNumber, dp) {
  w.writeSubmessage(fieldNumber, (hw) => {
    for (const [k, v] of Object.entries(dp.attributes || {})) {
      writeKeyValue(hw, 9, k, v);
    }
    const tsNano = BigInt(dp.timeUnixNano || BigInt(Date.now()) * 1_000_000n);
    hw.writeFixed64Big(3, tsNano);
    hw.writeFixed64Big(4, BigInt(dp.count || 0));
    writeDouble(hw, 5, dp.sum || 0);
    for (const c of dp.bucketCounts || []) {
      hw.writeFixed64Big(6, BigInt(c));
    }
    for (const b of dp.explicitBounds || []) {
      writeDouble(hw, 7, b);
    }
    for (const ex of dp.exemplars || []) {
      writeExemplarProto(hw, 8, ex);
    }
    if (dp.min !== undefined && dp.min !== null) writeDouble(hw, 11, dp.min);
    if (dp.max !== undefined && dp.max !== null) writeDouble(hw, 12, dp.max);
  });
}

/**
 * Encodes metrics into OTLP binary Protobuf ExportMetricsServiceRequest.
 */
export function encodeOtlpMetricsProtobuf({
  serviceName = 'test-service',
  hostName = 'host-1',
  environment = 'prod',
  metrics = [],
}) {
  const root = new ProtoWriter();
  root.writeSubmessage(1, (rm) => {
    rm.writeSubmessage(1, (res) => {
      writeKeyValue(res, 1, 'service.name', serviceName);
      writeKeyValue(res, 1, 'host.name', hostName);
      writeKeyValue(res, 1, 'deployment.environment', environment);
    });
    rm.writeSubmessage(2, (sm) => {
      for (const m of metrics) {
        sm.writeSubmessage(2, (mw) => {
          mw.writeString(1, m.name);
          if (m.unit) mw.writeString(3, m.unit);
          if (m.type === 'gauge') {
            mw.writeSubmessage(5, (gw) => {
              for (const dp of m.dataPoints || []) writeNumberDataPointProto(gw, 1, dp);
            });
          } else if (m.type === 'sum') {
            mw.writeSubmessage(7, (sw) => {
              for (const dp of m.dataPoints || []) writeNumberDataPointProto(sw, 1, dp);
              sw.writeTag(2, 0);
              sw.writeVarintBig(m.temporality === 'DELTA' ? 1 : 2);
              sw.writeTag(3, 0);
              sw.writeVarintBig(m.isMonotonic ? 1 : 0);
            });
          } else if (m.type === 'histogram') {
            mw.writeSubmessage(9, (hw) => {
              for (const dp of m.dataPoints || []) writeHistogramDataPointProto(hw, 1, dp);
              hw.writeTag(2, 0);
              hw.writeVarintBig(m.temporality === 'DELTA' ? 1 : 2);
            });
          }
        });
      }
    });
  });
  return root.finish();
}
