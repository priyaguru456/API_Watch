import {
  BadRequestError,
  canonicalize,
  computeSyncHash,
  dumpApiwatchYaml,
  extractSecretRefs,
  extractSpecFromRecord,
  hasSecretRef,
  normalizeConfig,
  parseApiwatchYaml,
  resolveSecretRefs,
  scrubSecretValues,
  apiwatchConfigSchema,
  validateConfigSemantics,
} from '@apiwatch/shared';

export const SYNC_RESOURCE_TYPES = [
  'groups',
  'services',
  'workflows',
  'escalationPolicies',
  'alertRules',
  'slos',
  'statusPageComponents',
];

function slugifyKey(name, usedKeys) {
  let base = String(name || 'resource')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (!base || !/^[a-z0-9]/.test(base)) base = `r-${base || 'item'}`;
  let candidate = base;
  let n = 2;
  while (usedKeys.has(candidate)) {
    candidate = `${base}-${n++}`;
  }
  usedKeys.add(candidate);
  return candidate;
}

function deepEqual(a, b) {
  return JSON.stringify(canonicalize(a)) === JSON.stringify(canonicalize(b));
}

/**
 * Computes field-level diffs between two normalized spec objects.
 * @param {object} before
 * @param {object} after
 * @returns {Array<{ field: string, before: unknown, after: unknown }>}
 */
export function computeFieldDiffs(before, after) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  const diffs = [];
  for (const field of Array.from(keys).sort()) {
    if (field === 'key') continue;
    const valA = before ? before[field] : undefined;
    const valB = after ? after[field] : undefined;
    if (!deepEqual(valA, valB)) {
      diffs.push({ field, before: valA ?? null, after: valB ?? null });
    }
  }
  return diffs;
}

export { extractSpecFromRecord };

/**
 * Normalizes a desired YAML item into the exact same shape as `extractSpecFromRecord`
 * so field diffs and sync hashes are 100% deterministic and idempotent.
 */
