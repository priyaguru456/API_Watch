/**
 * Shared Automation Contracts, Event Catalog, Safe Condition AST Evaluator,
 * Trigger Matcher, Role Guards, and Built-in Recipes Library.
 */

export const MAX_CAUSE_DEPTH = 5;
export const DEFAULT_ORG_RATE_LIMIT_PER_MIN = 60;

export const TRIGGER_TYPES = {
  CHECK_FAILED_N: 'check.failed_n',
  INCIDENT_CREATED: 'incident.created',
  INCIDENT_ACKNOWLEDGED: 'incident.acknowledged',
  INCIDENT_RESOLVED: 'incident.resolved',
  INCIDENT_ESCALATED: 'incident.escalated',
  METRIC_LATENCY_THRESHOLD: 'metric.latency_threshold',
  METRIC_ERROR_RATE_THRESHOLD: 'metric.error_rate_threshold',
  SSL_EXPIRING: 'ssl.expiring',
  SLO_BURN_ALERT: 'slo.burn_alert',
  DEPLOYMENT_FINISHED: 'deployment.finished',
  DEPLOYMENT_FAILED: 'deployment.failed',
  ANOMALY_DETECTED: 'anomaly.detected',
  SCHEDULE_CRON: 'schedule.cron',
};

export const ACTION_TYPES = {
  INCIDENT_CREATE: 'incident.create',
  INCIDENT_TRANSITION: 'incident.transition',
  INCIDENT_SET_SEVERITY: 'incident.set_severity',
  INCIDENT_ASSIGN: 'incident.assign',
  INCIDENT_ADD_COMMENT: 'incident.add_comment',
  INCIDENT_ADD_TAG: 'incident.add_tag',
  NOTIFY_CHANNEL: 'notify.channel',
  NOTIFY_USER: 'notify.user',
  WEBHOOK_CALL: 'webhook.call',
  SERVICE_PAUSE: 'service.pause',
  SERVICE_RESUME: 'service.resume',
  WORKFLOW_RUN: 'workflow.run',
  STATUS_PAGE_DRAFT_UPDATE: 'status_page.draft_update',
  DEPLOYMENT_SET_FREEZE: 'deployment.set_freeze',
  ESCALATION_START: 'escalation.start',
  TICKET_OPEN: 'ticket.open',
  DELAY: 'delay',
  BRANCH: 'branch',
  APPROVAL_GATE: 'approval_gate',
};

export const DESTRUCTIVE_ACTION_TYPES = new Set([
  ACTION_TYPES.SERVICE_PAUSE,
  ACTION_TYPES.DEPLOYMENT_SET_FREEZE,
]);

/**
 * Checks whether an action (or nested branch/fallback action) is destructive
 * and therefore requires ADMIN or OWNER role.
 */
export function isActionDestructive(action) {
  if (!action || typeof action !== 'object') return false;
  if (DESTRUCTIVE_ACTION_TYPES.has(action.type)) return true;
  if (
    action.type === ACTION_TYPES.INCIDENT_TRANSITION &&
    String(action.config?.status || '').toUpperCase() === 'RESOLVED'
  ) {
    return true;
  }
  if (action.type === ACTION_TYPES.BRANCH) {
    const thenActions = Array.isArray(action.config?.thenActions) ? action.config.thenActions : [];
    const elseActions = Array.isArray(action.config?.elseActions) ? action.config.elseActions : [];
    if (thenActions.some(isActionDestructive) || elseActions.some(isActionDestructive)) {
      return true;
    }
  }
  if (action.type === ACTION_TYPES.APPROVAL_GATE && action.config?.fallbackAction) {
    if (isActionDestructive(action.config.fallbackAction)) return true;
  }
  if (Array.isArray(action.onFailure?.fallbackActions)) {
    if (action.onFailure.fallbackActions.some(isActionDestructive)) return true;
  }
  return false;
}

export function hasDestructiveActions(actions = []) {
  return Array.isArray(actions) && actions.some(isActionDestructive);
}

