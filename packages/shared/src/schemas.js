import { z } from 'zod';

// Multi-tenant organization scoping schema
export const organizationIdSchema = z.string().uuid({
  message: 'organizationId must be a valid UUID',
});

// Membership Role Enum Schema (OWNER | ADMIN | ENGINEER | VIEWER)
export const membershipRoleSchema = z.enum(['OWNER', 'ADMIN', 'ENGINEER', 'VIEWER']);

// Auth Schemas
export const registerSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(100, 'Password is too long'),
  name: z.string().min(1).max(100).optional(),
  organizationName: z.string().min(1).max(100).optional(),
});

export const loginSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  password: z.string().min(1, 'Password is required'),
});

// Email Verification Schemas
export const emailVerifyRequestSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim().optional(),
});

export const emailVerifyConfirmSchema = z.object({
  token: z.string().min(1, 'Verification token is required'),
});

// Password Reset Schemas
export const passwordResetRequestSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim(),
});

export const passwordResetConfirmSchema = z.object({
  token: z.string().min(1, 'Password reset token is required'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(100, 'Password is too long'),
});

// TOTP 2FA Schemas
export const totpVerifySchema = z.object({
  challengeToken: z.string().min(1, 'Challenge token is required'),
  code: z.string().regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});

export const totpEnableSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});

export const totpDisableSchema = z.object({
  code: z
    .string()
    .regex(/^\d{6}$/, 'TOTP code must be 6 digits')
    .optional(),
  password: z.string().min(1).optional(),
});

// Organization & Invitation Schemas
export const inviteMemberSchema = z.object({
  email: z.string().email('Invalid invite email address').toLowerCase().trim(),
  role: z.enum(['ADMIN', 'ENGINEER', 'VIEWER']).default('VIEWER'),
  customRoleId: z.string().uuid().optional(),
});

export const acceptInviteSchema = z.object({
  token: z.string().min(1, 'Invitation token is required'),
});

// Custom Role Schemas
export const createCustomRoleSchema = z.object({
  name: z.string().min(1).max(50),
  description: z.string().max(255).optional(),
  permissions: z.array(z.string()).min(1, 'At least one permission is required'),
});

export const updateCustomRoleSchema = createCustomRoleSchema.partial();

// API Key Schemas
export const createApiKeySchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.string()).min(1, 'At least one scope is required'),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

// Generic pagination schema
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// HTTP Method enum schema
export const httpMethodSchema = z.enum([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);

// Monitor Creation Schema
export const createMonitorSchema = z.object({
  name: z.string().min(1).max(100),
  url: z.string().url('Must be a valid HTTP or HTTPS URL'),
  method: httpMethodSchema.default('GET'),
  intervalSeconds: z.number().int().min(10).max(86400).default(60),
  timeoutSeconds: z.number().int().min(1).max(120).default(30),
  headers: z.record(z.string()).optional().default({}),
  body: z.unknown().optional(),
  auth: z.union([z.string(), z.record(z.any())]).optional(),
  assertionConfig: z
    .object({
      expectedStatusCode: z.number().int().min(100).max(599).default(200),
      maxLatencyMs: z.number().int().positive().optional(),
      bodyContains: z.string().optional(),
    })
    .default({ expectedStatusCode: 200 }),
});

export const updateMonitorSchema = createMonitorSchema.partial();

// Audit Log Query & Search Schema
export const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  action: z.string().trim().optional(),
  actorId: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  entityId: z.string().trim().optional(),
  startDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional(),
  endDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional(),
  search: z.string().trim().optional(),
});

// Audit Log Export Schema
export const auditExportSchema = z.object({
  format: z.enum(['json', 'csv']).default('json'),
  action: z.string().trim().optional(),
  actorId: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  entityId: z.string().trim().optional(),
  startDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional(),
  endDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional(),
  search: z.string().trim().optional(),
});

// Vault Key Rotation Schema
export const rotateKeySchema = z.object({
  reencrypt: z.boolean().default(true),
});

// Environment Enum Schema (dev | test | staging | prod | preview)
export const environmentSchema = z.enum(['dev', 'test', 'staging', 'prod', 'preview']);

// Auth Type Enum Schema (none | apiKey | bearer | basic | oauth2 | custom)
export const authTypeSchema = z.enum(['none', 'apiKey', 'bearer', 'basic', 'oauth2', 'custom']);

// Criticality Enum Schema
export const criticalitySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

// Service Status Enum Schema
export const serviceStatusSchema = z.enum(['ACTIVE', 'PAUSED', 'DEGRADED', 'DOWN']);

// Service Group Schemas
export const createServiceGroupSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(255).optional().nullable(),
});

export const updateServiceGroupSchema = createServiceGroupSchema.partial();

