/**
 * Zero-dependency OTLP/HTTP Protobuf & JSON Decoder/Encoder
 * Supports:
 *   - opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest
 *   - opentelemetry.proto.collector.logs.v1.ExportLogsServiceRequest
 *
 * Normalizes both JSON and binary Protobuf payloads into unified internal
 * spans[] and logs[] representations.
 */

const SPAN_KIND_MAP = {
  0: 'UNSPECIFIED',
  1: 'INTERNAL',
  2: 'SERVER',
  3: 'CLIENT',
  4: 'PRODUCER',
  5: 'CONSUMER',
  SPAN_KIND_UNSPECIFIED: 'UNSPECIFIED',
  SPAN_KIND_INTERNAL: 'INTERNAL',
  SPAN_KIND_SERVER: 'SERVER',
  SPAN_KIND_CLIENT: 'CLIENT',
  SPAN_KIND_PRODUCER: 'PRODUCER',
  SPAN_KIND_CONSUMER: 'CONSUMER',
};

const STATUS_CODE_MAP = {
  0: 'UNSET',
  1: 'OK',
  2: 'ERROR',
  STATUS_CODE_UNSET: 'UNSET',
  STATUS_CODE_OK: 'OK',
  STATUS_CODE_ERROR: 'ERROR',
};

function severityNumberToLevel(num, text) {
  if (text && typeof text === 'string' && text.trim()) {
    const upper = text.trim().toUpperCase();
    if (
      ['TRACE', 'DEBUG', 'INFO', 'WARN', 'WARNING', 'ERROR', 'FATAL', 'CRITICAL'].includes(upper)
    ) {
      return upper === 'WARNING' ? 'WARN' : upper === 'CRITICAL' ? 'FATAL' : upper;
    }
  }
  const n = Number(num || 0);
  if (n >= 21) return 'FATAL';
  if (n >= 17) return 'ERROR';
  if (n >= 13) return 'WARN';
  if (n >= 9) return 'INFO';
  if (n >= 5) return 'DEBUG';
  if (n >= 1) return 'TRACE';
  return 'INFO';
}

export function bytesToHex(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    // Could be hex or base64 in OTLP/JSON
    if (/^[0-9a-fA-F]{16,32}$/.test(val)) return val.toLowerCase();
    try {
      const buf = Buffer.from(val, 'base64');
      if (buf.length === 8 || buf.length === 16) return buf.toString('hex');
    } catch {
      // ignore
    }
    return val;
  }
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
    if (val.length === 0) return null;
    return Buffer.from(val).toString('hex');
  }
  return null;
}

export function nanoToDate(nano) {
  if (nano === undefined || nano === null || nano === 0 || nano === '0') {
    return new Date();
  }
  try {
    const ms = Number(BigInt(nano) / 1_000_000n);
    if (!Number.isFinite(ms) || ms <= 0) return new Date();
    return new Date(ms);
  } catch {
    return new Date();
  }
}

function unwrapAnyValue(anyVal) {
  if (anyVal === null || anyVal === undefined) return null;
  if (typeof anyVal !== 'object') return anyVal;
  if ('stringValue' in anyVal) return anyVal.stringValue;
  if ('boolValue' in anyVal) return Boolean(anyVal.boolValue);
  if ('intValue' in anyVal) return Number(anyVal.intValue);
  if ('doubleValue' in anyVal) return Number(anyVal.doubleValue);
  if ('bytesValue' in anyVal) return bytesToHex(anyVal.bytesValue);
  if ('arrayValue' in anyVal) {
    return (anyVal.arrayValue?.values || []).map(unwrapAnyValue);
  }
  if ('kvlistValue' in anyVal) {
    return kvListToObject(anyVal.kvlistValue?.values || []);
  }
  return anyVal;
}

export function kvListToObject(kvList) {
  const out = {};
  if (!Array.isArray(kvList)) return out;
  for (const kv of kvList) {
    if (kv && typeof kv.key === 'string') {
      out[kv.key] = unwrapAnyValue(kv.value);
    }
  }
  return out;
}

// ============================================================================
// Low-level Protobuf Wire Reader & Writer (Wire Types 0, 1, 2, 5)
// ============================================================================

