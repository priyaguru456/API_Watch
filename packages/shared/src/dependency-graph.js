/**
 * Pure Dependency Graph Engine, Health Propagation, Blast Radius & Probable Origin Ranking
 *
 * Edge direction convention:
 *   fromServiceId -> toServiceId means `fromService` DEPENDS ON `toService`.
 *   Failure propagation and blast radius travel in REVERSE (toService -> fromService).
 */

export const STATUS_RANK = {
  OPERATIONAL: 0,
  ACTIVE: 0,
  DEGRADED: 1,
  DOWN: 2,
};

export const CRITICALITY_WEIGHT = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export function normalizeServiceStatus(status) {
  if (!status) return 'OPERATIONAL';
  if (status === 'ACTIVE') return 'OPERATIONAL';
  return status;
}

export function isFailingStatus(status) {
  const norm = normalizeServiceStatus(status);
  return norm === 'DOWN' || norm === 'DEGRADED';
}

function compareServiceIds(a, b, serviceMap) {
  const sa = serviceMap.get(a);
  const sb = serviceMap.get(b);
  const nameA = (sa?.name || a).toLowerCase();
  const nameB = (sb?.name || b).toLowerCase();
  if (nameA !== nameB) return nameA < nameB ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function buildAdjacency(services, dependencies) {
  const serviceMap = new Map();
  const outgoing = new Map(); // fromId -> edge[]
  const incoming = new Map(); // toId -> edge[]

  for (const s of services) {
    serviceMap.set(s.id, s);
    outgoing.set(s.id, []);
    incoming.set(s.id, []);
  }

  // Sort dependencies deterministically
  const sortedDeps = [...dependencies].sort((a, b) => {
    const cmpFrom = a.fromServiceId.localeCompare(b.fromServiceId);
    if (cmpFrom !== 0) return cmpFrom;
    return a.toServiceId.localeCompare(b.toServiceId);
  });

  for (const dep of sortedDeps) {
    if (!serviceMap.has(dep.fromServiceId) || !serviceMap.has(dep.toServiceId)) continue;
    outgoing.get(dep.fromServiceId).push(dep);
    incoming.get(dep.toServiceId).push(dep);
  }

  return {
    serviceMap,
    outgoing,
    incoming,
    validDeps: sortedDeps.filter(
      (d) => serviceMap.has(d.fromServiceId) && serviceMap.has(d.toServiceId)
    ),
  };
}

/**
 * Detects Strongly Connected Components (Tarjan's algorithm).
 * Cycles are SCCs with size > 1 or a self-loop (fromServiceId === toServiceId).
 */
export function detectStronglyConnectedComponents(services, dependencies) {
  const { serviceMap, outgoing } = buildAdjacency(services, dependencies);
  const nodeIds = Array.from(serviceMap.keys()).sort((a, b) => compareServiceIds(a, b, serviceMap));

  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const stack = [];
  const sccs = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const edge of outgoing.get(v) || []) {
      const w = edge.toServiceId;
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const scc = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        scc.push(w);
      } while (w !== v);
      scc.sort((a, b) => compareServiceIds(a, b, serviceMap));
      sccs.push(scc);
    }
  }

  for (const id of nodeIds) {
    if (!indices.has(id)) {
      strongConnect(id);
    }
  }

  const selfLoops = new Set();
  for (const dep of dependencies) {
    if (dep.fromServiceId === dep.toServiceId && serviceMap.has(dep.fromServiceId)) {
      selfLoops.add(dep.fromServiceId);
    }
  }

  const cycles = sccs.filter(
    (scc) => scc.length > 1 || (scc.length === 1 && selfLoops.has(scc[0]))
  );

  return {
    sccs,
    cycles,
    hasCycles: cycles.length > 0,
  };
}

/**
 * Computes topological layers on the condensed DAG.
 * - nodeLayer: 0 for leaf dependencies (no outgoing deps), higher for upstream dependents.
 * - nodeDepth: 0 for entrypoints (no incoming dependents), higher for deeper dependencies.
 */