// Service Creation Schema
export const createServiceSchema = z.object({
  name: z.string().min(1).max(100),
  url: z.string().url('Must be a valid HTTP or HTTPS URL'),
  method: httpMethodSchema.default('GET'),
  headers: z.record(z.any()).optional().default({}),
  query: z
    .union([z.record(z.any()), z.string()])
    .optional()
    .nullable(),
  body: z.unknown().optional().nullable(),
  authType: authTypeSchema.default('none'),
  credentials: z
    .union([z.string(), z.record(z.any())])
    .optional()
    .nullable(),
  expectedStatus: z.coerce.number().int().min(100).max(599).default(200),
  timeout: z.coerce.number().int().min(1).max(120).default(30),
  interval: z.coerce.number().int().min(1).max(86400).default(60),
  retries: z.coerce.number().int().min(0).max(10).default(0),
  tags: z
    .union([
      z.array(z.string().trim()),
      z.string().transform((s) =>
        s
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      ),
    ])
    .default([]),
  owner: z.string().trim().max(100).optional().nullable(),
  team: z.string().trim().max(100).optional().nullable(),
  criticality: criticalitySchema.default('MEDIUM'),
  environment: environmentSchema.default('prod'),
  regions: z.array(z.string().trim()).default(['us-east-1']),
  serviceGroupId: z.string().uuid().optional().nullable(),
  consecutiveFailures: z.number().int().min(0).default(0),
  consecutiveSuccesses: z.number().int().min(0).default(0),
  failureThreshold: z.coerce.number().int().min(1).max(20).default(3),
  successThreshold: z.coerce.number().int().min(1).max(20).default(2),
  quorumCount: z.coerce.number().int().min(1).max(10).default(1),
  checkType: z
    .enum([
      'HTTP',
      'HTTPS',
      'SSL_CERT',
      'DNS_RESOLUTION',
      'TCP_CONNECT',
      'REDIRECT_VALIDATION',
      'SECURITY_HEADERS',
    ])
    .default('HTTP'),
  checkConfig: z.record(z.any()).optional().default({}),
  assertions: z.array(z.record(z.any())).optional().default([]),
});

export const updateServiceSchema = createServiceSchema.partial();

// Assertion Rule Schema
export const assertionRuleSchema = z.object({
  type: z.enum([
    'statusCode',
    'responseTime',
    'body',
    'header',
    'jsonPath',
    'jsonSchema',
    'responseSize',
    'customJs',
  ]),
  target: z.string().optional().nullable(),
  operator: z
    .enum([
      'equals',
      'notEquals',
      'contains',
      'notContains',
      'regex',
      'exists',
      'notExists',
      'greaterThan',
      'lessThan',
      'in',
      'between',
      'min',
      'max',
    ])
    .default('equals'),
  expected: z.unknown().optional(),
  code: z.string().optional(),
});

// Incident Status Schema
export const incidentStatusSchema = z.enum([
  'OPEN',
  'DETECTED',
  'ACKNOWLEDGED',
  'INVESTIGATING',
  'IDENTIFIED',
  'MITIGATING',
  'MONITORING',
  'RESOLVED',
]);

// Incident Severity Schema
export const incidentSeveritySchema = z.enum([
  'SEV1',
  'SEV2',
  'SEV3',
  'SEV4',
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
]);

// Incident Creation Schema
export const createIncidentSchema = z.object({
  title: z.string().min(1).max(200),
  serviceId: z.string().uuid().optional().nullable(),
  summary: z.string().optional().nullable(),
  severity: incidentSeveritySchema.default('SEV2'),
  rootCause: z.string().optional().nullable(),
  assignedTo: z.string().optional().nullable(),
  metadata: z.record(z.any()).optional().nullable(),
});

// Update Incident Status Schema
export const updateIncidentStatusSchema = z.object({
  status: incidentStatusSchema,
  comment: z.string().optional(),
  rootCause: z.string().optional(),
});

// Assign Incident Schema
export const assignIncidentSchema = z.object({
  assignedTo: z.string().min(1).max(100),
});

// Merge Incident Schema
export const mergeIncidentSchema = z.object({
  targetIncidentId: z.string().uuid(),
});

// Add Incident Comment Schema
export const addIncidentCommentSchema = z.object({
  content: z.string().min(1).max(5000),
});

// Add Incident Link Schema
export const addIncidentLinkSchema = z.object({
  title: z.string().min(1).max(200),
  url: z.string().url().optional().nullable(),
  targetIncidentId: z.string().uuid().optional().nullable(),
  type: z.enum(['RELATED', 'DUPLICATE', 'DEPENDENCY', 'RUNBOOK', 'EXTERNAL']).default('RELATED'),
});

// Incident Query Schema
export const incidentQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.union([incidentStatusSchema, z.array(incidentStatusSchema)]).optional(),
  severity: incidentSeveritySchema.optional(),
  serviceId: z.string().uuid().optional(),
  assignedTo: z.string().optional(),
  search: z.string().trim().optional(),
});

// Service Query & Filtering Schema
export const serviceQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  environment: environmentSchema.optional(),
  status: serviceStatusSchema.optional(),
  criticality: criticalitySchema.optional(),
  tag: z.string().trim().optional(),
  tags: z
    .union([
      z.string().transform((s) =>
        s
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      ),
      z.array(z.string().trim()),
    ])
    .optional(),
  team: z.string().trim().optional(),
  owner: z.string().trim().optional(),
  serviceGroupId: z.string().uuid().optional(),
});