export class ProtoReader {
  constructor(buf, start = 0, end = buf.length) {
    this.buf = buf;
    this.pos = start;
    this.end = end;
  }
  eof() {
    return this.pos >= this.end;
  }
  readVarintBig() {
    let result = 0n;
    let shift = 0n;
    while (this.pos < this.end) {
      const byte = this.buf[this.pos++];
      result |= BigInt(byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return result;
      shift += 7n;
      if (shift > 70n) throw new Error('Malformed protobuf varint');
    }
    throw new Error('Truncated protobuf varint');
  }
  readVarint() {
    return Number(this.readVarintBig());
  }
  readFixed64Big() {
    if (this.pos + 8 > this.end) throw new Error('Truncated protobuf fixed64');
    const val = this.buf.readBigUInt64LE(this.pos);
    this.pos += 8;
    return val;
  }
  readSfixed64Big() {
    if (this.pos + 8 > this.end) throw new Error('Truncated protobuf sfixed64');
    const val = this.buf.readBigInt64LE(this.pos);
    this.pos += 8;
    return val;
  }
  readDouble() {
    if (this.pos + 8 > this.end) throw new Error('Truncated protobuf double');
    const val = this.buf.readDoubleLE(this.pos);
    this.pos += 8;
    return val;
  }
  readFixed32() {
    if (this.pos + 4 > this.end) throw new Error('Truncated protobuf fixed32');
    const val = this.buf.readUInt32LE(this.pos);
    this.pos += 4;
    return val;
  }
  readBytes() {
    const len = this.readVarint();
    if (len < 0 || this.pos + len > this.end) {
      throw new Error('Truncated protobuf length-delimited field');
    }
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice;
  }
  readString() {
    return this.readBytes().toString('utf8');
  }
  skip(wireType) {
    if (wireType === 0) this.readVarintBig();
    else if (wireType === 1) this.pos += 8;
    else if (wireType === 2) {
      const len = this.readVarint();
      this.pos += len;
    } else if (wireType === 5) this.pos += 4;
    else throw new Error(`Unsupported protobuf wire type: ${wireType}`);
    if (this.pos > this.end) throw new Error('Protobuf skip out of bounds');
  }
}

export class ProtoWriter {
  constructor() {
    this.chunks = [];
  }
  writeVarintBig(val) {
    let v = BigInt.asUintN(64, BigInt(val));
    const bytes = [];
    while (v >= 0x80n) {
      bytes.push(Number(v & 0x7fn) | 0x80);
      v >>= 7n;
    }
    bytes.push(Number(v));
    this.chunks.push(Buffer.from(bytes));
  }
  writeTag(fieldNumber, wireType) {
    this.writeVarintBig((fieldNumber << 3) | wireType);
  }
  writeFixed64Big(fieldNumber, val) {
    this.writeTag(fieldNumber, 1);
    const b = Buffer.allocUnsafe(8);
    b.writeBigUInt64LE(BigInt(val), 0);
    this.chunks.push(b);
  }
  writeBytes(fieldNumber, buf) {
    if (!buf || buf.length === 0) return;
    this.writeTag(fieldNumber, 2);
    this.writeVarintBig(buf.length);
    this.chunks.push(Buffer.from(buf));
  }
  writeString(fieldNumber, str) {
    if (str === undefined || str === null || str === '') return;
    this.writeBytes(fieldNumber, Buffer.from(String(str), 'utf8'));
  }
  writeSubmessage(fieldNumber, fn) {
    const sub = new ProtoWriter();
    fn(sub);
    const buf = sub.finish();
    this.writeTag(fieldNumber, 2);
    this.writeVarintBig(buf.length);
    this.chunks.push(buf);
  }
  finish() {
    return Buffer.concat(this.chunks);
  }
}

// ============================================================================
// Protobuf Message Decoders
// ============================================================================

function decodeAnyValue(buf) {
  const r = new ProtoReader(buf);
  let result = null;
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) result = r.readString();
    else if (field === 2 && wire === 0) result = Boolean(r.readVarint());
    else if (field === 3 && wire === 0) result = Number(BigInt.asIntN(64, r.readVarintBig()));
    else if (field === 4 && wire === 1) result = r.readDouble();
    else if (field === 5 && wire === 2) result = decodeArrayValue(r.readBytes());
    else if (field === 6 && wire === 2) result = decodeKvList(r.readBytes());
    else if (field === 7 && wire === 2) result = Buffer.from(r.readBytes()).toString('hex');
    else r.skip(wire);
  }
  return result;
}

