import { describe, it, expect } from 'vitest';
import {
  detectStronglyConnectedComponents,
  computeTopologicalLayers,
  computeBlastRadius,
  findDependencyPaths,
  detectCriticalPathsAndSpofs,
  propagateHealth,
  rankProbableOrigins,
} from '../dependency-graph.js';

const svc = (id, name, overrides = {}) => ({
  id,
  name,
  status: 'OPERATIONAL',
  criticality: 'MEDIUM',
  environment: 'prod',
  serviceGroupId: null,
  ...overrides,
});

const dep = (id, fromServiceId, toServiceId, overrides = {}) => ({
  id,
  fromServiceId,
  toServiceId,
  type: 'SYNC',
  strength: 'HARD',
  source: 'MANUAL',
  confidence: 1.0,
  ...overrides,
});

describe('Dependency Graph Engine (Pure)', () => {
  describe('Cycle detection (Strongly Connected Components)', () => {
    it('returns no cycles for a DAG', () => {
      const services = [svc('a', 'gateway'), svc('b', 'auth'), svc('c', 'users-db')];
      const deps = [dep('d1', 'a', 'b'), dep('d2', 'b', 'c')];

      const res = detectStronglyConnectedComponents(services, deps);
      expect(res.hasCycles).toBe(false);
      expect(res.cycles).toEqual([]);
      expect(res.sccs.length).toBe(3);
    });

    it('detects a multi-node cycle via Tarjan SCC', () => {
      const services = [
        svc('a', 'gateway'),
        svc('b', 'orders'),
        svc('c', 'billing'),
        svc('d', 'db'),
      ];
      const deps = [
        dep('d1', 'a', 'b'),
        dep('d2', 'b', 'c'),
        dep('d3', 'c', 'b'), // cycle b <-> c
        dep('d4', 'c', 'd'),
      ];

      const res = detectStronglyConnectedComponents(services, deps);
      expect(res.hasCycles).toBe(true);
      expect(res.cycles.length).toBe(1);
      expect(res.cycles[0]).toEqual(['c', 'b']); // sorted by name: billing, orders
    });
  });

  describe('Topological layers', () => {
    it('assigns layer 0 to leaves and higher layers to upstream dependents', () => {
      const services = [svc('gw', 'gateway'), svc('auth', 'auth'), svc('db', 'db')];
      const deps = [dep('d1', 'gw', 'auth'), dep('d2', 'auth', 'db')];

      const topo = computeTopologicalLayers(services, deps);
      expect(topo.nodeLayer.db).toBe(0);
      expect(topo.nodeLayer.auth).toBe(1);
      expect(topo.nodeLayer.gw).toBe(2);
      expect(topo.nodeDepth.gw).toBe(0);
      expect(topo.nodeDepth.auth).toBe(1);
      expect(topo.nodeDepth.db).toBe(2);
    });
  });

  describe('Blast radius & path queries', () => {
    it('computes reverse reachability with depth, strength, and dependency paths', () => {
      const services = [
        svc('web', 'web-app', { criticality: 'CRITICAL' }),
        svc('gw', 'api-gateway', { criticality: 'HIGH' }),
        svc('auth', 'auth-service', { criticality: 'HIGH' }),
        svc('analytics', 'analytics-worker', { criticality: 'LOW' }),
        svc('db', 'users-db', { criticality: 'CRITICAL' }),
      ];
      const deps = [
        dep('d1', 'web', 'gw', { strength: 'HARD' }),
        dep('d2', 'gw', 'auth', { strength: 'HARD' }),
        dep('d3', 'auth', 'db', { strength: 'HARD' }),
        dep('d4', 'analytics', 'db', { strength: 'SOFT', type: 'ASYNC' }),
      ];

      const blast = computeBlastRadius('db', services, deps);
      expect(blast.totalImpacted).toBe(4);
      expect(blast.maxDepth).toBe(3);
      expect(blast.hardImpactedCount).toBe(3);
      expect(blast.softImpactedCount).toBe(1);

      const byId = new Map(blast.impacted.map((i) => [i.serviceId, i]));
      expect(byId.get('auth').depth).toBe(1);
      expect(byId.get('auth').strength).toBe('HARD');
      expect(byId.get('analytics').depth).toBe(1);
      expect(byId.get('analytics').strength).toBe('SOFT');
      expect(byId.get('gw').depth).toBe(2);
      expect(byId.get('web').depth).toBe(3);
      expect(byId.get('web').path.length).toBe(3);

      const pathRes = findDependencyPaths('web', 'db', services, deps);
      expect(pathRes.paths.length).toBe(1);
      expect(pathRes.shortestPath.length).toBe(3);
      expect(pathRes.shortestPath.strength).toBe('HARD');
    });
  });

  describe('Critical path and SPOF detection', () => {
    it('detects single points of failure with multiple HARD dependents and no redundancy', () => {
      const services = [
        svc('s1', 'checkout'),
        svc('s2', 'orders'),
        svc('s3', 'billing'),
        svc('db', 'core-postgres', { criticality: 'CRITICAL' }),
      ];
      const deps = [
        dep('d1', 's1', 'db', { strength: 'HARD', type: 'DATABASE' }),
        dep('d2', 's2', 'db', { strength: 'HARD', type: 'DATABASE' }),
        dep('d3', 's3', 'db', { strength: 'HARD', type: 'DATABASE' }),
      ];

      const { criticalPaths, spofs } = detectCriticalPathsAndSpofs(services, deps);
      expect(criticalPaths.length).toBeGreaterThanOrEqual(1);
      expect(spofs.length).toBe(1);
      expect(spofs[0].serviceId).toBe('db');
      expect(spofs[0].directDependentCount).toBe(3);
    });
  });

  describe('Health propagation rules', () => {
    it('HARD dependency DOWN makes dependent at least DEGRADED and propagates transitively', () => {
      const services = [
        svc('gw', 'gateway', { status: 'OPERATIONAL' }),
        svc('auth', 'auth', { status: 'OPERATIONAL' }),
        svc('db', 'users-db', { status: 'DOWN' }),
      ];
      const deps = [
        dep('d1', 'gw', 'auth', { strength: 'HARD' }),
        dep('d2', 'auth', 'db', { strength: 'HARD' }),
      ];

      const { resultsByServiceId } = propagateHealth(services, deps);
      expect(resultsByServiceId.get('db').effectiveStatus).toBe('DOWN');
      expect(resultsByServiceId.get('auth').effectiveStatus).toBe('DEGRADED');
      expect(resultsByServiceId.get('auth').propagated).toBe(true);
      expect(resultsByServiceId.get('auth').propagationReason.causes[0].rule).toBe(
        'HARD_DEPENDENCY_DOWN'
      );
      expect(resultsByServiceId.get('gw').effectiveStatus).toBe('DEGRADED');
      expect(resultsByServiceId.get('gw').propagated).toBe(true);
    });

    it('SOFT dependency issues never exceed DEGRADED', () => {
      const services = [
        svc('app', 'app', { status: 'OPERATIONAL' }),
        svc('down-app', 'down-app', { status: 'DOWN' }),
        svc('cache', 'cache', { status: 'DOWN' }),
      ];
      const deps = [
        dep('d1', 'app', 'cache', { strength: 'SOFT' }),
        dep('d2', 'down-app', 'cache', { strength: 'SOFT' }),
      ];

      const { resultsByServiceId } = propagateHealth(services, deps);
      expect(resultsByServiceId.get('app').effectiveStatus).toBe('DEGRADED');
      expect(resultsByServiceId.get('down-app').effectiveStatus).toBe('DOWN');
    });

    it('PAUSED services remain PAUSED', () => {
      const services = [
        svc('paused', 'paused-svc', { status: 'PAUSED' }),
        svc('db', 'db', { status: 'DOWN' }),
      ];
      const deps = [dep('d1', 'paused', 'db', { strength: 'HARD' })];

      const { resultsByServiceId } = propagateHealth(services, deps);
      expect(resultsByServiceId.get('paused').effectiveStatus).toBe('PAUSED');
    });
  });

  describe('Probable origin ranking', () => {
    it('deterministically ranks the deepest failing dependency as probable origin', () => {
      const services = [
        svc('gw', 'api-gateway', { status: 'DOWN', criticality: 'CRITICAL' }),
        svc('orders', 'orders-svc', { status: 'DOWN', criticality: 'HIGH' }),
        svc('payments', 'payments-svc', { status: 'DEGRADED', criticality: 'HIGH' }),
        svc('pg', 'payments-db', { status: 'DOWN', criticality: 'CRITICAL' }),
      ];
      const deps = [
        dep('d1', 'gw', 'orders', { strength: 'HARD' }),
        dep('d2', 'orders', 'payments', { strength: 'HARD' }),
        dep('d3', 'payments', 'pg', { strength: 'HARD' }),
      ];

      const ranking = rankProbableOrigins(services, deps);
      expect(ranking.probableOrigin).not.toBeNull();
      expect(ranking.probableOrigin.serviceId).toBe('pg');
      expect(ranking.probableOrigin.isLeafFailing).toBe(true);
      expect(ranking.probableOrigin.affectedFailingCount).toBe(3);
      expect(ranking.probableOrigin.reasoning).toContain('leaf failure');

      // Deterministic on repeated runs
      const ranking2 = rankProbableOrigins([...services].reverse(), [...deps].reverse());
      expect(ranking2.candidates.map((c) => c.serviceId)).toEqual(
        ranking.candidates.map((c) => c.serviceId)
      );
    });
  });
});
