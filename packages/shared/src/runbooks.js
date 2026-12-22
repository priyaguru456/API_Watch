import { z } from 'zod';

export const runbookStepTypeEnum = z.enum(['MANUAL', 'LINK', 'QUERY', 'ACTION', 'DECISION']);
export const runbookStatusEnum = z.enum(['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED']);
export const runbookSessionStatusEnum = z.enum(['IN_PROGRESS', 'COMPLETED', 'ABANDONED']);
export const runbookOutcomeEnum = z.enum([
  'MITIGATED',
  'ESCALATED',
  'NO_EFFECT',
  'RESOLVED',
  'ABANDONED',
]);
export const runbookStepStateStatusEnum = z.enum([
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'SKIPPED',
  'FAILED',
  'WAITING_APPROVAL',
]);

export const runbookStepInputSchema = z.object({
  stepKey: z.string().min(1).max(80).optional(),
  orderIndex: z.number().int().min(0).optional(),
  title: z.string().min(1).max(200),
  description: z.string().max(4000).optional().nullable(),
  type: runbookStepTypeEnum.default('MANUAL'),
  config: z.record(z.unknown()).default({}),
  required: z.boolean().default(true),
});

export const createRunbookSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional().nullable(),
  markdownBody: z.string().max(100000).default(''),
  tags: z.array(z.string().min(1).max(60)).max(30).default([]),
  serviceIds: z.array(z.string().min(1)).max(50).default([]),
  serviceGroupIds: z.array(z.string().min(1)).max(30).default([]),
  alertRuleIds: z.array(z.string().min(1)).max(30).default([]),
  errorSignatures: z.array(z.string().min(1).max(300)).max(30).default([]),
  ownerId: z.string().min(1).optional().nullable(),
  isTemplate: z.boolean().default(false),
  templateCategory: z.string().max(80).optional().nullable(),
  staleAfterDays: z.number().int().min(7).max(730).default(90),
  steps: z.array(runbookStepInputSchema).max(100).default([]),
});

export const updateRunbookSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  markdownBody: z.string().max(100000).optional(),
  tags: z.array(z.string().min(1).max(60)).max(30).optional(),
  serviceIds: z.array(z.string().min(1)).max(50).optional(),
  serviceGroupIds: z.array(z.string().min(1)).max(30).optional(),
  alertRuleIds: z.array(z.string().min(1)).max(30).optional(),
  errorSignatures: z.array(z.string().min(1).max(300)).max(30).optional(),
  ownerId: z.string().min(1).optional().nullable(),
  isTemplate: z.boolean().optional(),
  templateCategory: z.string().max(80).optional().nullable(),
  staleAfterDays: z.number().int().min(7).max(730).optional(),
  steps: z.array(runbookStepInputSchema).max(100).optional(),
  changeNote: z.string().max(500).optional(),
});

export const reviewRunbookSchema = z.object({
  approved: z.boolean().default(true),
  reviewNote: z.string().max(1000).optional(),
});

export const publishRunbookSchema = z.object({
  changeNote: z.string().max(500).optional(),
});

export const importRunbookMarkdownSchema = z.object({
  markdown: z.string().min(1).max(150000),
  title: z.string().min(2).max(200).optional(),
  tags: z.array(z.string().min(1).max(60)).optional(),
  serviceIds: z.array(z.string().min(1)).optional(),
  serviceGroupIds: z.array(z.string().min(1)).optional(),
  alertRuleIds: z.array(z.string().min(1)).optional(),
  errorSignatures: z.array(z.string().min(1).max(300)).optional(),
});

export const draftRunbookFromPostmortemsSchema = z.object({
  postmortemIds: z.array(z.string().min(1)).min(1).max(10),
  title: z.string().min(2).max(200).optional(),
  serviceIds: z.array(z.string().min(1)).optional(),
  tags: z.array(z.string().min(1).max(60)).optional(),
});

export const startRunbookSessionSchema = z.object({
  runbookId: z.string().min(1),
  incidentId: z.string().min(1),
  notes: z.string().max(2000).optional(),
});

export const updateRunbookStepStateSchema = z.object({
  status: runbookStepStateStatusEnum.optional(),
  notes: z.string().max(4000).optional().nullable(),
  evidence: z.unknown().optional(),
  decisionChosen: z.string().max(200).optional().nullable(),
});

export const completeRunbookSessionSchema = z.object({
  outcome: runbookOutcomeEnum.default('MITIGATED'),
  notes: z.string().max(4000).optional().nullable(),
});

