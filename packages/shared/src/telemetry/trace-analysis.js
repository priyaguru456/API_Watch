/**
 * Trace Waterfall Analysis & Dependency Edge Derivation
 *
 * Provides:
 *   - Parent-child span tree & waterfall layout
 *   - Critical path computation
 *   - Slowest span, error spans, DB spans, external-call spans
 *   - Per-service latency breakdown (totalMs vs selfMs)
 *   - Client/Server span pair dependency edge derivation with confidence scores (feeding D2)
 */

function toMs(ns) {
  return Number(BigInt(ns || 0)) / 1_000_000;
}

function isDbSpan(span) {
  const attrs = span.attributes || {};
  return Boolean(
    attrs['db.system'] || attrs['db.statement'] || attrs['db.operation'] || attrs['db.name']
  );
}

function isExternalSpan(span) {
  const attrs = span.attributes || {};
  if (isDbSpan(span)) return false;
  return (
    span.kind === 'CLIENT' ||
    Boolean(attrs['http.url'] || attrs['url.full'] || attrs['rpc.system'] || attrs['peer.service'])
  );
}

/**
 * Computes a full trace waterfall & diagnostic breakdown from raw spans.
 */
export function buildTraceWaterfall(rawSpans = []) {
  if (!rawSpans || rawSpans.length === 0) {
    return {
      traceId: null,
      rootSpan: null,
      totalDurationMs: 0,
      spanCount: 0,
      serviceCount: 0,
      errorCount: 0,
      spans: [],
      criticalPath: [],
      slowestSpan: null,
      errorSpans: [],
      dbSpans: [],
      externalSpans: [],
      serviceLatencyBreakdown: [],
    };
  }

  const normalized = rawSpans
    .map((s) => {
      const startMs = new Date(s.startTs).getTime();
      const durationMs = toMs(s.durationNs);
      return {
        ...s,
        durationNs: s.durationNs !== undefined ? String(s.durationNs) : '0',
        startMs,
        endMs: startMs + durationMs,
        durationMs: Number(durationMs.toFixed(3)),
        isDb: isDbSpan(s),
        isExternal: isExternalSpan(s),
        isError: s.statusCode === 'ERROR',
        children: [],
      };
    })
    .sort((a, b) => a.startMs - b.startMs);

  const traceStartMs = Math.min(...normalized.map((s) => s.startMs));
  const traceEndMs = Math.max(...normalized.map((s) => s.endMs));
  const totalDurationMs = Number(Math.max(0.001, traceEndMs - traceStartMs).toFixed(3));

  const bySpanId = new Map(normalized.map((s) => [s.spanId, s]));
  const roots = [];

  for (const span of normalized) {
    if (span.parentSpanId && bySpanId.has(span.parentSpanId)) {
      bySpanId.get(span.parentSpanId).children.push(span);
    } else {
      roots.push(span);
    }
  }

  // Assign depth, offsets, and selfTimeMs via DFS
  const flatSpans = [];
  function walk(node, depth) {
    const childDurationSum = node.children.reduce((acc, c) => acc + c.durationMs, 0);
    const selfTimeMs = Number(Math.max(0, node.durationMs - childDurationSum).toFixed(3));
    const startOffsetMs = Number(Math.max(0, node.startMs - traceStartMs).toFixed(3));

    const enriched = {
      id: node.id,
      traceId: node.traceId,
      spanId: node.spanId,
      parentSpanId: node.parentSpanId || null,
      name: node.name,
      kind: node.kind,
      serviceName: node.serviceName,
      environment: node.environment,
      startTs: new Date(node.startTs).toISOString(),
      startOffsetMs,
      durationMs: node.durationMs,
      selfTimeMs,
      depth,
      statusCode: node.statusCode,
      statusMessage: node.statusMessage || null,
      isDb: node.isDb,
      isExternal: node.isExternal,
      isError: node.isError,
      attributes: node.attributes || {},
      events: node.events || [],
    };
    flatSpans.push(enriched);

    node.children.sort((a, b) => a.startMs - b.startMs);
    for (const child of node.children) {
      walk(child, depth + 1);
    }
  }

  for (const r of roots) walk(r, 0);

  // Critical path: follow the child with the latest endMs (longest chain) from the root
  const criticalPath = [];
  function traceCritical(node) {
    if (!node) return;
    criticalPath.push(node.spanId);
    if (node.children && node.children.length > 0) {
      const bottleneckChild = node.children.reduce((best, curr) =>
        curr.endMs > best.endMs ? curr : best
      );
      traceCritical(bottleneckChild);
    }
  }
  if (roots.length > 0) {
    const mainRoot = roots.reduce((best, curr) => (curr.endMs > best.endMs ? curr : best));
    traceCritical(mainRoot);
  }
  const criticalSet = new Set(criticalPath);
  for (const s of flatSpans) {
    s.onCriticalPath = criticalSet.has(s.spanId);
  }

  const slowestSpan = flatSpans.reduce(
    (best, curr) => (!best || curr.durationMs > best.durationMs ? curr : best),
    null
  );
  const errorSpans = flatSpans.filter((s) => s.isError);
  const dbSpans = flatSpans.filter((s) => s.isDb);
  const externalSpans = flatSpans.filter((s) => s.isExternal);

  // Service latency breakdown
  const svcMap = new Map();
  for (const s of flatSpans) {
    let entry = svcMap.get(s.serviceName);
    if (!entry) {
      entry = {
        serviceName: s.serviceName,
        spanCount: 0,
        totalMs: 0,
        selfMs: 0,
        errorCount: 0,
      };
      svcMap.set(s.serviceName, entry);
    }
    entry.spanCount++;
    entry.totalMs += s.durationMs;
    entry.selfMs += s.selfTimeMs;
    if (s.isError) entry.errorCount++;
  }

  const serviceLatencyBreakdown = Array.from(svcMap.values())
    .map((entry) => ({
      ...entry,
      totalMs: Number(entry.totalMs.toFixed(3)),
      selfMs: Number(entry.selfMs.toFixed(3)),
      pctOfTrace: Number(Math.min(100, (entry.selfMs / totalDurationMs) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.selfMs - a.selfMs);

  return {
    traceId: flatSpans[0]?.traceId || null,
    rootSpan: flatSpans[0] || null,
    totalDurationMs,
    spanCount: flatSpans.length,
    serviceCount: svcMap.size,
    errorCount: errorSpans.length,
    spans: flatSpans,
    criticalPath,
    slowestSpan,
    errorSpans,
    dbSpans,
    externalSpans,
    serviceLatencyBreakdown,
  };
}

/**
 * Derives directed service dependency edges from OTel client/server span pairs
 * with confidence scores (feeding D2 ServiceDependency graph).
 */
export function deriveDependencyEdgesFromSpans(spans = []) {
  const spansByTrace = new Map();
  for (const s of spans) {
    if (!s.traceId) continue;
    if (!spansByTrace.has(s.traceId)) spansByTrace.set(s.traceId, []);
    spansByTrace.get(s.traceId).push(s);
  }

  const edgeMap = new Map();

  function recordEdge({
    fromServiceName,
    toServiceName,
    type = 'SYNC',
    source = 'OTEL_SPAN_PAIR',
    baseConfidence = 0.9,
    durationMs = 0,
    isError = false,
    ts = new Date(),
  }) {
    if (!fromServiceName || !toServiceName || fromServiceName === toServiceName) return;
    const key = `${fromServiceName}->${toServiceName}`;
    let entry = edgeMap.get(key);
    if (!entry) {
      entry = {
        fromServiceName,
        toServiceName,
        type,
        source,
        baseConfidence,
        sampleCount: 0,
        errorCount: 0,
        totalDurationMs: 0,
        lastSeenAt: new Date(ts).toISOString(),
      };
      edgeMap.set(key, entry);
    }
    entry.sampleCount++;
    if (isError) entry.errorCount++;
    entry.totalDurationMs += durationMs;
    if (baseConfidence > entry.baseConfidence) {
      entry.baseConfidence = baseConfidence;
      entry.source = source;
    }
    const iso = new Date(ts).toISOString();
    if (iso > entry.lastSeenAt) entry.lastSeenAt = iso;
  }

  for (const traceSpans of spansByTrace.values()) {
    const bySpanId = new Map(traceSpans.map((s) => [s.spanId, s]));
    const pairedClientIds = new Set();

    // 1. Direct Client -> Server (or Producer -> Consumer) parent-child span pairs
    for (const child of traceSpans) {
      if (!child.parentSpanId) continue;
      const parent = bySpanId.get(child.parentSpanId);
      if (!parent) continue;
      if (parent.serviceName === child.serviceName) continue;

      const isAsync = parent.kind === 'PRODUCER' || child.kind === 'CONSUMER';
      const isPair =
        (parent.kind === 'CLIENT' && child.kind === 'SERVER') ||
        (parent.kind === 'PRODUCER' && child.kind === 'CONSUMER') ||
        parent.serviceName !== child.serviceName;

      if (isPair) {
        pairedClientIds.add(parent.spanId);
        recordEdge({
          fromServiceName: parent.serviceName,
          toServiceName: child.serviceName,
          type: isAsync ? 'ASYNC' : 'SYNC',
          source: 'OTEL_SPAN_PAIR',
          baseConfidence: parent.kind === 'CLIENT' && child.kind === 'SERVER' ? 0.95 : 0.88,
          durationMs: toMs(child.durationNs || parent.durationNs),
          isError: child.statusCode === 'ERROR' || parent.statusCode === 'ERROR',
          ts: child.startTs,
        });
      }
    }

    // 2. Unpaired CLIENT spans with peer.service / db.system attributes
    for (const span of traceSpans) {
      if (pairedClientIds.has(span.spanId)) continue;
      if (span.kind !== 'CLIENT' && span.kind !== 'PRODUCER') continue;
      const attrs = span.attributes || {};
      const peer =
        attrs['peer.service'] ||
        attrs['db.name'] ||
        attrs['db.system'] ||
        attrs['messaging.destination.name'];
      if (peer) {
        recordEdge({
          fromServiceName: span.serviceName,
          toServiceName: String(peer),
          type: span.kind === 'PRODUCER' ? 'ASYNC' : 'SYNC',
          source: 'OTEL_CLIENT_ATTR',
          baseConfidence: 0.78,
          durationMs: toMs(span.durationNs),
          isError: span.statusCode === 'ERROR',
          ts: span.startTs,
        });
      }
    }
  }

  return Array.from(edgeMap.values()).map((e) => {
    // Confidence increases slightly with repeated observations, capped at 0.99
    const boost = Math.min(0.04, Math.log10(e.sampleCount + 1) * 0.02);
    return {
      fromServiceName: e.fromServiceName,
      toServiceName: e.toServiceName,
      type: e.type,
      source: e.source,
      confidence: Number(Math.min(0.99, e.baseConfidence + boost).toFixed(2)),
      sampleCount: e.sampleCount,
      errorCount: e.errorCount,
      avgDurationMs: Number((e.totalDurationMs / e.sampleCount).toFixed(2)),
      lastSeenAt: e.lastSeenAt,
    };
  });
}