function decodeArrayValue(buf) {
  const r = new ProtoReader(buf);
  const arr = [];
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) arr.push(decodeAnyValue(r.readBytes()));
    else r.skip(wire);
  }
  return arr;
}

function decodeKvList(buf) {
  const r = new ProtoReader(buf);
  const obj = {};
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) {
      const kv = decodeKeyValue(r.readBytes());
      if (kv.key !== undefined) obj[kv.key] = kv.value;
    } else r.skip(wire);
  }
  return obj;
}

export function decodeKeyValue(buf) {
  const r = new ProtoReader(buf);
  let key;
  let value = null;
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) key = r.readString();
    else if (field === 2 && wire === 2) value = decodeAnyValue(r.readBytes());
    else r.skip(wire);
  }
  return { key, value };
}

export function decodeResource(buf) {
  const r = new ProtoReader(buf);
  const attributes = {};
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) {
      const kv = decodeKeyValue(r.readBytes());
      if (kv.key !== undefined) attributes[kv.key] = kv.value;
    } else r.skip(wire);
  }
  return { attributes };
}

function decodeSpanEvent(buf) {
  const r = new ProtoReader(buf);
  const ev = { name: '', timeUnixNano: 0n, attributes: {} };
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 1) ev.timeUnixNano = r.readFixed64Big();
    else if (field === 2 && wire === 2) ev.name = r.readString();
    else if (field === 3 && wire === 2) {
      const kv = decodeKeyValue(r.readBytes());
      if (kv.key !== undefined) ev.attributes[kv.key] = kv.value;
    } else r.skip(wire);
  }
  return ev;
}

function decodeSpanStatus(buf) {
  const r = new ProtoReader(buf);
  const status = { message: null, code: 0 };
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 2) status.message = r.readString();
    else if (field === 3 && wire === 0) status.code = r.readVarint();
    else r.skip(wire);
  }
  return status;
}

function decodeSpan(buf) {
  const r = new ProtoReader(buf);
  const span = {
    traceId: null,
    spanId: null,
    parentSpanId: null,
    name: '',
    kind: 0,
    startTimeUnixNano: 0n,
    endTimeUnixNano: 0n,
    attributes: {},
    events: [],
    status: { code: 0, message: null },
  };
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) span.traceId = bytesToHex(r.readBytes());
    else if (field === 2 && wire === 2) span.spanId = bytesToHex(r.readBytes());
    else if (field === 4 && wire === 2) span.parentSpanId = bytesToHex(r.readBytes());
    else if (field === 5 && wire === 2) span.name = r.readString();
    else if (field === 6 && wire === 0) span.kind = r.readVarint();
    else if (field === 7 && wire === 1) span.startTimeUnixNano = r.readFixed64Big();
    else if (field === 8 && wire === 1) span.endTimeUnixNano = r.readFixed64Big();
    else if (field === 9 && wire === 2) {
      const kv = decodeKeyValue(r.readBytes());
      if (kv.key !== undefined) span.attributes[kv.key] = kv.value;
    } else if (field === 11 && wire === 2) span.events.push(decodeSpanEvent(r.readBytes()));
    else if (field === 15 && wire === 2) span.status = decodeSpanStatus(r.readBytes());
    else r.skip(wire);
  }
  return span;
}

function decodeScopeSpans(buf) {
  const r = new ProtoReader(buf);
  const spans = [];
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 2) spans.push(decodeSpan(r.readBytes()));
    else r.skip(wire);
  }
  return { spans };
}

function decodeResourceSpans(buf) {
  const r = new ProtoReader(buf);
  let resource = { attributes: {} };
  const scopeSpans = [];
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) resource = decodeResource(r.readBytes());
    else if (field === 2 && wire === 2) scopeSpans.push(decodeScopeSpans(r.readBytes()));
    else r.skip(wire);
  }
  return { resource, scopeSpans };
}