export const requestRunbookActionApprovalSchema = z.object({
  reason: z.string().max(1000).optional(),
});

export const decideRunbookActionApprovalSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().min(2).max(1000),
});

export const updateRunbookOrgSettingsSchema = z.object({
  runbookActionsEnabled: z.boolean(),
});

export const RUNBOOK_TEMPLATES = [
  {
    key: 'high-error-rate',
    title: 'High 5xx Error Rate Triage',
    templateCategory: 'Availability',
    description: 'Standard triage procedure for sudden 5xx HTTP error spikes on API services.',
    tags: ['5xx', 'availability', 'sev2', 'api'],
    errorSignatures: ['500', '502', '503', '504', 'Internal Server Error', 'Bad Gateway'],
    markdownBody:
      '## Overview\nUse this procedure when an API service crosses its 5xx error rate threshold.\n\n## Escalation\nIf mitigation does not reduce error rate within 15 minutes, escalate to the service owner.',
    steps: [
      {
        stepKey: 'query-error-metrics',
        orderIndex: 0,
        title: 'Inspect 5xx error rate and latency over incident window',
        description: 'Run read-only metrics query for the affected service.',
        type: 'QUERY',
        config: { source: 'METRICS', query: 'error_rate_and_latency', timeWindowMinutes: 60 },
        required: true,
      },
      {
        stepKey: 'query-error-logs',
        orderIndex: 1,
        title: 'Inspect recent ERROR logs',
        description: 'Check top error signatures and stack traces in the incident window.',
        type: 'QUERY',
        config: { source: 'LOGS', query: 'level:ERROR', timeWindowMinutes: 30 },
        required: true,
      },
      {
        stepKey: 'check-recent-deploys',
        orderIndex: 2,
        title: 'Verify recent deployments and config changes',
        description: 'Check if a deployment occurred within 30 minutes before the spike.',
        type: 'DECISION',
        config: {
          prompt: 'Did a deployment or config change precede the 5xx spike?',
          branches: [
            { label: 'Yes — recent deploy', nextStepKey: 'approve-rollback-action' },
            { label: 'No — upstream/infra issue', nextStepKey: 'check-upstream-deps' },
          ],
        },
        required: true,
      },
      {
        stepKey: 'check-upstream-deps',
        orderIndex: 3,
        title: 'Check upstream dependencies and database health',
        description: 'Confirm downstream dependencies and DB connection pools are healthy.',
        type: 'MANUAL',
        config: {
          checklistItems: [
            'Verify DB connection pool saturation',
            'Check downstream service status',
          ],
        },
        required: false,
      },
      {
        stepKey: 'approve-rollback-action',
        orderIndex: 4,
        title: 'Trigger rollback webhook (requires ADMIN-enabled actions & approval)',
        description: 'Calls deployment rollback webhook through SSRF guard after human approval.',
        type: 'ACTION',
        config: {
          actionType: 'WEBHOOK',
          method: 'POST',
          webhookUrl: 'https://deploy-hooks.internal.example/rollback',
          description: 'Trigger service rollback',
        },
        required: false,
      },
    ],
  },
  {
    key: 'latency-spike',
    title: 'P95 Latency Spike Investigation',
    templateCategory: 'Performance',
    description: 'Diagnose tail latency regressions using trace waterfalls and dependency checks.',
    tags: ['latency', 'p95', 'performance'],
    errorSignatures: ['timeout', 'ETIMEDOUT', 'latency', 'slow'],
    markdownBody:
      '## Overview\nInvestigate tail latency degradation across API endpoints and downstream spans.',
    steps: [
      {
        stepKey: 'query-slow-traces',
        orderIndex: 0,
        title: 'Fetch slow trace spans for incident window',
        type: 'QUERY',
        config: { source: 'TRACES', query: 'duration:>500ms', timeWindowMinutes: 60 },
        required: true,
      },
      {
        stepKey: 'open-service-dashboard',
        orderIndex: 1,
        title: 'Open service performance dashboard',
        type: 'LINK',
        config: { url: '/analytics', label: 'Open Analytics Dashboard' },
        required: false,
      },
      {
        stepKey: 'confirm-mitigation',
        orderIndex: 2,
        title: 'Confirm P95 latency returned to baseline',
        type: 'MANUAL',
        config: { checklistItems: ['P95 < SLA target for 5 consecutive minutes'] },
        required: true,
      },
    ],
  },
  {
    key: 'db-connection-exhaustion',
    title: 'Database Connection Pool Exhaustion',
    templateCategory: 'Database',
    description: 'Mitigate exhausted connection pools and long-running queries.',
    tags: ['database', 'postgres', 'connections', 'pool'],
    errorSignatures: ['too many clients', 'connection pool', 'ECONNREFUSED', 'timeout expired'],
    markdownBody:
      '## Overview\nResolve database connection saturation without dropping active user transactions.',
    steps: [
      {
        stepKey: 'query-db-logs',
        orderIndex: 0,
        title: 'Search logs for connection pool timeouts',
        type: 'QUERY',
        config: { source: 'LOGS', query: 'connection', timeWindowMinutes: 30 },
        required: true,
      },
      {
        stepKey: 'verify-pool-settings',
        orderIndex: 1,
        title: 'Check active connections and idle-in-transaction sessions',
        type: 'MANUAL',
        config: { checklistItems: ['Inspect pg_stat_activity', 'Identify blocking locks'] },
        required: true,
      },
    ],
  },
];