export function normalizeDesiredSpec(type, item) {
  switch (type) {
    case 'groups':
      return {
        key: item.key,
        name: item.name,
        description: item.description ?? null,
      };
    case 'services':
      return {
        key: item.key,
        name: item.name,
        url: item.url,
        method: item.method || 'GET',
        groupKey: item.groupKey ?? null,
        headers: item.headers && Object.keys(item.headers).length > 0 ? item.headers : null,
        query: item.query ?? null,
        body: item.body ?? null,
        authType: item.authType || 'none',
        credentials: item.credentials ?? null,
        expectedStatus: item.expectedStatus ?? 200,
        timeout: item.timeout ?? 30,
        interval: item.interval ?? 60,
        retries: item.retries ?? 0,
        tags: Array.isArray(item.tags) ? item.tags : [],
        owner: item.owner ?? null,
        team: item.team ?? null,
        criticality: item.criticality || 'MEDIUM',
        environment: item.environment || 'prod',
        regions:
          Array.isArray(item.regions) && item.regions.length > 0 ? item.regions : ['us-east-1'],
        failureThreshold: item.failureThreshold ?? 3,
        successThreshold: item.successThreshold ?? 2,
        quorumCount: item.quorumCount ?? 1,
        assertions: Array.isArray(item.assertions) ? item.assertions : [],
      };
    case 'workflows':
      return {
        key: item.key,
        name: item.name,
        description: item.description ?? null,
        groupKey: item.groupKey ?? null,
        status: item.status || 'ACTIVE',
        interval: item.interval ?? 300,
        timeout: item.timeout ?? 60000,
        regions:
          Array.isArray(item.regions) && item.regions.length > 0 ? item.regions : ['us-east-1'],
        steps: Array.isArray(item.steps) ? item.steps : [],
        authConfig: item.authConfig ?? null,
        variables: item.variables ?? null,
        failureThreshold: item.failureThreshold ?? 3,
        successThreshold: item.successThreshold ?? 2,
      };
    case 'escalationPolicies':
      return {
        key: item.key,
        name: item.name,
        description: item.description ?? null,
        repeatCount: item.repeatCount ?? 0,
        steps: (item.steps || []).map((s, idx) => ({
          stepOrder: s.stepOrder ?? idx + 1,
          delayMinutes: s.delayMinutes ?? 0,
          targetType: s.targetType || 'CHANNEL',
          targetId: s.targetId,
        })),
      };
    case 'alertRules':
      return {
        key: item.key,
        name: item.name,
        description: item.description ?? null,
        isEnabled: item.isEnabled !== undefined ? Boolean(item.isEnabled) : true,
        serviceKeys: Array.isArray(item.serviceKeys) ? item.serviceKeys : [],
        serviceIds: Array.isArray(item.serviceIds) ? item.serviceIds : [],
        environments: Array.isArray(item.environments) ? item.environments : [],
        severities: Array.isArray(item.severities) ? item.severities : [],
        team: item.team ?? null,
        channelIds: Array.isArray(item.channelIds) ? item.channelIds : [],
        escalationPolicyKey: item.escalationPolicyKey ?? null,
        escalationPolicyId: item.escalationPolicyId ?? null,
        quietHours: item.quietHours ?? null,
      };
    case 'slos':
      return {
        key: item.key,
        name: item.name,
        description: item.description ?? null,
        serviceKey: item.serviceKey ?? null,
        serviceId: item.serviceId ?? null,
        sliType: item.sliType || 'availability',
        target: item.target ?? 99.9,
        latencyThresholdMs: item.latencyThresholdMs ?? null,
        windowType: item.windowType || 'rolling',
        windowDays: item.windowDays ?? 30,
      };
    case 'statusPageComponents':
      return {
        key: item.key,
        statusPageSlug: item.statusPageSlug,
        name: item.name,
        description: item.description ?? null,
        serviceKey: item.serviceKey ?? null,
        serviceId: item.serviceId ?? null,
        workflowKey: item.workflowKey ?? null,
        workflowId: item.workflowId ?? null,
        groupKey: item.groupKey ?? null,
        status: item.status || 'OPERATIONAL',
        showUptime: item.showUptime !== undefined ? Boolean(item.showUptime) : true,
        order: item.order ?? 0,
      };
    default:
      return {};
  }
}

export async function loadOrgSyncState(db, organizationId) {
  const [
    groups,
    services,
    workflows,
    escalationPolicies,
    alertRules,
    slos,
    statusPages,
    statusPageComponents,
  ] = await Promise.all([
    db.serviceGroup.findMany({ where: { organizationId } }),
    db.service.findMany({ where: { organizationId } }),
    db.workflow.findMany({ where: { organizationId } }),
    db.escalationPolicy.findMany({ where: { organizationId }, include: { steps: true } }),
    db.alertRule.findMany({ where: { organizationId } }),
    db.slo.findMany({ where: { organizationId } }),
    db.statusPage.findMany({ where: { organizationId } }),
    db.statusPageComponent.findMany({ where: { organizationId } }),
  ]);

  const groupIdToKey = new Map();
  const usedGroupKeys = new Set(groups.map((g) => g.syncKey).filter(Boolean));
  for (const g of groups) {
    groupIdToKey.set(g.id, g.syncKey || slugifyKey(g.name, usedGroupKeys));
  }

  const serviceIdToKey = new Map();
  const usedServiceKeys = new Set(services.map((s) => s.syncKey).filter(Boolean));
  for (const s of services) {
    serviceIdToKey.set(s.id, s.syncKey || slugifyKey(s.name, usedServiceKeys));
  }

  const workflowIdToKey = new Map();
  const usedWorkflowKeys = new Set(workflows.map((w) => w.syncKey).filter(Boolean));
  for (const w of workflows) {
    workflowIdToKey.set(w.id, w.syncKey || slugifyKey(w.name, usedWorkflowKeys));
  }

  const policyIdToKey = new Map();
  const usedPolicyKeys = new Set(escalationPolicies.map((p) => p.syncKey).filter(Boolean));
  for (const p of escalationPolicies) {
    policyIdToKey.set(p.id, p.syncKey || slugifyKey(p.name, usedPolicyKeys));
  }

  const statusPageIdToSlug = new Map();
  const statusPageSlugToId = new Map();
  for (const sp of statusPages) {
    statusPageIdToSlug.set(sp.id, sp.slug);
    statusPageSlugToId.set(sp.slug, sp.id);
  }

  return {
    records: {
      groups,
      services,
      workflows,
      escalationPolicies,
      alertRules,
      slos,
      statusPageComponents,
    },
    lookups: {
      groupIdToKey,
      serviceIdToKey,
      workflowIdToKey,
      policyIdToKey,
      statusPageIdToSlug,
      statusPageSlugToId,
    },
  };
}

