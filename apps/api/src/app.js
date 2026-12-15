import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import {
  createServiceMetrics,
  env,
  httpMetricsMiddleware,
  NotFoundError,
  pinoRedactionSerializer,
  setActiveMetrics,
} from '@apiwatch/shared';
import { setSsrfBlockListener } from '@apiwatch/ssrf-guard';
import { logger } from './config/logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createOrgRouter, createInviteAcceptRouter } from './routes/org.routes.js';
import { createOrgGovernanceRouter } from './routes/org-governance.routes.js';
import { createAuditRouter } from './routes/audit.routes.js';
import { createServiceRouter } from './routes/service.routes.js';
import { createServiceGroupRouter } from './routes/service-group.routes.js';
import { createDependencyRouter } from './routes/dependency.routes.js';
import { createIncidentRouter } from './routes/incident.routes.js';
import { createCustomerRouter } from './routes/customer.routes.js';
import { createEventsRouter } from './routes/events.routes.js';
import { createAlertRouter } from './routes/alert.routes.js';
import { createAlertingRouter } from './routes/alerting.routes.js';
import {
  createAlertRuleBacktestRouter,
  createIncidentConfigBacktestRouter,
} from './routes/backtest.routes.js';
import { createAnalyticsRouter } from './routes/analytics.routes.js';
import { createProbeRouter } from './routes/probe.routes.js';
import { createDomainVerificationRouter } from './routes/domain-verification.routes.js';
import { createSecurityEventRouter } from './routes/security-event.routes.js';
import { createWorkflowRouter } from './routes/workflow.routes.js';
import { createBrowserMonitorRouter } from './routes/browser-monitor.routes.js';
import { createStudioRouter } from './routes/studio.routes.js';
import { createSloRouter } from './routes/slo.routes.js';
import { createAnomalyRouter } from './routes/anomaly.routes.js';
import { createStatusPageRouter } from './routes/status-page.routes.js';
import { createPublicStatusRouter } from './routes/public-status-page.routes.js';
import {
  createDeploymentRouter,
  createDeploymentWebhookRouter,
} from './routes/deployment.routes.js';
import { createDeployGateRouter } from './routes/deploy-gate.routes.js';
import { createTelemetryRouter } from './routes/telemetry.routes.js';
import { createInfrastructureRouter } from './routes/infrastructure.routes.js';
import { createAiRouter } from './routes/ai.routes.js';
import { createV1Router } from './v1/router.js';
import { createAutomationRouter } from './routes/automation.routes.js';
import { createDashboardRouter, createPublicDashboardRouter } from './routes/dashboard.routes.js';
import { createSearchRouter } from './routes/search.routes.js';
import { createNotificationRouter } from './routes/notification.routes.js';
import { createPreferencesRouter } from './routes/preferences.routes.js';
import { createPostmortemRouter } from './routes/postmortem.routes.js';
import { createInsightsRouter } from './routes/insights.routes.js';
import { createSlackRouter } from './routes/slack.routes.js';
import { createBillingUsageRouter } from './routes/billing-usage.routes.js';
import { createFeatureFlagsRouter } from './routes/feature-flags.routes.js';
import { createPlatformAdminRouter } from './routes/platform-admin.routes.js';
import { createRunbookRouter } from './routes/runbook.routes.js';
import { createPushRouter } from './routes/push.routes.js';

/**
 * Creates and configures the Express application instance.
 * @param {object} [options]
 * @param {any} [options.db]
 * @param {any} [options.redis]
 * @param {any} [options.logger]
 * @param {any} [options.vault]
 * @param {any} [options.auditService]
 * @returns {express.Express}
 */