/**
 * Exports a runbook and its steps to portable Markdown with YAML frontmatter.
 */
export function exportRunbookToMarkdown(runbook) {
  const tags = Array.isArray(runbook.tags) ? runbook.tags : [];
  const sigs = Array.isArray(runbook.errorSignatures) ? runbook.errorSignatures : [];
  const steps = Array.isArray(runbook.steps)
    ? [...runbook.steps].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
    : [];

  const frontmatter = [
    '---',
    `title: ${JSON.stringify(runbook.title || 'Untitled Runbook')}`,
    `status: ${runbook.status || 'DRAFT'}`,
    `version: ${runbook.version || 1}`,
    `tags: ${JSON.stringify(tags)}`,
    `errorSignatures: ${JSON.stringify(sigs)}`,
    '---',
  ].join('\n');

  const lines = [frontmatter, '', `# ${runbook.title || 'Untitled Runbook'}`];
  if (runbook.description) {
    lines.push('', runbook.description);
  }
  if (runbook.markdownBody) {
    lines.push('', runbook.markdownBody.trim());
  }
  if (steps.length > 0) {
    lines.push('', '## Steps', '');
    steps.forEach((step, idx) => {
      const typeTag = step.type || 'MANUAL';
      const reqTag = step.required === false ? ' (optional)' : '';
      lines.push(`${idx + 1}. [${typeTag}] **${step.title}**${reqTag}`);
      if (step.description) {
        lines.push(`   ${step.description}`);
      }
      if (step.type === 'LINK' && step.config?.url) {
        lines.push(`   Link: ${step.config.url}`);
      } else if (step.type === 'QUERY' && step.config?.query) {
        lines.push(`   Query (${step.config.source || 'LOGS'}): \`${step.config.query}\``);
      } else if (step.type === 'ACTION' && step.config?.webhookUrl) {
        lines.push(`   Action (${step.config.actionType || 'WEBHOOK'}): ${step.config.webhookUrl}`);
      }
    });
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Parses a Markdown runbook document (with optional YAML-style frontmatter and ## Steps)
 * into structured runbook fields and RunbookStep inputs.
 */
export function parseRunbookMarkdown(markdown, overrides = {}) {
  let content = String(markdown || '').trim();
  const meta = {};

  if (content.startsWith('---')) {
    const endIdx = content.indexOf('\n---', 3);
    if (endIdx !== -1) {
      const fmBlock = content.slice(3, endIdx).trim();
      content = content.slice(endIdx + 4).trim();
      for (const line of fmBlock.split(/\r?\n/)) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim();
        const rawVal = line.slice(colonIdx + 1).trim();
        try {
          meta[key] = JSON.parse(rawVal);
        } catch {
          meta[key] = rawVal.replace(/^["']|["']$/g, '');
        }
      }
    }
  }

  const lines = content.split(/\r?\n/);
  let title = overrides.title || meta.title || '';
  const bodyLines = [];
  const steps = [];
  let inStepsSection = false;

  for (const line of lines) {
    if (!title && /^#\s+(.+)$/.test(line)) {
      title = line.replace(/^#\s+/, '').trim();
      continue;
    }
    if (/^##\s+Steps\s*$/i.test(line)) {
      inStepsSection = true;
      continue;
    }
    if (inStepsSection && /^##\s+/.test(line)) {
      inStepsSection = false;
    }

    if (inStepsSection) {
      const stepMatch = line.match(
        /^\s*(?:\d+\.|[-*])\s*(?:\[(MANUAL|LINK|QUERY|ACTION|DECISION)\]\s*)?(?:\*\*(.+?)\*\*|(.+))$/i
      );
      if (stepMatch) {
        const type = (stepMatch[1] || 'MANUAL').toUpperCase();
        const rawTitle = (stepMatch[2] || stepMatch[3] || '').trim();
        const optional = /\(optional\)\s*$/i.test(rawTitle);
        const cleanTitle = rawTitle.replace(/\s*\(optional\)\s*$/i, '').trim();
        if (cleanTitle) {
          steps.push({
            stepKey: `step-${steps.length + 1}`,
            orderIndex: steps.length,
            title: cleanTitle.slice(0, 200),
            type,
            config: {},
            required: !optional,
          });
        }
        continue;
      }
      if (steps.length > 0 && line.trim()) {
        const last = steps[steps.length - 1];
        const trimmed = line.trim();
        if (trimmed.startsWith('Link:')) {
          last.config = { ...last.config, url: trimmed.slice(5).trim() };
        } else if (trimmed.startsWith('Query')) {
          const qMatch = trimmed.match(/Query\s*\((\w+)\):\s*`?([^`]+)`?/i);
          if (qMatch) {
            last.config = {
              ...last.config,
              source: qMatch[1].toUpperCase(),
              query: qMatch[2].trim(),
            };
          }
        } else {
          last.description = last.description ? `${last.description}\n${trimmed}` : trimmed;
        }
        continue;
      }
    } else {
      bodyLines.push(line);
    }
  }

  return {
    title: title || 'Imported Runbook',
    description: meta.description || null,
    markdownBody: bodyLines.join('\n').trim(),
    tags: overrides.tags || (Array.isArray(meta.tags) ? meta.tags : []),
    serviceIds: overrides.serviceIds || [],
    serviceGroupIds: overrides.serviceGroupIds || [],
    alertRuleIds: overrides.alertRuleIds || [],
    errorSignatures:
      overrides.errorSignatures ||
      (Array.isArray(meta.errorSignatures) ? meta.errorSignatures : []),
    steps,
  };
}

/**
 * Scores how well a runbook matches an incident / alert / service context.
 */
export function scoreRunbookMatch(runbook, context = {}) {
  if (!runbook) return { score: 0, reasons: [], matchedTags: [], matchedSignatures: [] };

  let score = 0;
  const reasons = [];
  const matchedTags = [];
  const matchedSignatures = [];

  const serviceId = context.serviceId || context.incident?.serviceId;
  const serviceGroupId = context.serviceGroupId || context.service?.serviceGroupId;
  const alertRuleId = context.alertRuleId || context.incident?.metadata?.alertRuleId;

  if (serviceId && Array.isArray(runbook.serviceIds) && runbook.serviceIds.includes(serviceId)) {
    score += 40;
    reasons.push('service');
  }

  if (
    serviceGroupId &&
    Array.isArray(runbook.serviceGroupIds) &&
    runbook.serviceGroupIds.includes(serviceGroupId)
  ) {
    score += 25;
    reasons.push('service_group');
  }

  if (
    alertRuleId &&
    Array.isArray(runbook.alertRuleIds) &&
    runbook.alertRuleIds.includes(alertRuleId)
  ) {
    score += 35;
    reasons.push('alert_rule');
  }

  const contextTags = new Set(
    [
      ...(Array.isArray(context.tags) ? context.tags : []),
      ...(Array.isArray(context.service?.tags) ? context.service.tags : []),
      ...(context.incident?.severity ? [String(context.incident.severity).toLowerCase()] : []),
    ].map((t) => String(t).toLowerCase())
  );

  if (Array.isArray(runbook.tags)) {
    for (const tag of runbook.tags) {
      if (contextTags.has(String(tag).toLowerCase())) {
        matchedTags.push(tag);
        score += 15;
      }
    }
    if (matchedTags.length > 0) reasons.push('tag');
  }

  const textCorpus = [
    context.incident?.title,
    context.incident?.summary,
    context.incident?.rootCause,
    context.errorMessage,
    JSON.stringify(context.incident?.metadata || {}),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (Array.isArray(runbook.errorSignatures) && textCorpus) {
    for (const sig of runbook.errorSignatures) {
      const normalized = String(sig).trim().toLowerCase();
      if (normalized && textCorpus.includes(normalized)) {
        matchedSignatures.push(sig);
        score += 30;
      }
    }
    if (matchedSignatures.length > 0) reasons.push('error_signature');
  }

  return {
    score,
    reasons,
    matchedTags,
    matchedSignatures,
  };
}
