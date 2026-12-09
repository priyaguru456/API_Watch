// Auto-generated from OpenAPI 3.1.0 (APIWatch Public REST API v1.0.0)
// Do not edit manually; run `node scripts/generate-client.js`

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  requestId?: string;
  errors?: Array<{
    field?: string;
    message?: string;
  }>;
}

export interface Pagination {
  nextCursor: string | null;
  hasMore: boolean;
  limit: number;
}

export interface Service {
  id: string;
  organizationId?: string;
  name: string;
  url: string;
  method: string;
  environment?: string;
  intervalSeconds?: number;
  timeoutMs?: number;
  status?: string;
  isPaused?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ServiceCreate {
  name: string;
  url: string;
  method?: string;
  environment?: string;
  intervalSeconds?: number;
  timeoutMs?: number;
}

export interface ServiceUpdate {
  name?: string;
  url?: string;
  method?: string;
  environment?: string;
  intervalSeconds?: number;
  isPaused?: boolean;
}

export interface Incident {
  id: string;
  serviceId?: string;
  title: string;
  severity: string;
  status: string;
  startedAt?: string;
  resolvedAt?: string | null;
}

export interface Deployment {
  id: string;
  serviceId?: string | null;
  environment: string;
  version: string;
  commitSha?: string | null;
  status?: string;
  deployedAt?: string;
}

export interface DeploymentCreate {
  serviceId?: string;
  environment?: string;
  version: string;
  commitSha?: string;
  actor?: string;
}

export interface Slo {
  id: string;
  name: string;
  target: number;
  windowDays?: number;
}

export interface WebhookEndpoint {
  id: string;
  name: string;
  url: string;
  eventTypes: Array<string>;
  isActive: boolean;
  consecutiveFailures?: number;
}

export interface WebhookCreate {
  name: string;
  url: string;
  description?: string;
  eventTypes: Array<string>;
}

export interface WebhookDelivery {
  id?: string;
  endpointId?: string;
  eventType?: string;
  status?: string;
  attemptCount?: number;
  responseStatus?: number | null;
}

export interface Integration {
  id?: string;
  provider?: string;
  status?: string;
  healthStatus?: string;
  lastEventAt?: string | null;
}

export interface ReportGenerate {
  reportType: 'RELIABILITY' | 'SLA' | 'SLO' | 'INCIDENT' | 'PERFORMANCE' | 'SECURITY';
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  scopeType?: 'ORG' | 'TEAM' | 'SERVICE_GROUP';
  scopeId?: string;
  format?: 'JSON' | 'HTML' | 'CSV' | 'PDF';
}

export interface ReportScheduleCreate {
  name: string;
  reportType: 'RELIABILITY' | 'SLA' | 'SLO' | 'INCIDENT' | 'PERFORMANCE' | 'SECURITY';
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  scopeType?: 'ORG' | 'TEAM' | 'SERVICE_GROUP';
  scopeId?: string;
  timezone?: string;
  recipients: Array<string>;
  format?: 'PDF' | 'HTML' | 'CSV' | 'JSON';
  retentionDays?: number;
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