// Service Clone Schema
export const cloneServiceSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  environment: environmentSchema.optional(),
});

// Bulk Import Schema
export const bulkImportServiceSchema = z.object({
  csv: z.string().optional(),
  services: z.array(createServiceSchema).optional(),
});

// Plan Limits Configuration & Defaults
export const PLAN_LIMITS = {
  free: { minInterval: 60, maxServices: 10 },
  starter: { minInterval: 30, maxServices: 50 },
  pro: { minInterval: 10, maxServices: 200 },
  enterprise: { minInterval: 1, maxServices: 10000 },
};

// Alert Channel Schemas
export const alertChannelTypeSchema = z.enum([
  'EMAIL',
  'SLACK',
  'DISCORD',
  'TEAMS',
  'WEBHOOK',
  'PUSH',
]);

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .url('Push endpoint must be a valid URL')
    .refine(
      (url) =>
        url.startsWith('https://') ||
        url.startsWith('http://localhost') ||
        url.startsWith('http://127.0.0.1'),
      { message: 'Push endpoint must use HTTPS (or localhost in dev/test)' }
    ),
  keys: z.object({
    p256dh: z.string().min(16, 'Invalid p256dh key'),
    auth: z.string().min(8, 'Invalid auth key'),
  }),
  deviceLabel: z.string().max(100).optional().nullable(),
});

export const pushPreferenceSchema = z.object({
  enabled: z.boolean().optional(),
  severities: z.array(incidentSeveritySchema).optional(),
  quietHours: z
    .object({
      enabled: z.boolean().default(false),
      timezone: z.string().min(1).max(64).default('UTC'),
      start: z
        .string()
        .regex(/^\d{2}:\d{2}$/, 'Start time must be HH:mm')
        .default('22:00'),
      end: z
        .string()
        .regex(/^\d{2}:\d{2}$/, 'End time must be HH:mm')
        .default('08:00'),
      days: z.array(z.number().int().min(0).max(6)).default([0, 1, 2, 3, 4, 5, 6]),
      bypassSev1: z.boolean().default(true),
    })
    .optional()
    .nullable(),
});

export const createAlertChannelSchema = z.object({
  name: z.string().min(1).max(100),
  type: alertChannelTypeSchema,
  config: z.record(z.any()).default({}),
  secret: z.string().optional().nullable(),
  isEnabled: z.boolean().default(true),
});

export const updateAlertChannelSchema = createAlertChannelSchema.partial();

// Alert Rule Schemas
export const createAlertRuleSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(255).optional().nullable(),
  isEnabled: z.boolean().default(true),
  serviceIds: z.array(z.string().uuid()).default([]),
  environments: z.array(environmentSchema).default([]),
  severities: z.array(incidentSeveritySchema).default([]),
  team: z.string().max(100).optional().nullable(),
  channelIds: z.array(z.string().uuid()).default([]),
  escalationPolicyId: z.string().uuid().optional().nullable(),
  quietHours: z
    .object({
      enabled: z.boolean().default(true),
      timezone: z.string().default('UTC'),
      start: z.string().regex(/^\d{2}:\d{2}$/, 'Start time must be HH:mm'),
      end: z.string().regex(/^\d{2}:\d{2}$/, 'End time must be HH:mm'),
      days: z.array(z.number().int().min(0).max(6)).default([0, 1, 2, 3, 4, 5, 6]),
      bypassSeverities: z.array(incidentSeveritySchema).default(['SEV1']),
    })
    .optional()
    .nullable(),
  warRoomEnabled: z.boolean().optional().default(false),
  ruleType: z
    .enum(['INCIDENT_ROUTING', 'METRIC_THRESHOLD', 'METRIC_ANOMALY'])
    .optional()
    .default('INCIDENT_ROUTING'),
  metricName: z.string().max(150).optional().nullable(),
  metricHost: z.string().max(255).optional().nullable(),
  conditionOp: z.enum(['gt', 'gte', 'lt', 'lte', 'eq']).optional().nullable(),
  threshold: z.coerce.number().optional().nullable(),
  evaluationWindowMinutes: z.coerce.number().int().min(1).max(1440).optional().default(5),
  sustainedMinutes: z.coerce.number().int().min(1).max(1440).optional().default(1),
  anomalySensitivity: z.enum(['low', 'medium', 'high']).optional().default('medium'),
  metricSeverity: incidentSeveritySchema.optional().nullable(),
});

export const updateAlertRuleSchema = createAlertRuleSchema.partial();

// Escalation Policy Schemas
export const escalationTargetTypeSchema = z.enum(['USER', 'SCHEDULE', 'CHANNEL']);

export const escalationStepSchema = z.object({
  stepOrder: z.coerce.number().int().min(1).default(1),
  delayMinutes: z.coerce.number().int().min(0).max(1440).default(0),
  targetType: escalationTargetTypeSchema.default('CHANNEL'),
  targetId: z.string().min(1),
});

export const createEscalationPolicySchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(255).optional().nullable(),
  repeatCount: z.coerce.number().int().min(0).max(10).default(0),
  steps: z.array(escalationStepSchema).default([]),
});