export function computeTopologicalLayers(services, dependencies) {
  const { serviceMap, outgoing } = buildAdjacency(services, dependencies);
  const { sccs, cycles, hasCycles } = detectStronglyConnectedComponents(services, dependencies);

  const nodeToScc = new Map();
  sccs.forEach((scc, idx) => {
    for (const id of scc) nodeToScc.set(id, idx);
  });

  const sccCount = sccs.length;
  const sccOut = Array.from({ length: sccCount }, () => new Set());
  const sccIn = Array.from({ length: sccCount }, () => new Set());

  for (const [fromId, edges] of outgoing.entries()) {
    const sccA = nodeToScc.get(fromId);
    for (const edge of edges) {
      const sccB = nodeToScc.get(edge.toServiceId);
      if (sccA !== sccB) {
        sccOut[sccA].add(sccB);
        sccIn[sccB].add(sccA);
      }
    }
  }

  // Bottom-up layer (0 = leaf dependency with no outgoing deps)
  const sccLayer = new Array(sccCount).fill(0);
  const outDeg = sccOut.map((set) => set.size);
  const queueBottomUp = [];
  for (let i = 0; i < sccCount; i++) {
    if (outDeg[i] === 0) queueBottomUp.push(i);
  }
  while (queueBottomUp.length > 0) {
    const curr = queueBottomUp.shift();
    for (const parentScc of sccIn[curr]) {
      sccLayer[parentScc] = Math.max(sccLayer[parentScc], sccLayer[curr] + 1);
      outDeg[parentScc] -= 1;
      if (outDeg[parentScc] === 0) {
        queueBottomUp.push(parentScc);
      }
    }
  }

  // Top-down depth (0 = entrypoint with no incoming dependents)
  const sccDepth = new Array(sccCount).fill(0);
  const inDeg = sccIn.map((set) => set.size);
  const queueTopDown = [];
  for (let i = 0; i < sccCount; i++) {
    if (inDeg[i] === 0) queueTopDown.push(i);
  }
  while (queueTopDown.length > 0) {
    const curr = queueTopDown.shift();
    for (const childScc of sccOut[curr]) {
      sccDepth[childScc] = Math.max(sccDepth[childScc], sccDepth[curr] + 1);
      inDeg[childScc] -= 1;
      if (inDeg[childScc] === 0) {
        queueTopDown.push(childScc);
      }
    }
  }

  const nodeLayer = {};
  const nodeDepth = {};
  const maxLayer = sccLayer.length > 0 ? Math.max(...sccLayer) : 0;
  const layers = Array.from({ length: maxLayer + 1 }, () => []);

  for (const id of serviceMap.keys()) {
    const sccIdx = nodeToScc.get(id);
    const layer = sccLayer[sccIdx] ?? 0;
    const depth = sccDepth[sccIdx] ?? 0;
    nodeLayer[id] = layer;
    nodeDepth[id] = depth;
    layers[layer].push(id);
  }

  for (const layerArr of layers) {
    layerArr.sort((a, b) => compareServiceIds(a, b, serviceMap));
  }

  return {
    layers,
    nodeLayer,
    nodeDepth,
    sccs,
    cycles,
    hasCycles,
  };
}

/**
 * Reverse reachability BFS for Blast Radius ("what breaks if X fails").
 * Traverses incoming edges (toServiceId -> fromServiceId).
 */