function parseSyncInput({ yamlText, config: rawConfig }) {
  if (typeof yamlText === 'string') {
    const parsed = parseApiwatchYaml(yamlText);
    if (!parsed.valid) {
      const err = new BadRequestError('Invalid apiwatch.yml configuration');
      err.details = parsed.errors;
      throw err;
    }
    return normalizeConfig(parsed.config);
  }
  if (rawConfig && typeof rawConfig === 'object') {
    const schemaRes = apiwatchConfigSchema.safeParse(rawConfig);
    if (!schemaRes.success) {
      const err = new BadRequestError('Invalid sync configuration');
      err.details = schemaRes.error.issues.map((i) => ({
        line: 1,
        column: 1,
        path: i.path.join('.'),
        message: i.message,
      }));
      throw err;
    }
    const semantic = validateConfigSemantics(schemaRes.data);
    if (semantic.length > 0) {
      const err = new BadRequestError('Invalid sync configuration');
      err.details = semantic.map((s) => ({
        line: 1,
        column: 1,
        path: s.path.join('.'),
        message: s.message,
      }));
      throw err;
    }
    return normalizeConfig(schemaRes.data);
  }
  throw new BadRequestError('Either yaml or config must be provided');
}

/**
 * Dry-run plan: computes create, update, delete, unchanged with field-level diffs.
 */