export const updateEscalationPolicySchema = createEscalationPolicySchema.partial();

// On-Call Schedule Schemas
export const onCallRotationSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(100),
  type: z.enum(['DAILY', 'WEEKLY', 'CUSTOM']).default('WEEKLY'),
  userIds: z.array(z.string()).min(1, 'At least one user is required in rotation'),
  handoffTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default('09:00'),
  startDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .default(() => new Date().toISOString()),
});

export const createOnCallScheduleSchema = z.object({
  name: z.string().min(1).max(100),
  timezone: z.string().default('UTC'),
  rotations: z.array(onCallRotationSchema).default([]),
});

export const updateOnCallScheduleSchema = createOnCallScheduleSchema.partial();

export const createOnCallOverrideSchema = z.object({
  userId: z.string().min(1),
  startTime: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  endTime: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
});

// Maintenance Window Schemas
export const createMaintenanceWindowSchema = z.object({
  name: z.string().min(1).max(100),
  serviceIds: z.array(z.string().uuid()).default([]),
  startTime: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  endTime: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  suppressAlerts: z.boolean().default(true),
  repeatCron: z.string().optional().nullable(),
});

export const updateMaintenanceWindowSchema = createMaintenanceWindowSchema.partial();

// Analytics Query Schemas
export const analyticsRangeSchema = z.object({
  range: z.enum(['1h', '24h', '7d', '30d', '90d']).default('24h'),
  resolution: z.enum(['1m', '1h', '1d']).optional(),
  serviceId: z.string().uuid().optional(),
  environment: environmentSchema.optional(),
});

// Probe Region Schemas
export const createProbeRegionSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(50)
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Region code must be lowercase alphanumeric with hyphens'),
  name: z.string().min(1).max(100),
  description: z.string().max(255).optional().nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  country: z.string().max(10).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  isEnabled: z.boolean().default(true),
});

export const updateProbeRegionSchema = createProbeRegionSchema.partial();

// Probe Registration & Heartbeat Schemas
export const registerProbeSchema = z.object({
  name: z.string().min(1).max(100),
  regionCode: z.string().min(2).max(50),
  version: z.string().max(50).optional().default('1.0.0'),
  metadata: z.record(z.any()).optional().default({}),
});

export const probeHeartbeatSchema = z.object({
  probeId: z.string().min(1),
  regionCode: z.string().min(2).max(50),
  status: z.enum(['ONLINE', 'OFFLINE', 'DEGRADED']).default('ONLINE'),
  uptimeSeconds: z.number().int().min(0).optional(),
  activeJobs: z.number().int().min(0).optional().default(0),
  completedJobs: z.number().int().min(0).optional().default(0),
  failedJobs: z.number().int().min(0).optional().default(0),
  metadata: z.record(z.any()).optional().default({}),
});

// Domain Ownership Verification Schemas
export const requestDomainVerificationSchema = z.object({
  domain: z
    .string()
    .min(1)
    .max(255)
    .toLowerCase()
    .trim()
    .transform((d) => d.replace(/^https?:\/\//, '').split('/')[0]),
  serviceId: z.string().uuid().optional().nullable(),
  verificationMethod: z.enum(['DNS_TXT', 'FILE_TOKEN']).default('DNS_TXT'),
});

export const checkDomainVerificationSchema = z.object({
  domain: z
    .string()
    .min(1)
    .max(255)
    .toLowerCase()
    .trim()
    .transform((d) => d.replace(/^https?:\/\//, '').split('/')[0]),
});

// Security Event Schemas
export const securityEventQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  serviceId: z.string().uuid().optional(),
  eventType: z.string().optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).optional(),
  status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']).optional(),
});

export const resolveSecurityEventSchema = z.object({
  status: z.enum(['ACKNOWLEDGED', 'RESOLVED']),
  reason: z.string().optional(),
});

// Specialized Check Configurations
export const sslCheckConfigSchema = z.object({
  expiryWarningDays: z.array(z.number().int()).default([30, 14, 7, 3]),
  checkChain: z.boolean().default(true),
  checkHostname: z.boolean().default(true),
});

export const dnsCheckConfigSchema = z.object({
  recordType: z.enum(['A', 'AAAA', 'CNAME', 'TXT', 'MX']).default('A'),
  expectedRecords: z.array(z.string()).min(1),
  checkPropagation: z.boolean().default(true),
});

export const tcpCheckConfigSchema = z.object({
  port: z.number().int().min(1).max(65535),
  timeoutMs: z.number().int().min(500).max(60000).default(5000),
});

export const redirectCheckConfigSchema = z.object({
  maxRedirects: z.number().int().min(1).max(10).default(5),
  requireHttps: z.boolean().default(true),
  disallowDowngrade: z.boolean().default(true),
});

export const securityHeadersConfigSchema = z.object({
  requireHsts: z.boolean().default(true),
  requireCsp: z.boolean().default(true),
  forbidServerHeaders: z.boolean().default(true),
  minTlsVersion: z.enum(['TLSv1.2', 'TLSv1.3']).default('TLSv1.2'),
});

// Multi-Step Workflow Schemas
export const workflowStepSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(100),
  method: httpMethodSchema.default('GET'),
  url: z.string().min(1),
  headers: z.any().optional(),
  query: z.any().optional(),
  body: z.any().optional(),
  bodyType: z.enum(['none', 'json', 'raw', 'form']).default('none'),
  auth: z.any().optional(),
  assertions: z.array(z.any()).default([]),
  extractVariables: z
    .array(
      z.object({
        variableName: z.string().min(1),
        source: z.enum(['body', 'header', 'status']).default('body'),
        path: z.string().optional(),
        headerName: z.string().optional(),
      })
    )
    .default([]),
  conditional: z
    .object({
      variable: z.string().min(1),
      operator: z.enum(['equals', 'notEquals', 'exists', 'greaterThan', 'lessThan', 'contains']),
      value: z.any().optional(),
    })
    .optional(),
  retries: z.number().int().min(0).max(5).default(0),
  timeoutMs: z.number().int().min(500).max(60000).default(10000),
});