export function computeBlastRadius(targetServiceId, services, dependencies) {
  const { serviceMap, incoming } = buildAdjacency(services, dependencies);
  if (!serviceMap.has(targetServiceId)) {
    return {
      rootServiceId: targetServiceId,
      impacted: [],
      totalImpacted: 0,
      maxDepth: 0,
      hardImpactedCount: 0,
      softImpactedCount: 0,
    };
  }

  // Track best path & strongest reachability (HARD > SOFT) per impacted node
  const visited = new Map(); // serviceId -> { depth, strength, path }
  const queue = [
    {
      serviceId: targetServiceId,
      depth: 0,
      strength: 'HARD',
      path: [], // edges from impacted node down to targetServiceId
    },
  ];

  while (queue.length > 0) {
    const current = queue.shift();
    const dependents = incoming.get(current.serviceId) || [];

    for (const edge of dependents) {
      const upstreamId = edge.fromServiceId;
      if (upstreamId === targetServiceId) continue;

      const nextDepth = current.depth + 1;
      const edgeStrength = edge.strength || 'HARD';
      const nextStrength = current.strength === 'HARD' && edgeStrength === 'HARD' ? 'HARD' : 'SOFT';

      const upstreamService = serviceMap.get(upstreamId);
      const nextPath = [
        {
          fromServiceId: upstreamId,
          fromServiceName: upstreamService?.name || upstreamId,
          toServiceId: current.serviceId,
          toServiceName: serviceMap.get(current.serviceId)?.name || current.serviceId,
          type: edge.type || 'SYNC',
          strength: edgeStrength,
        },
        ...current.path,
      ];

      const prev = visited.get(upstreamId);
      // Visit if unseen, or if we found a HARD path replacing a SOFT path at same/shorter depth
      const isBetter =
        !prev ||
        nextDepth < prev.depth ||
        (nextDepth === prev.depth && nextStrength === 'HARD' && prev.strength !== 'HARD');

      if (isBetter) {
        visited.set(upstreamId, {
          depth: nextDepth,
          strength: nextStrength,
          path: nextPath,
        });
        queue.push({
          serviceId: upstreamId,
          depth: nextDepth,
          strength: nextStrength,
          path: nextPath,
        });
      }
    }
  }

  const impacted = [];
  let maxDepth = 0;
  let hardImpactedCount = 0;
  let softImpactedCount = 0;

  for (const [serviceId, info] of visited.entries()) {
    const svc = serviceMap.get(serviceId);
    if (!svc) continue;
    if (info.depth > maxDepth) maxDepth = info.depth;
    if (info.strength === 'HARD') hardImpactedCount += 1;
    else softImpactedCount += 1;

    impacted.push({
      serviceId,
      name: svc.name,
      criticality: svc.criticality || 'MEDIUM',
      environment: svc.environment || 'prod',
      serviceGroupId: svc.serviceGroupId || null,
      status: svc.status || 'OPERATIONAL',
      effectiveStatus: svc.effectiveStatus || svc.status || 'OPERATIONAL',
      depth: info.depth,
      strength: info.strength,
      path: info.path,
    });
  }

  impacted.sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    const wA = CRITICALITY_WEIGHT[a.criticality] || 0;
    const wB = CRITICALITY_WEIGHT[b.criticality] || 0;
    if (wA !== wB) return wB - wA;
    return a.name.localeCompare(b.name);
  });

  return {
    rootServiceId: targetServiceId,
    impacted,
    totalImpacted: impacted.length,
    maxDepth,
    hardImpactedCount,
    softImpactedCount,
  };
}

/**
 * Finds simple dependency paths from `fromServiceId` to `toServiceId`
 * following outgoing dependency edges (fromServiceId -> toServiceId).
 */
