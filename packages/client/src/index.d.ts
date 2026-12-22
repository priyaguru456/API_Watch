// Auto-generated from OpenAPI 3.1.0 (APIWatch Platform & Internal REST API v1.0.0)
// Do not edit manually; run `node scripts/generate-client.js`

export type IsoDateTime = string;

export interface StandardError {
  success: boolean;
  error: string;
  message?: string;
  code?: string;
  details?: unknown;
  requestId?: string;
  timestamp?: IsoDateTime;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  requestId?: string;
}

export interface OffsetPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Pagination {
  nextCursor: string | null;
  hasMore: boolean;
  limit: number;
}

export interface Service {
  id: string;
  organizationId: string;
  name: string;
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
  environment: string;
  status: 'ACTIVE' | 'PAUSED' | 'DEGRADED' | 'DOWN';
  interval?: number;
  intervalSeconds?: number;
  timeout?: number;
  timeoutSeconds?: number;
  timeoutMs?: number;
  isPaused?: boolean;
  hasCredentials?: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface ServiceCreate {
  name: string;
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
  environment?: string;
  intervalSeconds?: number;
  timeoutMs?: number;
  groupId?: string | null;
}

export interface ServiceUpdate {
  name?: string;
  url?: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
  environment?: string;
  intervalSeconds?: number;
  timeoutMs?: number;
  isPaused?: boolean;
}

export interface Incident {
  id: string;
  organizationId: string;
  serviceId?: string | null;
  title: string;
  description?: string | null;
  status:
    | 'OPEN'
    | 'DETECTED'
    | 'ACKNOWLEDGED'
    | 'INVESTIGATING'
    | 'IDENTIFIED'
    | 'MITIGATING'
    | 'MONITORING'
    | 'RESOLVED';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'SEV1' | 'SEV2' | 'SEV3' | 'SEV4';
  startedAt?: IsoDateTime;
  acknowledgedAt?: unknown;
  resolvedAt?: unknown;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface Deployment {
  id: string;
  organizationId: string;
  serviceId?: string | null;
  environment: string;
  version: string;
  commitSha?: string | null;
  actor?: string | null;
  status: string;
  deployedAt: IsoDateTime;
}

export interface DeploymentCreate {
  serviceId?: string | null;
  environment?: string;
  version: string;
  commitSha?: string | null;
  actor?: string | null;
  status?: string;
}

export interface Slo {
  id: string;
  organizationId: string;
  serviceId?: string | null;
  name: string;
  targetPercentage: number;
  windowDays: number;
  createdAt: IsoDateTime;
}

export interface WebhookEndpoint {
  id: string;
  organizationId: string;
  name: string;
  url: string;
  description?: string | null;
  eventTypes: Array<string>;
  isActive: boolean;
  createdAt: IsoDateTime;
}

export interface WebhookCreate {
  name: string;
  url: string;
  description?: string | null;
  eventTypes: Array<string>;
}

export interface WebhookDelivery {
  id: string;
  webhookEndpointId: string;
  eventType: string;
  status: 'PENDING' | 'DELIVERED' | 'FAILED';
  httpStatus?: number | null;
  attemptCount: number;
  createdAt: IsoDateTime;
}

export interface Integration {
  id: string;
  organizationId: string;
  provider: string;
  name: string;
  status: string;
  createdAt: IsoDateTime;
}

export interface ReportRun {
  id: string;
  organizationId: string;
  reportType: 'RELIABILITY' | 'SLA' | 'SLO' | 'INCIDENT' | 'PERFORMANCE' | 'SECURITY';
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  scopeType: 'ORG' | 'SERVICE' | 'GROUP';
  format: 'JSON' | 'CSV' | 'HTML' | 'PDF';
  status: string;
  createdAt: IsoDateTime;
}

export interface ReportGenerate {
  reportType?: 'RELIABILITY' | 'SLA' | 'SLO' | 'INCIDENT' | 'PERFORMANCE' | 'SECURITY';
  frequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  scopeType?: 'ORG' | 'SERVICE' | 'GROUP';
  scopeId?: string | null;
  format?: 'JSON' | 'CSV' | 'HTML' | 'PDF';
  retentionDays?: number;
  periodStart?: string;
  periodEnd?: string;
}

export interface ReportSchedule {
  id: string;
  organizationId: string;
  name: string;
  reportType: 'RELIABILITY' | 'SLA' | 'SLO' | 'INCIDENT' | 'PERFORMANCE' | 'SECURITY';
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  format: 'JSON' | 'CSV' | 'HTML' | 'PDF';
  timezone: string;
  recipients: Array<string>;
  isActive: boolean;
  nextRunAt?: unknown;
}

export interface ReportScheduleCreate {
  name: string;
  reportType?: 'RELIABILITY' | 'SLA' | 'SLO' | 'INCIDENT' | 'PERFORMANCE' | 'SECURITY';
  frequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  scopeType?: 'ORG' | 'SERVICE' | 'GROUP';
  scopeId?: string | null;
  format?: 'JSON' | 'CSV' | 'HTML' | 'PDF';
  timezone?: string;
  recipients: Array<string>;
  retentionDays?: number;
  isActive?: boolean;
}

export interface HealthResponse {
  status: 'healthy' | 'unhealthy';
  service: string;
  uptime: number;
  timestamp: IsoDateTime;
}

export interface ReadyResponse {
  status: 'ready' | 'unhealthy';
  checks: {
    database: {
      status: 'healthy' | 'unhealthy';
      latencyMs: number;
      error?: string;
    };
    redis: {
      status: 'healthy' | 'unhealthy';
      latencyMs: number;
      error?: string;
    };
  };
  timestamp: IsoDateTime;
}

export interface ClientOptions {
  baseUrl: string;
  apiKey?: string;
  bearerToken?: string;
  fetch?: typeof globalThis.fetch;
}

export interface RequestOptions {
  idempotencyKey?: string;
  ifNoneMatch?: string;
  ifMatch?: string;
  headers?: Record<string, string>;
}

export class APIWatchProblemError extends Error {
  status: number;
  problem: ProblemDetails;
  constructor(problem: ProblemDetails);
}

export class APIWatchClient {
  constructor(options: ClientOptions);
  listServices(
    params?: { cursor?: string; limit?: number; environment?: string; status?: string },
    opts?: RequestOptions
  ): Promise<{ data: Service[]; pagination: Pagination }>;
  createService(body: ServiceCreate, opts?: RequestOptions): Promise<{ data: Service }>;
  getService(id: string, opts?: RequestOptions): Promise<{ data: Service }>;
  updateService(id: string, body: ServiceUpdate, opts?: RequestOptions): Promise<{ data: Service }>;
  deleteService(id: string, opts?: RequestOptions): Promise<{ deleted: boolean; id: string }>;
  listIncidents(
    params?: { cursor?: string; limit?: number; status?: string; severity?: string },
    opts?: RequestOptions
  ): Promise<{ data: Incident[]; pagination: Pagination }>;
  getIncident(id: string, opts?: RequestOptions): Promise<{ data: Incident }>;
  acknowledgeIncident(id: string, opts?: RequestOptions): Promise<{ data: Incident }>;
  resolveIncident(id: string, opts?: RequestOptions): Promise<{ data: Incident }>;
  listDeployments(
    params?: { cursor?: string; limit?: number; serviceId?: string },
    opts?: RequestOptions
  ): Promise<{ data: Deployment[]; pagination: Pagination }>;
  createDeployment(body: DeploymentCreate, opts?: RequestOptions): Promise<{ data: Deployment }>;
  listSlos(
    params?: { cursor?: string; limit?: number },
    opts?: RequestOptions
  ): Promise<{ data: Slo[]; pagination: Pagination }>;
  getAnalyticsAvailability(
    params?: { range?: string; serviceId?: string },
    opts?: RequestOptions
  ): Promise<{ data: Record<string, unknown> }>;
  listWebhooks(
    params?: { cursor?: string; limit?: number },
    opts?: RequestOptions
  ): Promise<{ data: WebhookEndpoint[]; pagination: Pagination }>;
  createWebhook(
    body: WebhookCreate,
    opts?: RequestOptions
  ): Promise<{ data: WebhookEndpoint; signingSecret: string }>;
  rotateWebhookSecret(
    id: string,
    body?: { retireSecondary?: boolean },
    opts?: RequestOptions
  ): Promise<{ data: Record<string, unknown> }>;
  listWebhookDeliveries(
    id: string,
    params?: { cursor?: string; limit?: number },
    opts?: RequestOptions
  ): Promise<{ data: WebhookDelivery[]; pagination: Pagination }>;
  replayWebhookDelivery(
    id: string,
    deliveryId: string,
    opts?: RequestOptions
  ): Promise<{ data: WebhookDelivery }>;
  listIntegrations(opts?: RequestOptions): Promise<{ data: Integration[] }>;
  generateReport(body: ReportGenerate, opts?: RequestOptions): Promise<{ data: ReportRun }>;
  listReports(
    params?: { cursor?: string; limit?: number },
    opts?: RequestOptions
  ): Promise<{ data: ReportRun[]; pagination: Pagination }>;
  createReportSchedule(
    body: ReportScheduleCreate,
    opts?: RequestOptions
  ): Promise<{ data: ReportSchedule }>;
  listReportSchedules(opts?: RequestOptions): Promise<{ data: ReportSchedule[] }>;
  runReportSchedule(
    id: string,
    opts?: RequestOptions
  ): Promise<{ data: ReportRun; emailDeliveredTo: string[] }>;
}
