import { prisma } from '@apiwatch/db';
import { correlateIncidentWithDeployments } from '@apiwatch/shared';
import { buildEvidencePack } from '@apiwatch/evidence';

/**
 * Finds similar past incidents in the same organization based on serviceId
 * and title/rootCause/error signature token overlap.
 */
export async function findSimilarIncidents({ db = prisma, organizationId, incident }) {
  const allOrgIncidents = await db.incident.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  const targetTokens = new Set(
    `${incident.title || ''} ${incident.description || ''} ${incident.rootCause || ''}`
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter((t) => t.length > 2)
  );

  const scored = [];
  for (const cand of allOrgIncidents) {
    if (cand.id === incident.id) continue;
    let score = 0;
    if (incident.serviceId && cand.serviceId === incident.serviceId) {
      score += 0.5;
    }
    const candTokens = new Set(
      `${cand.title || ''} ${cand.description || ''} ${cand.rootCause || ''}`
        .toLowerCase()
        .split(/[^a-z0-9_]+/)
        .filter((t) => t.length > 2)
    );
    let overlap = 0;
    for (const t of targetTokens) {
      if (candTokens.has(t)) overlap++;
    }
    if (targetTokens.size > 0) {
      score += (overlap / targetTokens.size) * 0.5;
    }
    if (score > 0.25) {
      scored.push({
        id: cand.id,
        title: cand.title,
        severity: cand.severity,
        status: cand.status,
        rootCause: cand.rootCause,
        similarityScore: Number(score.toFixed(2)),
        errorSignature: cand.title,
        resolvedAt: cand.resolvedAt,
        createdAt: cand.createdAt,
      });
    }
  }

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  return scored.slice(0, 5);
}

/**
 * Assembles a complete, redacted, token-budgeted evidence pack for an incident.
 * Strictly enforces tenant isolation by organizationId.
 */