function decodeLogRecord(buf) {
  const r = new ProtoReader(buf);
  const rec = {
    timeUnixNano: 0n,
    observedTimeUnixNano: 0n,
    severityNumber: 0,
    severityText: '',
    body: null,
    attributes: {},
    traceId: null,
    spanId: null,
  };
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 1) rec.timeUnixNano = r.readFixed64Big();
    else if (field === 11 && wire === 1) rec.observedTimeUnixNano = r.readFixed64Big();
    else if (field === 2 && wire === 0) rec.severityNumber = r.readVarint();
    else if (field === 3 && wire === 2) rec.severityText = r.readString();
    else if (field === 5 && wire === 2) rec.body = decodeAnyValue(r.readBytes());
    else if (field === 6 && wire === 2) {
      const kv = decodeKeyValue(r.readBytes());
      if (kv.key !== undefined) rec.attributes[kv.key] = kv.value;
    } else if (field === 9 && wire === 2) rec.traceId = bytesToHex(r.readBytes());
    else if (field === 10 && wire === 2) rec.spanId = bytesToHex(r.readBytes());
    else r.skip(wire);
  }
  return rec;
}

function decodeScopeLogs(buf) {
  const r = new ProtoReader(buf);
  const logRecords = [];
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 2) logRecords.push(decodeLogRecord(r.readBytes()));
    else r.skip(wire);
  }
  return { logRecords };
}

function decodeResourceLogs(buf) {
  const r = new ProtoReader(buf);
  let resource = { attributes: {} };
  const scopeLogs = [];
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) resource = decodeResource(r.readBytes());
    else if (field === 2 && wire === 2) scopeLogs.push(decodeScopeLogs(r.readBytes()));
    else r.skip(wire);
  }
  return { resource, scopeLogs };
}

// ============================================================================
// Normalization to Internal Spans & Logs
// ============================================================================

function normalizeSpansFromResourceSpans(resourceSpansList, defaultEnv = 'prod') {
  const spans = [];
  for (const rs of resourceSpansList || []) {
    const resAttrs = Array.isArray(rs.resource?.attributes)
      ? kvListToObject(rs.resource.attributes)
      : rs.resource?.attributes || {};

    const serviceName = String(resAttrs['service.name'] || 'unknown-service');
    const environment = String(
      resAttrs['deployment.environment'] ||
        resAttrs['deployment.environment.name'] ||
        resAttrs['env'] ||
        defaultEnv
    );

    const scopeList = rs.scopeSpans || rs.instrumentationLibrarySpans || [];
    for (const ss of scopeList) {
      for (const rawSpan of ss.spans || []) {
        const traceId = bytesToHex(rawSpan.traceId);
        const spanId = bytesToHex(rawSpan.spanId);
        if (!traceId || !spanId) continue;

        const startNano = BigInt(rawSpan.startTimeUnixNano || 0);
        const endNano = BigInt(rawSpan.endTimeUnixNano || startNano);
        const durationNs = endNano >= startNano ? endNano - startNano : 0n;

        const spanAttrs = Array.isArray(rawSpan.attributes)
          ? kvListToObject(rawSpan.attributes)
          : rawSpan.attributes || {};

        const mergedAttrs = { ...resAttrs, ...spanAttrs };
        const events = (rawSpan.events || []).map((ev) => ({
          name: ev.name || '',
          ts: nanoToDate(ev.timeUnixNano).toISOString(),
          attributes: Array.isArray(ev.attributes)
            ? kvListToObject(ev.attributes)
            : ev.attributes || {},
        }));

        spans.push({
          traceId,
          spanId,
          parentSpanId: bytesToHex(rawSpan.parentSpanId) || null,
          name: String(rawSpan.name || 'unnamed-span'),
          kind: SPAN_KIND_MAP[rawSpan.kind] || 'INTERNAL',
          serviceName,
          environment,
          startTs: nanoToDate(startNano),
          durationNs,
          statusCode: STATUS_CODE_MAP[rawSpan.status?.code] || 'UNSET',
          statusMessage: rawSpan.status?.message || null,
          attributes: mergedAttrs,
          events,
        });
      }
    }
  }
  return spans;
}

