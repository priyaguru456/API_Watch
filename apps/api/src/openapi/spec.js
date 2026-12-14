import { z } from 'zod';
import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from '@asteasolutions/zod-to-openapi';
import {
  registerSchema,
  loginSchema,
  emailVerifyRequestSchema,
  emailVerifyConfirmSchema,
  passwordResetRequestSchema,
  passwordResetConfirmSchema,
  totpVerifySchema,
  totpEnableSchema,
  totpDisableSchema,
  inviteMemberSchema,
  acceptInviteSchema,
  createCustomRoleSchema,
  updateCustomRoleSchema,
  createApiKeySchema,
  paginationSchema,
  httpMethodSchema,
  membershipRoleSchema,
  createServiceSchema,
  updateServiceSchema,
  serviceQuerySchema,
  cloneServiceSchema,
  createIncidentSchema,
  updateIncidentStatusSchema,
  createAlertChannelSchema,
  updateAlertChannelSchema,
  createAlertRuleSchema,
  updateAlertRuleSchema,
  backtestRequestSchema,
  incidentReplayRequestSchema,
} from '@apiwatch/shared';
import { extractExpressRoutes } from '../utils/route-introspection.js';

extendZodWithOpenApi(z);

// ============================================================================
// Shared OpenAPI Zod Schemas
// ============================================================================

export const IsoDateTimeSchema = z.string().datetime({ offset: true }).openapi('IsoDateTime', {
  description: 'ISO 8601 UTC timestamp',
  example: '2026-12-14T12:00:00.000Z',
});

export const NullableIsoDateTimeSchema = z.union([IsoDateTimeSchema, z.null()]);

export const StandardErrorSchema = z
  .object({
    success: z.literal(false),
    error: z.string(),
    message: z.string().optional(),
    code: z.string().optional(),
    details: z.any().optional(),
    requestId: z.string().optional(),
    timestamp: IsoDateTimeSchema.optional(),
  })
  .passthrough()
  .openapi('StandardError');

export const ProblemDetailsSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    detail: z.string(),
    instance: z.string().optional(),
    requestId: z.string().optional(),
  })
  .passthrough()
  .openapi('ProblemDetails');

export const OffsetPaginationSchema = z
  .object({
    page: z.number().int().min(1),
    limit: z.number().int().min(1),
    total: z.number().int().min(0),
    totalPages: z.number().int().min(1),
  })
  .openapi('OffsetPagination');

export const CursorPaginationSchema = z
  .object({
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
    limit: z.number().int(),
  })
  .openapi('Pagination');

export const ServiceStatusEnum = z.enum(['ACTIVE', 'PAUSED', 'DEGRADED', 'DOWN']);
export const IncidentStatusEnum = z.enum([
  'OPEN',
  'DETECTED',
  'ACKNOWLEDGED',
  'INVESTIGATING',
  'IDENTIFIED',
  'MITIGATING',
  'MONITORING',
  'RESOLVED',
]);
export const IncidentSeverityEnum = z.enum([
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
  'SEV1',
  'SEV2',
  'SEV3',
  'SEV4',
]);
export const EnvironmentEnum = z.enum(['dev', 'test', 'staging', 'prod', 'preview']);
export const ReportTypeEnum = z.enum([
  'RELIABILITY',
  'SLA',
  'SLO',
  'INCIDENT',
  'PERFORMANCE',
  'SECURITY',
]);
export const ReportFrequencyEnum = z.enum(['DAILY', 'WEEKLY', 'MONTHLY']);
export const ReportScopeEnum = z.enum(['ORG', 'SERVICE', 'GROUP']);
export const ReportFormatEnum = z.enum(['JSON', 'CSV', 'HTML', 'PDF']);

export const ServiceEntitySchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    name: z.string(),
    url: z.string(),
    method: httpMethodSchema,
    environment: z.string(),
    status: ServiceStatusEnum,
    interval: z.number().int().optional(),
    intervalSeconds: z.number().int().optional(),
    timeout: z.number().int().optional(),
    timeoutSeconds: z.number().int().optional(),
    timeoutMs: z.number().int().optional(),
    isPaused: z.boolean().optional(),
    hasCredentials: z.boolean().optional(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .passthrough()
  .openapi('Service');

export const IncidentEntitySchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    serviceId: z.string().nullable().optional(),
    title: z.string(),
    description: z.string().nullable().optional(),
    status: IncidentStatusEnum,
    severity: IncidentSeverityEnum,
    startedAt: IsoDateTimeSchema.optional(),
    acknowledgedAt: NullableIsoDateTimeSchema.optional(),
    resolvedAt: NullableIsoDateTimeSchema.optional(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .passthrough()
  .openapi('Incident');

export const DeploymentEntitySchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    serviceId: z.string().nullable().optional(),
    environment: z.string(),
    version: z.string(),
    commitSha: z.string().nullable().optional(),
    actor: z.string().nullable().optional(),
    status: z.string(),
    deployedAt: IsoDateTimeSchema,
  })
  .passthrough()
  .openapi('Deployment');