/**
 * Structured Event Catalog used by docs, validation, and the UI visual builder.
 */
export const EVENT_CATALOG = [
  {
    eventType: 'check.failed_n',
    label: 'Check Failed N Times',
    aggregateType: 'service',
    description: 'Emitted when a service health check fails N consecutive times.',
    fields: [
      'service.id',
      'service.name',
      'service.criticality',
      'service.environment',
      'service.tags',
      'check.consecutiveFailures',
      'check.statusCode',
      'check.errorMessage',
      'check.region',
    ],
  },
  {
    eventType: 'incident.created',
    label: 'Incident Created',
    aggregateType: 'incident',
    description: 'Emitted when a new incident is opened.',
    fields: [
      'incident.id',
      'incident.title',
      'incident.severity',
      'incident.status',
      'service.id',
      'service.name',
      'service.criticality',
    ],
  },
  {
    eventType: 'incident.acknowledged',
    label: 'Incident Acknowledged',
    aggregateType: 'incident',
    description: 'Emitted when an incident transitions to ACKNOWLEDGED.',
    fields: ['incident.id', 'incident.severity', 'incident.acknowledgedBy', 'service.name'],
  },
  {
    eventType: 'incident.resolved',
    label: 'Incident Resolved',
    aggregateType: 'incident',
    description: 'Emitted when an incident is resolved.',
    fields: ['incident.id', 'incident.severity', 'incident.durationMs', 'service.name'],
  },
  {
    eventType: 'incident.escalated',
    label: 'Incident Escalated',
    aggregateType: 'incident',
    description: 'Emitted when an escalation policy advances or escalates an incident.',
    fields: ['incident.id', 'incident.severity', 'escalation.stepOrder', 'escalation.policyId'],
  },
  {
    eventType: 'metric.latency_threshold',
    label: 'Latency Threshold Exceeded',
    aggregateType: 'service',
    description: 'Emitted when observed service latency exceeds configured threshold.',
    fields: [
      'service.id',
      'service.name',
      'metric.latencyMs',
      'metric.thresholdMs',
      'check.region',
    ],
  },
  {
    eventType: 'metric.error_rate_threshold',
    label: 'Error-Rate Threshold Exceeded',
    aggregateType: 'service',
    description: 'Emitted when service error rate percentage exceeds configured threshold.',
    fields: ['service.id', 'service.name', 'metric.errorRatePct', 'metric.thresholdPct'],
  },
  {
    eventType: 'ssl.expiring',
    label: 'SSL Certificate Expiring',
    aggregateType: 'service',
    description: 'Emitted when a monitored TLS/SSL certificate is approaching expiration.',
    fields: ['service.id', 'service.name', 'ssl.domain', 'ssl.daysRemaining', 'ssl.expiresAt'],
  },
  {
    eventType: 'slo.burn_alert',
    label: 'SLO Burn Rate Alert',
    aggregateType: 'slo',
    description: 'Emitted when an SLO error budget burn rate breaches alert threshold.',
    fields: ['slo.id', 'slo.name', 'slo.burnRate', 'slo.severity', 'service.id', 'service.name'],
  },
  {
    eventType: 'deployment.finished',
    label: 'Deployment Finished',
    aggregateType: 'deployment',
    description: 'Emitted when a CI/CD deployment completes.',
    fields: [
      'deployment.id',
      'deployment.version',
      'deployment.environment',
      'deployment.status',
      'service.id',
      'service.name',
    ],
  },
  {
    eventType: 'deployment.failed',
    label: 'Deployment Failed',
    aggregateType: 'deployment',
    description: 'Emitted when a CI/CD deployment fails.',
    fields: [
      'deployment.id',
      'deployment.version',
      'deployment.environment',
      'deployment.author',
      'service.id',
      'service.name',
    ],
  },
  {
    eventType: 'anomaly.detected',
    label: 'Anomaly Detected',
    aggregateType: 'anomaly',
    description: 'Emitted when the anomaly detector flags an anomalous metric.',
    fields: [
      'anomaly.id',
      'anomaly.metric',
      'anomaly.severity',
      'anomaly.zScore',
      'service.id',
      'service.name',
    ],
  },
  {
    eventType: 'schedule.cron',
    label: 'Scheduled Time',
    aggregateType: 'schedule',
    description: 'Emitted on a recurring schedule tick.',
    fields: ['schedule.cron', 'schedule.triggeredAt'],
  },
];

