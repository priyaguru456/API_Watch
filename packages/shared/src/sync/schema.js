import { z } from 'zod';

export const syncKeySchema = z
  .string()
  .min(1, 'Resource key is required')
  .max(100, 'Resource key must be at most 100 characters')
  .regex(
    /^[a-z0-9][a-z0-9-_]*$/,
    'Resource key must start with a lowercase letter or digit and contain only lowercase letters, digits, hyphens, and underscores'
  );

export const syncGroupSchema = z
  .object({
    key: syncKeySchema,
    name: z.string().min(1).max(120),
    description: z.string().max(500).optional().nullable(),
  })
  .strict();

export const syncAssertionSchema = z
  .object({
    type: z.enum([
      'status',
      'latency',
      'header',
      'jsonPath',
      'bodyContains',
      'jsonSchema',
      'script',
    ]),
    target: z.string().max(255).optional(),
    operator: z
      .enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'matches', 'exists'])
      .optional(),
    expected: z.any().optional(),
    message: z.string().max(500).optional(),
  })
  .strict();

export const syncTopLevelAssertionSchema = syncAssertionSchema.extend({
  key: syncKeySchema,
  serviceKey: syncKeySchema,
});

export const syncServiceSchema = z
  .object({
    key: syncKeySchema,
    name: z.string().min(1).max(120),
    url: z.string().min(1).max(2048),
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']).default('GET'),
    groupKey: syncKeySchema.optional().nullable(),
    headers: z.record(z.string()).optional().nullable(),
    query: z.record(z.string()).optional().nullable(),
    body: z.any().optional().nullable(),
    authType: z.enum(['none', 'apiKey', 'bearer', 'basic', 'oauth2', 'custom']).default('none'),
    credentials: z.record(z.any()).optional().nullable(),
    expectedStatus: z.number().int().min(100).max(599).default(200),
    timeout: z.number().int().min(1).max(120).default(30),
    interval: z.number().int().min(10).max(86400).default(60),
    retries: z.number().int().min(0).max(10).default(0),
    tags: z.array(z.string().min(1).max(64)).default([]),
    owner: z.string().max(120).optional().nullable(),
    team: z.string().max(120).optional().nullable(),
    criticality: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
    environment: z.enum(['dev', 'test', 'staging', 'prod', 'preview']).default('prod'),
    regions: z.array(z.string().min(1)).min(1).default(['us-east-1']),
    failureThreshold: z.number().int().min(1).max(20).default(3),
    successThreshold: z.number().int().min(1).max(20).default(2),
    quorumCount: z.number().int().min(1).max(10).default(1),
    assertions: z.array(syncAssertionSchema).default([]),
  })
  .strict();

export const syncWorkflowStepSchema = z
  .object({
    name: z.string().min(1).max(120),
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']).default('GET'),
    url: z.string().min(1).max(2048),
    headers: z.record(z.string()).optional(),
    body: z.any().optional(),
    expectedStatus: z.number().int().min(100).max(599).optional(),
    extract: z.record(z.string()).optional(),
    assertions: z.array(syncAssertionSchema).optional(),
  })
  .passthrough();

export const syncWorkflowSchema = z
  .object({
    key: syncKeySchema,
    name: z.string().min(1).max(120),
    description: z.string().max(500).optional().nullable(),
    groupKey: syncKeySchema.optional().nullable(),
    status: z.enum(['ACTIVE', 'PAUSED']).default('ACTIVE'),
    interval: z.number().int().min(30).max(86400).default(300),
    timeout: z.number().int().min(1000).max(300000).default(60000),
    regions: z.array(z.string().min(1)).min(1).default(['us-east-1']),
    steps: z.array(syncWorkflowStepSchema).min(1),
    authConfig: z.record(z.any()).optional().nullable(),
    variables: z.record(z.any()).optional().nullable(),
    failureThreshold: z.number().int().min(1).max(20).default(3),
    successThreshold: z.number().int().min(1).max(20).default(2),
  })
  .strict();

