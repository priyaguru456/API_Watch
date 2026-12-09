import crypto from 'node:crypto';
import { allowlistFields, sanitizeAndRedact, wrapUntrustedDataBlock } from './privacy.js';

export const EVIDENCE_TYPES = Object.freeze({
  INCIDENT_TIMELINE: 'incident_timeline',
  FAILING_CHECKS: 'failing_checks',
  LATENCY_ERROR_BASELINE: 'latency_error_baseline',
  ANOMALIES: 'anomalies',
  SUSPECTED_DEPLOYMENTS: 'suspected_deployments',
  DEPENDENCY_HEALTH: 'dependency_health',
  LOG_PATTERNS: 'log_patterns',
  FAILING_TRACES: 'failing_traces',
  SIMILAR_INCIDENTS: 'similar_incidents',
  RUNBOOK_SNIPPETS: 'runbook_snippets',
});

const TYPE_PRIORITY = {
  [EVIDENCE_TYPES.SUSPECTED_DEPLOYMENTS]: 95,
  [EVIDENCE_TYPES.FAILING_CHECKS]: 90,
  [EVIDENCE_TYPES.ANOMALIES]: 85,
  [EVIDENCE_TYPES.LATENCY_ERROR_BASELINE]: 80,
  [EVIDENCE_TYPES.DEPENDENCY_HEALTH]: 75,
  [EVIDENCE_TYPES.INCIDENT_TIMELINE]: 70,
  [EVIDENCE_TYPES.LOG_PATTERNS]: 65,
  [EVIDENCE_TYPES.FAILING_TRACES]: 60,
  [EVIDENCE_TYPES.SIMILAR_INCIDENTS]: 55,
  [EVIDENCE_TYPES.RUNBOOK_SNIPPETS]: 50,
};

/**
 * Deterministic token estimator (~4 chars per token).
 * @param {any} value
 * @returns {number}
 */
export function estimateTokens(value) {
  const str = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  return Math.max(1, Math.ceil(str.length / 4));
}

function toIso(ts) {
  if (!ts) return undefined;
  try {
    return ts instanceof Date ? ts.toISOString() : new Date(ts).toISOString();
  } catch {
    return undefined;
  }
}

/**
 * Builds a structured, redacted, ranked, and token-budgeted evidence pack
 * with stable IDs (E1, E2, ...) and source links for UI citation.
 */