export function findDependencyPaths(
  fromServiceId,
  toServiceId,
  services,
  dependencies,
  { maxPaths = 10 } = {}
) {
  const { serviceMap, outgoing } = buildAdjacency(services, dependencies);
  if (!serviceMap.has(fromServiceId) || !serviceMap.has(toServiceId)) {
    return { paths: [], shortestPath: null };
  }

  const paths = [];
  const visited = new Set([fromServiceId]);

  function dfs(currentId, nodeAcc, edgeAcc, strengthAcc) {
    if (paths.length >= maxPaths) return;
    if (currentId === toServiceId && edgeAcc.length > 0) {
      paths.push({
        nodes: nodeAcc.map((id) => ({
          serviceId: id,
          name: serviceMap.get(id)?.name || id,
          status: serviceMap.get(id)?.status || 'OPERATIONAL',
          effectiveStatus:
            serviceMap.get(id)?.effectiveStatus || serviceMap.get(id)?.status || 'OPERATIONAL',
        })),
        edges: edgeAcc,
        strength: strengthAcc,
        length: edgeAcc.length,
      });
      return;
    }

    for (const edge of outgoing.get(currentId) || []) {
      const nextId = edge.toServiceId;
      if (visited.has(nextId)) continue;
      visited.add(nextId);
      const edgeStrength = edge.strength || 'HARD';
      const nextStrength = strengthAcc === 'HARD' && edgeStrength === 'HARD' ? 'HARD' : 'SOFT';
      dfs(
        nextId,
        [...nodeAcc, nextId],
        [
          ...edgeAcc,
          {
            id: edge.id,
            fromServiceId: currentId,
            toServiceId: nextId,
            type: edge.type || 'SYNC',
            strength: edgeStrength,
          },
        ],
        nextStrength
      );
      visited.delete(nextId);
    }
  }

  dfs(fromServiceId, [fromServiceId], [], 'HARD');

  paths.sort((a, b) => {
    if (a.length !== b.length) return a.length - b.length;
    if (a.strength !== b.strength) return a.strength === 'HARD' ? -1 : 1;
    return 0;
  });

  return {
    paths,
    shortestPath: paths[0] || null,
  };
}

/**
 * Detects critical paths and Single Points of Failure (SPOFs).
 * A SPOF is a service with multiple dependents (>= 2), at least 1 HARD dependent,
 * and no redundant alternative dependency in the graph.
 */
