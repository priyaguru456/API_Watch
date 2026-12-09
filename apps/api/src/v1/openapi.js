/**
 * Generates the OpenAPI 3.1.0 specification for the APIWatch Public REST API (/v1).
 * @param {string} [serverUrl='/v1']
 * @returns {object}
 */
export function buildOpenApiSpec(serverUrl = '/v1') {
  const problemRef = { $ref: '#/components/schemas/ProblemDetails' };
  const errorResponses = {
    400: {
      description: 'Bad Request / Validation Error',
      content: { 'application/problem+json': { schema: problemRef } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/problem+json': { schema: problemRef } },
    },
    403: {
      description: 'Forbidden (insufficient API key scope)',
      content: { 'application/problem+json': { schema: problemRef } },
    },
    429: {
      description: 'Rate Limit Exceeded',
      content: { 'application/problem+json': { schema: problemRef } },
    },
  };

  const cursorParams = [
    {
      name: 'cursor',
      in: 'query',
      required: false,
      schema: { type: 'string' },
      description: 'Opaque cursor for pagination',
    },
    {
      name: 'limit',
      in: 'query',
      required: false,
      schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
      description: 'Maximum items per page (1-100)',
    },
  ];

  const idempotencyHeader = {
    name: 'Idempotency-Key',
    in: 'header',
    required: false,
    schema: { type: 'string' },
    description: 'Unique key to safely retry mutating requests without duplication',
  };

  return {
    openapi: '3.1.0',
    info: {
      title: 'APIWatch Public REST API',
      version: '1.0.0',
      summary:
        'Programmatic platform API for services, incidents, deployments, webhooks, integrations, and reports.',
      description:
        'APIWatch Public REST API v1. Supports API-key scopes, cursor pagination, Idempotency-Key, ETags, rate-limit headers, and RFC 7807 Problem Details errors. See docs/developer/versioning-and-deprecation.md for our versioning and 12-month deprecation policy.',
      contact: {
        name: 'APIWatch Platform Team',
        url: 'https://apiwatch.dev/docs',
      },
      license: {
        name: 'ISC',
      },
    },
    servers: [{ url: serverUrl, description: 'APIWatch v1' }],
    security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
    tags: [
      { name: 'Services', description: 'Manage monitored API services' },
      { name: 'Incidents', description: 'Read, acknowledge, and resolve incidents' },
      { name: 'Deployments', description: 'Record and inspect deployment events' },
      { name: 'SLOs', description: 'Service Level Objectives' },
      {
        name: 'Analytics',
        description: 'Pre-aggregated availability, latency, and error-rate metrics',
      },
      {
        name: 'Webhooks',
        description: 'Outgoing webhook registry, secret rotation, and delivery logs',
      },
      {
        name: 'Integrations',
        description: 'Slack OAuth, PagerDuty, GitHub, Jira, and Linear integrations',
      },
      {
        name: 'Reports',
        description:
          'Scheduled and on-demand reliability, SLA, SLO, incident, performance, and security reports',
      },
    ],
    paths: {
      '/services': {
        get: {
          operationId: 'listServices',
          summary: 'List services',
          tags: ['Services'],
          security: [{ ApiKeyAuth: ['services:read'] }, { BearerAuth: ['services:read'] }],
          parameters: [
            ...cursorParams,
            { name: 'environment', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            200: {
              description: 'Paginated list of services',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: { type: 'array', items: { $ref: '#/components/schemas/Service' } },
                      pagination: { $ref: '#/components/schemas/Pagination' },
                    },
                    required: ['data', 'pagination'],
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
        post: {
          operationId: 'createService',
          summary: 'Create a service',
          tags: ['Services'],
          security: [{ ApiKeyAuth: ['services:write'] }, { BearerAuth: ['services:write'] }],
          parameters: [idempotencyHeader],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ServiceCreate' },
              },
            },
          },
          responses: {
            201: {
              description: 'Service created',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { $ref: '#/components/schemas/Service' } },
                    required: ['data'],
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/services/{id}': {
        get: {
          operationId: 'getService',
          summary: 'Get service by ID',
          tags: ['Services'],
          security: [{ ApiKeyAuth: ['services:read'] }, { BearerAuth: ['services:read'] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: {
              description: 'Service details',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { $ref: '#/components/schemas/Service' } },
                    required: ['data'],
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
        patch: {
          operationId: 'updateService',
          summary: 'Update a service',
          tags: ['Services'],
          security: [{ ApiKeyAuth: ['services:write'] }, { BearerAuth: ['services:write'] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            idempotencyHeader,
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ServiceUpdate' },
              },
            },
          },
          responses: {
            200: {
              description: 'Service updated',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { $ref: '#/components/schemas/Service' } },
                    required: ['data'],
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
        delete: {
          operationId: 'deleteService',
          summary: 'Delete a service',
          tags: ['Services'],
          security: [{ ApiKeyAuth: ['services:write'] }, { BearerAuth: ['services:write'] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: {
              description: 'Service deleted',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { deleted: { type: 'boolean' }, id: { type: 'string' } },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/incidents': {
        get: {
          operationId: 'listIncidents',
          summary: 'List incidents',
          tags: ['Incidents'],
          security: [{ ApiKeyAuth: ['incidents:read'] }, { BearerAuth: ['incidents:read'] }],
          parameters: [
            ...cursorParams,
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'severity', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            200: {
              description: 'Paginated list of incidents',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: { type: 'array', items: { $ref: '#/components/schemas/Incident' } },
                      pagination: { $ref: '#/components/schemas/Pagination' },
                    },
                    required: ['data', 'pagination'],
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/incidents/{id}': {
        get: {
          operationId: 'getIncident',
          summary: 'Get incident by ID',
          tags: ['Incidents'],
          security: [{ ApiKeyAuth: ['incidents:read'] }, { BearerAuth: ['incidents:read'] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: {
              description: 'Incident details',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { $ref: '#/components/schemas/Incident' } },
                    required: ['data'],
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/incidents/{id}/acknowledge': {
        post: {
          operationId: 'acknowledgeIncident',
          summary: 'Acknowledge an incident',
          tags: ['Incidents'],
          security: [{ ApiKeyAuth: ['incidents:write'] }, { BearerAuth: ['incidents:write'] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            idempotencyHeader,
          ],
          responses: {
            200: {
              description: 'Incident acknowledged',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { $ref: '#/components/schemas/Incident' } },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/incidents/{id}/resolve': {
        post: {
          operationId: 'resolveIncident',
          summary: 'Resolve an incident',
          tags: ['Incidents'],
          security: [{ ApiKeyAuth: ['incidents:write'] }, { BearerAuth: ['incidents:write'] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            idempotencyHeader,
          ],
          responses: {
            200: {
              description: 'Incident resolved',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { $ref: '#/components/schemas/Incident' } },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/deployments': {
        get: {
          operationId: 'listDeployments',
          summary: 'List deployments',
          tags: ['Deployments'],
          security: [{ ApiKeyAuth: ['deployments:read'] }, { BearerAuth: ['deployments:read'] }],
          parameters: [
            ...cursorParams,
            { name: 'serviceId', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            200: {
              description: 'Paginated list of deployments',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: { type: 'array', items: { $ref: '#/components/schemas/Deployment' } },
                      pagination: { $ref: '#/components/schemas/Pagination' },
                    },
                    required: ['data', 'pagination'],
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
        post: {
          operationId: 'createDeployment',
          summary: 'Record a deployment event',
          tags: ['Deployments'],
          security: [{ ApiKeyAuth: ['deployments:write'] }, { BearerAuth: ['deployments:write'] }],
          parameters: [idempotencyHeader],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/DeploymentCreate' } },
            },
          },
          responses: {
            201: {
              description: 'Deployment recorded',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { $ref: '#/components/schemas/Deployment' } },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/slos': {
        get: {
          operationId: 'listSlos',
          summary: 'List SLOs',
          tags: ['SLOs'],
          security: [{ ApiKeyAuth: ['slos:read'] }, { BearerAuth: ['slos:read'] }],
          parameters: cursorParams,
          responses: {
            200: {
              description: 'Paginated list of SLOs',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: { type: 'array', items: { $ref: '#/components/schemas/Slo' } },
                      pagination: { $ref: '#/components/schemas/Pagination' },
                    },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/analytics/availability': {
        get: {
          operationId: 'getAnalyticsAvailability',
          summary: 'Get aggregated availability metrics',
          tags: ['Analytics'],
          security: [{ ApiKeyAuth: ['analytics:read'] }, { BearerAuth: ['analytics:read'] }],
          parameters: [
            {
              name: 'range',
              in: 'query',
              schema: { type: 'string', enum: ['1h', '24h', '7d', '30d', '90d'] },
            },
            { name: 'serviceId', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            200: {
              description: 'Availability aggregates',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            ...errorResponses,
          },
        },
      },
      '/webhooks': {
        get: {
          operationId: 'listWebhooks',
          summary: 'List webhook endpoints',
          tags: ['Webhooks'],
          security: [{ ApiKeyAuth: ['webhooks:read'] }, { BearerAuth: ['webhooks:read'] }],
          parameters: cursorParams,
          responses: {
            200: {
              description: 'Paginated webhook endpoints',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/WebhookEndpoint' },
                      },
                      pagination: { $ref: '#/components/schemas/Pagination' },
                    },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
        post: {
          operationId: 'createWebhook',
          summary: 'Register a webhook endpoint',
          tags: ['Webhooks'],
          security: [{ ApiKeyAuth: ['webhooks:write'] }, { BearerAuth: ['webhooks:write'] }],
          parameters: [idempotencyHeader],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/WebhookCreate' } },
            },
          },
          responses: {
            201: {
              description: 'Webhook endpoint created',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { $ref: '#/components/schemas/WebhookEndpoint' } },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      '/webhooks/{id}/rotate-secret': {
        post: {
          operationId: 'rotateWebhookSecret',
          summary: 'Rotate webhook signing secret (two active secrets)',
          tags: ['Webhooks'],
          security: [{ ApiKeyAuth: ['webhooks:write'] }, { BearerAuth: ['webhooks:write'] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Secret rotated' },
            ...errorResponses,
          },
        },
      },
      '/webhooks/{id}/deliveries': {
        get: {
          operationId: 'listWebhookDeliveries',
          summary: 'List webhook delivery logs',
          tags: ['Webhooks'],
          security: [{ ApiKeyAuth: ['webhooks:read'] }, { BearerAuth: ['webhooks:read'] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            ...cursorParams,
          ],
          responses: {
            200: { description: 'Delivery logs' },
            ...errorResponses,
          },
        },
      },
      '/webhooks/{id}/deliveries/{deliveryId}/replay': {
        post: {
          operationId: 'replayWebhookDelivery',
          summary: 'Manually replay a webhook delivery',
          tags: ['Webhooks'],
          security: [{ ApiKeyAuth: ['webhooks:write'] }, { BearerAuth: ['webhooks:write'] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'deliveryId', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: {
            200: { description: 'Replay attempted' },
            ...errorResponses,
          },
        },
      },
      '/integrations': {
        get: {
          operationId: 'listIntegrations',
          summary: 'List connected integrations',
          tags: ['Integrations'],
          security: [{ ApiKeyAuth: ['integrations:read'] }, { BearerAuth: ['integrations:read'] }],
          responses: {
            200: { description: 'Integrations list' },
            ...errorResponses,
          },
        },
      },
      '/integrations/{id}/health-check': {
        post: {
          operationId: 'checkIntegrationHealth',
          summary: 'Run health check on an integration',
          tags: ['Integrations'],
          security: [
            { ApiKeyAuth: ['integrations:write'] },
            { BearerAuth: ['integrations:write'] },
          ],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Health check result' },
            ...errorResponses,
          },
        },
      },
      '/integrations/{id}': {
        delete: {
          operationId: 'disconnectIntegration',
          summary: 'Disconnect integration and revoke tokens',
          tags: ['Integrations'],
          security: [
            { ApiKeyAuth: ['integrations:write'] },
            { BearerAuth: ['integrations:write'] },
          ],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Integration disconnected' },
            ...errorResponses,
          },
        },
      },
      '/reports': {
        get: {
          operationId: 'listReports',
          summary: 'List generated report history',
          tags: ['Reports'],
          security: [{ ApiKeyAuth: ['reports:read'] }, { BearerAuth: ['reports:read'] }],
          parameters: cursorParams,
          responses: {
            200: { description: 'Report history' },
            ...errorResponses,
          },
        },
      },
      '/reports/generate': {
        post: {
          operationId: 'generateReport',
          summary: 'Generate an on-demand report',
          tags: ['Reports'],
          security: [{ ApiKeyAuth: ['reports:write'] }, { BearerAuth: ['reports:write'] }],
          parameters: [idempotencyHeader],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ReportGenerate' } },
            },
          },
          responses: {
            201: { description: 'Report generated' },
            ...errorResponses,
          },
        },
      },
      '/reports/schedules': {
        get: {
          operationId: 'listReportSchedules',
          summary: 'List report schedules',
          tags: ['Reports'],
          security: [{ ApiKeyAuth: ['reports:read'] }, { BearerAuth: ['reports:read'] }],
          responses: {
            200: { description: 'Report schedules' },
            ...errorResponses,
          },
        },
        post: {
          operationId: 'createReportSchedule',
          summary: 'Create a scheduled report',
          tags: ['Reports'],
          security: [{ ApiKeyAuth: ['reports:write'] }, { BearerAuth: ['reports:write'] }],
          parameters: [idempotencyHeader],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ReportScheduleCreate' } },
            },
          },
          responses: {
            201: { description: 'Schedule created' },
            ...errorResponses,
          },
        },
      },
    },
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Scoped API key (e.g. ak_live_...). Can also be passed as Bearer token.',
        },
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'JWT Access Token or Scoped API Key',
        },
      },
      schemas: {
        ProblemDetails: {
          type: 'object',
          description: 'RFC 7807 Problem Details',
          properties: {
            type: { type: 'string', format: 'uri' },
            title: { type: 'string' },
            status: { type: 'integer' },
            detail: { type: 'string' },
            instance: { type: 'string' },
            requestId: { type: 'string' },
            errors: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  field: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
          required: ['type', 'title', 'status', 'detail'],
        },
        Pagination: {
          type: 'object',
          properties: {
            nextCursor: { type: ['string', 'null'] },
            hasMore: { type: 'boolean' },
            limit: { type: 'integer' },
          },
          required: ['nextCursor', 'hasMore', 'limit'],
        },
        Service: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            organizationId: { type: 'string' },
            name: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            method: { type: 'string' },
            environment: { type: 'string' },
            intervalSeconds: { type: 'integer' },
            timeoutMs: { type: 'integer' },
            status: { type: 'string' },
            isPaused: { type: 'boolean' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
          required: ['id', 'name', 'url', 'method'],
        },
        ServiceCreate: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            method: { type: 'string', default: 'GET' },
            environment: { type: 'string', default: 'prod' },
            intervalSeconds: { type: 'integer', default: 60 },
            timeoutMs: { type: 'integer', default: 5000 },
          },
          required: ['name', 'url'],
        },
        ServiceUpdate: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            method: { type: 'string' },
            environment: { type: 'string' },
            intervalSeconds: { type: 'integer' },
            isPaused: { type: 'boolean' },
          },
        },
        Incident: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            serviceId: { type: 'string' },
            title: { type: 'string' },
            severity: { type: 'string' },
            status: { type: 'string' },
            startedAt: { type: 'string', format: 'date-time' },
            resolvedAt: { type: ['string', 'null'], format: 'date-time' },
          },
          required: ['id', 'title', 'severity', 'status'],
        },
        Deployment: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            serviceId: { type: ['string', 'null'] },
            environment: { type: 'string' },
            version: { type: 'string' },
            commitSha: { type: ['string', 'null'] },
            status: { type: 'string' },
            deployedAt: { type: 'string', format: 'date-time' },
          },
          required: ['id', 'environment', 'version'],
        },
        DeploymentCreate: {
          type: 'object',
          properties: {
            serviceId: { type: 'string' },
            environment: { type: 'string', default: 'prod' },
            version: { type: 'string' },
            commitSha: { type: 'string' },
            actor: { type: 'string' },
          },
          required: ['version'],
        },
        Slo: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            target: { type: 'number' },
            windowDays: { type: 'integer' },
          },
          required: ['id', 'name', 'target'],
        },
        WebhookEndpoint: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            eventTypes: { type: 'array', items: { type: 'string' } },
            isActive: { type: 'boolean' },
            consecutiveFailures: { type: 'integer' },
          },
          required: ['id', 'name', 'url', 'eventTypes', 'isActive'],
        },
        WebhookCreate: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            description: { type: 'string' },
            eventTypes: { type: 'array', items: { type: 'string' } },
          },
          required: ['name', 'url', 'eventTypes'],
        },
        WebhookDelivery: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            endpointId: { type: 'string' },
            eventType: { type: 'string' },
            status: { type: 'string' },
            attemptCount: { type: 'integer' },
            responseStatus: { type: ['integer', 'null'] },
          },
        },
        Integration: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            provider: { type: 'string' },
            status: { type: 'string' },
            healthStatus: { type: 'string' },
            lastEventAt: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        ReportGenerate: {
          type: 'object',
          properties: {
            reportType: {
              type: 'string',
              enum: ['RELIABILITY', 'SLA', 'SLO', 'INCIDENT', 'PERFORMANCE', 'SECURITY'],
            },
            frequency: { type: 'string', enum: ['DAILY', 'WEEKLY', 'MONTHLY'] },
            scopeType: { type: 'string', enum: ['ORG', 'TEAM', 'SERVICE_GROUP'] },
            scopeId: { type: 'string' },
            format: { type: 'string', enum: ['JSON', 'HTML', 'CSV', 'PDF'] },
          },
          required: ['reportType', 'frequency'],
        },
        ReportScheduleCreate: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            reportType: {
              type: 'string',
              enum: ['RELIABILITY', 'SLA', 'SLO', 'INCIDENT', 'PERFORMANCE', 'SECURITY'],
            },
            frequency: { type: 'string', enum: ['DAILY', 'WEEKLY', 'MONTHLY'] },
            scopeType: { type: 'string', enum: ['ORG', 'TEAM', 'SERVICE_GROUP'] },
            scopeId: { type: 'string' },
            timezone: { type: 'string', default: 'UTC' },
            recipients: { type: 'array', items: { type: 'string', format: 'email' } },
            format: { type: 'string', enum: ['PDF', 'HTML', 'CSV', 'JSON'], default: 'PDF' },
            retentionDays: { type: 'integer', default: 90 },
          },
          required: ['name', 'reportType', 'frequency', 'recipients'],
        },
      },
    },
  };
}

/**
 * Renders a self-contained interactive OpenAPI 3.1 documentation page.
 * Works completely offline with zero external CDN dependencies.
 */
export function renderOpenApiDocsHtml(specUrl = '/v1/openapi.json') {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>APIWatch Public API v1 — Interactive Docs</title>
  <style>
    :root { --bg: #0f172a; --card: #1e293b; --border: #334155; --text: #f8fafc; --muted: #94a3b8; --accent: #38bdf8; --green: #22c55e; --amber: #f59e0b; --red: #ef4444; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.5; }
    header { padding: 20px 32px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; background: #020617; }
    header h1 { margin: 0; font-size: 20px; }
    .badge { background: rgba(56,189,248,0.15); color: var(--accent); padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    main { max-width: 1120px; margin: 0 auto; padding: 24px 32px; }
    .auth-bar { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 16px; margin-bottom: 24px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
    .auth-bar input { flex: 1; min-width: 240px; padding: 8px 12px; border-radius: 6px; border: 1px solid var(--border); background: #0f172a; color: var(--text); }
    .endpoint { background: var(--card); border: 1px solid var(--border); border-radius: 10px; margin-bottom: 12px; overflow: hidden; }
    .ep-head { padding: 12px 16px; display: flex; align-items: center; gap: 12px; cursor: pointer; }
    .method { font-weight: 700; font-size: 12px; padding: 3px 8px; border-radius: 4px; text-transform: uppercase; min-width: 64px; text-align: center; }
    .GET { background: rgba(34,197,94,0.15); color: var(--green); }
    .POST { background: rgba(56,189,248,0.15); color: var(--accent); }
    .PATCH { background: rgba(245,158,11,0.15); color: var(--amber); }
    .DELETE { background: rgba(239,68,68,0.15); color: var(--red); }
    .ep-path { font-family: monospace; font-size: 14px; font-weight: 600; }
    .ep-summary { color: var(--muted); font-size: 13px; margin-left: auto; }
    .ep-body { padding: 16px; border-top: 1px solid var(--border); display: none; background: #0b1120; }
    .ep-body.open { display: block; }
    textarea, pre { width: 100%; background: #020617; color: #e2e8f0; border: 1px solid var(--border); border-radius: 6px; padding: 10px; font-family: monospace; font-size: 12px; }
    button { background: var(--accent); color: #020617; border: none; border-radius: 6px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
    a { color: var(--accent); }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>APIWatch Public REST API <span class="badge">OpenAPI 3.1.0</span></h1>
    </div>
    <div>
      <a href="${specUrl}" target="_blank">Download openapi.json</a>
    </div>
  </header>
  <main>
    <div class="auth-bar">
      <label for="apiKey"><strong>X-API-Key:</strong></label>
      <input id="apiKey" type="password" placeholder="ak_live_..." />
      <span style="color: var(--muted); font-size: 13px;">Interactive Explorer — click any endpoint to test</span>
    </div>
    <div id="endpoints">Loading OpenAPI 3.1 specification...</div>
  </main>
  <script>
    (async function () {
      const container = document.getElementById('endpoints');
      try {
        const res = await fetch('${specUrl}');
        const spec = await res.json();
        container.innerHTML = '';
        for (const [path, ops] of Object.entries(spec.paths || {})) {
          for (const [method, op] of Object.entries(ops)) {
            const card = document.createElement('div');
            card.className = 'endpoint';
            const upper = method.toUpperCase();
            card.innerHTML =
              '<div class="ep-head">' +
                '<span class="method ' + upper + '">' + upper + '</span>' +
                '<span class="ep-path">/v1' + path + '</span>' +
                '<span class="ep-summary">' + (op.summary || '') + '</span>' +
              '</div>' +
              '<div class="ep-body">' +
                '<p style="margin-top:0;color:#94a3b8;font-size:13px;">Operation ID: <code>' + (op.operationId || '') + '</code></p>' +
                (upper === 'POST' || upper === 'PATCH' ? '<textarea rows="4" placeholder="JSON body">{}</textarea><br/><br/>' : '') +
                '<button type="button">Try it out</button>' +
                '<pre style="margin-top:12px;display:none;"></pre>' +
              '</div>';
            const head = card.querySelector('.ep-head');
            const body = card.querySelector('.ep-body');
            const btn = card.querySelector('button');
            const out = card.querySelector('pre');
            const ta = card.querySelector('textarea');
            head.addEventListener('click', () => body.classList.toggle('open'));
            btn.addEventListener('click', async () => {
              const apiKey = document.getElementById('apiKey').value.trim();
              const headers = { 'Content-Type': 'application/json' };
              if (apiKey) headers['X-API-Key'] = apiKey;
              const opts = { method: upper, headers };
              if (ta) opts.body = ta.value;
              const r = await fetch('/v1' + path, opts);
              const txt = await r.text();
              out.style.display = 'block';
              out.textContent = 'HTTP ' + r.status + '\\n' + txt;
            });
            container.appendChild(card);
          }
        }
      } catch (e) {
        container.textContent = 'Failed to load OpenAPI spec: ' + e.message;
      }
    })();
  </script>
</body>
</html>`;
}