export const SloEntitySchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    serviceId: z.string().nullable().optional(),
    name: z.string(),
    targetPercentage: z.number(),
    windowDays: z.number().int(),
    createdAt: IsoDateTimeSchema,
  })
  .passthrough()
  .openapi('Slo');

export const WebhookEndpointEntitySchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    name: z.string(),
    url: z.string(),
    description: z.string().nullable().optional(),
    eventTypes: z.array(z.string()),
    isActive: z.boolean(),
    createdAt: IsoDateTimeSchema,
  })
  .passthrough()
  .openapi('WebhookEndpoint');

export const WebhookDeliveryEntitySchema = z
  .object({
    id: z.string(),
    webhookEndpointId: z.string(),
    eventType: z.string(),
    status: z.enum(['PENDING', 'DELIVERED', 'FAILED']),
    httpStatus: z.number().int().nullable().optional(),
    attemptCount: z.number().int(),
    createdAt: IsoDateTimeSchema,
  })
  .passthrough()
  .openapi('WebhookDelivery');

export const IntegrationEntitySchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    provider: z.string(),
    name: z.string(),
    status: z.string(),
    createdAt: IsoDateTimeSchema,
  })
  .passthrough()
  .openapi('Integration');

export const ReportRunEntitySchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    reportType: ReportTypeEnum,
    frequency: ReportFrequencyEnum,
    scopeType: ReportScopeEnum,
    format: ReportFormatEnum,
    status: z.string(),
    createdAt: IsoDateTimeSchema,
  })
  .passthrough()
  .openapi('ReportRun');

export const ReportScheduleEntitySchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    name: z.string(),
    reportType: ReportTypeEnum,
    frequency: ReportFrequencyEnum,
    format: ReportFormatEnum,
    timezone: z.string(),
    recipients: z.array(z.string()),
    isActive: z.boolean(),
    nextRunAt: IsoDateTimeSchema.nullable().optional(),
  })
  .passthrough()
  .openapi('ReportSchedule');

export const HealthResponseSchema = z
  .object({
    status: z.enum(['healthy', 'unhealthy']),
    service: z.string(),
    uptime: z.number().int(),
    timestamp: IsoDateTimeSchema,
  })
  .openapi('HealthResponse');

export const ReadyResponseSchema = z
  .object({
    status: z.enum(['ready', 'unhealthy']),
    checks: z.object({
      database: z.object({
        status: z.enum(['healthy', 'unhealthy']),
        latencyMs: z.number(),
        error: z.string().optional(),
      }),
      redis: z.object({
        status: z.enum(['healthy', 'unhealthy']),
        latencyMs: z.number(),
        error: z.string().optional(),
      }),
    }),
    timestamp: IsoDateTimeSchema,
  })
  .openapi('ReadyResponse');

// ============================================================================
// V1 Public REST API Schemas & Registration
// ============================================================================

const v1ServiceCreateSchema = z
  .object({
    name: z.string().min(1).max(120),
    url: z.string().url(),
    method: httpMethodSchema.default('GET'),
    environment: z.string().min(1).max(40).default('prod'),
    intervalSeconds: z.number().int().min(10).max(86400).default(60),
    timeoutMs: z.number().int().min(100).max(60000).default(5000),
    groupId: z.string().optional().nullable(),
  })
  .openapi('ServiceCreate');

const v1ServiceUpdateSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    url: z.string().url().optional(),
    method: httpMethodSchema.optional(),
    environment: z.string().min(1).max(40).optional(),
    intervalSeconds: z.number().int().min(10).max(86400).optional(),
    timeoutMs: z.number().int().min(100).max(60000).optional(),
    isPaused: z.boolean().optional(),
  })
  .openapi('ServiceUpdate');

const v1DeploymentCreateSchema = z
  .object({
    serviceId: z.string().optional().nullable(),
    environment: z.string().min(1).max(40).default('prod'),
    version: z.string().min(1).max(120),
    commitSha: z.string().max(64).optional().nullable(),
    actor: z.string().max(120).optional().nullable(),
    status: z.string().default('SUCCEEDED'),
  })
  .openapi('DeploymentCreate');

const v1WebhookCreateSchema = z
  .object({
    name: z.string().min(1).max(120),
    url: z.string().url(),
    description: z.string().max(500).optional().nullable(),
    eventTypes: z.array(z.string().min(1)).min(1),
  })
  .openapi('WebhookCreate');

const v1ReportGenerateSchema = z
  .object({
    reportType: ReportTypeEnum.default('RELIABILITY'),
    frequency: ReportFrequencyEnum.default('WEEKLY'),
    scopeType: ReportScopeEnum.default('ORG'),
    scopeId: z.string().optional().nullable(),
    format: ReportFormatEnum.default('JSON'),
    retentionDays: z.number().int().min(1).max(3650).default(90),
    periodStart: z.string().optional(),
    periodEnd: z.string().optional(),
  })
  .openapi('ReportGenerate');

