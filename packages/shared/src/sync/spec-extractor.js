/**
 * Extracts a canonical, secret-free spec object from a live DB record.
 * Shared between API sync (plan/export) and Worker drift detection.
 *
 * @param {string} type
 * @param {object} record
 * @param {object} lookups
 * @returns {object}
 */
export function extractSpecFromRecord(type, record, lookups) {
  const {
    groupIdToKey = new Map(),
    serviceIdToKey = new Map(),
    workflowIdToKey = new Map(),
    policyIdToKey = new Map(),
    statusPageIdToSlug = new Map(),
  } = lookups || {};

  switch (type) {
    case 'groups':
      return {
        key: record.syncKey || groupIdToKey.get(record.id),
        name: record.name,
        description: record.description ?? null,
      };
    case 'services': {
      const refs = record.secretRefs && typeof record.secretRefs === 'object' ? record.secretRefs : {};
      return {
        key: record.syncKey || serviceIdToKey.get(record.id),
        name: record.name,
        url: refs.url ?? record.url,
        method: record.method || 'GET',
        groupKey: record.serviceGroupId ? (groupIdToKey.get(record.serviceGroupId) ?? null) : null,
        headers:
          refs.headers ??
          (record.headers && Object.keys(record.headers).length > 0 ? record.headers : null),
        query: refs.query ?? (record.query ?? null),
        body: record.body ?? null,
        authType: record.authType || 'none',
        credentials: refs.credentials ?? null,
        expectedStatus: record.expectedStatus ?? 200,
        timeout: record.timeout ?? 30,
        interval: record.interval ?? 60,
        retries: record.retries ?? 0,
        tags: Array.isArray(record.tags) ? record.tags : [],
        owner: record.owner ?? null,
        team: record.team ?? null,
        criticality: record.criticality || 'MEDIUM',
        environment: record.environment || 'prod',
        regions:
          Array.isArray(record.regions) && record.regions.length > 0
            ? record.regions
            : ['us-east-1'],
        failureThreshold: record.failureThreshold ?? 3,
        successThreshold: record.successThreshold ?? 2,
        quorumCount: record.quorumCount ?? 1,
        assertions: Array.isArray(record.assertions) ? record.assertions : [],
      };
    }
    case 'workflows': {
      const refs = record.secretRefs && typeof record.secretRefs === 'object' ? record.secretRefs : {};
      return {
        key: record.syncKey || workflowIdToKey.get(record.id),
        name: record.name,
        description: record.description ?? null,
        groupKey: record.serviceGroupId ? (groupIdToKey.get(record.serviceGroupId) ?? null) : null,
        status: record.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
        interval: record.interval ?? 300,
        timeout: record.timeout ?? 60000,
        regions:
          Array.isArray(record.regions) && record.regions.length > 0
            ? record.regions
            : ['us-east-1'],
        steps: refs.steps ?? (Array.isArray(record.steps) ? record.steps : []),
        authConfig: refs.authConfig ?? (record.authConfig ?? null),
        variables:
          refs.variables ??
          (record.variables && Object.keys(record.variables).length > 0
            ? record.variables
            : null),
        failureThreshold: record.failureThreshold ?? 3,
        successThreshold: record.successThreshold ?? 2,
      };
    }
    case 'escalationPolicies':
      return {
        key: record.syncKey || policyIdToKey.get(record.id),
        name: record.name,
        description: record.description ?? null,
        repeatCount: record.repeatCount ?? 0,
        steps: (record.steps || [])
          .slice()
          .sort((a, b) => a.stepOrder - b.stepOrder)
          .map((s) => ({
            stepOrder: s.stepOrder,
            delayMinutes: s.delayMinutes ?? 0,
            targetType: s.targetType || 'CHANNEL',
            targetId: s.targetId,
          })),
      };
    case 'alertRules':
      return {
        key: record.syncKey || record.id,
        name: record.name,
        description: record.description ?? null,
        isEnabled: record.isEnabled !== undefined ? Boolean(record.isEnabled) : true,
        serviceKeys: (record.serviceIds || []).map((id) => serviceIdToKey.get(id)).filter(Boolean),
        serviceIds: (record.serviceIds || []).filter((id) => !serviceIdToKey.has(id)),
        environments: Array.isArray(record.environments) ? record.environments : [],
        severities: Array.isArray(record.severities) ? record.severities : [],
        team: record.team ?? null,
        channelIds: Array.isArray(record.channelIds) ? record.channelIds : [],
        escalationPolicyKey: record.escalationPolicyId
          ? (policyIdToKey.get(record.escalationPolicyId) ?? null)
          : null,
        escalationPolicyId:
          record.escalationPolicyId && !policyIdToKey.has(record.escalationPolicyId)
            ? record.escalationPolicyId
            : null,
        quietHours: record.quietHours ?? null,
      };
    case 'slos':
      return {
        key: record.syncKey || record.id,
        name: record.name,
        description: record.description ?? null,
        serviceKey: record.serviceId ? (serviceIdToKey.get(record.serviceId) ?? null) : null,
        serviceId:
          record.serviceId && !serviceIdToKey.has(record.serviceId) ? record.serviceId : null,
        sliType: record.sliType || 'availability',
        target: record.target ?? 99.0,
        latencyThresholdMs: record.latencyThresholdMs ?? null,
        windowType: record.windowType || 'rolling',
        windowDays: record.windowDays ?? 30,
      };
    case 'statusPageComponents':
      return {
        key: record.syncKey || record.id,
        statusPageSlug: statusPageIdToSlug.get(record.statusPageId) || '',
        name: record.name,
        description: record.description ?? null,
        serviceKey: record.serviceId ? (serviceIdToKey.get(record.serviceId) ?? null) : null,
        serviceId:
          record.serviceId && !serviceIdToKey.has(record.serviceId) ? record.serviceId : null,
        workflowKey: record.workflowId ? (workflowIdToKey.get(record.workflowId) ?? null) : null,
        workflowId:
          record.workflowId && !workflowIdToKey.has(record.workflowId) ? record.workflowId : null,
        groupKey: record.serviceGroupId ? (groupIdToKey.get(record.serviceGroupId) ?? null) : null,
        status: record.status || 'OPERATIONAL',
        showUptime: record.showUptime !== undefined ? Boolean(record.showUptime) : true,
        order: record.order ?? 0,
      };
    default:
      return {};
  }
}
