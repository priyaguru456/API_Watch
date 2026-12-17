import {
  computeBlastRadius,
  CRITICALITY_WEIGHT,
  normalizeServiceStatus,
} from './dependency-graph.js';

export const CORRELATION_MODES = ['SUPPRESS', 'GROUP', 'PAGE_ANYWAY'];

export const DEFAULT_TOP_TIER_CUSTOMERS = ['ENTERPRISE', 'VIP', 'PLATINUM'];

export const CUSTOMER_TIER_WEIGHTS = {
  ENTERPRISE: 10,
  VIP: 10,
  PLATINUM: 10,
  BUSINESS: 6,
  GOLD: 6,
  PRO: 4,
  SILVER: 3,
  STANDARD: 2,
  FREE: 1,
};

/**
 * Formats an incident short code (e.g. INC-142 or INC-1234abcd).
 */
export function formatIncidentShortCode(incident) {
  if (!incident) return 'INC-UNKNOWN';
  if (incident.incidentNumber !== null && incident.incidentNumber !== undefined) {
    return `INC-${incident.incidentNumber}`;
  }
  return `INC-${String(incident.id).slice(0, 8)}`;
}

/**
 * Finds the closest/root HARD dependency of `failingServiceId` that already has
 * an open incident within `correlationWindowMinutes` (or is DOWN with an open incident).
 *
 * Edge convention: fromServiceId -> toServiceId means fromService depends on toService.
 */
export function findFailingHardDependency({
  failingServiceId,
  services = [],
  dependencies = [],
  openIncidents = [],
  correlationWindowMinutes = 30,
  now = new Date(),
}) {
  if (!failingServiceId) return null;

  const serviceById = new Map(services.map((s) => [s.id, s]));
  const openByServiceId = new Map();
  for (const inc of openIncidents) {
    if (!inc.serviceId || inc.status === 'RESOLVED') continue;
    // Keep the oldest/most-established open incident per service
    const existing = openByServiceId.get(inc.serviceId);
    if (
      !existing ||
      new Date(inc.detectedAt || inc.createdAt).getTime() <
        new Date(existing.detectedAt || existing.createdAt).getTime()
    ) {
      openByServiceId.set(inc.serviceId, inc);
    }
  }

  // Build outgoing HARD dependency adjacency: fromServiceId -> [toServiceId, ...]
  const hardOutgoing = new Map();
  for (const dep of dependencies) {
    const strength = dep.strength || 'HARD';
    if (strength !== 'HARD') continue;
    if (!hardOutgoing.has(dep.fromServiceId)) {
      hardOutgoing.set(dep.fromServiceId, []);
    }
    hardOutgoing.get(dep.fromServiceId).push(dep.toServiceId);
  }

  const nowMs = new Date(now).getTime();
  const windowMs = correlationWindowMinutes > 0 ? correlationWindowMinutes * 60 * 1000 : Infinity;

  const visited = new Set([failingServiceId]);
  const queue = [{ id: failingServiceId, depth: 0, path: [failingServiceId] }];
  const candidates = [];

  while (queue.length > 0) {
    const curr = queue.shift();
    const nextIds = hardOutgoing.get(curr.id) || [];

    for (const nextId of nextIds) {
      if (visited.has(nextId)) continue;
      visited.add(nextId);

      const nextPath = [...curr.path, nextId];
      const nextDepth = curr.depth + 1;
      const upstreamSvc = serviceById.get(nextId);
      const upstreamInc = openByServiceId.get(nextId);

      if (upstreamSvc && upstreamInc) {
        const incTime = new Date(
          upstreamInc.detectedAt || upstreamInc.startedAt || upstreamInc.createdAt || nowMs
        ).getTime();
        if (nowMs - incTime <= windowMs) {
          const normStatus = normalizeServiceStatus(upstreamSvc.status);
          candidates.push({
            upstreamService: upstreamSvc,
            upstreamIncident: upstreamInc,
            isDown: normStatus === 'DOWN',
            depth: nextDepth,
            path: nextPath,
            pathNames: nextPath.map((id) => serviceById.get(id)?.name || id),
          });
        }
      }

      queue.push({ id: nextId, depth: nextDepth, path: nextPath });
    }
  }

  if (candidates.length === 0) return null;

  // Prefer deepest root HARD dependency that is DOWN, then shallowest depth
  candidates.sort((a, b) => {
    if (a.isDown !== b.isDown) return a.isDown ? -1 : 1;
    if (a.depth !== b.depth) return b.depth - a.depth;
    return 0;
  });

  return candidates[0];
}

