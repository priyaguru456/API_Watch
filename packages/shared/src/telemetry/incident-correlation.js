/**
 * Incident Telemetry Correlation Engine
 * Links logs and traces to incidents by:
 *   - Time window ([incidentStart - windowBeforeMs, incidentEnd + windowAfterMs])
 *   - Service name (from incident.service or incident.title/description)
 *   - Error signature (ERROR/FATAL logs, ERROR status spans, keyword overlap)
 */

function extractSignatureTokens(incident) {
  const text =
    `${incident.title || ''} ${incident.description || ''} ${incident.rootCause || ''}`.toLowerCase();
  const stopWords = new Set([
    'the',
    'and',
    'for',
    'with',
    'from',
    'that',
    'this',
    'incident',
    'service',
    'error',
    'failed',
  ]);
  return Array.from(
    new Set(text.split(/[^a-z0-9_]+/).filter((w) => w.length >= 4 && !stopWords.has(w)))
  );
}

/**
 * Scores and ranks logs and traces correlated with an incident.
 */
export function correlateTelemetryWithIncident({
  incident,
  serviceName = null,
  logs = [],
  spans = [],
  windowBeforeMs = 15 * 60 * 1000,
  windowAfterMs = 10 * 60 * 1000,
} = {}) {
  if (!incident) {
    return {
      correlatedLogs: [],
      correlatedTraces: [],
      summary: { logCount: 0, traceCount: 0, errorTraceCount: 0 },
    };
  }

  const anchorStart =
    new Date(incident.startedAt || incident.createdAt || Date.now()).getTime() - windowBeforeMs;
  const anchorEnd =
    (incident.resolvedAt ? new Date(incident.resolvedAt).getTime() : Date.now()) + windowAfterMs;

  const targetService = (serviceName || incident.service?.name || '').toLowerCase();
  const sigTokens = extractSignatureTokens(incident);

  // Correlate Logs
  const correlatedLogs = [];
  for (const log of logs) {
    const tsMs = new Date(log.ts).getTime();
    if (tsMs < anchorStart || tsMs > anchorEnd) continue;

    let score = 0;
    const reasons = [];

    if (targetService && (log.serviceName || '').toLowerCase() === targetService) {
      score += 40;
      reasons.push('service_match');
    }
    if (log.level === 'ERROR' || log.level === 'FATAL') {
      score += 30;
      reasons.push('error_level');
    } else if (log.level === 'WARN') {
      score += 10;
      reasons.push('warn_level');
    }

    const msgLower = (log.message || '').toLowerCase();
    const matchedTokens = sigTokens.filter((tok) => msgLower.includes(tok));
    if (matchedTokens.length > 0) {
      score += Math.min(30, matchedTokens.length * 10);
      reasons.push(`signature:${matchedTokens.slice(0, 3).join(',')}`);
    }

    if (score >= 30 || (targetService && score >= 40)) {
      correlatedLogs.push({
        ...log,
        correlationScore: Math.min(100, score),
        correlationReasons: reasons,
      });
    }
  }

  correlatedLogs.sort(
    (a, b) => b.correlationScore - a.correlationScore || new Date(b.ts) - new Date(a.ts)
  );

  // Correlate Traces (grouped by traceId)
  const traceMap = new Map();
  for (const span of spans) {
    const tsMs = new Date(span.startTs).getTime();
    if (tsMs < anchorStart || tsMs > anchorEnd) continue;

    let entry = traceMap.get(span.traceId);
    if (!entry) {
      entry = {
        traceId: span.traceId,
        services: new Set(),
        errorCount: 0,
        spanCount: 0,
        minStartTs: span.startTs,
        maxDurationMs: 0,
        rootSpanName: span.name,
        errorMessages: [],
      };
      traceMap.set(span.traceId, entry);
    }

    entry.spanCount++;
    entry.services.add(span.serviceName);
    const durMs = Number(BigInt(span.durationNs || 0)) / 1_000_000;
    if (durMs > entry.maxDurationMs) entry.maxDurationMs = Number(durMs.toFixed(2));
    if (!span.parentSpanId) entry.rootSpanName = span.name;
    if (span.statusCode === 'ERROR') {
      entry.errorCount++;
      if (span.statusMessage) entry.errorMessages.push(span.statusMessage);
    }
    if (new Date(span.startTs) < new Date(entry.minStartTs)) {
      entry.minStartTs = span.startTs;
    }
  }

  // Also link any traceIds seen in correlatedLogs
  const logTraceIds = new Set(correlatedLogs.map((l) => l.traceId).filter(Boolean));

  const correlatedTraces = [];
  for (const t of traceMap.values()) {
    let score = 0;
    const reasons = [];

    const hasTargetService =
      targetService && Array.from(t.services).some((s) => s.toLowerCase() === targetService);
    if (hasTargetService) {
      score += 35;
      reasons.push('service_match');
    }
    if (t.errorCount > 0) {
      score += 35;
      reasons.push('error_spans');
    }
    if (logTraceIds.has(t.traceId)) {
      score += 25;
      reasons.push('linked_log_trace');
    }
    const errText = `${t.rootSpanName} ${t.errorMessages.join(' ')}`.toLowerCase();
    const matchedTokens = sigTokens.filter((tok) => errText.includes(tok));
    if (matchedTokens.length > 0) {
      score += Math.min(20, matchedTokens.length * 10);
      reasons.push('signature_match');
    }

    if (score >= 35) {
      correlatedTraces.push({
        traceId: t.traceId,
        rootSpanName: t.rootSpanName,
        services: Array.from(t.services),
        spanCount: t.spanCount,
        errorCount: t.errorCount,
        durationMs: t.maxDurationMs,
        startTs: new Date(t.minStartTs).toISOString(),
        errorMessages: Array.from(new Set(t.errorMessages)),
        correlationScore: Math.min(100, score),
        correlationReasons: reasons,
      });
    }
  }

  correlatedTraces.sort(
    (a, b) => b.correlationScore - a.correlationScore || b.errorCount - a.errorCount
  );

  return {
    correlatedLogs: correlatedLogs.slice(0, 100),
    correlatedTraces: correlatedTraces.slice(0, 50),
    summary: {
      logCount: correlatedLogs.length,
      traceCount: correlatedTraces.length,
      errorTraceCount: correlatedTraces.filter((t) => t.errorCount > 0).length,
    },
  };
}