export async function assembleIncidentEvidence({
  db = prisma,
  organizationId,
  incidentId,
  maxTokens = 4000,
}) {
  const incident = await db.incident.findUnique({
    where: { id: incidentId },
  });

  if (!incident || incident.organizationId !== organizationId) {
    return null;
  }

  const [
    events,
    comments,
    failingChecks,
    anomalies,
    deployments,
    dependencies,
    metricAggregates,
    securityEvents,
    service,
  ] = await Promise.all([
    db.incidentEvent.findMany({
      where: { organizationId, incidentId },
      orderBy: { createdAt: 'asc' },
    }),
    db.incidentComment.findMany({
      where: { organizationId, incidentId },
      orderBy: { createdAt: 'asc' },
    }),
    db.checkResult.findMany({
      where: {
        organizationId,
        ...(incident.serviceId ? { serviceId: incident.serviceId } : {}),
      },
      orderBy: { checkedAt: 'desc' },
      take: 30,
    }),
    db.anomalyEvent.findMany({
      where: {
        organizationId,
        ...(incident.serviceId ? { serviceId: incident.serviceId } : {}),
      },
      orderBy: { detectedAt: 'desc' },
      take: 10,
    }),
    db.deployment.findMany({
      where: {
        organizationId,
        ...(incident.serviceId ? { serviceId: incident.serviceId } : {}),
      },
      orderBy: { deployedAt: 'desc' },
      take: 10,
    }),
    incident.serviceId
      ? db.serviceDependency.findMany({
          where: { organizationId },
        })
      : Promise.resolve([]),
    incident.serviceId
      ? db.metricAggregate.findMany({
          where: { organizationId, serviceId: incident.serviceId },
          orderBy: { bucketStart: 'desc' },
          take: 24,
        })
      : Promise.resolve([]),
    db.securityEvent.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    incident.serviceId
      ? db.service.findUnique({ where: { id: incident.serviceId } })
      : Promise.resolve(null),
  ]);

  const onlyFailingChecks = (failingChecks || []).filter(
    (c) => c.status !== 'UP' || (c.statusCode && c.statusCode >= 400) || c.errorMessage
  );

  // Correlate deployments if shared helper is available
  let suspectedDeployments = deployments || [];
  try {
    if (typeof correlateIncidentWithDeployments === 'function' && deployments?.length) {
      const correlated = correlateIncidentWithDeployments(incident, deployments);
      if (Array.isArray(correlated) && correlated.length > 0) {
        suspectedDeployments = correlated.map((c) => ({
          ...(c.deployment || c),
          correlationScore: c.score ?? c.correlationScore ?? 0,
        }));
      }
    }
  } catch {
    // Fallback to raw deployments list
  }

  // Build latency & error baseline from metricAggregates or checkResults
  let metricsBaseline = null;
  if (metricAggregates && metricAggregates.length > 0) {
    const recent = metricAggregates.slice(0, Math.min(6, metricAggregates.length));
    const older = metricAggregates.slice(Math.min(6, metricAggregates.length));
    const avg = (arr, key) =>
      arr.length ? arr.reduce((s, x) => s + (Number(x[key]) || 0), 0) / arr.length : 0;
    const currentP95Ms = Math.round(avg(recent, 'p95Ms'));
    const baselineP95Ms = Math.round(avg(older.length ? older : recent, 'p95Ms'));
    const currentErr = Number((100 - avg(recent, 'successRate')).toFixed(2));
    const baseErr = Number((100 - avg(older.length ? older : recent, 'successRate')).toFixed(2));
    metricsBaseline = {
      serviceId: incident.serviceId,
      serviceName: service?.name || incident.serviceId,
      window: 'recent_vs_baseline',
      currentP95Ms,
      baselineP95Ms,
      p95DeltaPct:
        baselineP95Ms > 0 ? Math.round(((currentP95Ms - baselineP95Ms) / baselineP95Ms) * 100) : 0,
      currentErrorRatePct: currentErr,
      baselineErrorRatePct: baseErr,
      errorRateDeltaPct: Number((currentErr - baseErr).toFixed(2)),
      requestCount: recent.reduce((s, x) => s + (Number(x.totalChecks) || 0), 0),
    };
  }

  // Extract dependency health for the incident's service
  const relatedDeps = (dependencies || [])
    .filter(
      (d) =>
        d.organizationId === organizationId &&
        (d.sourceServiceId === incident.serviceId || d.targetServiceId === incident.serviceId)
    )
    .map((d) => ({
      serviceId: d.sourceServiceId === incident.serviceId ? d.targetServiceId : d.sourceServiceId,
      serviceName: d.targetServiceName || d.sourceServiceName || d.targetServiceId,
      direction: d.sourceServiceId === incident.serviceId ? 'downstream' : 'upstream',
      status: d.status || 'DEGRADED',
      criticality: d.criticality || 'MEDIUM',
    }));

  // Aggregate log patterns from failing checks and security events
  const logPatternMap = new Map();
  for (const chk of onlyFailingChecks) {
    const msg = chk.errorMessage || `HTTP ${chk.statusCode || 'ERROR'}`;
    const key = msg.slice(0, 120);
    const existing = logPatternMap.get(key) || {
      id: chk.id,
      level: 'ERROR',
      pattern: key,
      message: msg,
      count: 0,
      serviceId: chk.serviceId,
      timestamp: chk.checkedAt,
    };
    existing.count += 1;
    logPatternMap.set(key, existing);
  }
  for (const sec of securityEvents || []) {
    const msg = sec.description || sec.eventType || 'Security event';
    const key = msg.slice(0, 120);
    logPatternMap.set(`sec:${sec.id}`, {
      id: sec.id,
      level: sec.severity || 'WARN',
      pattern: key,
      message: msg,
      count: 1,
      timestamp: sec.createdAt,
    });
  }

  // Related failing traces (extracted from check result metadata if present)
  const traces = onlyFailingChecks
    .filter((c) => c.traceId || c.metadata?.traceId)
    .slice(0, 5)
    .map((c) => ({
      traceId: c.traceId || c.metadata?.traceId,
      spanName: c.metadata?.spanName || 'http.request',
      serviceName: service?.name || c.serviceId,
      durationMs: c.responseTimeMs,
      statusCode: c.statusCode,
      error: c.errorMessage,
      timestamp: c.checkedAt,
    }));

  const similarIncidents = await findSimilarIncidents({ db, organizationId, incident });

  const runbooks = [];
  if (Array.isArray(service?.metadata?.runbooks)) {
    for (const rb of service.metadata.runbooks) {
      runbooks.push({ ...rb, serviceName: service.name });
    }
  }

  const evidencePack = buildEvidencePack(
    {
      incident,
      events,
      comments,
      failingChecks: onlyFailingChecks.slice(0, 10),
      metricsBaseline,
      anomalies,
      deployments: suspectedDeployments,
      dependencies: relatedDeps,
      logs: Array.from(logPatternMap.values()).slice(0, 8),
      traces,
      similarIncidents,
      runbooks,
    },
    { maxTokens }
  );

  // Attach correlation explainability & customer impact summary
  evidencePack.correlationDecisions = Array.isArray(incident.correlationDecisions)
    ? incident.correlationDecisions
    : [];
  evidencePack.suppressedAlertCount = incident.suppressedAlertCount ?? 0;
  evidencePack.impactScore = incident.impactScore ?? 0;
  evidencePack.affectedCustomerCount = incident.affectedCustomerCount ?? 0;
  evidencePack.affectedCustomers = Array.isArray(incident.affectedCustomers)
    ? incident.affectedCustomers
    : [];
  evidencePack.impactedServices = Array.isArray(incident.impactedServices)
    ? incident.impactedServices
    : [];

  return {
    incident,
    evidencePack,
    similarIncidents,
  };
}
