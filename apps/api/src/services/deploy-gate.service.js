import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import { env, isDeploymentFrozen, NotFoundError } from '@apiwatch/shared';
import { computeSloMetrics } from '../../../worker/src/slo/slo-engine.js';
import { canonicalJson, createAuditService } from './audit.service.js';

export const GATE_DECISIONS = ['ALLOW', 'WARN', 'BLOCK'];

export const GATE_REASON_CODES = [
  'LOW_ERROR_BUDGET',
  'OPEN_INCIDENT',
  'DEPLOYMENT_FREEZE',
  'MAINTENANCE_WINDOW',
  'HIGH_CHANGE_FAILURE_RATE',
  'HIGH_BURN_RATE',
];

export const DEFAULT_REASON_ACTIONS = {
  LOW_ERROR_BUDGET: 'BLOCK',
  OPEN_INCIDENT: 'BLOCK',
  DEPLOYMENT_FREEZE: 'BLOCK',
  MAINTENANCE_WINDOW: 'WARN',
  HIGH_CHANGE_FAILURE_RATE: 'WARN',
  HIGH_BURN_RATE: 'BLOCK',
};

export const DEFAULT_POLICY = {
  id: null,
  name: 'Built-in Default Policy',
  isEnabled: true,
  dryRun: false,
  minErrorBudgetPercent: 10.0,
  maxBurnRate: 6.0,
  maxChangeFailureRatePercent: 25.0,
  cfrWindowDays: 14,
  cfrMinDeployments: 1,
  reasonActions: { ...DEFAULT_REASON_ACTIONS },
  overrideRoles: ['OWNER', 'ADMIN'],
};

const DEFAULT_PROOF_TTL_SECONDS = 900; // 15 minutes

function getGateHmacSecret() {
  return (
    process.env.DEPLOY_GATE_HMAC_SECRET ||
    env.JWT_SECRET ||
    'apiwatch-deploy-gate-dev-secret-change-in-production'
  );
}

/**
 * Signs a canonical gate proof payload with HMAC-SHA256.
 *
 * @param {object} proofPayload
 * @returns {string}
 */
export function signGateProof(proofPayload) {
  const secret = getGateHmacSecret();
  return crypto.createHmac('sha256', secret).update(canonicalJson(proofPayload)).digest('hex');
}

/**
 * Verifies an HMAC-SHA256 signed gate proof.
 *
 * @param {{ payload: object, signature: string }} proof
 * @param {{ now?: Date }} [options]
 * @returns {{ valid: boolean, expired: boolean, reason: string | null, payload: object | null }}
 */
export function verifyGateProof(proof, { now = new Date() } = {}) {
  if (!proof || typeof proof !== 'object' || !proof.payload || !proof.signature) {
    return {
      valid: false,
      expired: false,
      reason: 'Missing proof payload or signature',
      payload: null,
    };
  }

  const expected = signGateProof(proof.payload);
  const sigBuf = Buffer.from(String(proof.signature), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return {
      valid: false,
      expired: false,
      reason: 'Invalid HMAC signature',
      payload: proof.payload,
    };
  }

  const expiresAt = proof.payload.expiresAt ? new Date(proof.payload.expiresAt) : null;
  if (!expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now.getTime()) {
    return {
      valid: false,
      expired: true,
      reason: 'Gate proof has expired',
      payload: proof.payload,
    };
  }

  return { valid: true, expired: false, reason: null, payload: proof.payload };
}

/**
 * Resolves the most specific enabled DeployGatePolicy for a service & environment.
 * Precedence:
 *   1. Service + Environment
 *   2. Service + Any Environment
 *   3. ServiceGroup + Environment
 *   4. ServiceGroup + Any Environment
 *   5. Org Default + Environment
 *   6. Org Default + Any Environment
 *   7. Built-in defaults
 */