function normalizeLogsFromResourceLogs(resourceLogsList, defaultEnv = 'prod') {
  const logs = [];
  for (const rl of resourceLogsList || []) {
    const resAttrs = Array.isArray(rl.resource?.attributes)
      ? kvListToObject(rl.resource.attributes)
      : rl.resource?.attributes || {};

    const serviceName = String(resAttrs['service.name'] || 'unknown-service');
    const environment = String(
      resAttrs['deployment.environment'] ||
        resAttrs['deployment.environment.name'] ||
        resAttrs['env'] ||
        defaultEnv
    );

    const scopeList = rl.scopeLogs || rl.instrumentationLibraryLogs || [];
    for (const sl of scopeList) {
      for (const rec of sl.logRecords || []) {
        const tsNano =
          rec.timeUnixNano && BigInt(rec.timeUnixNano) > 0n
            ? rec.timeUnixNano
            : rec.observedTimeUnixNano;

        const bodyVal =
          rec.body &&
          typeof rec.body === 'object' &&
          ('stringValue' in rec.body || 'kvlistValue' in rec.body)
            ? unwrapAnyValue(rec.body)
            : rec.body;

        const message =
          bodyVal === null || bodyVal === undefined
            ? ''
            : typeof bodyVal === 'string'
              ? bodyVal
              : JSON.stringify(bodyVal);

        const recAttrs = Array.isArray(rec.attributes)
          ? kvListToObject(rec.attributes)
          : rec.attributes || {};

        logs.push({
          ts: nanoToDate(tsNano),
          serviceName: String(recAttrs['service.name'] || serviceName),
          environment: String(recAttrs['deployment.environment'] || environment),
          level: severityNumberToLevel(rec.severityNumber, rec.severityText),
          message,
          attributes: { ...resAttrs, ...recAttrs },
          traceId: bytesToHex(rec.traceId) || null,
          spanId: bytesToHex(rec.spanId) || null,
        });
      }
    }
  }
  return logs;
}

/**
 * Decodes an OTLP/HTTP Trace payload (JSON object or Protobuf Buffer).
 */
export function decodeOtlpTraces(payload, { isProtobuf = false, defaultEnv = 'prod' } = {}) {
  if (isProtobuf) {
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    const r = new ProtoReader(buf);
    const resourceSpans = [];
    while (!r.eof()) {
      const tag = r.readVarint();
      const field = tag >>> 3;
      const wire = tag & 7;
      if (field === 1 && wire === 2) {
        resourceSpans.push(decodeResourceSpans(r.readBytes()));
      } else {
        r.skip(wire);
      }
    }
    return normalizeSpansFromResourceSpans(resourceSpans, defaultEnv);
  }

  const obj =
    typeof payload === 'string' || Buffer.isBuffer(payload)
      ? JSON.parse(payload.toString())
      : payload;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.resourceSpans)) {
    throw new Error('Invalid OTLP JSON trace payload: missing resourceSpans array');
  }
  return normalizeSpansFromResourceSpans(obj.resourceSpans, defaultEnv);
}

/**
 * Decodes an OTLP/HTTP Logs payload (JSON object or Protobuf Buffer).
 */
export function decodeOtlpLogs(payload, { isProtobuf = false, defaultEnv = 'prod' } = {}) {
  if (isProtobuf) {
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    const r = new ProtoReader(buf);
    const resourceLogs = [];
    while (!r.eof()) {
      const tag = r.readVarint();
      const field = tag >>> 3;
      const wire = tag & 7;
      if (field === 1 && wire === 2) {
        resourceLogs.push(decodeResourceLogs(r.readBytes()));
      } else {
        r.skip(wire);
      }
    }
    return normalizeLogsFromResourceLogs(resourceLogs, defaultEnv);
  }

  const obj =
    typeof payload === 'string' || Buffer.isBuffer(payload)
      ? JSON.parse(payload.toString())
      : payload;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.resourceLogs)) {
    throw new Error('Invalid OTLP JSON logs payload: missing resourceLogs array');
  }
  return normalizeLogsFromResourceLogs(obj.resourceLogs, defaultEnv);
}

// ============================================================================
// Protobuf Encoders (for OTLP tests & synthetic protobuf generation)
// ============================================================================