/**
 * Evaluates correlation policy and safety valves for a failing downstream service.
 */
export function evaluateCorrelationPolicy({
  failingService,
  calculatedSeverity = 'SEV3',
  match = null,
  orgSettings = {},
  now = new Date(),
}) {
  if (!match || !match.upstreamIncident || !match.upstreamService) {
    return { action: 'OPEN_NEW', mode: null, decision: null };
  }

  const mode = CORRELATION_MODES.includes(orgSettings.correlationMode)
    ? orgSettings.correlationMode
    : 'SUPPRESS';
  const allowSuppressCriticalSev1 = Boolean(orgSettings.allowSuppressCriticalSev1);
  const downstreamEscalationMinutes = Number(orgSettings.downstreamEscalationMinutes ?? 15);

  const code = formatIncidentShortCode(match.upstreamIncident);
  const upstreamNorm = normalizeServiceStatus(match.upstreamService.status);
  const statusPhrase =
    upstreamNorm === 'DOWN'
      ? 'is DOWN'
      : upstreamNorm === 'DEGRADED'
        ? 'is DEGRADED'
        : 'has an open incident';

  if (mode === 'PAGE_ANYWAY') {
    return {
      action: 'OPEN_NEW',
      mode: 'PAGE_ANYWAY',
      decision: `paged anyway because org correlation mode is PAGE_ANYWAY (${match.upstreamService.name} ${statusPhrase}, incident ${code})`,
      upstreamService: match.upstreamService,
      upstreamIncident: match.upstreamIncident,
    };
  }

  // Safety Valve 1: Never suppress SEV1 on a CRITICAL service unless explicitly configured
  if (
    failingService?.criticality === 'CRITICAL' &&
    calculatedSeverity === 'SEV1' &&
    !allowSuppressCriticalSev1
  ) {
    return {
      action: 'OPEN_NEW',
      mode,
      safetyValve: 'CRITICAL_SEV1',
      decision: `not suppressed: SEV1 on CRITICAL service ${failingService.name} (safety valve)`,
      upstreamService: match.upstreamService,
      upstreamIncident: match.upstreamIncident,
    };
  }

  // Safety Valve 2: Upstream incident is ACKNOWLEDGED but downstream keeps failing past configurable time
  const inc = match.upstreamIncident;
  const isAcked = inc.status === 'ACKNOWLEDGED' || Boolean(inc.acknowledgedAt);
  if (isAcked && downstreamEscalationMinutes >= 0) {
    const suppressedList = Array.isArray(inc.suppressedServices) ? inc.suppressedServices : [];
    const existingEntry = suppressedList.find((s) => s.serviceId === failingService?.id);
    if (existingEntry && !existingEntry.escalatedAt) {
      const ackMs = inc.acknowledgedAt ? new Date(inc.acknowledgedAt).getTime() : 0;
      const firstSuppressedMs = new Date(existingEntry.firstSuppressedAt).getTime();
      const refMs = Math.max(ackMs, firstSuppressedMs);
      const elapsedMinutes = (new Date(now).getTime() - refMs) / 60000;
      if (elapsedMinutes >= downstreamEscalationMinutes) {
        return {
          action: 'ESCALATE_DOWNSTREAM',
          mode,
          safetyValve: 'UPSTREAM_ACK_TIMEOUT',
          decision: `escalated because ${failingService.name} kept failing for ${Math.round(elapsedMinutes)}m after ${code} was acknowledged`,
          upstreamService: match.upstreamService,
          upstreamIncident: inc,
          path: match.path,
          pathNames: match.pathNames,
        };
      }
    }
  }

  return {
    action: mode === 'GROUP' ? 'GROUP' : 'SUPPRESS',
    mode,
    decision: `suppressed because ${match.upstreamService.name} ${statusPhrase}, incident ${code}`,
    upstreamService: match.upstreamService,
    upstreamIncident: inc,
    path: match.path,
    pathNames: match.pathNames,
  };
}