export function createApp(options = {}) {
  const app = express();
  const appLogger = options.logger || logger;
  const apiMetrics = options.metrics || createServiceMetrics('apiwatch-api');
  setActiveMetrics(apiMetrics);
  setSsrfBlockListener((code) => {
    apiMetrics.ssrfBlocksTotal.inc({ reason: code || 'SSRF_BLOCKED' });
  });
  app.metrics = apiMetrics;

  // Attach Request ID middleware first
  app.use(requestIdMiddleware);
  app.use(httpMetricsMiddleware(apiMetrics));

  // Request logging with Pino HTTP and strict redaction serializer
  app.use(
    pinoHttp({
      logger: appLogger,
      genReqId: (req) => req.id,
      autoLogging: {
        ignore: (req) => req.url === '/health', // Keep liveness probe out of noisy logs
      },
      customLogLevel: (req, res, err) => {
        if (res.statusCode >= 500 || err) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      serializers: {
        req: pinoRedactionSerializer.req,
        res: pinoRedactionSerializer.res,
        err: pinoRedactionSerializer.err,
      },
    })
  );

  // Security headers & CORS
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          fontSrc: ["'self'", 'https:', 'data:'],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          imgSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
          upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
        },
      },
    })
  );

  const corsOrigins = String(env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (corsOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true, // enable httpOnly cookies across origins
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-API-Key',
        'X-Request-Id',
        'X-Organization-Id',
        'X-CSRF-Token',
        'Idempotency-Key',
        'If-None-Match',
        'If-Match',
      ],
      exposedHeaders: [
        'X-Request-Id',
        'ETag',
        'Idempotent-Replayed',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset',
        'RateLimit-Limit',
        'RateLimit-Remaining',
        'RateLimit-Reset',
        'X-Quota-Limit',
        'X-Quota-Remaining',
        'X-Quota-Usage-Percent',
        'X-Quota-Warning',
        'X-Quota-Grace-Period',
        'X-Plan-Code',
      ],
    })
  );

  // Cookie and Body Parsing
  app.use(cookieParser());
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(
    express.urlencoded({
      extended: true,
      limit: '1mb',
      verify: (req, _res, buf) => {
        if (!req.rawBody) req.rawBody = buf;
      },
    })
  );

  // Health, Readiness, and Metrics endpoints (mounted at root and API_PREFIX)
  const healthRouter = createHealthRouter({ ...options, metrics: apiMetrics });
  app.use('/', healthRouter);
  if (env.API_PREFIX && env.API_PREFIX !== '/') {
    app.use(env.API_PREFIX, healthRouter);
  }

  // RFC 9116 security.txt
  app.get('/.well-known/security.txt', (_req, res) => {
    res
      .type('text/plain; charset=utf-8')
      .status(200)
      .send(
        [
          'Contact: mailto:security@apiwatch.io',
          'Expires: 2027-12-31T23:59:59Z',
          'Preferred-Languages: en',
          'Canonical: https://apiwatch.io/.well-known/security.txt',
          'Policy: https://apiwatch.io/docs/security',
        ].join('\n') + '\n'
      );
  });

  // Auth, Org, Invite, and Audit Feature Routes
  const authRouter = createAuthRouter(options);
  const orgRouter = createOrgRouter(options);
  const orgGovernanceRouter = createOrgGovernanceRouter(options);
  const inviteAcceptRouter = createInviteAcceptRouter(options);
  const auditRouter = createAuditRouter(options);
  const serviceRouter = createServiceRouter(options);
  const serviceGroupRouter = createServiceGroupRouter(options);
  const dependencyRouter = createDependencyRouter(options);
  const incidentRouter = createIncidentRouter(options);
  const customerRouter = createCustomerRouter(options);
  const eventsRouter = createEventsRouter(options);
  const alertRouter = createAlertRouter(options);
  const alertingRouter = createAlertingRouter(options);
  const alertRuleBacktestRouter = createAlertRuleBacktestRouter(options);
  const incidentConfigBacktestRouter = createIncidentConfigBacktestRouter(options);
  const analyticsRouter = createAnalyticsRouter(options);
  const probeRouter = createProbeRouter(options);
  const domainVerificationRouter = createDomainVerificationRouter(options);
  const securityEventRouter = createSecurityEventRouter(options);
  const workflowRouter = createWorkflowRouter(options);
  const browserMonitorRouter = createBrowserMonitorRouter(options);
  const studioRouter = createStudioRouter(options);
  const sloRouter = createSloRouter(options);
  const anomalyRouter = createAnomalyRouter(options);
  const statusPageRouter = createStatusPageRouter(options);
  const publicStatusRouter = createPublicStatusRouter(options);
  const deploymentRouter = createDeploymentRouter(options);
  const deploymentWebhookRouter = createDeploymentWebhookRouter(options);
  const deployGateRouter = createDeployGateRouter(options);
  const aiRouter = createAiRouter(options);
  const telemetryRouter = createTelemetryRouter(options);
  const infrastructureRouter = createInfrastructureRouter(options);
  const automationRouter = createAutomationRouter(options);
  const dashboardRouter = createDashboardRouter(options);
  const publicDashboardRouter = createPublicDashboardRouter(options);
  const searchRouter = createSearchRouter(options);
  const notificationRouter = createNotificationRouter(options);
  const preferencesRouter = createPreferencesRouter(options);
  const postmortemRouter = createPostmortemRouter(options);
  const insightsRouter = createInsightsRouter(options);
  const slackRouter = createSlackRouter(options);
  const billingUsageRouter = createBillingUsageRouter(options);
  const featureFlagsRouter = createFeatureFlagsRouter(options);
  const platformAdminRouter = createPlatformAdminRouter(options);
  const runbookRouter = createRunbookRouter(options);
  const pushRouter = createPushRouter(options);

  const prefix = env.API_PREFIX || '/api/v1';

  // Mount with API_PREFIX
  app.use(`${prefix}`, billingUsageRouter);
  app.use(`${prefix}`, featureFlagsRouter);
  app.use(`${prefix}/admin`, platformAdminRouter);
  app.use(`${prefix}/auth`, authRouter);
  app.use(`${prefix}/automations`, automationRouter);
  app.use(`${prefix}/orgs/:organizationId/automations`, automationRouter);
  app.use(`${prefix}/telemetry`, telemetryRouter);
  app.use(`${prefix}/orgs/:organizationId/telemetry`, telemetryRouter);
  app.use(`${prefix}/infrastructure`, infrastructureRouter);
  app.use(`${prefix}/orgs/:organizationId/infrastructure`, infrastructureRouter);
  app.use(`${prefix}/events`, eventsRouter);
  app.use(`${prefix}/orgs/:organizationId/events`, eventsRouter);
  app.use(`${prefix}/orgs/events`, eventsRouter);
  app.use(`${prefix}/alerts`, alertRouter);
  app.use(`${prefix}/alert-channels`, alertRouter);
  app.use(`${prefix}/alert-rules`, alertRuleBacktestRouter, alertRouter);
  app.use(`${prefix}/orgs/:organizationId/alerts`, alertRouter);
  app.use(`${prefix}/orgs/:organizationId/alert-channels`, alertRouter);
  app.use(`${prefix}/orgs/:organizationId/alert-rules`, alertRuleBacktestRouter, alertRouter);
  app.use(`${prefix}/alerting`, alertRuleBacktestRouter, alertingRouter);
  app.use(`${prefix}/orgs/:organizationId/alerting`, alertRuleBacktestRouter, alertingRouter);
  app.use(`${prefix}/incident-config`, incidentConfigBacktestRouter);
  app.use(`${prefix}/orgs/:organizationId/incident-config`, incidentConfigBacktestRouter);
  app.use(`${prefix}/analytics`, analyticsRouter);
  app.use(`${prefix}/orgs/:organizationId/analytics`, analyticsRouter);
  app.use(`${prefix}/probes`, probeRouter);
  app.use(`${prefix}/probe-regions`, probeRouter);
  app.use(`${prefix}/domains`, domainVerificationRouter);
  app.use(`${prefix}/orgs/:organizationId/domains`, domainVerificationRouter);
  app.use(`${prefix}/orgs/domains`, domainVerificationRouter);
  app.use(`${prefix}/security-events`, securityEventRouter);
  app.use(`${prefix}/orgs/:organizationId/security-events`, securityEventRouter);
  app.use(`${prefix}/orgs/security-events`, securityEventRouter);
  app.use(`${prefix}/workflows`, workflowRouter);
  app.use(`${prefix}/orgs/:organizationId/workflows`, workflowRouter);
  app.use(`${prefix}/orgs/workflows`, workflowRouter);
  app.use(`${prefix}/browser-monitors`, browserMonitorRouter);
  app.use(`${prefix}/orgs/:organizationId/browser-monitors`, browserMonitorRouter);
  app.use(`${prefix}/orgs/browser-monitors`, browserMonitorRouter);
  app.use(`${prefix}/studio`, studioRouter);
  app.use(`${prefix}/orgs/:organizationId/studio`, studioRouter);
  app.use(`${prefix}/orgs/studio`, studioRouter);
  app.use(`${prefix}/slos`, sloRouter);
  app.use(`${prefix}/orgs/:organizationId/slos`, sloRouter);
  app.use(`${prefix}/orgs/slos`, sloRouter);
  app.use(`${prefix}/anomalies`, anomalyRouter);
  app.use(`${prefix}/orgs/:organizationId/anomalies`, anomalyRouter);
  app.use(`${prefix}/orgs/anomalies`, anomalyRouter);
  app.use(`${prefix}/public/status`, publicStatusRouter);
  app.use(`${prefix}/status-pages`, statusPageRouter);
  app.use(`${prefix}/orgs/:organizationId/status-pages`, statusPageRouter);
  app.use(`${prefix}/orgs/status-pages`, statusPageRouter);
  app.use(`${prefix}/orgs/:organizationId/audit-logs`, auditRouter);
  app.use(`${prefix}/orgs/audit-logs`, auditRouter);
  app.use(`${prefix}/orgs/:organizationId/services`, serviceRouter);
  app.use(`${prefix}/orgs/services`, serviceRouter);
  app.use(`${prefix}/services`, serviceRouter);
  app.use(`${prefix}/orgs/:organizationId/dependencies`, dependencyRouter);
  app.use(`${prefix}/orgs/dependencies`, dependencyRouter);
  app.use(`${prefix}/dependencies`, dependencyRouter);
  app.use(`${prefix}/orgs/:organizationId/service-groups`, serviceGroupRouter);
  app.use(`${prefix}/orgs/service-groups`, serviceGroupRouter);
  app.use(`${prefix}/service-groups`, serviceGroupRouter);
  app.use(`${prefix}/orgs/:organizationId/incidents`, incidentRouter);
  app.use(`${prefix}/orgs/incidents`, incidentRouter);
  app.use(`${prefix}/incidents`, incidentRouter);
  app.use(`${prefix}/orgs/:organizationId/customers`, customerRouter);
  app.use(`${prefix}/orgs/customers`, customerRouter);
  app.use(`${prefix}/customers`, customerRouter);
  app.use(`${prefix}/orgs/:organizationId/ai`, aiRouter);
  app.use(`${prefix}/orgs/ai`, aiRouter);
  app.use(`${prefix}/ai`, aiRouter);
  app.use(`${prefix}/deployments`, deploymentRouter);
  app.use(`${prefix}/orgs/:organizationId/deployments`, deploymentRouter);
  app.use(`${prefix}/orgs/deployments`, deploymentRouter);
  app.use(`${prefix}/deploy-gate`, deployGateRouter);
  app.use(`${prefix}/orgs/:organizationId/deploy-gate`, deployGateRouter);
  app.use(`${prefix}/orgs/deploy-gate`, deployGateRouter);
  app.use(`${prefix}/hooks/deployments`, deploymentWebhookRouter);
  app.use('/hooks/deployments', deploymentWebhookRouter);
  app.use(`${prefix}/orgs`, orgGovernanceRouter);
  app.use(`${prefix}/orgs`, orgRouter);
  app.use(`${prefix}/invites`, inviteAcceptRouter);
  app.use(`${prefix}/dashboards`, dashboardRouter);
  app.use(`${prefix}/orgs/:organizationId/dashboards`, dashboardRouter);
  app.use(`${prefix}/public/dashboards`, publicDashboardRouter);
  app.use(`${prefix}/search`, searchRouter);
  app.use(`${prefix}/orgs/:organizationId/search`, searchRouter);
  app.use(`${prefix}/notifications`, notificationRouter);
  app.use(`${prefix}/orgs/:organizationId/notifications`, notificationRouter);
  app.use(`${prefix}/preferences`, preferencesRouter);
  app.use(`${prefix}/push`, pushRouter);
  app.use(`${prefix}/orgs/:organizationId/push`, pushRouter);
  app.use(`${prefix}/postmortems`, postmortemRouter);
  app.use(`${prefix}/orgs/:organizationId/postmortems`, postmortemRouter);
  app.use(`${prefix}/runbooks`, runbookRouter);
  app.use(`${prefix}/orgs/:organizationId/runbooks`, runbookRouter);
  app.use(`${prefix}/insights`, insightsRouter);
  app.use(`${prefix}/orgs/:organizationId/insights`, insightsRouter);
  app.use(`${prefix}/integrations/slack`, slackRouter);
  app.use('/integrations/slack', slackRouter);

  // Also mount without prefix for convenience
  if (prefix !== '') {
    app.use('/auth', authRouter);
    app.use('/events', eventsRouter);
    app.use('/orgs/:organizationId/events', eventsRouter);
    app.use('/alerts', alertRouter);
    app.use('/alert-channels', alertRouter);
    app.use('/alert-rules', alertRuleBacktestRouter, alertRouter);
    app.use('/orgs/:organizationId/alerts', alertRouter);
    app.use('/orgs/:organizationId/alert-channels', alertRouter);
    app.use('/orgs/:organizationId/alert-rules', alertRuleBacktestRouter, alertRouter);
    app.use('/alerting', alertRuleBacktestRouter, alertingRouter);
    app.use('/orgs/:organizationId/alerting', alertRuleBacktestRouter, alertingRouter);
    app.use('/incident-config', incidentConfigBacktestRouter);
    app.use('/orgs/:organizationId/incident-config', incidentConfigBacktestRouter);
    app.use('/analytics', analyticsRouter);
    app.use('/orgs/:organizationId/analytics', analyticsRouter);
    app.use('/probes', probeRouter);
    app.use('/probe-regions', probeRouter);
    app.use('/domains', domainVerificationRouter);
    app.use('/orgs/:organizationId/domains', domainVerificationRouter);
    app.use('/security-events', securityEventRouter);
    app.use('/orgs/:organizationId/security-events', securityEventRouter);
    app.use('/workflows', workflowRouter);
    app.use('/orgs/:organizationId/workflows', workflowRouter);
    app.use('/browser-monitors', browserMonitorRouter);
    app.use('/orgs/:organizationId/browser-monitors', browserMonitorRouter);
    app.use('/studio', studioRouter);
    app.use('/orgs/:organizationId/studio', studioRouter);
    app.use('/slos', sloRouter);
    app.use('/orgs/:organizationId/slos', sloRouter);
    app.use('/anomalies', anomalyRouter);
    app.use('/orgs/:organizationId/anomalies', anomalyRouter);
    app.use('/public/status', publicStatusRouter);
    app.use('/status-pages', statusPageRouter);
    app.use('/orgs/:organizationId/status-pages', statusPageRouter);
    app.use('/orgs/:organizationId/audit-logs', auditRouter);
    app.use('/orgs/audit-logs', auditRouter);
    app.use('/orgs/:organizationId/services', serviceRouter);
    app.use('/orgs/services', serviceRouter);
    app.use('/services', serviceRouter);
    app.use('/orgs/:organizationId/ai', aiRouter);
    app.use('/orgs/ai', aiRouter);
    app.use('/ai', aiRouter);
    app.use('/orgs/:organizationId/dependencies', dependencyRouter);
    app.use('/orgs/dependencies', dependencyRouter);
    app.use('/dependencies', dependencyRouter);
    app.use('/orgs/:organizationId/service-groups', serviceGroupRouter);
    app.use('/orgs/service-groups', serviceGroupRouter);
    app.use('/service-groups', serviceGroupRouter);
    app.use('/orgs/:organizationId/incidents', incidentRouter);
    app.use('/orgs/incidents', incidentRouter);
    app.use('/incidents', incidentRouter);
    app.use('/orgs/:organizationId/customers', customerRouter);
    app.use('/orgs/customers', customerRouter);
    app.use('/customers', customerRouter);
    app.use('/deployments', deploymentRouter);
    app.use('/orgs/:organizationId/deployments', deploymentRouter);
    app.use('/orgs', orgRouter);
    app.use('/invites', inviteAcceptRouter);
    app.use('/dashboards', dashboardRouter);
    app.use('/orgs/:organizationId/dashboards', dashboardRouter);
    app.use('/public/dashboards', publicDashboardRouter);
    app.use('/search', searchRouter);
    app.use('/orgs/:organizationId/search', searchRouter);
    app.use('/notifications', notificationRouter);
    app.use('/orgs/:organizationId/notifications', notificationRouter);
    app.use('/preferences', preferencesRouter);
    app.use('/postmortems', postmortemRouter);
    app.use('/orgs/:organizationId/postmortems', postmortemRouter);
    app.use('/insights', insightsRouter);
    app.use('/orgs/:organizationId/insights', insightsRouter);
  }

  // Public REST API v1 (OpenAPI 3.1, scopes, cursor pagination, Idempotency-Key, ETags, RFC 7807)
  const v1Router = createV1Router(options);
  app.use('/v1', v1Router);

  // Full OpenAPI 3.1 specification & interactive docs generated from routes + Zod schemas
  let cachedFullSpec = null;
  app.get('/openapi.json', async (_req, res, next) => {
    try {
      if (!cachedFullSpec) {
        const { buildFullOpenApiSpec } = await import('./openapi/spec.js');
        cachedFullSpec = buildFullOpenApiSpec(app);
      }
      res.status(200).json(cachedFullSpec);
    } catch (err) {
      next(err);
    }
  });
  app.get('/docs', async (_req, res, next) => {
    try {
      const { renderOpenApiDocsHtml } = await import('./openapi/spec.js');
      res.type('text/html; charset=utf-8').status(200).send(renderOpenApiDocsHtml('/openapi.json'));
    } catch (err) {
      next(err);
    }
  });

  // 404 Handler
  app.use((req, _res, next) => {
    next(new NotFoundError(`Route ${req.method} ${req.originalUrl} not found`));
  });

  // Centralized Error Handler (guaranteed no stack leak)
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;