export const createWorkflowSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  serviceGroupId: z.string().uuid().optional(),
  interval: z.number().int().min(10).max(86400).default(300),
  timeout: z.number().int().min(1000).max(300000).default(60000),
  regions: z.array(z.string()).default(['us-east-1']),
  steps: z.array(workflowStepSchema).min(1, 'A workflow must have at least one step'),
  authConfig: z.any().optional(),
  variables: z.record(z.any()).default({}),
  failureThreshold: z.number().int().min(1).max(10).default(3),
  successThreshold: z.number().int().min(1).max(10).default(2),
});

export const updateWorkflowSchema = createWorkflowSchema.partial();

export const testWorkflowRunSchema = z.object({
  steps: z.array(workflowStepSchema).min(1),
  variables: z.record(z.any()).default({}),
  authConfig: z.any().optional(),
});

// Studio Schemas
export const createStudioCollectionSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  variables: z.record(z.any()).default({}),
});

export const updateStudioCollectionSchema = createStudioCollectionSchema.partial();

export const createStudioRequestSchema = z.object({
  collectionId: z.string().uuid().optional(),
  name: z.string().min(1).max(100),
  method: httpMethodSchema.default('GET'),
  url: z.string().min(1),
  headers: z.any().optional(),
  params: z.any().optional(),
  body: z.any().optional(),
  bodyType: z.enum(['none', 'json', 'form', 'raw']).default('none'),
  auth: z.any().optional(),
  assertions: z.array(z.any()).default([]),
  variables: z.record(z.any()).default({}),
});

export const updateStudioRequestSchema = createStudioRequestSchema.partial();

export const createStudioEnvironmentSchema = z.object({
  name: z.string().min(1).max(50),
  variables: z
    .array(
      z.object({
        key: z.string().min(1),
        value: z.string(),
        isSecret: z.boolean().default(false),
        enabled: z.boolean().default(true),
      })
    )
    .default([]),
  isDefault: z.boolean().default(false),
});

export const updateStudioEnvironmentSchema = createStudioEnvironmentSchema.partial();

export const executeStudioRequestSchema = z.object({
  requestId: z.string().uuid().optional(),
  method: httpMethodSchema.default('GET'),
  url: z.string().min(1),
  headers: z.any().optional(),
  params: z.any().optional(),
  body: z.any().optional(),
  bodyType: z.string().optional(),
  auth: z.any().optional(),
  assertions: z.array(z.any()).default([]),
  environmentId: z.string().uuid().optional(),
  environmentVariables: z.record(z.string()).optional(),
  saveToHistory: z.boolean().default(true),
});

export const promoteToMonitorSchema = z.object({
  requestId: z.string().uuid().optional(),
  name: z.string().min(1).max(100),
  serviceGroupId: z.string().uuid().optional(),
  environment: z.enum(['dev', 'test', 'staging', 'prod', 'preview']).default('prod'),
  interval: z.number().int().min(10).max(86400).default(60),
  timeout: z.number().int().min(1000).max(60000).default(10000),
  tags: z.array(z.string()).default(['promoted-from-studio']),
  criticality: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  regions: z.array(z.string()).default(['us-east-1']),
  expectedStatus: z.number().int().default(200),
  // Optional overrides if not using saved request
  method: httpMethodSchema.optional(),
  url: z.string().optional(),
  headers: z.any().optional(),
  query: z.any().optional(),
  body: z.any().optional(),
  auth: z.any().optional(),
  assertions: z.array(z.any()).optional(),
});

// SLO & SLI Schemas
export const sliTypeSchema = z.enum(['availability', 'latency']);
export const sloWindowTypeSchema = z.enum(['rolling', 'calendar']);

export const createSloSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  description: z.string().max(500).optional().nullable(),
  sliType: sliTypeSchema.default('availability'),
  target: z.coerce.number().min(50.0).max(100.0).default(99.0),
  latencyThresholdMs: z.coerce.number().int().positive().optional().nullable(),
  windowType: sloWindowTypeSchema.default('rolling'),
  windowDays: z.coerce.number().int().min(1).max(365).default(30),
  serviceId: z.string().uuid().optional().nullable(),
});