export async function resolveEffectiveGatePolicy(db, organizationId, service, environment) {
  const policies = await db.deployGatePolicy.findMany({
    where: { organizationId, isEnabled: true },
    orderBy: { createdAt: 'desc' },
  });

  const envMatch = (p) => p.environment === environment;
  const anyEnv = (p) => !p.environment;

  const matched =
    policies.find((p) => p.serviceId === service.id && envMatch(p)) ||
    policies.find((p) => p.serviceId === service.id && anyEnv(p)) ||
    (service.serviceGroupId &&
      policies.find((p) => p.serviceGroupId === service.serviceGroupId && envMatch(p))) ||
    (service.serviceGroupId &&
      policies.find((p) => p.serviceGroupId === service.serviceGroupId && anyEnv(p))) ||
    policies.find((p) => !p.serviceId && !p.serviceGroupId && envMatch(p)) ||
    policies.find((p) => !p.serviceId && !p.serviceGroupId && anyEnv(p)) ||
    null;

  if (!matched) {
    return { ...DEFAULT_POLICY, reasonActions: { ...DEFAULT_REASON_ACTIONS } };
  }

  return {
    ...DEFAULT_POLICY,
    ...matched,
    reasonActions: {
      ...DEFAULT_REASON_ACTIONS,
      ...(matched.reasonActions && typeof matched.reasonActions === 'object'
        ? matched.reasonActions
        : {}),
    },
    overrideRoles:
      Array.isArray(matched.overrideRoles) && matched.overrideRoles.length > 0
        ? matched.overrideRoles
        : DEFAULT_POLICY.overrideRoles,
  };
}

/**
 * Collects all hard dependency service IDs (direct + transitive) for a service.
 */
async function collectHardDependencyIds(db, organizationId, rootServiceId) {
  const edges = await db.serviceDependency.findMany({
    where: { organizationId, strength: 'HARD' },
  });

  const adj = new Map();
  for (const edge of edges) {
    if (!adj.has(edge.fromServiceId)) adj.set(edge.fromServiceId, []);
    adj.get(edge.fromServiceId).push(edge.toServiceId);
  }

  const visited = new Set([rootServiceId]);
  const queue = [rootServiceId];
  const hardDeps = [];

  while (queue.length > 0) {
    const current = queue.shift();
    const neighbors = adj.get(current) || [];
    for (const depId of neighbors) {
      if (!visited.has(depId)) {
        visited.add(depId);
        hardDeps.push(depId);
        queue.push(depId);
      }
    }
  }

  return hardDeps;
}

/**
 * Resolves a service by ID or exact name within an organization.
 */
export async function resolveServiceForGate(db, organizationId, serviceIdentifier, environment) {
  if (!serviceIdentifier) return null;

  // Try by ID first
  const byId = await db.service.findUnique({ where: { id: serviceIdentifier } });
  if (byId && byId.organizationId === organizationId) {
    return byId;
  }

  // Fallback: match by name (preferring matching environment)
  const services = await db.service.findMany({ where: { organizationId } });
  const nameMatches = services.filter(
    (s) => s.name.toLowerCase() === String(serviceIdentifier).trim().toLowerCase()
  );
  if (nameMatches.length === 0) return null;

  return nameMatches.find((s) => s.environment === environment) || nameMatches[0];
}

/**
 * Evaluates the Deploy Gate for a service & environment, persists an audited
 * DeployGateDecision with short-lived HMAC-signed proof, and returns the gate verdict.
 */