const BLOCKED_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Safely reads a dot-separated field path from an object without prototype pollution.
 */
export function getFieldByPath(obj, path) {
  if (!obj || typeof obj !== 'object' || typeof path !== 'string' || !path.trim()) {
    return undefined;
  }
  const parts = path.split('.');
  let current = obj;
  for (const part of parts) {
    if (BLOCKED_PATH_SEGMENTS.has(part)) return undefined;
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, part)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

export const CONDITION_OPERATORS = new Set([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
  'not_contains',
  'starts_with',
  'ends_with',
  'in',
  'not_in',
  'exists',
  'not_exists',
  'regex',
]);

/**
 * Validates a JSONB Condition AST structure.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateConditionAst(ast, depth = 0) {
  if (ast === null || ast === undefined) {
    return { valid: true, errors: [] };
  }
  if (typeof ast !== 'object' || Array.isArray(ast)) {
    return { valid: false, errors: ['Condition AST must be an object or null'] };
  }
  if (depth > 10) {
    return { valid: false, errors: ['Condition AST exceeds maximum nesting depth (10)'] };
  }

  const errors = [];
  if (ast.op === 'and' || ast.op === 'or') {
    if (!Array.isArray(ast.rules)) {
      errors.push(`Logical node "${ast.op}" must have a "rules" array`);
    } else {
      for (const child of ast.rules) {
        const res = validateConditionAst(child, depth + 1);
        errors.push(...res.errors);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  if (ast.op === 'not') {
    if (!ast.rule || typeof ast.rule !== 'object') {
      errors.push('Logical node "not" must have a "rule" object');
    } else {
      const res = validateConditionAst(ast.rule, depth + 1);
      errors.push(...res.errors);
    }
    return { valid: errors.length === 0, errors };
  }

  // Leaf rule
  if (typeof ast.field !== 'string' || !ast.field.trim()) {
    errors.push('Condition leaf rule must specify a non-empty "field"');
  } else if (ast.field.split('.').some((p) => BLOCKED_PATH_SEGMENTS.has(p))) {
    errors.push(`Unsafe field path "${ast.field}"`);
  }
  if (!CONDITION_OPERATORS.has(ast.operator)) {
    errors.push(`Unsupported operator "${ast.operator}"`);
  }
  if (ast.operator === 'regex' && typeof ast.value === 'string' && ast.value.length > 200) {
    errors.push('Regex pattern exceeds 200 characters');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Pure, safe expression evaluator over event fields (no eval, no Function).
 */
export function evaluateConditionAst(ast, eventContext = {}) {
  if (ast === null || ast === undefined) return true;
  if (typeof ast !== 'object') return false;

  if (ast.op === 'and') {
    const rules = Array.isArray(ast.rules) ? ast.rules : [];
    return rules.every((r) => evaluateConditionAst(r, eventContext));
  }
  if (ast.op === 'or') {
    const rules = Array.isArray(ast.rules) ? ast.rules : [];
    return rules.length === 0 ? true : rules.some((r) => evaluateConditionAst(r, eventContext));
  }
  if (ast.op === 'not') {
    return !evaluateConditionAst(ast.rule, eventContext);
  }

  const actual = getFieldByPath(eventContext, ast.field);
  const expected = ast.value;

  switch (ast.operator) {
    case 'exists':
      return actual !== undefined && actual !== null;
    case 'not_exists':
      return actual === undefined || actual === null;
    case 'eq':
      return actual === expected || String(actual ?? '') === String(expected ?? '');
    case 'neq':
      return actual !== expected && String(actual ?? '') !== String(expected ?? '');
    case 'gt':
      return Number(actual) > Number(expected);
    case 'gte':
      return Number(actual) >= Number(expected);
    case 'lt':
      return Number(actual) < Number(expected);
    case 'lte':
      return Number(actual) <= Number(expected);
    case 'contains':
      if (Array.isArray(actual)) {
        return actual.some((item) => String(item).toLowerCase() === String(expected).toLowerCase());
      }
      if (actual === undefined || actual === null) return false;
      return String(actual)
        .toLowerCase()
        .includes(String(expected ?? '').toLowerCase());
    case 'not_contains':
      if (Array.isArray(actual)) {
        return !actual.some(
          (item) => String(item).toLowerCase() === String(expected).toLowerCase()
        );
      }
      if (actual === undefined || actual === null) return true;
      return !String(actual)
        .toLowerCase()
        .includes(String(expected ?? '').toLowerCase());
    case 'starts_with':
      return (
        typeof actual === 'string' &&
        actual.toLowerCase().startsWith(String(expected ?? '').toLowerCase())
      );
    case 'ends_with':
      return (
        typeof actual === 'string' &&
        actual.toLowerCase().endsWith(String(expected ?? '').toLowerCase())
      );
    case 'in':
      return Array.isArray(expected) && expected.includes(actual);
    case 'not_in':
      return Array.isArray(expected) && !expected.includes(actual);
    case 'regex': {
      if (typeof actual !== 'string' || typeof expected !== 'string' || expected.length > 200) {
        return false;
      }
      try {
        return new RegExp(expected, 'i').test(actual);
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

/**
 * Evaluates whether a domain event matches an automation trigger definition.
 */
export function matchesTrigger(trigger, event) {
  if (!trigger || !event) return false;
  if (trigger.type !== event.eventType) return false;

  const cfg = trigger.config || {};
  const payload = event.payload || {};

  if (
    cfg.serviceId &&
    payload.service?.id !== cfg.serviceId &&
    payload.serviceId !== cfg.serviceId
  ) {
    return false;
  }

  switch (trigger.type) {
    case TRIGGER_TYPES.CHECK_FAILED_N: {
      const required = Number(cfg.consecutiveFailures ?? 1);
      const actual = Number(payload.check?.consecutiveFailures ?? payload.consecutiveFailures ?? 0);
      return actual >= required;
    }
    case TRIGGER_TYPES.METRIC_LATENCY_THRESHOLD: {
      const threshold = Number(cfg.thresholdMs ?? 0);
      const actual = Number(payload.metric?.latencyMs ?? payload.latencyMs ?? 0);
      return actual >= threshold;
    }
    case TRIGGER_TYPES.METRIC_ERROR_RATE_THRESHOLD: {
      const threshold = Number(cfg.thresholdPct ?? 0);
      const actual = Number(payload.metric?.errorRatePct ?? payload.errorRatePct ?? 0);
      return actual >= threshold;
    }
    case TRIGGER_TYPES.SSL_EXPIRING: {
      const maxDays = Number(cfg.daysRemainingThreshold ?? 14);
      const actual = Number(payload.ssl?.daysRemaining ?? payload.daysRemaining ?? 999);
      return actual <= maxDays;
    }
    case TRIGGER_TYPES.SLO_BURN_ALERT: {
      const minBurn = Number(cfg.burnRateThreshold ?? 1);
      const actual = Number(payload.slo?.burnRate ?? payload.burnRate ?? 0);
      return actual >= minBurn;
    }
    case TRIGGER_TYPES.DEPLOYMENT_FINISHED:
    case TRIGGER_TYPES.DEPLOYMENT_FAILED: {
      if (cfg.environment && payload.deployment?.environment !== cfg.environment) {
        return false;
      }
      return true;
    }
    case TRIGGER_TYPES.INCIDENT_CREATED: {
      if (cfg.severity && payload.incident?.severity !== cfg.severity) {
        return false;
      }
      return true;
    }
    default:
      return true;
  }
}

/**
 * Built-in Recipes Library.
 */
export const AUTOMATION_RECIPES = [
  {
    id: 'payment-failure-sev1',
    name: 'Payment Failure Escalation (SEV1)',
    description:
      'When payment check fails 3 times, set SEV1, notify backend team, and start escalation.',
    category: 'Incidents & Reliability',
    trigger: {
      type: TRIGGER_TYPES.CHECK_FAILED_N,
      config: { consecutiveFailures: 3 },
    },
    conditions: {
      op: 'and',
      rules: [
        {
          field: 'service.name',
          operator: 'contains',
          value: 'payment',
        },
      ],
    },
    actions: [
      {
        id: 'step-set-sev1',
        type: ACTION_TYPES.INCIDENT_SET_SEVERITY,
        config: { severity: 'SEV1' },
        retryPolicy: { maxAttempts: 2, backoffMs: 100 },
        timeoutMs: 5000,
      },
      {
        id: 'step-notify-backend',
        type: ACTION_TYPES.NOTIFY_CHANNEL,
        config: {
          channelName: 'backend-team',
          message: 'Payment service failed 3 consecutive checks. Escalated to SEV1.',
        },
        retryPolicy: { maxAttempts: 2, backoffMs: 100 },
        timeoutMs: 5000,
      },
      {
        id: 'step-start-escalation',
        type: ACTION_TYPES.ESCALATION_START,
        config: {
          team: 'backend-team',
          reason: 'Automated SEV1 escalation after 3 consecutive payment check failures',
        },
        retryPolicy: { maxAttempts: 1, backoffMs: 0 },
        timeoutMs: 5000,
      },
    ],
  },
  {
    id: 'ssl-expiring-ticket',
    name: 'SSL Expiring — Open Ticket',
    description:
      'When an SSL certificate is within 14 days of expiration, open a tracking ticket and notify ops.',
    category: 'Security & Certificates',
    trigger: {
      type: TRIGGER_TYPES.SSL_EXPIRING,
      config: { daysRemainingThreshold: 14 },
    },
    conditions: null,
    actions: [
      {
        id: 'step-open-ticket',
        type: ACTION_TYPES.TICKET_OPEN,
        config: {
          title: 'SSL Certificate Expiring Soon',
          priority: 'HIGH',
          team: 'platform-ops',
        },
        retryPolicy: { maxAttempts: 2, backoffMs: 100 },
        timeoutMs: 5000,
      },
      {
        id: 'step-notify-ops',
        type: ACTION_TYPES.NOTIFY_CHANNEL,
        config: {
          channelName: 'security-ops',
          message: 'SSL certificate expiring soon — tracking ticket opened.',
        },
        timeoutMs: 5000,
      },
    ],
  },
  {
    id: 'deployment-failed-freeze',
    name: 'Deployment Failed — Notify & Freeze',
    description:
      'When a deployment fails, notify the release channel and set a deployment freeze flag.',
    category: 'Deployments & CI/CD',
    trigger: {
      type: TRIGGER_TYPES.DEPLOYMENT_FAILED,
      config: { environment: 'prod' },
    },
    conditions: null,
    actions: [
      {
        id: 'step-notify-release',
        type: ACTION_TYPES.NOTIFY_CHANNEL,
        config: {
          channelName: 'releases',
          message: 'Production deployment failed. Freezing further deployments.',
        },
        retryPolicy: { maxAttempts: 2, backoffMs: 100 },
        timeoutMs: 5000,
      },
      {
        id: 'step-freeze-deploy',
        type: ACTION_TYPES.DEPLOYMENT_SET_FREEZE,
        config: {
          environment: 'prod',
          reason: 'Automatic freeze triggered by failed deployment',
        },
        retryPolicy: { maxAttempts: 2, backoffMs: 100 },
        timeoutMs: 5000,
      },
    ],
  },
];
