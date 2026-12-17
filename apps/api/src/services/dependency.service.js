import {
  propagateHealth,
  computeBlastRadius,
  rankProbableOrigins,
  buildDependencyGraphAnalysis,
  normalizeServiceStatus,
} from '@apiwatch/shared';

/**
 * Recomputes effective health status across all services in an organization,
 * persists updates to Service.effectiveStatus / propagationReason, and appends
 * ServiceStatusHistory records whenever ownStatus or effectiveStatus changes.
 */
export async function recomputeOrgHealthPropagation({
  db,
  organizationId,
  incidentId = null,
  recordedAt = new Date(),
  forceRecordServiceId = null,
} = {}) {
  if (!db || !organizationId) return { updated: [], results: [] };

  const [services, dependencies] = await Promise.all([
    db.service.findMany({ where: { organizationId } }),
    db.serviceDependency
      ? db.serviceDependency.findMany({ where: { organizationId } })
      : Promise.resolve([]),
  ]);

  if (services.length === 0) return { updated: [], results: [] };

  const { results } = propagateHealth(services, dependencies);
  const serviceById = new Map(services.map((s) => [s.id, s]));
  const updated = [];

  for (const res of results) {
    const prev = serviceById.get(res.serviceId);
    if (!prev) continue;

    const prevEffective = prev.effectiveStatus || normalizeServiceStatus(prev.status);
    const prevReasonStr = JSON.stringify(prev.propagationReason || null);
    const nextReasonStr = JSON.stringify(res.propagationReason || null);

    const effectiveChanged = prevEffective !== res.effectiveStatus;
    const reasonChanged = prevReasonStr !== nextReasonStr;

    if (effectiveChanged || reasonChanged) {
      await db.service.update({
        where: { id: res.serviceId },
        data: {
          effectiveStatus: res.effectiveStatus,
          propagationReason: res.propagationReason,
        },
      });
      updated.push(res);
    }

    if (db.serviceStatusHistory && (effectiveChanged || res.serviceId === forceRecordServiceId)) {
      await db.serviceStatusHistory.create({
        data: {
          organizationId,
          serviceId: res.serviceId,
          ownStatus: prev.status || 'OPERATIONAL',
          effectiveStatus: res.effectiveStatus,
          propagationReason: res.propagationReason,
          incidentId,
          recordedAt,
        },
      });
    }
  }

  return { updated, results };
}

/**
 * Computes blast radius impact and probable origin for a service incident.
 */
export async function computeIncidentImpactAndOrigin({ db, organizationId, serviceId } = {}) {
  if (!db || !organizationId || !serviceId) {
    return {
      impactedServices: [],
      impactCount: 0,
      probableOriginId: null,
      probableOriginReason: null,
    };
  }

  const [services, dependencies] = await Promise.all([
    db.service.findMany({ where: { organizationId } }),
    db.serviceDependency
      ? db.serviceDependency.findMany({ where: { organizationId } })
      : Promise.resolve([]),
  ]);

  const blast = computeBlastRadius(serviceId, services, dependencies);
  const origin = rankProbableOrigins(services, dependencies);

  return {
    impactedServices: blast.impacted,
    impactCount: blast.totalImpacted,
    probableOriginId: origin.probableOrigin?.serviceId || null,
    probableOriginReason: origin.probableOrigin || null,
  };
}

/**
 * Builds the dependency graph (optionally filtered by environment or serviceGroupId,
 * and optionally replayed at a historical timestamp `at`).
 */