export const updateSloSchema = createSloSchema.partial();

export const sloQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  serviceId: z.string().uuid().optional(),
  sliType: sliTypeSchema.optional(),
  search: z.string().trim().optional(),
});

// SLA Report Schemas
export const generateSlaReportSchema = z.object({
  serviceId: z.string().uuid().optional().nullable(),
  sloId: z.string().uuid().optional().nullable(),
  title: z.string().min(1).max(100).optional(),
  period: z.string().default('30d'),
  startDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional(),
  endDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional(),
});

export const slaReportQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  serviceId: z.string().uuid().optional(),
  sloId: z.string().uuid().optional(),
});

// Anomaly Settings Schemas
export const anomalySensitivitySchema = z.enum(['low', 'medium', 'high', 'custom']);

export const anomalySettingsSchema = z.object({
  sensitivity: anomalySensitivitySchema.default('medium'),
  minSampleSize: z.coerce.number().int().min(1).max(100).default(5),
  sustainedPeriods: z.coerce.number().int().min(1).max(20).default(2),
  zScoreThreshold: z.coerce.number().min(1.0).max(10.0).default(3.0),
  latencyThresholdPercent: z.coerce.number().min(10.0).max(5000.0).default(50.0),
  ewmaAlpha: z.coerce.number().min(0.01).max(1.0).default(0.3),
});

export const updateAnomalySettingsSchema = anomalySettingsSchema.partial();

// Anomaly Event Schemas
export const anomalyEventQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  serviceId: z.string().uuid().optional(),
  metricName: z.string().optional(),
  deviationType: z.string().optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).optional(),
  feedback: z.enum(['useful', 'noise']).optional(),
  startDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional(),
  endDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional(),
});

export const anomalyFeedbackSchema = z.object({
  feedback: z.enum(['useful', 'noise']),
});

// Status Page Schemas
export const statusPageVisibilitySchema = z.enum(['PUBLIC', 'PASSWORD', 'PRIVATE']);

export const componentStatusSchema = z.enum([
  'OPERATIONAL',
  'DEGRADED_PERFORMANCE',
  'PARTIAL_OUTAGE',
  'MAJOR_OUTAGE',
  'UNDER_MAINTENANCE',
]);

export const announcementTypeSchema = z.enum(['INCIDENT', 'MAINTENANCE']);

export const announcementStatusSchema = z.enum([
  'INVESTIGATING',
  'IDENTIFIED',
  'MONITORING',
  'RESOLVED',
  'SCHEDULED',
  'IN_PROGRESS',
  'VERIFYING',
  'COMPLETED',
]);

export const announcementSeveritySchema = z.enum(['MINOR', 'MAJOR', 'CRITICAL']);

export const subscriberTypeSchema = z.enum(['EMAIL', 'WEBHOOK']);

export const statusPageBrandingSchema = z.object({
  logoUrl: z.string().url().optional().nullable().or(z.literal('')),
  faviconUrl: z.string().url().optional().nullable().or(z.literal('')),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#4f46e5'),
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#10b981'),
  headerText: z.string().max(200).optional().nullable(),
  footerText: z.string().max(200).optional().nullable(),
  theme: z.enum(['light', 'dark', 'auto']).default('auto'),
});

export const createStatusPageSchema = z.object({
  title: z.string().min(1, 'Title is required').max(100),
  slug: z
    .string()
    .min(2, 'Slug must be at least 2 characters')
    .max(50)
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug must only contain lowercase alphanumeric characters and hyphens'),
  description: z.string().max(500).optional().nullable(),
  visibility: statusPageVisibilitySchema.default('PUBLIC'),
  password: z.string().min(4, 'Password must be at least 4 characters').optional().nullable(),
  timezone: z.string().min(1).max(64).default('UTC'),
  customDomain: z.string().max(255).optional().nullable(),
  branding: statusPageBrandingSchema.optional().default({}),
});

export const updateStatusPageSchema = createStatusPageSchema.partial();

export const createStatusPageComponentGroupSchema = z.object({
  name: z.string().min(1, 'Group name is required').max(100),
  order: z.coerce.number().int().default(0),
});

export const updateStatusPageComponentGroupSchema = createStatusPageComponentGroupSchema.partial();

export const createStatusPageComponentSchema = z.object({
  name: z.string().min(1, 'Component name is required').max(100),
  description: z.string().max(500).optional().nullable(),
  groupId: z.string().uuid().optional().nullable(),
  serviceId: z.string().uuid().optional().nullable(),
  workflowId: z.string().uuid().optional().nullable(),
  serviceGroupId: z.string().uuid().optional().nullable(),
  status: componentStatusSchema.default('OPERATIONAL'),
  isManual: z.boolean().default(false),
  showUptime: z.boolean().default(true),
  order: z.coerce.number().int().default(0),
});

export const updateStatusPageComponentSchema = createStatusPageComponentSchema.partial();

export const reorderStatusPageComponentsSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        order: z.coerce.number().int().min(0),
        groupId: z.string().uuid().optional().nullable(),
      })
    )
    .min(1),
});

