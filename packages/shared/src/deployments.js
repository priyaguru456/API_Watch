import crypto from 'node:crypto';

/**
 * Matches a project/repo name against a pattern (supports * wildcards).
 * @param {string} pattern
 * @param {string} value
 * @returns {boolean}
 */
export function matchDeploymentPattern(pattern, value) {
  if (!pattern || !value) return false;
  if (pattern === '*' || pattern === value) return true;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  const regex = new RegExp(`^${escaped}$`, 'i');
  return regex.test(value);
}

/**
 * Verifies webhook signatures per CI/CD source using timing-safe comparison.
 *
 * @param {object} params
 * @param {string} params.source - GITHUB | GITLAB | JENKINS | VERCEL
 * @param {string} params.secret - Plaintext webhook secret
 * @param {Buffer|string} params.rawBody - Raw request body
 * @param {Record<string, string|string[]|undefined>} params.headers - HTTP headers (lowercase keys)
 * @returns {{ valid: boolean, reason?: string }}
 */
export function verifyWebhookSignature({ source, secret, rawBody, headers = {} }) {
  if (!secret || typeof secret !== 'string') {
    return { valid: false, reason: 'Missing webhook secret' };
  }

  const normalizedHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    normalizedHeaders[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
  }

  const bodyBuf = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}), 'utf8');

  const src = String(source || '').toUpperCase();

  if (src === 'GITHUB') {
    const sig = normalizedHeaders['x-hub-signature-256'];
    if (!sig || typeof sig !== 'string' || !sig.startsWith('sha256=')) {
      return { valid: false, reason: 'Missing or malformed X-Hub-Signature-256 header' };
    }
    const expected = `sha256=${crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex')}`;
    return safeEqualString(sig, expected)
      ? { valid: true }
      : { valid: false, reason: 'Invalid GitHub signature' };
  }

  if (src === 'GITLAB') {
    const token = normalizedHeaders['x-gitlab-token'];
    if (!token || typeof token !== 'string') {
      return { valid: false, reason: 'Missing X-Gitlab-Token header' };
    }
    return safeEqualString(token, secret)
      ? { valid: true }
      : { valid: false, reason: 'Invalid GitLab secret token' };
  }

  if (src === 'JENKINS') {
    const sharedSecret =
      normalizedHeaders['x-jenkins-secret'] ||
      normalizedHeaders['x-jenkins-token'] ||
      normalizedHeaders['x-jenkins-signature'];
    if (!sharedSecret || typeof sharedSecret !== 'string') {
      return { valid: false, reason: 'Missing Jenkins secret header' };
    }
    if (sharedSecret.startsWith('sha256=')) {
      const expected = `sha256=${crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex')}`;
      return safeEqualString(sharedSecret, expected)
        ? { valid: true }
        : { valid: false, reason: 'Invalid Jenkins HMAC signature' };
    }
    return safeEqualString(sharedSecret, secret)
      ? { valid: true }
      : { valid: false, reason: 'Invalid Jenkins shared secret' };
  }

  if (src === 'VERCEL') {
    const sig = normalizedHeaders['x-vercel-signature'];
    if (!sig || typeof sig !== 'string') {
      return { valid: false, reason: 'Missing X-Vercel-Signature header' };
    }
    const expectedSha1 = crypto.createHmac('sha1', secret).update(bodyBuf).digest('hex');
    const expectedSha256 = crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex');
    if (safeEqualString(sig, expectedSha1) || safeEqualString(sig, expectedSha256)) {
      return { valid: true };
    }
    return { valid: false, reason: 'Invalid Vercel signature' };
  }

  return { valid: false, reason: `Unsupported webhook source: ${source}` };
}