export async function evaluateDeployGate(
  db = prisma,
  {
    organizationId,
    serviceIdentifier,
    environment = 'prod',
    actorType = 'API',
    actorId = null,
    ipAddress = null,
    userAgent = null,
    now = new Date(),
  }
) {
  const service = await resolveServiceForGate(db, organizationId, serviceIdentifier, environment);
  if (!service) {
    throw new NotFoundError(`Service '${serviceIdentifier}' not found in organization`);
  }

  const policy = await resolveEffectiveGatePolicy(db, organizationId, service, environment);
  const reasons = [];

  const pushReason = (code, message, details = {}) => {
    const action = policy.reasonActions[code] || DEFAULT_REASON_ACTIONS[code] || 'WARN';
    if (action === 'IGNORE') return;
    reasons.push({
      code,
      action,
      severity: action === 'BLOCK' ? 'CRITICAL' : 'WARNING',
      message,
      details,
    });
  };

  // 1. SLO Error Budget & Burn Rate
  const slos = await db.slo.findMany({
    where: { organizationId, serviceId: service.id },
    include: { burnAlerts: true },
  });

  let lowestRemainingBudgetPercent = null;
  let highestBurnRate = 0;
  const sloSummaries = [];

  if (slos.length > 0) {
    const recentChecks = await db.checkResult.findMany({
      where: { organizationId, serviceId: service.id },
      orderBy: { checkedAt: 'desc' },
      take: 2000,
    });

    for (const slo of slos) {
      const metrics = computeSloMetrics({ slo, checkResults: recentChecks, atTime: now });
      const remainingBudget =
        metrics.remainingErrorBudgetPercentage ?? metrics.remainingErrorBudgetPercent ?? 100;
      const consumedBudget =
        metrics.consumedErrorBudgetPercentage ?? metrics.consumedErrorBudgetPercent ?? 0;
      const firingBurnAlerts = (slo.burnAlerts || []).filter((a) => a.status === 'FIRING');
      const maxAlertBurn = firingBurnAlerts.reduce(
        (m, a) => Math.max(m, Number(a.burnRate) || 0),
        0
      );
      const effectiveBurnRate = Math.max(Number(metrics.burnRate) || 0, maxAlertBurn);

      if (lowestRemainingBudgetPercent === null || remainingBudget < lowestRemainingBudgetPercent) {
        lowestRemainingBudgetPercent = remainingBudget;
      }
      if (effectiveBurnRate > highestBurnRate) {
        highestBurnRate = effectiveBurnRate;
      }

      sloSummaries.push({
        sloId: slo.id,
        name: slo.name,
        target: metrics.target,
        sli: metrics.sli,
        remainingErrorBudgetPercent: remainingBudget,
        consumedErrorBudgetPercent: consumedBudget,
        burnRate: effectiveBurnRate,
        firingBurnAlerts: firingBurnAlerts.length,
      });

      if (remainingBudget < policy.minErrorBudgetPercent) {
        pushReason(
          'LOW_ERROR_BUDGET',
          `SLO '${slo.name}' remaining error budget is ${remainingBudget}% (minimum required: ${policy.minErrorBudgetPercent}%)`,
          {
            sloId: slo.id,
            sloName: slo.name,
            remainingErrorBudgetPercent: remainingBudget,
            consumedErrorBudgetPercent: consumedBudget,
            thresholdPercent: policy.minErrorBudgetPercent,
          }
        );
      }

      if (firingBurnAlerts.length > 0 || effectiveBurnRate >= policy.maxBurnRate) {
        pushReason(
          'HIGH_BURN_RATE',
          `SLO '${slo.name}' burn rate is ${effectiveBurnRate}x (threshold: ${policy.maxBurnRate}x)`,
          {
            sloId: slo.id,
            sloName: slo.name,
            burnRate: effectiveBurnRate,
            threshold: policy.maxBurnRate,
            firingBurnAlerts: firingBurnAlerts.length,
          }
        );
      }
    }
  }

  // 2. Open SEV1 / SEV2 Incidents on Service or Hard Dependencies
  const hardDepIds = await collectHardDependencyIds(db, organizationId, service.id);
  const relevantServiceIds = new Set([service.id, ...hardDepIds]);

  const orgIncidents = await db.incident.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
  });

  const openCriticalIncidents = orgIncidents.filter(
    (inc) =>
      inc.status !== 'RESOLVED' &&
      (inc.severity === 'SEV1' || inc.severity === 'SEV2') &&
      inc.serviceId &&
      relevantServiceIds.has(inc.serviceId)
  );

  if (openCriticalIncidents.length > 0) {
    const directCount = openCriticalIncidents.filter((i) => i.serviceId === service.id).length;
    const depCount = openCriticalIncidents.length - directCount;
    pushReason(
      'OPEN_INCIDENT',
      `${openCriticalIncidents.length} open SEV1/SEV2 incident(s) detected (${directCount} on service, ${depCount} on hard dependencies)`,
      {
        incidents: openCriticalIncidents.map((i) => ({
          id: i.id,
          title: i.title,
          severity: i.severity,
          status: i.status,
          serviceId: i.serviceId,
          isHardDependency: i.serviceId !== service.id,
        })),
      }
    );
  }

  // 3. Deployment Freeze
  const freezeState = await isDeploymentFrozen(db, {
    organizationId,
    serviceId: service.id,
    environment,
  });

  if (freezeState.frozen) {
    const activeFreeze = freezeState.freezes?.[0] || freezeState.freeze || {};
    pushReason(
      'DEPLOYMENT_FREEZE',
      `Deployment freeze active: ${activeFreeze.reason || 'Frozen'}`,
      {
        freezeId: activeFreeze.id,
        source: activeFreeze.source,
        reason: activeFreeze.reason,
        expiresAt: activeFreeze.expiresAt,
      }
    );
  }

  // 4. Active Maintenance Window
  const windows = await db.maintenanceWindow.findMany({
    where: { organizationId },
  });
  const activeWindows = windows.filter((w) => {
    const start = new Date(w.startTime).getTime();
    const end = new Date(w.endTime).getTime();
    const nowMs = now.getTime();
    if (nowMs < start || nowMs > end) return false;
    return (
      !Array.isArray(w.serviceIds) || w.serviceIds.length === 0 || w.serviceIds.includes(service.id)
    );
  });

  if (activeWindows.length > 0) {
    pushReason(
      'MAINTENANCE_WINDOW',
      `Active maintenance window: ${activeWindows.map((w) => w.name).join(', ')}`,
      {
        windows: activeWindows.map((w) => ({
          id: w.id,
          name: w.name,
          startTime: w.startTime,
          endTime: w.endTime,
        })),
      }
    );
  }

  // 5. High Recent Change Failure Rate
  const cfrWindowStart = new Date(now.getTime() - policy.cfrWindowDays * 24 * 60 * 60 * 1000);
  const recentDeployments = await db.deployment.findMany({
    where: {
      organizationId,
      serviceId: service.id,
      environment,
      startedAt: { gte: cfrWindowStart, lte: now },
    },
    orderBy: { startedAt: 'desc' },
  });

  const totalRecentDeployments = recentDeployments.length;
  const failedRecentDeployments = recentDeployments.filter(
    (d) => d.status === 'FAILED' || d.isRollback
  ).length;
  const changeFailureRatePercent =
    totalRecentDeployments > 0
      ? Math.round((failedRecentDeployments / totalRecentDeployments) * 10000) / 100
      : 0;

  if (
    totalRecentDeployments >= policy.cfrMinDeployments &&
    changeFailureRatePercent >= policy.maxChangeFailureRatePercent
  ) {
    pushReason(
      'HIGH_CHANGE_FAILURE_RATE',
      `Recent change failure rate is ${changeFailureRatePercent}% (${failedRecentDeployments}/${totalRecentDeployments} deployments over ${policy.cfrWindowDays}d, threshold: ${policy.maxChangeFailureRatePercent}%)`,
      {
        changeFailureRatePercent,
        failedDeployments: failedRecentDeployments,
        totalDeployments: totalRecentDeployments,
        windowDays: policy.cfrWindowDays,
        thresholdPercent: policy.maxChangeFailureRatePercent,
      }
    );
  }

  // Compute rawDecision
  let rawDecision = 'ALLOW';
  if (reasons.some((r) => r.action === 'BLOCK')) {
    rawDecision = 'BLOCK';
  } else if (reasons.some((r) => r.action === 'WARN')) {
    rawDecision = 'WARN';
  }

  // Check active override
  const activeOverrides = await db.deployGateOverride.findMany({
    where: {
      organizationId,
      serviceId: service.id,
      environment,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'desc' },
  });
  const activeOverride = activeOverrides[0] || null;

  let decision = rawDecision;
  let overridden = false;

  if (activeOverride && rawDecision !== 'ALLOW') {
    overridden = true;
    decision = 'ALLOW';
  } else if (policy.dryRun && rawDecision === 'BLOCK') {
    decision = 'WARN';
  }

  const ttlSeconds = Number(process.env.DEPLOY_GATE_PROOF_TTL_SECONDS) || DEFAULT_PROOF_TTL_SECONDS;
  const signatureExpiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  const decisionId = crypto.randomUUID();

  const proofPayload = {
    decisionId,
    organizationId,
    serviceId: service.id,
    serviceName: service.name,
    environment,
    decision,
    rawDecision,
    dryRun: Boolean(policy.dryRun),
    overridden,
    overrideId: activeOverride?.id || null,
    reasons: reasons.map((r) => r.code),
    issuedAt: now.toISOString(),
    expiresAt: signatureExpiresAt.toISOString(),
  };

  const signature = signGateProof(proofPayload);

  const metricsSnapshot = {
    lowestRemainingBudgetPercent,
    highestBurnRate,
    changeFailureRatePercent,
    totalRecentDeployments,
    openCriticalIncidents: openCriticalIncidents.length,
    hardDependencyCount: hardDepIds.length,
    slos: sloSummaries,
  };

  const savedDecision = await db.deployGateDecision.create({
    data: {
      id: decisionId,
      organizationId,
      serviceId: service.id,
      serviceName: service.name,
      environment,
      decision,
      rawDecision,
      dryRun: Boolean(policy.dryRun),
      overridden,
      overrideId: activeOverride?.id || null,
      policyId: policy.id || null,
      reasons,
      metrics: metricsSnapshot,
      signature,
      signatureExpiresAt,
      proofPayload,
      actorType,
      actorId,
    },
  });

  const audit = createAuditService({ db });
  await audit.log({
    organizationId,
    userId: actorId,
    action: 'deploy_gate.evaluated',
    entityType: 'DeployGateDecision',
    entityId: savedDecision.id,
    ipAddress,
    userAgent,
    details: {
      serviceId: service.id,
      serviceName: service.name,
      environment,
      decision,
      rawDecision,
      dryRun: Boolean(policy.dryRun),
      overridden,
      overrideId: activeOverride?.id || null,
      reasonCodes: reasons.map((r) => r.code),
    },
  });

  return {
    id: savedDecision.id,
    service: {
      id: service.id,
      name: service.name,
      environment: service.environment,
      serviceGroupId: service.serviceGroupId || null,
    },
    environment,
    decision,
    rawDecision,
    dryRun: Boolean(policy.dryRun),
    overridden,
    override: activeOverride
      ? {
          id: activeOverride.id,
          reason: activeOverride.reason,
          createdBy: activeOverride.createdBy,
          createdByEmail: activeOverride.createdByEmail,
          createdByRole: activeOverride.createdByRole,
          expiresAt: activeOverride.expiresAt,
        }
      : null,
    policy: {
      id: policy.id,
      name: policy.name,
      dryRun: Boolean(policy.dryRun),
      minErrorBudgetPercent: policy.minErrorBudgetPercent,
      maxBurnRate: policy.maxBurnRate,
      maxChangeFailureRatePercent: policy.maxChangeFailureRatePercent,
      overrideRoles: policy.overrideRoles,
    },
    reasons,
    metrics: metricsSnapshot,
    proof: {
      algorithm: 'HMAC-SHA256',
      signature,
      expiresAt: signatureExpiresAt.toISOString(),
      payload: proofPayload,
    },
    evaluatedAt: now.toISOString(),
  };
}