const v1ReportScheduleCreateSchema = z
  .object({
    name: z.string().min(1).max(120),
    reportType: ReportTypeEnum.default('RELIABILITY'),
    frequency: ReportFrequencyEnum.default('WEEKLY'),
    scopeType: ReportScopeEnum.default('ORG'),
    scopeId: z.string().optional().nullable(),
    format: ReportFormatEnum.default('PDF'),
    timezone: z.string().default('UTC'),
    recipients: z.array(z.string().email()).min(1),
    retentionDays: z.number().int().min(1).max(3650).default(90),
    isActive: z.boolean().default(true),
  })
  .openapi('ReportScheduleCreate');

function createBaseRegistry() {
  const registry = new OpenAPIRegistry();

  registry.registerComponent('securitySchemes', 'BearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });
  registry.registerComponent('securitySchemes', 'ApiKeyAuth', {
    type: 'apiKey',
    in: 'header',
    name: 'X-API-Key',
  });
  registry.registerComponent('securitySchemes', 'CookieAuth', {
    type: 'apiKey',
    in: 'cookie',
    name: 'refresh_token',
  });

  // Register core reusable schemas
  registry.register('StandardError', StandardErrorSchema);
  registry.register('ProblemDetails', ProblemDetailsSchema);
  registry.register('OffsetPagination', OffsetPaginationSchema);
  registry.register('Pagination', CursorPaginationSchema);
  registry.register('Service', ServiceEntitySchema);
  registry.register('ServiceCreate', v1ServiceCreateSchema);
  registry.register('ServiceUpdate', v1ServiceUpdateSchema);
  registry.register('Incident', IncidentEntitySchema);
  registry.register('Deployment', DeploymentEntitySchema);
  registry.register('DeploymentCreate', v1DeploymentCreateSchema);
  registry.register('Slo', SloEntitySchema);
  registry.register('WebhookEndpoint', WebhookEndpointEntitySchema);
  registry.register('WebhookCreate', v1WebhookCreateSchema);
  registry.register('WebhookDelivery', WebhookDeliveryEntitySchema);
  registry.register('Integration', IntegrationEntitySchema);
  registry.register('ReportRun', ReportRunEntitySchema);
  registry.register('ReportGenerate', v1ReportGenerateSchema);
  registry.register('ReportSchedule', ReportScheduleEntitySchema);
  registry.register('ReportScheduleCreate', v1ReportScheduleCreateSchema);

  return registry;
}

function registerV1Paths(registry, prefix = '') {
  const problemResponses = {
    400: {
      description: 'Bad Request / Validation Error',
      content: { 'application/problem+json': { schema: ProblemDetailsSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/problem+json': { schema: ProblemDetailsSchema } },
    },
    403: {
      description: 'Forbidden',
      content: { 'application/problem+json': { schema: ProblemDetailsSchema } },
    },
    429: {
      description: 'Rate Limit Exceeded',
      content: { 'application/problem+json': { schema: ProblemDetailsSchema } },
    },
  };

  const cursorQuery = z.object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  });

  const p = (sub) => `${prefix}${sub}`;

  registry.registerPath({
    method: 'get',
    path: p('/services'),
    operationId: 'listServices',
    summary: 'List services',
    tags: ['Public v1 - Services'],
    request: {
      query: cursorQuery.extend({
        environment: z.string().optional(),
        status: z.string().optional(),
      }),
    },
    responses: {
      200: {
        description: 'Paginated list of services',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(ServiceEntitySchema),
              pagination: CursorPaginationSchema,
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/services'),
    operationId: 'createService',
    summary: 'Create a service',
    tags: ['Public v1 - Services'],
    request: {
      body: { content: { 'application/json': { schema: v1ServiceCreateSchema } } },
    },
    responses: {
      201: {
        description: 'Service created',
        content: { 'application/json': { schema: z.object({ data: ServiceEntitySchema }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/services/{id}'),
    operationId: 'getService',
    summary: 'Get service by ID',
    tags: ['Public v1 - Services'],
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: {
        description: 'Service details',
        content: { 'application/json': { schema: z.object({ data: ServiceEntitySchema }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'patch',
    path: p('/services/{id}'),
    operationId: 'updateService',
    summary: 'Update service',
    tags: ['Public v1 - Services'],
    request: {
      params: z.object({ id: z.string() }),
      body: { content: { 'application/json': { schema: v1ServiceUpdateSchema } } },
    },
    responses: {
      200: {
        description: 'Updated service',
        content: { 'application/json': { schema: z.object({ data: ServiceEntitySchema }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'delete',
    path: p('/services/{id}'),
    operationId: 'deleteService',
    summary: 'Delete service',
    tags: ['Public v1 - Services'],
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: {
        description: 'Service deleted',
        content: {
          'application/json': {
            schema: z.object({ deleted: z.boolean(), id: z.string() }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/incidents'),
    operationId: 'listIncidents',
    summary: 'List incidents',
    tags: ['Public v1 - Incidents'],
    request: {
      query: cursorQuery.extend({
        status: z.string().optional(),
        severity: z.string().optional(),
      }),
    },
    responses: {
      200: {
        description: 'Paginated incidents',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(IncidentEntitySchema),
              pagination: CursorPaginationSchema,
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/incidents/{id}'),
    operationId: 'getIncident',
    summary: 'Get incident',
    tags: ['Public v1 - Incidents'],
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: {
        description: 'Incident details',
        content: { 'application/json': { schema: z.object({ data: IncidentEntitySchema }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/incidents/{id}/acknowledge'),
    operationId: 'acknowledgeIncident',
    summary: 'Acknowledge incident',
    tags: ['Public v1 - Incidents'],
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: {
        description: 'Incident acknowledged',
        content: { 'application/json': { schema: z.object({ data: IncidentEntitySchema }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/incidents/{id}/resolve'),
    operationId: 'resolveIncident',
    summary: 'Resolve incident',
    tags: ['Public v1 - Incidents'],
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: {
        description: 'Incident resolved',
        content: { 'application/json': { schema: z.object({ data: IncidentEntitySchema }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/deployments'),
    operationId: 'listDeployments',
    summary: 'List deployments',
    tags: ['Public v1 - Deployments'],
    request: { query: cursorQuery.extend({ serviceId: z.string().optional() }) },
    responses: {
      200: {
        description: 'Paginated deployments',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(DeploymentEntitySchema),
              pagination: CursorPaginationSchema,
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/deployments'),
    operationId: 'createDeployment',
    summary: 'Record a deployment',
    tags: ['Public v1 - Deployments'],
    request: {
      body: { content: { 'application/json': { schema: v1DeploymentCreateSchema } } },
    },
    responses: {
      201: {
        description: 'Deployment recorded',
        content: { 'application/json': { schema: z.object({ data: DeploymentEntitySchema }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/deploy-gate'),
    operationId: 'evaluateDeployGate',
    summary: 'Evaluate deployment gate safety for a service and environment',
    tags: ['Public v1 - Deploy Gate'],
    request: {
      query: z.object({
        service: z.string().describe('Service ID or name'),
        environment: z.string().optional().default('prod'),
      }),
    },
    responses: {
      200: {
        description: 'Audited deploy gate verdict with HMAC-signed proof',
        content: {
          'application/json': {
            schema: z.object({
              data: z.object({
                id: z.string(),
                decision: z.enum(['ALLOW', 'WARN', 'BLOCK']),
                rawDecision: z.enum(['ALLOW', 'WARN', 'BLOCK']),
                dryRun: z.boolean(),
                overridden: z.boolean(),
                reasons: z.array(z.record(z.any())),
                proof: z.object({
                  algorithm: z.string(),
                  signature: z.string(),
                  expiresAt: z.string(),
                  payload: z.record(z.any()),
                }),
              }),
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/slos'),
    operationId: 'listSlos',
    summary: 'List SLOs',
    tags: ['Public v1 - SLOs'],
    request: { query: cursorQuery },
    responses: {
      200: {
        description: 'Paginated SLOs',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(SloEntitySchema),
              pagination: CursorPaginationSchema,
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/analytics/availability'),
    operationId: 'getAnalyticsAvailability',
    summary: 'Get availability analytics',
    tags: ['Public v1 - Analytics'],
    request: {
      query: z.object({
        range: z.string().optional(),
        serviceId: z.string().optional(),
      }),
    },
    responses: {
      200: {
        description: 'Availability metrics',
        content: {
          'application/json': {
            schema: z.object({ data: z.record(z.any()) }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/webhooks'),
    operationId: 'listWebhooks',
    summary: 'List webhooks',
    tags: ['Public v1 - Webhooks'],
    request: { query: cursorQuery },
    responses: {
      200: {
        description: 'Paginated webhooks',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(WebhookEndpointEntitySchema),
              pagination: CursorPaginationSchema,
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/webhooks'),
    operationId: 'createWebhook',
    summary: 'Create webhook',
    tags: ['Public v1 - Webhooks'],
    request: {
      body: { content: { 'application/json': { schema: v1WebhookCreateSchema } } },
    },
    responses: {
      201: {
        description: 'Webhook created',
        content: {
          'application/json': {
            schema: z.object({
              data: WebhookEndpointEntitySchema,
              signingSecret: z.string(),
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/webhooks/{id}/rotate-secret'),
    operationId: 'rotateWebhookSecret',
    summary: 'Rotate webhook secret',
    tags: ['Public v1 - Webhooks'],
    request: {
      params: z.object({ id: z.string() }),
      body: {
        content: {
          'application/json': { schema: z.object({ retireSecondary: z.boolean().optional() }) },
        },
      },
    },
    responses: {
      200: {
        description: 'Rotated secret',
        content: { 'application/json': { schema: z.object({ data: z.record(z.any()) }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/webhooks/{id}/deliveries'),
    operationId: 'listWebhookDeliveries',
    summary: 'List webhook deliveries',
    tags: ['Public v1 - Webhooks'],
    request: { params: z.object({ id: z.string() }), query: cursorQuery },
    responses: {
      200: {
        description: 'Paginated deliveries',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(WebhookDeliveryEntitySchema),
              pagination: CursorPaginationSchema,
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/webhooks/{id}/deliveries/{deliveryId}/replay'),
    operationId: 'replayWebhookDelivery',
    summary: 'Replay webhook delivery',
    tags: ['Public v1 - Webhooks'],
    request: { params: z.object({ id: z.string(), deliveryId: z.string() }) },
    responses: {
      200: {
        description: 'Delivery replayed',
        content: {
          'application/json': { schema: z.object({ data: WebhookDeliveryEntitySchema }) },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/integrations'),
    operationId: 'listIntegrations',
    summary: 'List integrations',
    tags: ['Public v1 - Integrations'],
    responses: {
      200: {
        description: 'Integrations list',
        content: {
          'application/json': { schema: z.object({ data: z.array(IntegrationEntitySchema) }) },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/reports/generate'),
    operationId: 'generateReport',
    summary: 'Generate report',
    tags: ['Public v1 - Reports'],
    request: {
      body: { content: { 'application/json': { schema: v1ReportGenerateSchema } } },
    },
    responses: {
      201: {
        description: 'Report generated',
        content: { 'application/json': { schema: z.object({ data: ReportRunEntitySchema }) } },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/reports'),
    operationId: 'listReports',
    summary: 'List reports',
    tags: ['Public v1 - Reports'],
    request: { query: cursorQuery },
    responses: {
      200: {
        description: 'Paginated reports',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(ReportRunEntitySchema),
              pagination: CursorPaginationSchema,
            }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/reports/schedules'),
    operationId: 'createReportSchedule',
    summary: 'Create report schedule',
    tags: ['Public v1 - Reports'],
    request: {
      body: { content: { 'application/json': { schema: v1ReportScheduleCreateSchema } } },
    },
    responses: {
      201: {
        description: 'Schedule created',
        content: {
          'application/json': { schema: z.object({ data: ReportScheduleEntitySchema }) },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'get',
    path: p('/reports/schedules'),
    operationId: 'listReportSchedules',
    summary: 'List report schedules',
    tags: ['Public v1 - Reports'],
    responses: {
      200: {
        description: 'Report schedules',
        content: {
          'application/json': {
            schema: z.object({ data: z.array(ReportScheduleEntitySchema) }),
          },
        },
      },
      ...problemResponses,
    },
  });

  registry.registerPath({
    method: 'post',
    path: p('/reports/schedules/{id}/run'),
    operationId: 'runReportSchedule',
    summary: 'Run report schedule now',
    tags: ['Public v1 - Reports'],
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: {
        description: 'Report executed',
        content: {
          'application/json': {
            schema: z.object({
              data: ReportRunEntitySchema,
              emailDeliveredTo: z.array(z.string()),
            }),
          },
        },
      },
      ...problemResponses,
    },
  });
}

// ============================================================================
// Route-specific Zod Schema Overrides for /api/v1 & /health
// ============================================================================

const standardSuccessObj = z.object({ success: z.literal(true) }).passthrough();

const authUserObj = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string().nullable().optional(),
  emailVerified: z.boolean().optional(),
  totpEnabled: z.boolean().optional(),
});

const authOrgObj = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  role: membershipRoleSchema.optional(),
});

const ROUTE_SCHEMAS = {
  'GET /health': {
    summary: 'Liveness probe',
    tags: ['Health'],
    response200: HealthResponseSchema,
  },
  'GET /ready': {
    summary: 'Readiness probe',
    tags: ['Health'],
    response200: ReadyResponseSchema,
  },
  'POST /api/v1/auth/register': {
    summary: 'Register new user and default organization',
    tags: ['Auth'],
    body: registerSchema,
    status: 201,
    response201: z.object({
      success: z.literal(true),
      user: authUserObj,
      organization: authOrgObj,
      accessToken: z.string(),
      csrfToken: z.string(),
    }),
  },
  'POST /api/v1/auth/login': {
    summary: 'Login with email and password',
    tags: ['Auth'],
    body: loginSchema,
    response200: z.union([
      z.object({
        success: z.literal(true),
        user: authUserObj,
        organizations: z.array(authOrgObj),
        accessToken: z.string(),
        csrfToken: z.string(),
      }),
      z.object({
        success: z.literal(true),
        require2Fa: z.literal(true),
        challengeToken: z.string(),
        message: z.string(),
      }),
    ]),
  },
  'GET /api/v1/auth/me': {
    summary: 'Get current authenticated user and organizations',
    tags: ['Auth'],
    response200: z.object({
      success: z.literal(true),
      user: authUserObj,
      organizations: z.array(authOrgObj),
    }),
  },
  'POST /api/v1/auth/refresh': {
    summary: 'Rotate refresh token and issue new access token',
    tags: ['Auth'],
    response200: z.object({
      success: z.literal(true),
      accessToken: z.string(),
      csrfToken: z.string(),
    }),
  },
  'POST /api/v1/auth/logout': {
    summary: 'Logout and revoke refresh token',
    tags: ['Auth'],
    response200: z.object({
      success: z.literal(true),
      message: z.string(),
    }),
  },
  'POST /api/v1/auth/2fa/verify': { body: totpVerifySchema, tags: ['Auth'] },
  'POST /api/v1/auth/2fa/enable': { body: totpEnableSchema, tags: ['Auth'] },
  'POST /api/v1/auth/2fa/disable': { body: totpDisableSchema, tags: ['Auth'] },
  'POST /api/v1/auth/verify-email/request': { body: emailVerifyRequestSchema, tags: ['Auth'] },
  'POST /api/v1/auth/verify-email/confirm': { body: emailVerifyConfirmSchema, tags: ['Auth'] },
  'POST /api/v1/auth/password-reset/request': { body: passwordResetRequestSchema, tags: ['Auth'] },
  'POST /api/v1/auth/password-reset/confirm': { body: passwordResetConfirmSchema, tags: ['Auth'] },

  // Orgs
  'POST /api/v1/orgs': {
    summary: 'Create organization',
    tags: ['Organizations'],
    body: z.object({ name: z.string().min(1).max(100) }),
    status: 201,
    response201: z.object({
      success: z.literal(true),
      organization: authOrgObj,
    }),
  },
  'GET /api/v1/orgs/members': {
    summary: 'List organization members',
    tags: ['Organizations'],
    response200: z.object({
      success: z.literal(true),
      members: z.array(
        z
          .object({
            id: z.string(),
            userId: z.string(),
            role: membershipRoleSchema,
            createdAt: IsoDateTimeSchema,
            user: z.object({
              id: z.string(),
              email: z.string().email(),
              name: z.string().nullable().optional(),
            }),
          })
          .passthrough()
      ),
    }),
  },
  'POST /api/v1/orgs/invites': {
    summary: 'Invite member to organization',
    tags: ['Organizations'],
    body: inviteMemberSchema,
    status: 201,
  },
  'POST /api/v1/invites/accept': {
    summary: 'Accept organization invitation',
    tags: ['Organizations'],
    body: acceptInviteSchema,
  },
  'POST /api/v1/orgs/roles': { body: createCustomRoleSchema, tags: ['Organizations'], status: 201 },
  'PATCH /api/v1/orgs/roles/:roleId': { body: updateCustomRoleSchema, tags: ['Organizations'] },
  'POST /api/v1/orgs/api-keys': { body: createApiKeySchema, tags: ['Organizations'], status: 201 },

  // Services
  'GET /api/v1/services': {
    summary: 'List monitored services',
    tags: ['Services'],
    query: serviceQuerySchema,
    response200: z.object({
      success: z.literal(true),
      services: z.array(ServiceEntitySchema),
      pagination: OffsetPaginationSchema,
    }),
  },
  'POST /api/v1/services': {
    summary: 'Create monitored service',
    tags: ['Services'],
    body: createServiceSchema,
    status: 201,
    response201: z.object({
      success: z.literal(true),
      service: ServiceEntitySchema,
    }),
  },
  'GET /api/v1/services/:id': {
    summary: 'Get monitored service',
    tags: ['Services'],
    response200: z.object({
      success: z.literal(true),
      service: ServiceEntitySchema,
    }),
  },
  'PATCH /api/v1/services/:id': {
    summary: 'Update monitored service',
    tags: ['Services'],
    body: updateServiceSchema,
    response200: z.object({
      success: z.literal(true),
      service: ServiceEntitySchema,
    }),
  },
  'DELETE /api/v1/services/:id': {
    summary: 'Delete monitored service',
    tags: ['Services'],
    response200: z.object({
      success: z.literal(true),
      message: z.string(),
    }),
  },
  'POST /api/v1/services/:id/clone': {
    summary: 'Clone monitored service',
    tags: ['Services'],
    body: cloneServiceSchema,
    status: 201,
  },
  'GET /api/v1/services/:id/checks': {
    summary: 'Get recent check results for service',
    tags: ['Services'],
    query: paginationSchema,
    response200: z.object({
      success: z.literal(true),
      checks: z.array(
        z
          .object({
            id: z.string(),
            serviceId: z.string(),
            statusCode: z.number().int().nullable().optional(),
            responseTimeMs: z.number().nullable().optional(),
            isSuccess: z.boolean(),
            checkedAt: IsoDateTimeSchema,
          })
          .passthrough()
      ),
    }),
  },

  // Incidents
  'GET /api/v1/incidents': {
    summary: 'List incidents',
    tags: ['Incidents'],
    query: paginationSchema.extend({
      status: IncidentStatusEnum.optional(),
      severity: IncidentSeverityEnum.optional(),
    }),
    response200: z.object({
      success: z.literal(true),
      incidents: z.array(IncidentEntitySchema),
      pagination: OffsetPaginationSchema,
    }),
  },
  'POST /api/v1/incidents': {
    summary: 'Create incident',
    tags: ['Incidents'],
    body: createIncidentSchema,
    status: 201,
    response201: z.object({
      success: z.literal(true),
      incident: IncidentEntitySchema,
    }),
  },
  'GET /api/v1/incidents/:id': {
    summary: 'Get incident details',
    tags: ['Incidents'],
    response200: z.object({
      success: z.literal(true),
      incident: IncidentEntitySchema,
    }),
  },
  'PATCH /api/v1/incidents/:id/status': {
    summary: 'Transition incident status',
    tags: ['Incidents'],
    body: updateIncidentStatusSchema,
    response200: z.object({
      success: z.literal(true),
      incident: IncidentEntitySchema,
    }),
  },
  'GET /api/v1/incidents/metrics': {
    summary: 'Get incident MTTD/MTTR metrics',
    tags: ['Incidents'],
    response200: z.object({
      success: z.literal(true),
      metrics: z.object({
        total: z.number().int(),
        openCount: z.number().int(),
        resolvedCount: z.number().int(),
        meanMttdSeconds: z.number().nullable(),
        meanMttrSeconds: z.number().nullable(),
        bySeverity: z.record(z.number().int()),
      }),
    }),
  },

  // Analytics
  'GET /api/v1/analytics/availability': {
    summary: 'Get availability analytics',
    tags: ['Analytics'],
    response200: z.object({
      success: z.literal(true),
      range: z.string(),
      totalChecks: z.number().int(),
      failedChecks: z.number().int(),
      availability: z.number(),
      services: z.array(z.record(z.any())),
    }),
  },

  // Alerting
  'POST /api/v1/alert-channels': {
    summary: 'Create alert channel',
    tags: ['Alerting'],
    body: createAlertChannelSchema,
    status: 201,
  },
  'PATCH /api/v1/alert-channels/:id': {
    summary: 'Update alert channel',
    tags: ['Alerting'],
    body: updateAlertChannelSchema,
  },
  'POST /api/v1/alert-rules': {
    summary: 'Create alert rule',
    tags: ['Alerting'],
    body: createAlertRuleSchema,
    status: 201,
  },
  'PATCH /api/v1/alert-rules/:id': {
    summary: 'Update alert rule',
    tags: ['Alerting'],
    body: updateAlertRuleSchema,
  },
  'POST /api/v1/alert-rules/:id/backtest': {
    summary: 'Backtest an alert rule against historical check results',
    tags: ['Alerting'],
    body: backtestRequestSchema,
  },
  'POST /api/v1/incident-config/backtest': {
    summary: 'Backtest incident thresholds and config against historical check results',
    tags: ['Alerting'],
    body: backtestRequestSchema,
  },
  'GET /api/v1/incident-config/backtest/:jobId': {
    summary: 'Get backtest job status, progress, and cached result',
    tags: ['Alerting'],
  },
  'DELETE /api/v1/incident-config/backtest/:jobId': {
    summary: 'Cancel a running backtest job',
    tags: ['Alerting'],
  },
  'POST /api/v1/incident-config/backtest/:jobId/cancel': {
    summary: 'Cancel a running backtest job',
    tags: ['Alerting'],
  },
  'POST /api/v1/incidents/:id/replay': {
    summary: 'Replay a past incident window with proposed thresholds',
    tags: ['Incidents'],
    body: incidentReplayRequestSchema,
  },

  // Public Status Page
  'GET /api/v1/public/status/:slug': {
    summary: 'Get public status page',
    tags: ['Status Pages'],
    response200: z
      .object({
        success: z.literal(true),
        statusPage: z.record(z.any()),
      })
      .passthrough(),
  },

  // Dashboards
  'GET /api/v1/dashboards': {
    summary: 'List custom dashboards',
    tags: ['Dashboards'],
    response200: z
      .object({
        dashboards: z.array(z.record(z.any())),
      })
      .passthrough(),
  },
};

function inferTagFromPath(routePath) {
  const segs = routePath
    .replace(/^\/api\/v1\//, '')
    .split('/')
    .filter(Boolean);
  if (segs[0] === 'orgs' && segs[1]?.startsWith(':')) {
    return segs[2] ? segs[2].toUpperCase() : 'ORGANIZATIONS';
  }
  return (segs[0] || 'GENERAL').toUpperCase();
}

function expressPathToOpenApi(expressPath) {
  return expressPath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function extractPathParamsSchema(expressPath) {
  const matches = [...expressPath.matchAll(/:([A-Za-z0-9_]+)/g)];
  if (matches.length === 0) return undefined;
  const shape = {};
  for (const m of matches) {
    shape[m[1]] = z.string().min(1);
  }
  return z.object(shape);
}

/**
 * Generates the /v1 Public REST API OpenAPI 3.1.0 spec.
 * @param {string} [serverUrl='/v1']
 */
export function buildV1OpenApiSpec(serverUrl = '/v1') {
  const registry = createBaseRegistry();
  registerV1Paths(registry, '');
  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'APIWatch Public REST API',
      version: '1.0.0',
      summary:
        'Programmatic platform API for services, incidents, deployments, webhooks, integrations, and reports.',
    },
    servers: [{ url: serverUrl, description: 'APIWatch v1' }],
    security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
  });
}

/**
 * Generates the complete OpenAPI 3.1.0 specification from the live Express route table
 * and Zod schemas.
 * @param {import('express').Express} app
 */
export function buildFullOpenApiSpec(app) {
  const registry = createBaseRegistry();

  // 1. Register /v1 public REST API operations under /v1/...
  registerV1Paths(registry, '/v1');

  // 2. Register all real Express routes under /api/v1/..., /health, /ready
  const routes = extractExpressRoutes(app);
  const errorResponse = {
    400: {
      description: 'Bad Request / Validation Error',
      content: { 'application/json': { schema: StandardErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: StandardErrorSchema } },
    },
    403: {
      description: 'Forbidden',
      content: { 'application/json': { schema: StandardErrorSchema } },
    },
    404: {
      description: 'Not Found',
      content: { 'application/json': { schema: StandardErrorSchema } },
    },
  };

  for (const route of routes) {
    const isHealth = route.path === '/health' || route.path === '/ready';
    const isApiV1 = route.path.startsWith('/api/v1/');
    if (!isHealth && !isApiV1) continue;

    const key = `${route.method} ${route.path}`;
    const meta = ROUTE_SCHEMAS[key] || {};
    const methodLower = route.method.toLowerCase();
    const openApiPath = expressPathToOpenApi(route.path);
    const paramsSchema = extractPathParamsSchema(route.path);

    const request = {};
    if (paramsSchema) request.params = paramsSchema;
    if (meta.query) request.query = meta.query;
    if (meta.body && ['post', 'put', 'patch'].includes(methodLower)) {
      request.body = {
        required: true,
        content: { 'application/json': { schema: meta.body } },
      };
    }

    const successStatus =
      meta.status || (methodLower === 'post' && route.path.endsWith('/register') ? 201 : 200);
    const successSchema =
      meta[`response${successStatus}`] ||
      meta.response200 ||
      meta.response201 ||
      standardSuccessObj;

    registry.registerPath({
      method: methodLower,
      path: openApiPath,
      summary: meta.summary || `${route.method} ${route.path}`,
      tags: meta.tags || [inferTagFromPath(route.path)],
      ...(Object.keys(request).length > 0 ? { request } : {}),
      responses: {
        [successStatus]: {
          description: 'Success',
          content: { 'application/json': { schema: successSchema } },
        },
        ...errorResponse,
      },
    });
  }

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'APIWatch Platform & Internal REST API',
      version: '1.0.0',
      summary: 'OpenAPI 3.1.0 specification generated from Express routes and Zod schemas.',
    },
    servers: [{ url: '/', description: 'APIWatch Server' }],
    security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }, { CookieAuth: [] }],
  });
}

export function renderOpenApiDocsHtml(specUrl = '/openapi.json') {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>APIWatch API Reference (OpenAPI 3.1.0)</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; margin: 2rem auto; max-width: 960px; padding: 0 1rem; color: #0f172a; background: #f8fafc; }
      header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #cbd5e1; padding-bottom: 1rem; margin-bottom: 1.5rem; }
      code { background: #e2e8f0; padding: 0.15rem 0.4rem; border-radius: 4px; font-size: 0.9em; }
      .op { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.75rem 1rem; margin-bottom: 0.6rem; display: flex; gap: 0.75rem; align-items: baseline; }
      .method { font-weight: 700; font-size: 0.8rem; padding: 0.2rem 0.5rem; border-radius: 4px; min-width: 60px; text-align: center; background: #dbeafe; color: #1e40af; }
      .path { font-family: ui-monospace, monospace; font-weight: 600; }
      .summary { color: #475569; font-size: 0.9rem; margin-left: auto; }
    </style>
  </head>
  <body>
    <header>
      <div>
        <h1>APIWatch API Reference</h1>
        <p>OpenAPI 3.1.0 specification served from <code>${specUrl}</code></p>
      </div>
      <a href="${specUrl}">Download openapi.json</a>
    </header>
    <div id="operations">Loading specification...</div>
    <script>
      fetch(${JSON.stringify(specUrl)})
        .then((r) => r.json())
        .then((spec) => {
          const container = document.getElementById('operations');
          container.innerHTML = '';
          const entries = Object.entries(spec.paths || {});
          for (const [path, methods] of entries) {
            for (const [method, op] of Object.entries(methods)) {
              if (!['get','post','put','patch','delete'].includes(method)) continue;
              const div = document.createElement('div');
              div.className = 'op';
              div.innerHTML =
                '<span class="method">' + method.toUpperCase() + '</span>' +
                '<span class="path">' + path + '</span>' +
                '<span class="summary">' + (op.summary || '') + '</span>';
              container.appendChild(div);
            }
          }
        })
        .catch((err) => {
          document.getElementById('operations').textContent = 'Failed to load spec: ' + err.message;
        });
    </script>
  </body>
</html>`;
}