function safeEqualString(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves mapped serviceIds for a deployment using direct serviceId and DeploymentMapping rules.
 *
 * @param {any} db
 * @param {string} organizationId
 * @param {object} deployment
 * @returns {Promise<Array<{ serviceId: string, strength: number, reason: string }>>}
 */
export async function resolveDeploymentMappedServices(db, organizationId, deployment) {
  const matched = new Map();

  if (deployment.serviceId) {
    matched.set(deployment.serviceId, {
      serviceId: deployment.serviceId,
      strength: 1.0,
      reason: 'direct_service_id',
    });
  }

  if (!deployment.project || !db.deploymentMapping) {
    return Array.from(matched.values());
  }

  const mappings = await db.deploymentMapping.findMany({
    where: { organizationId },
    orderBy: { priority: 'asc' },
  });

  const matchingRules = mappings.filter((m) => {
    if (m.source && deployment.source && m.source !== deployment.source) return false;
    if (m.environment && deployment.environment && m.environment !== deployment.environment)
      return false;
    return matchDeploymentPattern(m.pattern, deployment.project);
  });

  if (matchingRules.length === 0) {
    return Array.from(matched.values());
  }

  const services = await db.service.findMany({
    where: { organizationId },
  });

  for (const rule of matchingRules) {
    if (rule.serviceId && !matched.has(rule.serviceId)) {
      matched.set(rule.serviceId, {
        serviceId: rule.serviceId,
        strength: 1.0,
        reason: `mapping_pattern:${rule.pattern}`,
      });
    }
    if (rule.serviceGroupId) {
      for (const s of services) {
        if (s.serviceGroupId === rule.serviceGroupId && !matched.has(s.id)) {
          matched.set(s.id, {
            serviceId: s.id,
            strength: 0.85,
            reason: `mapping_group:${rule.pattern}`,
          });
        }
      }
    }
    if (Array.isArray(rule.tags) && rule.tags.length > 0) {
      for (const s of services) {
        const sTags = Array.isArray(s.tags) ? s.tags : [];
        if (rule.tags.some((t) => sTags.includes(t)) && !matched.has(s.id)) {
          matched.set(s.id, {
            serviceId: s.id,
            strength: 0.75,
            reason: `mapping_tags:${rule.pattern}`,
          });
        }
      }
    }
  }

  return Array.from(matched.values());
}

/**
 * Formats a time delta between deployment and failure.
 * @param {number} deltaMs
 * @returns {string}
 */
export function formatTimeDelta(deltaMs) {
  const absSeconds = Math.max(0, Math.round(deltaMs / 1000));
  if (absSeconds < 60) {
    return `${absSeconds} second${absSeconds === 1 ? '' : 's'}`;
  }
  const minutes = Math.round(absSeconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/**
 * Finds deployments in the preceding window (default 60 minutes) for a service,
 * its service group, and its hard dependencies, scored by time proximity,
 * environment match, and mapping strength.
 *
 * @param {object} params
 * @param {any} params.db
 * @param {string} params.organizationId
 * @param {string} params.serviceId
 * @param {Date} [params.atTime]
 * @param {number} [params.windowMinutes]
 * @returns {Promise<Array<object>>}
 */
export async function findSuspectedDeployments({
  db,
  organizationId,
  serviceId,
  atTime = new Date(),
  windowMinutes = 60,
}) {
  if (!db?.deployment || !organizationId || !serviceId) return [];

  const targetService = await db.service.findUnique({ where: { id: serviceId } });
  if (!targetService || targetService.organizationId !== organizationId) return [];

  const windowMs = windowMinutes * 60 * 1000;
  const endTime = new Date(atTime);
  const startTime = new Date(endTime.getTime() - windowMs);

  // Build candidate service scope: direct service, hard dependencies, same service group
  const candidateWeights = new Map();
  candidateWeights.set(serviceId, { strength: 1.0, relation: 'direct_service' });

  if (db.serviceDependency) {
    const hardDeps = await db.serviceDependency.findMany({
      where: {
        organizationId,
        fromServiceId: serviceId,
        strength: 'HARD',
      },
    });
    for (const dep of hardDeps) {
      if (!candidateWeights.has(dep.toServiceId)) {
        candidateWeights.set(dep.toServiceId, { strength: 0.85, relation: 'hard_dependency' });
      }
    }
  }

  if (targetService.serviceGroupId) {
    const groupServices = await db.service.findMany({
      where: { organizationId, serviceGroupId: targetService.serviceGroupId },
    });
    for (const gs of groupServices) {
      if (!candidateWeights.has(gs.id)) {
        candidateWeights.set(gs.id, { strength: 0.7, relation: 'service_group' });
      }
    }
  }

  const recentDeployments = await db.deployment.findMany({
    where: {
      organizationId,
      startedAt: {
        gte: startTime,
        lte: endTime,
      },
    },
    orderBy: { startedAt: 'desc' },
  });

  const candidates = [];

  for (const dep of recentDeployments) {
    // Environment must match if both are known
    if (
      targetService.environment &&
      dep.environment &&
      dep.environment !== targetService.environment
    ) {
      continue;
    }

    const mapped = await resolveDeploymentMappedServices(db, organizationId, dep);
    let bestStrength = 0;
    let matchReason = null;

    for (const m of mapped) {
      const scope = candidateWeights.get(m.serviceId);
      if (scope) {
        const combinedStrength = Math.round(m.strength * scope.strength * 100) / 100;
        if (combinedStrength > bestStrength) {
          bestStrength = combinedStrength;
          matchReason = `${scope.relation}:${m.reason}`;
        }
      }
    }

    if (bestStrength === 0) continue;

    const deployTime = new Date(dep.finishedAt || dep.startedAt);
    const deltaMs = Math.max(0, endTime.getTime() - deployTime.getTime());
    const timeProximity = Math.max(0, 1 - deltaMs / windowMs);
    const envScore = targetService.environment === dep.environment ? 1.0 : 0.5;
    const score =
      Math.round((timeProximity * 0.5 + bestStrength * 0.35 + envScore * 0.15) * 1000) / 1000;
    const deltaLabel = formatTimeDelta(deltaMs);

    candidates.push({
      deployment: dep,
      score,
      deltaMs,
      deltaSeconds: Math.round(deltaMs / 1000),
      deltaMinutes: Math.round(deltaMs / 60000),
      deltaLabel,
      mappingStrength: bestStrength,
      matchReason,
      label: 'suspected change',
      description: `Possible contributor: ${dep.version} deployed ${deltaLabel} before the first failure`,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

/**
 * Correlates a newly opened incident with recent deployments and attaches top candidates
 * as IncidentLinks labelled 'suspected change'.
 *
 * @param {object} params
 * @param {any} params.db
 * @param {object} params.incident
 * @param {number} [params.windowMinutes]
 * @param {number} [params.maxLinks]
 * @returns {Promise<Array<object>>}
 */
export async function correlateIncidentWithDeployments({
  db,
  incident,
  windowMinutes = 60,
  maxLinks = 3,
}) {
  if (!db?.incidentLink || !incident?.organizationId || !incident?.serviceId) {
    return [];
  }

  const incidentTime = new Date(
    incident.startedAt || incident.detectedAt || incident.createdAt || Date.now()
  );
  const candidates = await findSuspectedDeployments({
    db,
    organizationId: incident.organizationId,
    serviceId: incident.serviceId,
    atTime: incidentTime,
    windowMinutes,
  });

  const existingLinks = await db.incidentLink.findMany({
    where: {
      organizationId: incident.organizationId,
      incidentId: incident.id,
      type: 'SUSPECTED_CHANGE',
    },
  });
  const alreadyLinkedIds = new Set(existingLinks.map((l) => l.deploymentId).filter(Boolean));

  const createdLinks = [];
  for (const candidate of candidates.slice(0, maxLinks)) {
    if (alreadyLinkedIds.has(candidate.deployment.id)) continue;

    const link = await db.incidentLink.create({
      data: {
        organizationId: incident.organizationId,
        incidentId: incident.id,
        deploymentId: candidate.deployment.id,
        url: candidate.deployment.url || `/deployments/${candidate.deployment.id}`,
        title: `Suspected change: ${candidate.deployment.version} (deployed ${candidate.deltaLabel} before the first failure)`,
        type: 'SUSPECTED_CHANGE',
        metadata: {
          label: 'suspected change',
          deploymentId: candidate.deployment.id,
          version: candidate.deployment.version,
          commitSha: candidate.deployment.commitSha,
          environment: candidate.deployment.environment,
          source: candidate.deployment.source,
          score: candidate.score,
          deltaSeconds: candidate.deltaSeconds,
          deltaMinutes: candidate.deltaMinutes,
          deltaLabel: candidate.deltaLabel,
          matchReason: candidate.matchReason,
          note: `Possible change correlation (${candidate.matchReason}); deployed ${candidate.deltaLabel} before the first failure.`,
        },
      },
    });
    createdLinks.push(link);
  }

  return createdLinks;
}

/**
 * Detects whether a new deployment is a rollback (explicitly marked ROLLED_BACK or
 * redeploying an older version after a newer version was deployed).
 *
 * @param {any} db
 * @param {object} params
 * @returns {Promise<{ isRollback: boolean, rollbackReason: string | null }>}
 */
export async function detectRollback(
  db,
  { organizationId, serviceId, project, environment, version, status, isRollback }
) {
  if (status === 'ROLLED_BACK' || isRollback === true) {
    return {
      isRollback: true,
      rollbackReason:
        status === 'ROLLED_BACK' ? 'Deployment status marked ROLLED_BACK' : 'Marked as rollback',
    };
  }

  if (!db?.deployment || !version) {
    return { isRollback: false, rollbackReason: null };
  }

  const recent = await db.deployment.findMany({
    where: {
      organizationId,
      environment: environment || 'prod',
      ...(serviceId ? { serviceId } : {}),
    },
    orderBy: { startedAt: 'desc' },
    take: 20,
  });

  const scoped = project && !serviceId ? recent.filter((d) => d.project === project) : recent;

  if (scoped.length >= 2) {
    const latest = scoped[0];
    if (latest.version !== version) {
      const seenBefore = scoped.slice(1).some((d) => d.version === version);
      if (seenBefore) {
        return {
          isRollback: true,
          rollbackReason: `Detected redeployment of earlier version ${version} after ${latest.version}`,
        };
      }
    }
  }

  return { isRollback: false, rollbackReason: null };
}

/**
 * Checks whether deployments are currently frozen for an org / environment / service.
 */
export async function isDeploymentFrozen(
  db,
  { organizationId, environment = null, serviceId = null }
) {
  if (!db?.deploymentFreeze || !organizationId) {
    return { frozen: false, freezes: [] };
  }

  const now = Date.now();
  const freezes = await db.deploymentFreeze.findMany({
    where: {
      organizationId,
      isFrozen: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  const active = freezes.filter((f) => {
    if (f.expiresAt && new Date(f.expiresAt).getTime() <= now) return false;
    if (f.environment && environment && f.environment !== environment) return false;
    if (f.serviceId && serviceId && f.serviceId !== serviceId) return false;
    return true;
  });

  return {
    frozen: active.length > 0,
    freezes: active,
  };
}

/**
 * Sets a deployment freeze flag (callable by SLO policy, automation, or API).
 */
export async function setDeploymentFreeze(
  db,
  {
    organizationId,
    environment = null,
    serviceId = null,
    reason,
    source = 'MANUAL',
    createdBy = null,
    expiresAt = null,
  }
) {
  if (!db?.deploymentFreeze) return null;
  return db.deploymentFreeze.create({
    data: {
      organizationId,
      environment,
      serviceId,
      isFrozen: true,
      reason,
      source,
      createdBy,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
    },
  });
}

/**
 * Releases an active deployment freeze flag.
 */
export async function releaseDeploymentFreeze(db, { freezeId }) {
  if (!db?.deploymentFreeze) return null;
  return db.deploymentFreeze.update({
    where: { id: freezeId },
    data: {
      isFrozen: false,
      releasedAt: new Date(),
    },
  });
}