export const syncEscalationStepSchema = z
  .object({
    stepOrder: z.number().int().min(1).default(1),
    delayMinutes: z.number().int().min(0).max(1440).default(0),
    targetType: z.enum(['USER', 'SCHEDULE', 'CHANNEL']).default('CHANNEL'),
    targetId: z.string().min(1),
  })
  .strict();

export const syncEscalationPolicySchema = z
  .object({
    key: syncKeySchema,
    name: z.string().min(1).max(120),
    description: z.string().max(500).optional().nullable(),
    repeatCount: z.number().int().min(0).max(20).default(0),
    steps: z.array(syncEscalationStepSchema).default([]),
  })
  .strict();

export const syncAlertRuleSchema = z
  .object({
    key: syncKeySchema,
    name: z.string().min(1).max(120),
    description: z.string().max(500).optional().nullable(),
    isEnabled: z.boolean().default(true),
    serviceKeys: z.array(syncKeySchema).default([]),
    serviceIds: z.array(z.string().min(1)).default([]),
    environments: z.array(z.enum(['dev', 'test', 'staging', 'prod', 'preview'])).default([]),
    severities: z
      .array(z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'SEV1', 'SEV2', 'SEV3', 'SEV4']))
      .default([]),
    team: z.string().max(120).optional().nullable(),
    channelIds: z.array(z.string().min(1)).default([]),
    escalationPolicyKey: syncKeySchema.optional().nullable(),
    escalationPolicyId: z.string().optional().nullable(),
    quietHours: z
      .object({
        enabled: z.boolean().default(false),
        timezone: z.string().default('UTC'),
        start: z.string().optional(),
        end: z.string().optional(),
        days: z.array(z.number().int().min(0).max(6)).optional(),
        bypassSeverities: z.array(z.string()).optional(),
      })
      .optional()
      .nullable(),
  })
  .strict();

export const syncSloSchema = z
  .object({
    key: syncKeySchema,
    name: z.string().min(1).max(120),
    description: z.string().max(500).optional().nullable(),
    serviceKey: syncKeySchema.optional().nullable(),
    serviceId: z.string().optional().nullable(),
    sliType: z.enum(['availability', 'latency']).default('availability'),
    target: z.number().min(50).max(100).default(99.9),
    latencyThresholdMs: z.number().int().min(1).max(60000).optional().nullable(),
    windowType: z.enum(['rolling', 'calendar']).default('rolling'),
    windowDays: z.number().int().min(1).max(365).default(30),
  })
  .strict();

export const syncStatusPageComponentSchema = z
  .object({
    key: syncKeySchema,
    statusPageSlug: z.string().min(1).max(120),
    name: z.string().min(1).max(120),
    description: z.string().max(500).optional().nullable(),
    serviceKey: syncKeySchema.optional().nullable(),
    serviceId: z.string().optional().nullable(),
    workflowKey: syncKeySchema.optional().nullable(),
    workflowId: z.string().optional().nullable(),
    groupKey: syncKeySchema.optional().nullable(),
    status: z
      .enum([
        'OPERATIONAL',
        'DEGRADED_PERFORMANCE',
        'PARTIAL_OUTAGE',
        'MAJOR_OUTAGE',
        'UNDER_MAINTENANCE',
      ])
      .default('OPERATIONAL'),
    showUptime: z.boolean().default(true),
    order: z.number().int().min(0).default(0),
  })
  .strict();

export const apiwatchConfigSchema = z
  .object({
    version: z.union([z.literal(1), z.literal('1')]).default(1),
    sourceRepo: z.string().url().optional().nullable(),
    groups: z.array(syncGroupSchema).default([]),
    services: z.array(syncServiceSchema).default([]),
    assertions: z.array(syncTopLevelAssertionSchema).default([]),
    workflows: z.array(syncWorkflowSchema).default([]),
    escalationPolicies: z.array(syncEscalationPolicySchema).default([]),
    alertRules: z.array(syncAlertRuleSchema).default([]),
    slos: z.array(syncSloSchema).default([]),
    statusPageComponents: z.array(syncStatusPageComponentSchema).default([]),
  })
  .strict();