export function buildEvidencePack(input = {}, options = {}) {
  const {
    incident = {},
    events = [],
    comments = [],
    failingChecks = [],
    metricsBaseline = null,
    anomalies = [],
    deployments = [],
    dependencies = [],
    logs = [],
    traces = [],
    similarIncidents = [],
    runbooks = [],
  } = input;

  const maxTokens = options.maxTokens ?? 4000;
  const incidentId = incident?.id || 'unknown';
  const rawItems = [];

  // 1. Incident timeline (events + comments)
  const timelineEntries = [];
  for (const ev of events || []) {
    timelineEntries.push({
      kind: 'event',
      id: ev.id,
      type: ev.type,
      message: ev.message,
      timestamp: toIso(ev.createdAt || ev.timestamp),
      untrusted: false,
    });
  }
  for (const c of comments || []) {
    timelineEntries.push({
      kind: 'comment',
      id: c.id,
      authorName: c.authorName || c.userId || 'responder',
      body: c.body,
      timestamp: toIso(c.createdAt || c.timestamp),
      untrusted: true,
    });
  }
  timelineEntries.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));

  for (const entry of timelineEntries) {
    const safeData = allowlistFields(entry, [
      'kind',
      'type',
      'message',
      'body',
      'authorName',
      'timestamp',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.INCIDENT_TIMELINE,
      title:
        entry.kind === 'comment'
          ? `Comment by ${safeData.authorName || 'responder'}`
          : `Event: ${safeData.type || 'status_change'}`,
      timestamp: safeData.timestamp,
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.INCIDENT_TIMELINE],
      untrusted: entry.untrusted,
      data: safeData,
      source: {
        type: 'incident_timeline',
        id: entry.id || incidentId,
        url: `/incidents/${incidentId}#timeline`,
        label: entry.kind === 'comment' ? 'Incident Comment' : 'Incident Event',
      },
    });
  }

  // 2. Recent failing checks with error types and failed assertions
  for (const chk of failingChecks || []) {
    const safeData = allowlistFields(chk, [
      'id',
      'monitorId',
      'serviceId',
      'status',
      'statusCode',
      'errorType',
      'errorMessage',
      'responseTimeMs',
      'failedAssertions',
      'region',
      'checkedAt',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.FAILING_CHECKS,
      title: `Failing check (${safeData.statusCode || safeData.errorType || 'ERROR'})`,
      timestamp: toIso(chk.checkedAt || chk.createdAt),
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.FAILING_CHECKS],
      untrusted: false,
      data: safeData,
      source: {
        type: 'check_result',
        id: chk.id || 'check',
        url: chk.serviceId ? `/services/${chk.serviceId}` : `/incidents/${incidentId}`,
        label: `Check ${chk.statusCode || chk.errorType || ''}`.trim(),
      },
    });
  }

  // 3. Latency and error rate versus baseline
  if (metricsBaseline) {
    const safeData = allowlistFields(metricsBaseline, [
      'serviceId',
      'serviceName',
      'window',
      'currentP95Ms',
      'baselineP95Ms',
      'p95DeltaPct',
      'currentErrorRatePct',
      'baselineErrorRatePct',
      'errorRateDeltaPct',
      'requestCount',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.LATENCY_ERROR_BASELINE,
      title: `Metrics vs baseline (${safeData.serviceName || safeData.serviceId || 'service'})`,
      timestamp: toIso(metricsBaseline.timestamp || incident?.startedAt),
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.LATENCY_ERROR_BASELINE],
      untrusted: false,
      data: safeData,
      source: {
        type: 'metrics_baseline',
        id: safeData.serviceId || incidentId,
        url: safeData.serviceId ? `/analytics?serviceId=${safeData.serviceId}` : '/analytics',
        label: 'Latency & Error Baseline',
      },
    });
  }

  // 4. Anomalies
  for (const anom of anomalies || []) {
    const safeData = allowlistFields(anom, [
      'id',
      'serviceId',
      'metricType',
      'severity',
      'baselineValue',
      'observedValue',
      'zScore',
      'deviationPct',
      'detectedAt',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.ANOMALIES,
      title: `Anomaly on ${safeData.metricType || 'metric'} (z=${safeData.zScore ?? '?'})`,
      timestamp: toIso(anom.detectedAt || anom.createdAt),
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.ANOMALIES],
      untrusted: false,
      data: safeData,
      source: {
        type: 'anomaly',
        id: anom.id || 'anomaly',
        url: '/anomalies',
        label: `Anomaly: ${safeData.metricType || 'metric'}`,
      },
    });
  }

  // 5. Suspected deployments
  for (const dep of deployments || []) {
    const safeData = allowlistFields(dep, [
      'id',
      'serviceId',
      'serviceName',
      'version',
      'commitSha',
      'environment',
      'status',
      'author',
      'commitMessage',
      'deployedAt',
      'correlationScore',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.SUSPECTED_DEPLOYMENTS,
      title: `Deployment ${safeData.version || safeData.commitSha || dep.id} (${safeData.environment || 'prod'})`,
      timestamp: toIso(dep.deployedAt || dep.createdAt),
      priority:
        TYPE_PRIORITY[EVIDENCE_TYPES.SUSPECTED_DEPLOYMENTS] + (Number(dep.correlationScore) || 0),
      untrusted: false,
      data: safeData,
      source: {
        type: 'deployment',
        id: dep.id || 'deployment',
        url: dep.id ? `/deployments/${dep.id}` : '/deployments',
        label: `Deploy ${safeData.version || dep.id}`,
      },
    });
  }

  // 6. Dependency health
  for (const dep of dependencies || []) {
    const safeData = allowlistFields(dep, [
      'serviceId',
      'serviceName',
      'direction',
      'status',
      'latencyMs',
      'errorRatePct',
      'criticality',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.DEPENDENCY_HEALTH,
      title: `Dependency ${safeData.serviceName || safeData.serviceId}: ${safeData.status || 'UNKNOWN'}`,
      timestamp: toIso(dep.updatedAt),
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.DEPENDENCY_HEALTH],
      untrusted: false,
      data: safeData,
      source: {
        type: 'dependency',
        id: dep.serviceId || 'dependency',
        url: dep.serviceId ? `/services/${dep.serviceId}` : '/dependencies',
        label: `Dependency: ${safeData.serviceName || dep.serviceId}`,
      },
    });
  }

  // 7. Top log patterns (untrusted)
  for (const log of logs || []) {
    const safeData = allowlistFields(log, [
      'id',
      'level',
      'pattern',
      'message',
      'count',
      'serviceId',
      'timestamp',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.LOG_PATTERNS,
      title: `Log pattern (${safeData.level || 'ERROR'}, count=${safeData.count ?? 1})`,
      timestamp: toIso(log.timestamp),
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.LOG_PATTERNS],
      untrusted: true,
      data: safeData,
      source: {
        type: 'log_pattern',
        id: log.id || 'log',
        url: `/incidents/${incidentId}#logs`,
        label: 'Log Pattern',
      },
    });
  }

  // 8. Related failing traces
  for (const trace of traces || []) {
    const safeData = allowlistFields(trace, [
      'traceId',
      'spanName',
      'serviceName',
      'durationMs',
      'statusCode',
      'error',
      'timestamp',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.FAILING_TRACES,
      title: `Trace ${safeData.traceId || 'span'} (${safeData.spanName || 'operation'})`,
      timestamp: toIso(trace.timestamp),
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.FAILING_TRACES],
      untrusted: true,
      data: safeData,
      source: {
        type: 'trace',
        id: trace.traceId || 'trace',
        url: `/incidents/${incidentId}#traces`,
        label: `Trace ${safeData.traceId || ''}`.trim(),
      },
    });
  }

  // 9. Similar past incidents
  for (const sim of similarIncidents || []) {
    const safeData = allowlistFields(sim, [
      'id',
      'title',
      'severity',
      'status',
      'rootCause',
      'similarityScore',
      'errorSignature',
      'resolvedAt',
    ]);
    rawItems.push({
      type: EVIDENCE_TYPES.SIMILAR_INCIDENTS,
      title: `Similar incident: ${safeData.title || sim.id}`,
      timestamp: toIso(sim.resolvedAt || sim.createdAt),
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.SIMILAR_INCIDENTS],
      untrusted: false,
      data: safeData,
      source: {
        type: 'similar_incident',
        id: sim.id || 'incident',
        url: `/incidents/${sim.id}`,
        label: `Incident ${sim.id}`,
      },
    });
  }

  // 10. Org-provided runbook snippets
  for (const rb of runbooks || []) {
    const safeData = allowlistFields(rb, ['id', 'title', 'serviceName', 'snippet', 'url']);
    rawItems.push({
      type: EVIDENCE_TYPES.RUNBOOK_SNIPPETS,
      title: `Runbook: ${safeData.title || 'Playbook'}`,
      timestamp: undefined,
      priority: TYPE_PRIORITY[EVIDENCE_TYPES.RUNBOOK_SNIPPETS],
      untrusted: true,
      data: safeData,
      source: {
        type: 'runbook',
        id: rb.id || 'runbook',
        url: safeData.url || `/incidents/${incidentId}#runbooks`,
        label: safeData.title || 'Runbook',
      },
    });
  }

  // Rank by priority desc, then timestamp desc
  rawItems.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return (b.timestamp || '').localeCompare(a.timestamp || '');
  });

  // Assign stable IDs E1, E2, ... and truncate to token budget
  const items = [];
  const byId = {};
  let totalTokens = 0;
  let truncatedCount = 0;

  for (let i = 0; i < rawItems.length; i++) {
    const id = `E${i + 1}`;
    const itemPayload = {
      id,
      type: rawItems[i].type,
      title: rawItems[i].title,
      timestamp: rawItems[i].timestamp,
      untrusted: rawItems[i].untrusted,
      data: sanitizeAndRedact(rawItems[i].data),
      source: rawItems[i].source,
    };
    const tokens = estimateTokens(itemPayload);
    if (totalTokens + tokens > maxTokens && items.length > 0) {
      truncatedCount++;
      continue;
    }
    const finalItem = { ...itemPayload, tokens };
    items.push(finalItem);
    byId[id] = finalItem;
    totalTokens += tokens;
  }

  const evidenceHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(items.map((it) => ({ id: it.id, type: it.type, data: it.data }))))
    .digest('hex');

  return {
    incidentId,
    evidenceHash,
    maxTokens,
    totalTokens,
    truncatedCount,
    items,
    byId,
  };
}

/**
 * Formats an evidence pack for LLM prompt consumption, wrapping untrusted items
 * in delimited <untrusted_data> blocks.
 * @param {ReturnType<typeof buildEvidencePack>} pack
 * @returns {string}
 */
export function formatEvidencePackForPrompt(pack) {
  if (!pack || !Array.isArray(pack.items)) return 'No evidence available.';
  return pack.items
    .map((item) => {
      const header = `[${item.id}] (${item.type}) ${item.title}${item.timestamp ? ` @ ${item.timestamp}` : ''}`;
      if (item.untrusted) {
        return `${header}\n${wrapUntrustedDataBlock(item.id, item.type, JSON.stringify(item.data))}`;
      }
      return `${header}\n${JSON.stringify(item.data)}`;
    })
    .join('\n\n');
}