/**
 * Computes impacted services through the dependency graph, affected customers,
 * and an overall incident impact score.
 */
export function computeCustomerImpact({
  rootServiceId,
  services = [],
  dependencies = [],
  customerServices = [],
  additionalImpactedServices = [],
  topTierCustomerTiers = DEFAULT_TOP_TIER_CUSTOMERS,
}) {
  const serviceById = new Map(services.map((s) => [s.id, s]));
  const rootService = serviceById.get(rootServiceId) || null;

  const blast = rootServiceId
    ? computeBlastRadius(rootServiceId, services, dependencies)
    : { impacted: [], totalImpacted: 0 };

  const impactedMap = new Map();
  for (const item of blast.impacted || []) {
    impactedMap.set(item.serviceId, {
      ...item,
      pathNames: (item.path || []).map((id) => serviceById.get(id)?.name || id),
    });
  }

  for (const extra of additionalImpactedServices || []) {
    if (!extra?.serviceId || extra.serviceId === rootServiceId) continue;
    if (!impactedMap.has(extra.serviceId)) {
      const svc = serviceById.get(extra.serviceId);
      const path = extra.path || [rootServiceId, extra.serviceId].filter(Boolean);
      impactedMap.set(extra.serviceId, {
        serviceId: extra.serviceId,
        name: extra.name || svc?.name || extra.serviceId,
        criticality: extra.criticality || svc?.criticality || 'MEDIUM',
        depth: extra.depth ?? 1,
        strength: extra.strength || 'HARD',
        path,
        pathNames: path.map((id) => serviceById.get(id)?.name || id),
      });
    }
  }

  const impactedServices = Array.from(impactedMap.values());

  // Build map of all affected service IDs (root + impacted) -> metadata
  const affectedServiceDepth = new Map();
  const affectedServicePath = new Map();
  if (rootServiceId) {
    affectedServiceDepth.set(rootServiceId, 0);
    affectedServicePath.set(rootServiceId, [rootService?.name || rootServiceId]);
  }
  for (const imp of impactedServices) {
    affectedServiceDepth.set(imp.serviceId, imp.depth ?? 1);
    affectedServicePath.set(
      imp.serviceId,
      imp.pathNames || (imp.path || []).map((id) => serviceById.get(id)?.name || id)
    );
  }

  // Group CustomerService matches by customer
  const customerMap = new Map();
  for (const cs of customerServices || []) {
    if (!affectedServiceDepth.has(cs.serviceId)) continue;
    const customer = cs.customer;
    if (!customer) continue;

    const svc = serviceById.get(cs.serviceId);
    const tierUpper = String(customer.tier || 'STANDARD').toUpperCase();
    const tierWeight = CUSTOMER_TIER_WEIGHTS[tierUpper] ?? 2;
    const weight = Number(cs.weight ?? 1.0);
    const depth = affectedServiceDepth.get(cs.serviceId) ?? 0;
    const contribution = Number((tierWeight * weight * (1 / (1 + depth * 0.25))).toFixed(2));

    if (!customerMap.has(customer.id)) {
      customerMap.set(customer.id, {
        customerId: customer.id,
        name: customer.name,
        tier: customer.tier || 'STANDARD',
        externalId: customer.externalId || null,
        tierWeight,
        score: 0,
        maxWeight: 0,
        matchedServices: [],
      });
    }

    const entry = customerMap.get(customer.id);
    entry.score = Number((entry.score + contribution).toFixed(2));
    entry.maxWeight = Math.max(entry.maxWeight, weight);
    entry.matchedServices.push({
      serviceId: cs.serviceId,
      serviceName: svc?.name || cs.service?.name || cs.serviceId,
      weight,
      depth,
      path: affectedServicePath.get(cs.serviceId) || [],
      contribution,
    });
  }

  const affectedCustomers = Array.from(customerMap.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.tierWeight !== a.tierWeight) return b.tierWeight - a.tierWeight;
    return String(a.name).localeCompare(String(b.name));
  });

  const customerImpactScore = Number(
    affectedCustomers.reduce((sum, c) => sum + c.score, 0).toFixed(2)
  );

  let serviceImpactScore = rootService ? CRITICALITY_WEIGHT[rootService.criticality] || 2 : 0;
  for (const imp of impactedServices) {
    serviceImpactScore += CRITICALITY_WEIGHT[imp.criticality] || 2;
  }

  const impactScore = Number((customerImpactScore + serviceImpactScore).toFixed(2));

  const normalizedTopTiers = new Set(
    (Array.isArray(topTierCustomerTiers) && topTierCustomerTiers.length > 0
      ? topTierCustomerTiers
      : DEFAULT_TOP_TIER_CUSTOMERS
    ).map((t) => String(t).toUpperCase())
  );

  const topTierAffected = affectedCustomers.some((c) =>
    normalizedTopTiers.has(String(c.tier || '').toUpperCase())
  );

  return {
    impactedServices,
    impactCount: impactedServices.length,
    impactScore,
    customerImpactScore,
    serviceImpactScore,
    affectedCustomers,
    affectedCustomerCount: affectedCustomers.length,
    topTierAffected,
  };
}