export async function getDependencyGraph({
  db,
  organizationId,
  environment = null,
  serviceGroupId = null,
  at = null,
} = {}) {
  const serviceWhere = { organizationId };
  if (environment) serviceWhere.environment = environment;
  if (serviceGroupId) serviceWhere.serviceGroupId = serviceGroupId;

  const [services, allDependencies, groups, openIncidents] = await Promise.all([
    db.service.findMany({ where: serviceWhere }),
    db.serviceDependency.findMany({ where: { organizationId } }),
    db.serviceGroup.findMany({ where: { organizationId } }),
    db.incident.findMany({
      where: {
        organizationId,
        status: { notIn: ['RESOLVED'] },
      },
    }),
  ]);

  const serviceIds = new Set(services.map((s) => s.id));
  const dependencies = allDependencies.filter(
    (d) => serviceIds.has(d.fromServiceId) && serviceIds.has(d.toServiceId)
  );

  let effectiveServices = services;
  let timeline = [];

  if (db.serviceStatusHistory) {
    const allHistory = await db.serviceStatusHistory.findMany({
      where: { organizationId },
      orderBy: { recordedAt: 'asc' },
    });
    timeline = allHistory
      .filter((h) => serviceIds.has(h.serviceId))
      .map((h) => ({
        id: h.id,
        serviceId: h.serviceId,
        ownStatus: h.ownStatus,
        effectiveStatus: h.effectiveStatus,
        incidentId: h.incidentId,
        recordedAt: h.recordedAt,
      }));

    if (at) {
      const targetTime = new Date(at).getTime();
      const latestAt = new Map();
      const hasAnyHistory = new Set();

      for (const h of allHistory) {
        if (!serviceIds.has(h.serviceId)) continue;
        hasAnyHistory.add(h.serviceId);
        const t = new Date(h.recordedAt).getTime();
        if (t <= targetTime) {
          latestAt.set(h.serviceId, h);
        }
      }

      effectiveServices = services.map((s) => {
        const hist = latestAt.get(s.id);
        if (hist) {
          return {
            ...s,
            status: hist.ownStatus,
            effectiveStatus: hist.effectiveStatus,
            propagationReason: hist.propagationReason,
          };
        }
        // If service has history records, all after `at`, its initial state at `at` was OPERATIONAL
        if (hasAnyHistory.has(s.id)) {
          return {
            ...s,
            status: 'OPERATIONAL',
            effectiveStatus: 'OPERATIONAL',
            propagationReason: null,
          };
        }
        return s;
      });
    }
  }

  const analysis = buildDependencyGraphAnalysis(effectiveServices, dependencies);
  const propById = new Map(analysis.propagation.map((p) => [p.serviceId, p]));

  const incidentsByService = new Map();
  for (const inc of openIncidents) {
    if (!inc.serviceId) continue;
    if (!incidentsByService.has(inc.serviceId)) incidentsByService.set(inc.serviceId, []);
    incidentsByService.get(inc.serviceId).push({
      id: inc.id,
      title: inc.title,
      severity: inc.severity,
      status: inc.status,
      detectedAt: inc.detectedAt,
      impactCount: inc.impactCount ?? 0,
      probableOriginId: inc.probableOriginId || null,
    });
  }

  const nodes = effectiveServices.map((s) => {
    const prop = propById.get(s.id);
    const spof = analysis.spofs.find((sp) => sp.serviceId === s.id) || null;
    return {
      id: s.id,
      name: s.name,
      url: s.url,
      environment: s.environment,
      criticality: s.criticality,
      serviceGroupId: s.serviceGroupId,
      ownStatus: prop?.ownStatus || normalizeServiceStatus(s.status),
      effectiveStatus:
        prop?.effectiveStatus || s.effectiveStatus || normalizeServiceStatus(s.status),
      propagated: prop?.propagated || false,
      propagationReason: prop?.propagationReason || s.propagationReason || null,
      layer: analysis.nodeLayer[s.id] ?? 0,
      depth: analysis.nodeDepth[s.id] ?? 0,
      isSpof: Boolean(spof),
      spofReason: spof?.reason || null,
      openIncidents: incidentsByService.get(s.id) || [],
    };
  });

  let hostMappings = [];
  let hosts = [];
  if (db.hostServiceMapping?.findMany) {
    hostMappings = await db.hostServiceMapping.findMany({ where: { organizationId } });
  }
  if (db.host?.findMany) {
    hosts = await db.host.findMany({ where: { organizationId } });
  }

  return {
    at: at ? new Date(at).toISOString() : null,
    nodes,
    edges: dependencies,
    hostNodes: hosts.map((h) => ({
      id: h.id,
      hostname: h.hostname,
      environment: h.environment,
      os: h.os,
      arch: h.arch,
      lastSeenAt: h.lastSeenAt,
    })),
    hostEdges: hostMappings.map((m) => ({
      id: m.id,
      hostId: m.hostId,
      hostname: m.hostname,
      serviceId: m.serviceId,
      source: m.source,
      confidence: m.confidence,
    })),
    groups,
    analysis: {
      hasCycles: analysis.hasCycles,
      cycles: analysis.cycles,
      sccs: analysis.sccs,
      layers: analysis.layers,
      criticalPaths: analysis.criticalPaths,
      spofs: analysis.spofs,
      originRanking: analysis.originRanking,
    },
    timeline,
  };
}