export function writeKeyValue(w, fieldNum, key, val) {
  w.writeSubmessage(fieldNum, (kv) => {
    kv.writeString(1, key);
    kv.writeSubmessage(2, (av) => {
      if (typeof val === 'boolean') {
        av.writeTag(2, 0);
        av.writeVarintBig(val ? 1 : 0);
      } else if (typeof val === 'number' && Number.isInteger(val)) {
        av.writeTag(3, 0);
        av.writeVarintBig(val);
      } else if (typeof val === 'number') {
        av.writeTag(4, 1);
        const b = Buffer.allocUnsafe(8);
        b.writeDoubleLE(val, 0);
        av.chunks.push(b);
      } else {
        av.writeString(1, String(val));
      }
    });
  });
}

export function encodeOtlpTracesProtobuf({
  serviceName = 'test-service',
  environment = 'prod',
  spans = [],
}) {
  const root = new ProtoWriter();
  root.writeSubmessage(1, (rs) => {
    rs.writeSubmessage(1, (res) => {
      writeKeyValue(res, 1, 'service.name', serviceName);
      writeKeyValue(res, 1, 'deployment.environment', environment);
    });
    rs.writeSubmessage(2, (ss) => {
      for (const s of spans) {
        ss.writeSubmessage(2, (sp) => {
          sp.writeBytes(1, Buffer.from(s.traceId, 'hex'));
          sp.writeBytes(2, Buffer.from(s.spanId, 'hex'));
          if (s.parentSpanId) sp.writeBytes(4, Buffer.from(s.parentSpanId, 'hex'));
          sp.writeString(5, s.name);
          const kindNum =
            { UNSPECIFIED: 0, INTERNAL: 1, SERVER: 2, CLIENT: 3, PRODUCER: 4, CONSUMER: 5 }[
              s.kind
            ] ?? 1;
          sp.writeTag(6, 0);
          sp.writeVarintBig(kindNum);
          const startNano = BigInt(s.startTimeUnixNano || BigInt(Date.now()) * 1_000_000n);
          const endNano = BigInt(s.endTimeUnixNano || startNano + 10_000_000n);
          sp.writeFixed64Big(7, startNano);
          sp.writeFixed64Big(8, endNano);
          for (const [k, v] of Object.entries(s.attributes || {})) {
            writeKeyValue(sp, 9, k, v);
          }
          if (s.statusCode || s.statusMessage) {
            sp.writeSubmessage(15, (st) => {
              if (s.statusMessage) st.writeString(2, s.statusMessage);
              const code = { UNSET: 0, OK: 1, ERROR: 2 }[s.statusCode] ?? 0;
              st.writeTag(3, 0);
              st.writeVarintBig(code);
            });
          }
        });
      }
    });
  });
  return root.finish();
}

export function encodeOtlpLogsProtobuf({
  serviceName = 'test-service',
  environment = 'prod',
  logs = [],
}) {
  const root = new ProtoWriter();
  root.writeSubmessage(1, (rl) => {
    rl.writeSubmessage(1, (res) => {
      writeKeyValue(res, 1, 'service.name', serviceName);
      writeKeyValue(res, 1, 'deployment.environment', environment);
    });
    rl.writeSubmessage(2, (sl) => {
      for (const l of logs) {
        sl.writeSubmessage(2, (lr) => {
          const tsNano = BigInt(l.timeUnixNano || BigInt(Date.now()) * 1_000_000n);
          lr.writeFixed64Big(1, tsNano);
          const sevNum =
            l.severityNumber ??
            { TRACE: 1, DEBUG: 5, INFO: 9, WARN: 13, ERROR: 17, FATAL: 21 }[l.level] ??
            9;
          lr.writeTag(2, 0);
          lr.writeVarintBig(sevNum);
          lr.writeString(3, l.level || 'INFO');
          lr.writeSubmessage(5, (av) => av.writeString(1, l.message || ''));
          for (const [k, v] of Object.entries(l.attributes || {})) {
            writeKeyValue(lr, 6, k, v);
          }
          if (l.traceId) lr.writeBytes(9, Buffer.from(l.traceId, 'hex'));
          if (l.spanId) lr.writeBytes(10, Buffer.from(l.spanId, 'hex'));
        });
      }
    });
  });
  return root.finish();
}
