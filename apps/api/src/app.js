import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env, NotFoundError, pinoRedactionSerializer } from '@apiwatch/shared';
import { logger } from './config/logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createOrgRouter, createInviteAcceptRouter } from './routes/org.routes.js';
import { createAuditRouter } from './routes/audit.routes.js';
import { createServiceRouter } from './routes/service.routes.js';
import { createServiceGroupRouter } from './routes/service-group.routes.js';
import { createIncidentRouter } from './routes/incident.routes.js';
import { createEventsRouter } from './routes/events.routes.js';
import { createAlertRouter } from './routes/alert.routes.js';
import { createAlertingRouter } from './routes/alerting.routes.js';
import { createAnalyticsRouter } from './routes/analytics.routes.js';
import { createProbeRouter } from './routes/probe.routes.js';
import { createDomainVerificationRouter } from './routes/domain-verification.routes.js';
import { createSecurityEventRouter } from './routes/security-event.routes.js';
import { createWorkflowRouter } from './routes/workflow.routes.js';
import { createStudioRouter } from './routes/studio.routes.js';
import { createSloRouter } from './routes/slo.routes.js';
import { createAnomalyRouter } from './routes/anomaly.routes.js';
import { createStatusPageRouter } from './routes/status-page.routes.js';
import { createPublicStatusRouter } from './routes/public-status-page.routes.js';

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

  // Attach Request ID middleware first
  app.use(requestIdMiddleware);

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
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN || 'http://localhost:5173',
      credentials: true, // enable httpOnly cookies across origins
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Request-Id',
        'X-Organization-Id',
        'X-CSRF-Token',
      ],
      exposedHeaders: ['X-Request-Id'],
    })
  );

  // Cookie and Body Parsing
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Health and Readiness endpoints (mounted at root and API_PREFIX)
  const healthRouter = createHealthRouter(options);
  app.use('/', healthRouter);
  if (env.API_PREFIX && env.API_PREFIX !== '/') {
    app.use(env.API_PREFIX, healthRouter);
  }

  // Auth, Org, Invite, and Audit Feature Routes
  const authRouter = createAuthRouter(options);
  const orgRouter = createOrgRouter(options);
  const inviteAcceptRouter = createInviteAcceptRouter(options);
  const auditRouter = createAuditRouter(options);
  const serviceRouter = createServiceRouter(options);
  const serviceGroupRouter = createServiceGroupRouter(options);
  const incidentRouter = createIncidentRouter(options);
  const eventsRouter = createEventsRouter(options);
  const alertRouter = createAlertRouter(options);
  const alertingRouter = createAlertingRouter(options);
  const analyticsRouter = createAnalyticsRouter(options);
  const probeRouter = createProbeRouter(options);
  const domainVerificationRouter = createDomainVerificationRouter(options);
  const securityEventRouter = createSecurityEventRouter(options);
  const workflowRouter = createWorkflowRouter(options);
  const studioRouter = createStudioRouter(options);
  const sloRouter = createSloRouter(options);
  const anomalyRouter = createAnomalyRouter(options);
  const statusPageRouter = createStatusPageRouter(options);
  const publicStatusRouter = createPublicStatusRouter(options);

  const prefix = env.API_PREFIX || '/api/v1';

  // Mount with API_PREFIX
  app.use(`${prefix}/auth`, authRouter);
  app.use(`${prefix}/events`, eventsRouter);
  app.use(`${prefix}/orgs/:organizationId/events`, eventsRouter);
  app.use(`${prefix}/orgs/events`, eventsRouter);
  app.use(`${prefix}/alerts`, alertRouter);
  app.use(`${prefix}/alert-channels`, alertRouter);
  app.use(`${prefix}/alert-rules`, alertRouter);
  app.use(`${prefix}/orgs/:organizationId/alerts`, alertRouter);
  app.use(`${prefix}/orgs/:organizationId/alert-channels`, alertRouter);
  app.use(`${prefix}/orgs/:organizationId/alert-rules`, alertRouter);
  app.use(`${prefix}/alerting`, alertingRouter);
  app.use(`${prefix}/orgs/:organizationId/alerting`, alertingRouter);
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
  app.use(`${prefix}/orgs/:organizationId/service-groups`, serviceGroupRouter);
  app.use(`${prefix}/orgs/service-groups`, serviceGroupRouter);
  app.use(`${prefix}/service-groups`, serviceGroupRouter);
  app.use(`${prefix}/orgs/:organizationId/incidents`, incidentRouter);
  app.use(`${prefix}/orgs/incidents`, incidentRouter);
  app.use(`${prefix}/incidents`, incidentRouter);
  app.use(`${prefix}/orgs`, orgRouter);
  app.use(`${prefix}/invites`, inviteAcceptRouter);

  // Also mount without prefix for convenience
  if (prefix !== '') {
    app.use('/auth', authRouter);
    app.use('/events', eventsRouter);
    app.use('/orgs/:organizationId/events', eventsRouter);
    app.use('/alerts', alertRouter);
    app.use('/alert-channels', alertRouter);
    app.use('/alert-rules', alertRouter);
    app.use('/orgs/:organizationId/alerts', alertRouter);
    app.use('/orgs/:organizationId/alert-channels', alertRouter);
    app.use('/orgs/:organizationId/alert-rules', alertRouter);
    app.use('/alerting', alertingRouter);
    app.use('/orgs/:organizationId/alerting', alertingRouter);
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
    app.use('/orgs/:organizationId/service-groups', serviceGroupRouter);
    app.use('/orgs/service-groups', serviceGroupRouter);
    app.use('/service-groups', serviceGroupRouter);
    app.use('/orgs/:organizationId/incidents', incidentRouter);
    app.use('/orgs/incidents', incidentRouter);
    app.use('/incidents', incidentRouter);
    app.use('/orgs', orgRouter);
    app.use('/invites', inviteAcceptRouter);
  }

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