export function detectCriticalPathsAndSpofs(services, dependencies) {
  const { serviceMap, outgoing, incoming } = buildAdjacency(services, dependencies);
  const { layers, nodeLayer, hasCycles } = computeTopologicalLayers(services, dependencies);

  // Critical paths: longest chains from entrypoints (in-degree 0) to leaves (out-degree 0)
  const memo = new Map();
  const visiting = new Set();

  function longestPathFrom(nodeId) {
    if (memo.has(nodeId)) return memo.get(nodeId);
    if (visiting.has(nodeId)) return [[nodeId]]; // break cycles safely

    visiting.add(nodeId);
    const edges = outgoing.get(nodeId) || [];
    let best = [nodeId];

    for (const edge of edges) {
      if (edge.toServiceId === nodeId) continue;
      const subPaths = longestPathFrom(edge.toServiceId);
      for (const sp of subPaths) {
        const candidate = [nodeId, ...sp];
        if (candidate.length > best.length) {
          best = candidate;
        }
      }
    }

    visiting.delete(nodeId);
    memo.set(nodeId, [best]);
    return [best];
  }

  const allLongest = [];
  for (const id of serviceMap.keys()) {
    if ((incoming.get(id) || []).length === 0) {
      const res = longestPathFrom(id);
      for (const p of res) {
        if (p.length > 1) allLongest.push(p);
      }
    }
  }

  // Fallback if all nodes are in a cycle
  if (allLongest.length === 0 && hasCycles) {
    for (const id of serviceMap.keys()) {
      const res = longestPathFrom(id);
      for (const p of res) {
        if (p.length > 1) allLongest.push(p);
      }
    }
  }

  const maxLen = allLongest.reduce((m, p) => Math.max(m, p.length), 0);
  const criticalPaths = allLongest
    .filter((p) => p.length === maxLen && maxLen > 1)
    .map((p) => {
      let hardOnly = true;
      for (let i = 0; i < p.length - 1; i++) {
        const edge = (outgoing.get(p[i]) || []).find((e) => e.toServiceId === p[i + 1]);
        if (!edge || edge.strength !== 'HARD') {
          hardOnly = false;
          break;
        }
      }
      return {
        path: p,
        pathNames: p.map((id) => serviceMap.get(id)?.name || id),
        length: p.length - 1,
        hardOnly,
      };
    });

  // SPOF detection
  const spofs = [];
  for (const [serviceId, svc] of serviceMap.entries()) {
    const directDependents = incoming.get(serviceId) || [];
    const hardDependents = directDependents.filter((e) => (e.strength || 'HARD') === 'HARD');
    const blast = computeBlastRadius(serviceId, services, dependencies);

    // Check redundancy: if every dependent only relies on this service without a SOFT fallback
    const hasHardDependents = hardDependents.length > 0;
    const manyDependents = directDependents.length >= 2 || blast.totalImpacted >= 2;

    if (manyDependents && hasHardDependents) {
      // Check if dependents have multiple dependencies of the same type/group (simple redundancy heuristic)
      const dependentsWithoutRedundancy = hardDependents.filter((edge) => {
        const depEdges = outgoing.get(edge.fromServiceId) || [];
        const sameTypeAlternatives = depEdges.filter(
          (other) =>
            other.toServiceId !== serviceId && other.type === edge.type && other.strength === 'SOFT'
        );
        return sameTypeAlternatives.length === 0;
      });

      if (
        dependentsWithoutRedundancy.length >= 1 &&
        (directDependents.length >= 2 || blast.hardImpactedCount >= 2)
      ) {
        spofs.push({
          serviceId,
          name: svc.name,
          criticality: svc.criticality || 'MEDIUM',
          layer: nodeLayer[serviceId] ?? 0,
          directDependentCount: directDependents.length,
          hardDependentCount: hardDependents.length,
          totalBlastRadius: blast.totalImpacted,
          reason: `${directDependents.length} direct dependent(s) (${hardDependents.length} HARD) and ${blast.totalImpacted} total upstream service(s) affected with no redundant fallback`,
        });
      }
    }
  }

  spofs.sort((a, b) => {
    if (b.totalBlastRadius !== a.totalBlastRadius) return b.totalBlastRadius - a.totalBlastRadius;
    return b.hardDependentCount - a.hardDependentCount;
  });

  return {
    criticalPaths,
    spofs,
    layers,
  };
}

/**
 * Propagates health status across the dependency graph.
 * Rules:
 *   1. PAUSED service retains PAUSED effectiveStatus.
 *   2. HARD dependency DOWN -> dependent is at least DEGRADED.
 *   3. HARD or SOFT dependency DEGRADED -> dependent is at least DEGRADED (if OPERATIONAL).
 *   4. SOFT dependency issues (DOWN or DEGRADED) never cause dependent to exceed DEGRADED.
 *
 * Returns effectiveStatus and propagationReason chain for every service.
 */