export async function planSync({
  db,
  organizationId,
  yamlText,
  config: rawConfig,
  prune = false,
  envSecrets = {},
}) {
  const desiredConfig = parseSyncInput({ yamlText, config: rawConfig });
  const state = await loadOrgSyncState(db, organizationId);

  const referencedSecrets = extractSecretRefs(desiredConfig);
  const storedSecrets = await db.orgSecret.findMany({ where: { organizationId } });
  const availableSecretNames = new Set([
    ...storedSecrets.map((s) => s.name),
    ...Object.keys(envSecrets || {}),
  ]);
  const missingSecrets = referencedSecrets.filter((name) => !availableSecretNames.has(name));

  const summary = { create: 0, update: 0, delete: 0, unchanged: 0 };
  const changes = {};

  for (const type of SYNC_RESOURCE_TYPES) {
    const existingList = state.records[type] || [];
    const desiredList = desiredConfig[type] || [];

    const existingBySyncKey = new Map();
    for (const rec of existingList) {
      if (rec.syncKey) {
        existingBySyncKey.set(rec.syncKey, rec);
      }
    }

    const typeChanges = [];
    const seenKeys = new Set();

    for (const item of desiredList) {
      seenKeys.add(item.key);
      const existing = existingBySyncKey.get(item.key) || null;
      const desiredSpec = normalizeDesiredSpec(type, item);

      if (!existing) {
        summary.create += 1;
        typeChanges.push({
          action: 'create',
          key: item.key,
          name: item.name,
          managedBy: 'CODE',
          diffs: Object.entries(desiredSpec)
            .filter(([k, v]) => k !== 'key' && v !== null && v !== undefined)
            .map(([field, after]) => ({ field, before: null, after })),
        });
      } else {
        const currentSpec = extractSpecFromRecord(type, existing, state.lookups);
        const diffs = computeFieldDiffs(currentSpec, desiredSpec);
        if (existing.managedBy !== 'CODE') {
          diffs.unshift({ field: 'managedBy', before: existing.managedBy || 'UI', after: 'CODE' });
        }
        if (diffs.length === 0) {
          summary.unchanged += 1;
          typeChanges.push({
            action: 'unchanged',
            key: item.key,
            id: existing.id,
            name: item.name,
            managedBy: existing.managedBy || 'CODE',
            diffs: [],
          });
        } else {
          summary.update += 1;
          typeChanges.push({
            action: 'update',
            key: item.key,
            id: existing.id,
            name: item.name,
            managedBy: 'CODE',
            diffs,
          });
        }
      }
    }

    if (prune) {
      for (const existing of existingList) {
        // Prune ONLY removes CODE-managed resources; UI-managed resources are untouched
        if (
          existing.managedBy === 'CODE' &&
          (!existing.syncKey || !seenKeys.has(existing.syncKey))
        ) {
          summary.delete += 1;
          typeChanges.push({
            action: 'delete',
            key: existing.syncKey || existing.id,
            id: existing.id,
            name: existing.name,
            managedBy: 'CODE',
            diffs: [],
          });
        }
      }
    }

    changes[type] = typeChanges;
  }

  const secretVals = Object.values(envSecrets || {}).filter(Boolean);
  return scrubSecretValues(
    {
      summary,
      changes,
      referencedSecrets,
      missingSecrets,
      hasChanges: summary.create + summary.update + summary.delete > 0,
    },
    secretVals
  );
}

/**
 * Resolves all referenced secrets from envSecrets and OrgSecret store.
 */
async function loadResolvedSecrets({
  db,
  vault,
  organizationId,
  referencedSecrets,
  envSecrets = {},
}) {
  const secretMap = {};
  if (referencedSecrets.length === 0) return secretMap;

  const stored = await db.orgSecret.findMany({ where: { organizationId } });
  const storedByName = new Map(stored.map((s) => [s.name, s]));

  const missing = [];
  for (const name of referencedSecrets) {
    if (Object.prototype.hasOwnProperty.call(envSecrets, name) && envSecrets[name] !== undefined) {
      secretMap[name] = String(envSecrets[name]);
    } else if (storedByName.has(name)) {
      const row = storedByName.get(name);
      if (vault) {
        secretMap[name] = await vault.decrypt(organizationId, row.encryptedValue);
      } else {
        secretMap[name] = row.encryptedValue;
      }
    } else {
      missing.push(name);
    }
  }

  if (missing.length > 0) {
    throw new BadRequestError(`Missing required secret(s): ${missing.sort().join(', ')}`);
  }

  return secretMap;
}

/**
 * Applies `apiwatch.yml` declaratively, transactionally per resource type and idempotently.
 */