export const createStatusPageAnnouncementSchema = z.object({
  type: announcementTypeSchema.default('INCIDENT'),
  title: z.string().min(1, 'Title is required').max(200),
  status: announcementStatusSchema.default('INVESTIGATING'),
  severity: announcementSeveritySchema.default('MINOR'),
  initialMessage: z.string().min(1, 'Initial update message is required'),
  scheduledStart: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional()
    .nullable(),
  scheduledEnd: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional()
    .nullable(),
  affectedComponentIds: z.array(z.string().uuid()).default([]),
});

export const updateStatusPageAnnouncementSchema = createStatusPageAnnouncementSchema.partial();

export const addStatusPageAnnouncementUpdateSchema = z.object({
  status: announcementStatusSchema,
  message: z.string().min(1, 'Message is required'),
});

export const statusPageSubscribeSchema = z.object({
  type: subscriberTypeSchema.default('EMAIL'),
  destination: z.string().min(1, 'Destination is required'),
  componentIds: z.array(z.string().uuid()).optional().nullable(),
  captchaToken: z.string().optional().nullable(),
});

export const verifyCustomDomainSchema = z.object({
  customDomain: z.string().min(3).max(255),
});

// Service Dependency Schemas
export const dependencyTypeSchema = z.enum(['SYNC', 'ASYNC', 'DATABASE', 'EXTERNAL']);
export const dependencyStrengthSchema = z.enum(['HARD', 'SOFT']);
export const dependencySourceSchema = z.enum(['MANUAL', 'IMPORT', 'TRACE']);

export const createServiceDependencySchema = z
  .object({
    fromServiceId: z.string().uuid('Valid fromServiceId UUID is required'),
    toServiceId: z.string().uuid('Valid toServiceId UUID is required'),
    type: dependencyTypeSchema.default('SYNC'),
    strength: dependencyStrengthSchema.default('HARD'),
    source: dependencySourceSchema.default('MANUAL'),
    confidence: z.number().min(0).max(1).default(1.0),
    lastSeenAt: z.string().datetime({ offset: true }).optional(),
    metadata: z.record(z.any()).optional().nullable(),
  })
  .refine((data) => data.fromServiceId !== data.toServiceId, {
    message: 'A service cannot depend on itself',
    path: ['toServiceId'],
  });

export const updateServiceDependencySchema = z.object({
  type: dependencyTypeSchema.optional(),
  strength: dependencyStrengthSchema.optional(),
  source: dependencySourceSchema.optional(),
  confidence: z.number().min(0).max(1).optional(),
  lastSeenAt: z.string().datetime({ offset: true }).optional(),
  metadata: z.record(z.any()).optional().nullable(),
});

export const dependencyGraphQuerySchema = z.object({
  environment: z.enum(['dev', 'test', 'staging', 'prod', 'preview']).optional(),
  serviceGroupId: z.string().uuid().optional(),
  at: z.string().datetime({ offset: true }).optional(),
});

export const bulkImportDependenciesSchema = z.object({
  format: z.enum(['json', 'csv']).default('json'),
  data: z.union([
    z.array(
      z.object({
        fromServiceId: z.string().optional(),
        toServiceId: z.string().optional(),
        fromServiceName: z.string().optional(),
        toServiceName: z.string().optional(),
        type: dependencyTypeSchema.optional().default('SYNC'),
        strength: dependencyStrengthSchema.optional().default('HARD'),
        source: dependencySourceSchema.optional().default('IMPORT'),
        confidence: z.coerce.number().min(0).max(1).optional().default(1.0),
      })
    ),
    z.string().min(1),
  ]),
});

// Deployment Tracking, Change Correlation & DORA Schemas
export const deploymentStatusSchema = z.enum(['STARTED', 'SUCCEEDED', 'FAILED', 'ROLLED_BACK']);
export const deploymentSourceSchema = z.enum([
  'GITHUB',
  'GITLAB',
  'JENKINS',
  'VERCEL',
  'MANUAL',
  'API',
]);
export const deploymentEnvironmentSchema = z.enum(['dev', 'test', 'staging', 'prod', 'preview']);

export const createDeploymentSchema = z.object({
  serviceId: z.string().uuid().optional().nullable(),
  environment: deploymentEnvironmentSchema.default('prod'),
  version: z.string().min(1, 'Version is required').max(200),
  commitSha: z.string().max(128).optional().nullable(),
  branch: z.string().max(200).optional().nullable(),
  author: z.string().max(200).optional().nullable(),
  status: deploymentStatusSchema.default('SUCCEEDED'),
  startedAt: z.string().datetime({ offset: true }).optional(),
  finishedAt: z.string().datetime({ offset: true }).optional().nullable(),
  commitTimestamp: z.string().datetime({ offset: true }).optional().nullable(),
  source: deploymentSourceSchema.default('API'),
  url: z.string().url().max(2048).optional().nullable(),
  project: z.string().max(255).optional().nullable(),
  deliveryId: z.string().max(255).optional().nullable(),
  isRollback: z.boolean().optional(),
  rollbackReason: z.string().max(500).optional().nullable(),
  metadata: z.record(z.unknown()).optional().nullable(),
});