export function propagateHealth(services, dependencies) {
  const { serviceMap, outgoing } = buildAdjacency(services, dependencies);
  const { layers } = computeTopologicalLayers(services, dependencies);

  // Ordered bottom-up (leaves first)
  const orderedIds = layers.flat();

  const state = new Map();
  for (const [id, svc] of serviceMap.entries()) {
    const ownStatus = normalizeServiceStatus(svc.status || 'OPERATIONAL');
    state.set(id, {
      serviceId: id,
      ownStatus,
      effectiveStatus: ownStatus,
      causes: [],
    });
  }

  // Fixed-point iteration (converges in 1 pass for DAGs, <= N passes for cycles)
  const maxIterations = Math.max(1, serviceMap.size + 1);
  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;

    for (const id of orderedIds) {
      const current = state.get(id);
      if (current.ownStatus === 'PAUSED') {
        continue;
      }

      let nextEffective = current.ownStatus;
      const nextCauses = [];

      for (const edge of outgoing.get(id) || []) {
        const depState = state.get(edge.toServiceId);
        const depSvc = serviceMap.get(edge.toServiceId);
        if (!depState || !depSvc) continue;

        const depEffective = depState.effectiveStatus;
        if (depEffective !== 'DOWN' && depEffective !== 'DEGRADED') continue;

        const strength = edge.strength || 'HARD';
        let rule = null;

        if (strength === 'HARD' && depEffective === 'DOWN') {
          // HARD dependency DOWN makes the dependent at least DEGRADED
          rule = 'HARD_DEPENDENCY_DOWN';
          if (STATUS_RANK[nextEffective] < STATUS_RANK.DEGRADED) {
            nextEffective = 'DEGRADED';
          }
        } else if (strength === 'HARD' && depEffective === 'DEGRADED') {
          rule = 'HARD_DEPENDENCY_DEGRADED';
          if (STATUS_RANK[nextEffective] < STATUS_RANK.DEGRADED) {
            nextEffective = 'DEGRADED';
          }
        } else if (strength === 'SOFT') {
          // SOFT dependency issues never exceed DEGRADED
          rule = 'SOFT_DEPENDENCY_ISSUE';
          if (STATUS_RANK[nextEffective] < STATUS_RANK.DEGRADED) {
            nextEffective = 'DEGRADED';
          }
        }

        if (rule) {
          nextCauses.push({
            serviceId: depSvc.id,
            serviceName: depSvc.name,
            dependencyOwnStatus: depState.ownStatus,
            dependencyEffectiveStatus: depEffective,
            strength,
            type: edge.type || 'SYNC',
            rule,
            upstreamCauses: depState.causes.slice(0, 5),
          });
        }
      }

      const prevSignature = `${current.effectiveStatus}:${current.causes.length}`;
      const nextSignature = `${nextEffective}:${nextCauses.length}`;
      if (
        prevSignature !== nextSignature ||
        JSON.stringify(current.causes) !== JSON.stringify(nextCauses)
      ) {
        current.effectiveStatus = nextEffective;
        current.causes = nextCauses;
        changed = true;
      }
    }

    if (!changed) break;
  }

  const resultsByServiceId = new Map();
  const results = [];

  for (const [id, item] of state.entries()) {
    const propagated = item.effectiveStatus !== item.ownStatus;
    const propagationReason = {
      ownStatus: item.ownStatus,
      effectiveStatus: item.effectiveStatus,
      propagated,
      causes: item.causes,
    };
    const record = {
      serviceId: id,
      ownStatus: item.ownStatus,
      effectiveStatus: item.effectiveStatus,
      propagated,
      propagationReason,
    };
    resultsByServiceId.set(id, record);
    results.push(record);
  }

  return {
    resultsByServiceId,
    results,
  };
}

/**
 * Ranks probable origin services when multiple services fail close together.
 * The deepest failing dependency (especially one with no failing dependencies of its own
 * and multiple failing dependents) is ranked highest with supporting reasoning.
 */