export async function applySync({
  db,
  vault,
  organizationId,
  yamlText,
  config: rawConfig,
  prune = false,
  sourceRepo,
  envSecrets = {},
}) {
  const desiredConfig = parseSyncInput({ yamlText, config: rawConfig });
  const repoUrl = sourceRepo || desiredConfig.sourceRepo || null;
  const plan = await planSync({
    db,
    organizationId,
    config: desiredConfig,
    prune,
    envSecrets,
  });

  const referencedSecrets = extractSecretRefs(desiredConfig);
  const resolvedSecrets = await loadResolvedSecrets({
    db,
    vault,
    organizationId,
    referencedSecrets,
    envSecrets,
  });

  const now = new Date();
  const state = await loadOrgSyncState(db, organizationId);

  const keyToGroupId = new Map();
  for (const g of state.records.groups) {
    if (g.syncKey) keyToGroupId.set(g.syncKey, g.id);
  }

  const keyToServiceId = new Map();
  for (const s of state.records.services) {
    if (s.syncKey) keyToServiceId.set(s.syncKey, s.id);
  }

  const keyToWorkflowId = new Map();
  for (const w of state.records.workflows) {
    if (w.syncKey) keyToWorkflowId.set(w.syncKey, w.id);
  }

  const keyToPolicyId = new Map();
  for (const p of state.records.escalationPolicies) {
    if (p.syncKey) keyToPolicyId.set(p.syncKey, p.id);
  }

  // 1. Groups (transactional)
  await db.$transaction(async (tx) => {
    const existingByKey = new Map(
      state.records.groups.filter((g) => g.syncKey).map((g) => [g.syncKey, g])
    );
    for (const item of desiredConfig.groups) {
      const spec = normalizeDesiredSpec('groups', item);
      const syncHash = computeSyncHash('groups', spec);
      const existing = existingByKey.get(item.key);
      if (!existing) {
        const created = await tx.serviceGroup.create({
          data: {
            organizationId,
            name: item.name,
            description: item.description ?? null,
            managedBy: 'CODE',
            syncKey: item.key,
            sourceRepo: repoUrl,
            lastSyncedAt: now,
            syncHash,
          },
        });
        keyToGroupId.set(item.key, created.id);
      } else {
        keyToGroupId.set(item.key, existing.id);
        await tx.serviceGroup.update({
          where: { id: existing.id },
          data: {
            name: item.name,
            description: item.description ?? null,
            managedBy: 'CODE',
            syncKey: item.key,
            sourceRepo: repoUrl,
            lastSyncedAt: now,
            syncHash,
          },
        });
      }
    }
  });

  // 2. Services (transactional)
  await db.$transaction(async (tx) => {
    const existingByKey = new Map(
      state.records.services.filter((s) => s.syncKey).map((s) => [s.syncKey, s])
    );
    for (const item of desiredConfig.services) {
      const spec = normalizeDesiredSpec('services', item);
      const syncHash = computeSyncHash('services', spec);
      const secretRefs = {};
      if (hasSecretRef(item.url)) secretRefs.url = item.url;
      if (hasSecretRef(item.headers)) secretRefs.headers = item.headers;
      if (hasSecretRef(item.query)) secretRefs.query = item.query;
      if (item.credentials) secretRefs.credentials = item.credentials;

      const resolvedUrl = resolveSecretRefs(item.url, resolvedSecrets);
      const resolvedHeaders = item.headers ? resolveSecretRefs(item.headers, resolvedSecrets) : {};
      const resolvedQuery = item.query ? resolveSecretRefs(item.query, resolvedSecrets) : null;
      const resolvedCredentials = item.credentials
        ? resolveSecretRefs(item.credentials, resolvedSecrets)
        : null;

      let encryptedCredentials = null;
      if (resolvedCredentials) {
        encryptedCredentials = vault
          ? await vault.encrypt(organizationId, resolvedCredentials)
          : JSON.stringify(resolvedCredentials);
      }

      const data = {
        organizationId,
        serviceGroupId: item.groupKey ? (keyToGroupId.get(item.groupKey) ?? null) : null,
        name: item.name,
        url: resolvedUrl,
        method: item.method || 'GET',
        headers: resolvedHeaders,
        query: resolvedQuery,
        body: item.body ?? null,
        authType: item.authType || 'none',
        encryptedCredentials,
        expectedStatus: item.expectedStatus ?? 200,
        timeout: item.timeout ?? 30,
        interval: item.interval ?? 60,
        retries: item.retries ?? 0,
        tags: item.tags || [],
        owner: item.owner ?? null,
        team: item.team ?? null,
        criticality: item.criticality || 'MEDIUM',
        environment: item.environment || 'prod',
        regions: item.regions || ['us-east-1'],
        failureThreshold: item.failureThreshold ?? 3,
        successThreshold: item.successThreshold ?? 2,
        quorumCount: item.quorumCount ?? 1,
        assertions: item.assertions || [],
        managedBy: 'CODE',
        syncKey: item.key,
        sourceRepo: repoUrl,
        lastSyncedAt: now,
        syncHash,
        secretRefs: Object.keys(secretRefs).length > 0 ? secretRefs : null,
      };

      const existing = existingByKey.get(item.key);
      if (!existing) {
        const created = await tx.service.create({ data });
        keyToServiceId.set(item.key, created.id);
      } else {
        keyToServiceId.set(item.key, existing.id);
        await tx.service.update({ where: { id: existing.id }, data });
      }
    }
  });

  // 3. Workflows (transactional)
  await db.$transaction(async (tx) => {
    const existingByKey = new Map(
      state.records.workflows.filter((w) => w.syncKey).map((w) => [w.syncKey, w])
    );
    for (const item of desiredConfig.workflows) {
      const spec = normalizeDesiredSpec('workflows', item);
      const syncHash = computeSyncHash('workflows', spec);
      const secretRefs = {};
      if (hasSecretRef(item.steps)) secretRefs.steps = item.steps;
      if (hasSecretRef(item.authConfig)) secretRefs.authConfig = item.authConfig;
      if (hasSecretRef(item.variables)) secretRefs.variables = item.variables;

      const data = {
        organizationId,
        serviceGroupId: item.groupKey ? (keyToGroupId.get(item.groupKey) ?? null) : null,
        name: item.name,
        description: item.description ?? null,
        status: item.status || 'ACTIVE',
        interval: item.interval ?? 300,
        timeout: item.timeout ?? 60000,
        regions: item.regions || ['us-east-1'],
        steps: resolveSecretRefs(item.steps, resolvedSecrets),
        authConfig: item.authConfig ? resolveSecretRefs(item.authConfig, resolvedSecrets) : null,
        variables: item.variables ? resolveSecretRefs(item.variables, resolvedSecrets) : {},
        failureThreshold: item.failureThreshold ?? 3,
        successThreshold: item.successThreshold ?? 2,
        managedBy: 'CODE',
        syncKey: item.key,
        sourceRepo: repoUrl,
        lastSyncedAt: now,
        syncHash,
        secretRefs: Object.keys(secretRefs).length > 0 ? secretRefs : null,
      };

      const existing = existingByKey.get(item.key);
      if (!existing) {
        const created = await tx.workflow.create({ data });
        keyToWorkflowId.set(item.key, created.id);
      } else {
        keyToWorkflowId.set(item.key, existing.id);
        await tx.workflow.update({ where: { id: existing.id }, data });
      }
    }
  });

  // 4. Escalation Policies (transactional)
  await db.$transaction(async (tx) => {
    const existingByKey = new Map(
      state.records.escalationPolicies.filter((p) => p.syncKey).map((p) => [p.syncKey, p])
    );
    for (const item of desiredConfig.escalationPolicies) {
      const spec = normalizeDesiredSpec('escalationPolicies', item);
      const syncHash = computeSyncHash('escalationPolicies', spec);
      const stepsData = (item.steps || []).map((s, idx) => ({
        stepOrder: s.stepOrder ?? idx + 1,
        delayMinutes: s.delayMinutes ?? 0,
        targetType: s.targetType || 'CHANNEL',
        targetId: s.targetId,
      }));

      const existing = existingByKey.get(item.key);
      if (!existing) {
        const created = await tx.escalationPolicy.create({
          data: {
            organizationId,
            name: item.name,
            description: item.description ?? null,
            repeatCount: item.repeatCount ?? 0,
            managedBy: 'CODE',
            syncKey: item.key,
            sourceRepo: repoUrl,
            lastSyncedAt: now,
            syncHash,
            steps: { create: stepsData },
          },
        });
        keyToPolicyId.set(item.key, created.id);
      } else {
        keyToPolicyId.set(item.key, existing.id);
        await tx.escalationPolicy.update({
          where: { id: existing.id },
          data: {
            name: item.name,
            description: item.description ?? null,
            repeatCount: item.repeatCount ?? 0,
            managedBy: 'CODE',
            syncKey: item.key,
            sourceRepo: repoUrl,
            lastSyncedAt: now,
            syncHash,
            steps: { deleteMany: {}, create: stepsData },
          },
        });
      }
    }
  });

  // 5. Alert Rules (transactional)
  await db.$transaction(async (tx) => {
    const existingByKey = new Map(
      state.records.alertRules.filter((r) => r.syncKey).map((r) => [r.syncKey, r])
    );
    for (const item of desiredConfig.alertRules) {
      const spec = normalizeDesiredSpec('alertRules', item);
      const syncHash = computeSyncHash('alertRules', spec);
      const resolvedServiceIds = [
        ...(item.serviceKeys || []).map((k) => keyToServiceId.get(k)).filter(Boolean),
        ...(item.serviceIds || []),
      ];
      const resolvedPolicyId = item.escalationPolicyKey
        ? (keyToPolicyId.get(item.escalationPolicyKey) ?? null)
        : (item.escalationPolicyId ?? null);

      const data = {
        organizationId,
        name: item.name,
        description: item.description ?? null,
        isEnabled: item.isEnabled !== undefined ? Boolean(item.isEnabled) : true,
        serviceIds: resolvedServiceIds,
        environments: item.environments || [],
        severities: item.severities || [],
        team: item.team ?? null,
        channelIds: item.channelIds || [],
        escalationPolicyId: resolvedPolicyId,
        quietHours: item.quietHours ?? null,
        managedBy: 'CODE',
        syncKey: item.key,
        sourceRepo: repoUrl,
        lastSyncedAt: now,
        syncHash,
      };

      const existing = existingByKey.get(item.key);
      if (!existing) {
        await tx.alertRule.create({ data });
      } else {
        await tx.alertRule.update({ where: { id: existing.id }, data });
      }
    }
  });

  // 6. SLOs (transactional)
  await db.$transaction(async (tx) => {
    const existingByKey = new Map(
      state.records.slos.filter((s) => s.syncKey).map((s) => [s.syncKey, s])
    );
    for (const item of desiredConfig.slos) {
      const spec = normalizeDesiredSpec('slos', item);
      const syncHash = computeSyncHash('slos', spec);
      const serviceId = item.serviceKey
        ? (keyToServiceId.get(item.serviceKey) ?? null)
        : (item.serviceId ?? null);

      const data = {
        organizationId,
        serviceId,
        name: item.name,
        description: item.description ?? null,
        sliType: item.sliType || 'availability',
        target: item.target ?? 99.9,
        latencyThresholdMs: item.latencyThresholdMs ?? null,
        windowType: item.windowType || 'rolling',
        windowDays: item.windowDays ?? 30,
        managedBy: 'CODE',
        syncKey: item.key,
        sourceRepo: repoUrl,
        lastSyncedAt: now,
        syncHash,
      };

      const existing = existingByKey.get(item.key);
      if (!existing) {
        await tx.slo.create({ data });
      } else {
        await tx.slo.update({ where: { id: existing.id }, data });
      }
    }
  });

  // 7. Status Page Components (transactional)
  await db.$transaction(async (tx) => {
    const existingByKey = new Map(
      state.records.statusPageComponents.filter((c) => c.syncKey).map((c) => [c.syncKey, c])
    );
    for (const item of desiredConfig.statusPageComponents) {
      const statusPageId = state.lookups.statusPageSlugToId.get(item.statusPageSlug);
      if (!statusPageId) {
        throw new BadRequestError(
          `Unknown statusPageSlug '${item.statusPageSlug}' for component '${item.key}'`
        );
      }
      const spec = normalizeDesiredSpec('statusPageComponents', item);
      const syncHash = computeSyncHash('statusPageComponents', spec);

      const data = {
        organizationId,
        statusPageId,
        name: item.name,
        description: item.description ?? null,
        serviceId: item.serviceKey
          ? (keyToServiceId.get(item.serviceKey) ?? null)
          : (item.serviceId ?? null),
        workflowId: item.workflowKey
          ? (keyToWorkflowId.get(item.workflowKey) ?? null)
          : (item.workflowId ?? null),
        serviceGroupId: item.groupKey ? (keyToGroupId.get(item.groupKey) ?? null) : null,
        status: item.status || 'OPERATIONAL',
        showUptime: item.showUptime !== undefined ? Boolean(item.showUptime) : true,
        order: item.order ?? 0,
        managedBy: 'CODE',
        syncKey: item.key,
        sourceRepo: repoUrl,
        lastSyncedAt: now,
        syncHash,
      };

      const existing = existingByKey.get(item.key);
      if (!existing) {
        await tx.statusPageComponent.create({ data });
      } else {
        await tx.statusPageComponent.update({ where: { id: existing.id }, data });
      }
    }
  });

  // 8. Prune orphaned CODE-managed resources (reverse dependency order, transactional per type)
  if (prune) {
    const deleteMap = {
      statusPageComponents: (tx, id) => tx.statusPageComponent.delete({ where: { id } }),
      slos: (tx, id) => tx.slo.delete({ where: { id } }),
      alertRules: (tx, id) => tx.alertRule.delete({ where: { id } }),
      escalationPolicies: (tx, id) => tx.escalationPolicy.delete({ where: { id } }),
      workflows: (tx, id) => tx.workflow.delete({ where: { id } }),
      services: (tx, id) => tx.service.delete({ where: { id } }),
      groups: (tx, id) => tx.serviceGroup.delete({ where: { id } }),
    };

    for (const type of [...SYNC_RESOURCE_TYPES].reverse()) {
      const toDelete = (plan.changes[type] || []).filter((c) => c.action === 'delete');
      if (toDelete.length === 0) continue;
      await db.$transaction(async (tx) => {
        for (const item of toDelete) {
          await deleteMap[type](tx, item.id);
        }
      });
    }
  }

  const secretVals = Object.values(resolvedSecrets);
  return scrubSecretValues(
    {
      applied: true,
      summary: plan.summary,
      changes: plan.changes,
      sourceRepo: repoUrl,
    },
    secretVals
  );
}

/**
 * Exports all existing organization resources as `apiwatch.yml` (never leaking secrets).
 */
export async function exportSync({ db, organizationId, sourceRepo }) {
  const state = await loadOrgSyncState(db, organizationId);

  const config = {
    version: 1,
    ...(sourceRepo ? { sourceRepo } : {}),
    groups: state.records.groups.map((g) => extractSpecFromRecord('groups', g, state.lookups)),
    services: state.records.services.map((s) =>
      extractSpecFromRecord('services', s, state.lookups)
    ),
    workflows: state.records.workflows.map((w) =>
      extractSpecFromRecord('workflows', w, state.lookups)
    ),
    escalationPolicies: state.records.escalationPolicies.map((p) =>
      extractSpecFromRecord('escalationPolicies', p, state.lookups)
    ),
    alertRules: state.records.alertRules.map((r) =>
      extractSpecFromRecord('alertRules', r, state.lookups)
    ),
    slos: state.records.slos.map((s) => extractSpecFromRecord('slos', s, state.lookups)),
    statusPageComponents: state.records.statusPageComponents.map((c) =>
      extractSpecFromRecord('statusPageComponents', c, state.lookups)
    ),
  };

  return {
    config,
    yaml: dumpApiwatchYaml(config),
  };
}