export const updateDeploymentSchema = z.object({
  status: deploymentStatusSchema.optional(),
  finishedAt: z.string().datetime({ offset: true }).optional().nullable(),
  url: z.string().url().max(2048).optional().nullable(),
  isRollback: z.boolean().optional(),
  rollbackReason: z.string().max(500).optional().nullable(),
  metadata: z.record(z.unknown()).optional().nullable(),
});

export const deploymentQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  environment: deploymentEnvironmentSchema.optional(),
  source: deploymentSourceSchema.optional(),
  status: deploymentStatusSchema.optional(),
  serviceId: z.string().uuid().optional(),
  startDate: z.string().datetime({ offset: true }).optional(),
  endDate: z.string().datetime({ offset: true }).optional(),
});

export const createDeploymentMappingSchema = z
  .object({
    source: deploymentSourceSchema.optional().nullable(),
    pattern: z.string().min(1, 'Pattern is required').max(255),
    serviceId: z.string().uuid().optional().nullable(),
    serviceGroupId: z.string().uuid().optional().nullable(),
    tags: z.array(z.string().min(1).max(50)).default([]),
    environment: deploymentEnvironmentSchema.optional().nullable(),
    priority: z.coerce.number().int().min(1).max(1000).default(100),
  })
  .refine(
    (data) => Boolean(data.serviceId || data.serviceGroupId || (data.tags && data.tags.length > 0)),
    { message: 'At least one of serviceId, serviceGroupId, or tags must be provided' }
  );

export const createDeliveryKeySchema = z.object({
  name: z.string().min(1, 'Key name is required').max(100),
  source: deploymentSourceSchema,
  secret: z.string().min(8, 'Secret must be at least 8 characters').max(512).optional(),
  isActive: z.boolean().default(true),
});

export const createDeploymentFreezeSchema = z.object({
  environment: deploymentEnvironmentSchema.optional().nullable(),
  serviceId: z.string().uuid().optional().nullable(),
  reason: z.string().min(1, 'Freeze reason is required').max(500),
  source: z.enum(['MANUAL', 'SLO_POLICY', 'AUTOMATION', 'API']).default('MANUAL'),
  expiresAt: z.string().datetime({ offset: true }).optional().nullable(),
});

// ==========================================
// INCIDENT BACKTEST & REPLAY SCHEMAS
// ==========================================

export const backtestMaintenanceWindowSchema = z.object({
  name: z.string().max(100).optional(),
  startTime: z.string().datetime({ offset: true }),
  endTime: z.string().datetime({ offset: true }),
  suppressAlerts: z.boolean().default(true),
  serviceIds: z.array(z.string().uuid()).optional(),
});

export const backtestProposedSettingsSchema = z.object({
  failureThreshold: z.coerce.number().int().min(1).max(50).optional(),
  successThreshold: z.coerce.number().int().min(1).max(50).optional(),
  quorumCount: z.coerce.number().int().min(1).max(20).optional(),
  latencyThresholdMs: z.coerce.number().int().min(1).max(300000).optional().nullable(),
  maintenanceWindows: z.array(backtestMaintenanceWindowSchema).optional(),
  quietHours: z
    .object({
      enabled: z.boolean().default(false),
      timezone: z.string().default('UTC'),
      start: z.string().optional(),
      end: z.string().optional(),
      days: z.array(z.number().int().min(0).max(6)).optional(),
      bypassSeverities: z.array(incidentSeveritySchema).optional(),
    })
    .optional()
    .nullable(),
  severities: z.array(incidentSeveritySchema).optional(),
  channelIds: z.array(z.string().uuid()).optional(),
  serviceIds: z.array(z.string().uuid()).optional(),
  environments: z.array(z.enum(['prod', 'staging', 'dev'])).optional(),
  team: z.string().max(100).optional().nullable(),
  isEnabled: z.boolean().optional(),
});

export const backtestScopeSchema = z.object({
  serviceId: z.string().uuid().optional(),
  serviceIds: z.array(z.string().uuid()).optional(),
  serviceGroupId: z.string().uuid().optional(),
  tag: z.string().min(1).max(64).optional(),
  tags: z.array(z.string().min(1).max(64)).optional(),
});

export const backtestRequestSchema = z
  .object({
    rangeDays: z.coerce.number().int().min(1).max(30).optional(),
    startTime: z.string().datetime({ offset: true }).optional(),
    endTime: z.string().datetime({ offset: true }).optional(),
    scope: backtestScopeSchema.default({}),
    proposed: backtestProposedSettingsSchema.default({}),
    async: z.boolean().optional(),
  })
  .refine(
    (data) => {
      if (data.startTime && data.endTime) {
        const diffMs = new Date(data.endTime).getTime() - new Date(data.startTime).getTime();
        return diffMs > 0 && diffMs <= 30 * 24 * 60 * 60 * 1000;
      }
      return true;
    },
    { message: 'Backtest time range must be positive and at most 30 days' }
  );

export const incidentReplayRequestSchema = z.object({
  paddingMinutes: z.coerce.number().int().min(0).max(1440).default(15),
  proposed: backtestProposedSettingsSchema.default({}),
});