/**
 * Pure RFC-4180 CSV parser with zero external dependencies.
 * Supports header columns: name, tier, externalId / external_id, notes, services (e.g. "api:2;db:1"),
 * or service / service_name + weight.
 */
export function parseCustomerCsv(csvText) {
  if (!csvText || typeof csvText !== 'string') return [];

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }

  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const idxOf = (...names) => {
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const nameIdx = idxOf('name', 'customername');
  const tierIdx = idxOf('tier', 'customertier', 'plan');
  const extIdx = idxOf('externalid', 'extid', 'id');
  const notesIdx = idxOf('notes', 'note');
  const servicesIdx = idxOf('services', 'servicelist');
  const singleSvcIdx = idxOf('service', 'servicename', 'serviceid');
  const weightIdx = idxOf('weight', 'serviceweight');

  const merged = new Map();

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const name = nameIdx >= 0 ? cols[nameIdx] : '';
    const externalId = extIdx >= 0 && cols[extIdx] ? cols[extIdx] : null;
    if (!name && !externalId) continue;

    const key = externalId ? `ext:${externalId}` : `name:${name.toLowerCase()}`;
    if (!merged.has(key)) {
      merged.set(key, {
        name: name || externalId,
        tier: (tierIdx >= 0 && cols[tierIdx] ? cols[tierIdx] : 'STANDARD').toUpperCase(),
        externalId,
        notes: notesIdx >= 0 && cols[notesIdx] ? cols[notesIdx] : null,
        services: [],
      });
    }

    const entry = merged.get(key);
    if (servicesIdx >= 0 && cols[servicesIdx]) {
      const parts = cols[servicesIdx]
        .split(/[;|]/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const part of parts) {
        const [svcRef, rawWeight] = part.split(':').map((s) => s.trim());
        if (svcRef) {
          const parsedW = rawWeight ? Number(rawWeight) : 1.0;
          entry.services.push({
            serviceRef: svcRef,
            weight: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : 1.0,
          });
        }
      }
    }

    if (singleSvcIdx >= 0 && cols[singleSvcIdx]) {
      const parsedW = weightIdx >= 0 && cols[weightIdx] ? Number(cols[weightIdx]) : 1.0;
      entry.services.push({
        serviceRef: cols[singleSvcIdx],
        weight: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : 1.0,
      });
    }
  }

  return Array.from(merged.values());
}