/**
 * Validates semantic constraints (duplicate keys, unknown cross-references)
 * and returns issues with exact Zod-compatible `path` arrays for line mapping.
 *
 * @param {z.infer<typeof apiwatchConfigSchema>} config
 * @returns {Array<{ path: Array<string | number>, message: string }>}
 */
export function validateConfigSemantics(config) {
  const issues = [];

  const checkUniqueKeys = (sectionName, items) => {
    const seen = new Map();
    items.forEach((item, idx) => {
      if (seen.has(item.key)) {
        issues.push({
          path: [sectionName, idx, 'key'],
          message: `Duplicate key '${item.key}' in ${sectionName} (first defined at index ${seen.get(item.key)})`,
        });
      } else {
        seen.set(item.key, idx);
      }
    });
    return seen;
  };

  const groupKeys = checkUniqueKeys('groups', config.groups);
  const serviceKeys = checkUniqueKeys('services', config.services);
  checkUniqueKeys('assertions', config.assertions);
  const workflowKeys = checkUniqueKeys('workflows', config.workflows);
  const policyKeys = checkUniqueKeys('escalationPolicies', config.escalationPolicies);
  checkUniqueKeys('alertRules', config.alertRules);
  checkUniqueKeys('slos', config.slos);
  checkUniqueKeys('statusPageComponents', config.statusPageComponents);

  config.services.forEach((svc, idx) => {
    if (svc.groupKey && !groupKeys.has(svc.groupKey)) {
      issues.push({
        path: ['services', idx, 'groupKey'],
        message: `Unknown groupKey '${svc.groupKey}'`,
      });
    }
  });

  config.assertions.forEach((a, idx) => {
    if (!serviceKeys.has(a.serviceKey)) {
      issues.push({
        path: ['assertions', idx, 'serviceKey'],
        message: `Unknown serviceKey '${a.serviceKey}'`,
      });
    }
  });

  config.workflows.forEach((wf, idx) => {
    if (wf.groupKey && !groupKeys.has(wf.groupKey)) {
      issues.push({
        path: ['workflows', idx, 'groupKey'],
        message: `Unknown groupKey '${wf.groupKey}'`,
      });
    }
  });

  config.alertRules.forEach((rule, idx) => {
    (rule.serviceKeys || []).forEach((sk, skIdx) => {
      if (!serviceKeys.has(sk)) {
        issues.push({
          path: ['alertRules', idx, 'serviceKeys', skIdx],
          message: `Unknown serviceKey '${sk}'`,
        });
      }
    });
    if (rule.escalationPolicyKey && !policyKeys.has(rule.escalationPolicyKey)) {
      issues.push({
        path: ['alertRules', idx, 'escalationPolicyKey'],
        message: `Unknown escalationPolicyKey '${rule.escalationPolicyKey}'`,
      });
    }
  });

  config.slos.forEach((slo, idx) => {
    if (slo.serviceKey && !serviceKeys.has(slo.serviceKey)) {
      issues.push({
        path: ['slos', idx, 'serviceKey'],
        message: `Unknown serviceKey '${slo.serviceKey}'`,
      });
    }
    if (slo.sliType === 'latency' && !slo.latencyThresholdMs) {
      issues.push({
        path: ['slos', idx, 'latencyThresholdMs'],
        message: `latencyThresholdMs is required when sliType is 'latency'`,
      });
    }
  });

  config.statusPageComponents.forEach((comp, idx) => {
    if (comp.serviceKey && !serviceKeys.has(comp.serviceKey)) {
      issues.push({
        path: ['statusPageComponents', idx, 'serviceKey'],
        message: `Unknown serviceKey '${comp.serviceKey}'`,
      });
    }
    if (comp.workflowKey && !workflowKeys.has(comp.workflowKey)) {
      issues.push({
        path: ['statusPageComponents', idx, 'workflowKey'],
        message: `Unknown workflowKey '${comp.workflowKey}'`,
      });
    }
    if (comp.groupKey && !groupKeys.has(comp.groupKey)) {
      issues.push({
        path: ['statusPageComponents', idx, 'groupKey'],
        message: `Unknown groupKey '${comp.groupKey}'`,
      });
    }
  });

  return issues;
}