export function rankProbableOrigins(services, dependencies) {
  const { serviceMap, outgoing } = buildAdjacency(services, dependencies);
  const { nodeDepth } = computeTopologicalLayers(services, dependencies);
  const { resultsByServiceId } = propagateHealth(services, dependencies);

  const failingIds = new Set();
  for (const [id, svc] of serviceMap.entries()) {
    const prop = resultsByServiceId.get(id);
    const eff = prop?.effectiveStatus || normalizeServiceStatus(svc.status);
    if (isFailingStatus(svc.status) || isFailingStatus(eff)) {
      failingIds.add(id);
    }
  }

  if (failingIds.size === 0) {
    return { probableOrigin: null, candidates: [] };
  }

  const candidates = [];

  for (const id of failingIds) {
    const svc = serviceMap.get(id);
    const prop = resultsByServiceId.get(id);
    const ownStatus = normalizeServiceStatus(svc.status);
    const effectiveStatus = prop?.effectiveStatus || ownStatus;

    // Count direct/transitive dependencies of `id` that are also failing
    const failingDeps = new Set();
    const depQueue = [...(outgoing.get(id) || []).map((e) => e.toServiceId)];
    const seenDeps = new Set([id]);
    while (depQueue.length > 0) {
      const depId = depQueue.shift();
      if (seenDeps.has(depId)) continue;
      seenDeps.add(depId);
      if (failingIds.has(depId)) {
        failingDeps.add(depId);
      }
      for (const nextEdge of outgoing.get(depId) || []) {
        depQueue.push(nextEdge.toServiceId);
      }
    }

    // Count failing services in the blast radius of `id`
    const blast = computeBlastRadius(id, services, dependencies);
    const affectedFailing = blast.impacted.filter((imp) => failingIds.has(imp.serviceId));
    const hardAffectedFailing = affectedFailing.filter((imp) => imp.strength === 'HARD');

    const depth = nodeDepth[id] ?? 0;
    const isLeafFailing = failingDeps.size === 0;

    let score = 0;
    if (ownStatus === 'DOWN') score += 100;
    else if (ownStatus === 'DEGRADED') score += 40;

    if (isLeafFailing) score += 200;
    score += affectedFailing.length * 50;
    score += hardAffectedFailing.length * 20;
    score += depth * 15;
    score += (CRITICALITY_WEIGHT[svc.criticality] || 1) * 2;

    const reasons = [];
    if (ownStatus === 'DOWN') reasons.push('own health check is DOWN');
    else if (ownStatus === 'DEGRADED') reasons.push('own health check is DEGRADED');
    else reasons.push(`effective status is ${effectiveStatus} via propagation`);

    if (isLeafFailing) {
      reasons.push('no failing dependencies beneath it (leaf failure)');
    } else {
      reasons.push(`${failingDeps.size} failing dependency(ies) beneath it`);
    }

    if (affectedFailing.length > 0) {
      reasons.push(`${affectedFailing.length} failing upstream service(s) depend on it`);
    }
    reasons.push(`graph depth ${depth}`);

    candidates.push({
      serviceId: id,
      serviceName: svc.name,
      ownStatus,
      effectiveStatus,
      criticality: svc.criticality || 'MEDIUM',
      score,
      depth,
      isLeafFailing,
      failingDependenciesCount: failingDeps.size,
      affectedFailingCount: affectedFailing.length,
      hardAffectedFailingCount: hardAffectedFailing.length,
      affectedServices: affectedFailing.map((a) => ({
        serviceId: a.serviceId,
        name: a.name,
        depth: a.depth,
        strength: a.strength,
      })),
      reasoning: `Likely origin: ${reasons.join('; ')}.`,
    });
  }

  // Deterministic sort: score desc, then depth desc, then criticality desc, then serviceId asc
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.depth !== a.depth) return b.depth - a.depth;
    const wA = CRITICALITY_WEIGHT[a.criticality] || 0;
    const wB = CRITICALITY_WEIGHT[b.criticality] || 0;
    if (wB !== wA) return wB - wA;
    return a.serviceId.localeCompare(b.serviceId);
  });

  return {
    probableOrigin: candidates[0] || null,
    candidates,
  };
}

/**
 * Full graph analysis helper combining topology, cycles, SPOFs, propagation, and origin ranking.
 */
export function buildDependencyGraphAnalysis(services, dependencies) {
  const topo = computeTopologicalLayers(services, dependencies);
  const { criticalPaths, spofs } = detectCriticalPathsAndSpofs(services, dependencies);
  const propagation = propagateHealth(services, dependencies);
  const originRanking = rankProbableOrigins(services, dependencies);

  return {
    sccs: topo.sccs,
    cycles: topo.cycles,
    hasCycles: topo.hasCycles,
    layers: topo.layers,
    nodeLayer: topo.nodeLayer,
    nodeDepth: topo.nodeDepth,
    criticalPaths,
    spofs,
    propagation: propagation.results,
    originRanking,
  };
}
