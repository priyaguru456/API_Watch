import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../apps/api/src/app.js';
import { buildFullOpenApiSpec } from '../apps/api/src/openapi/spec.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const clientDir = path.join(rootDir, 'packages', 'client');
const srcDir = path.join(clientDir, 'src');

function schemaToTsType(schema) {
  if (!schema) return 'unknown';
  if (schema.$ref) {
    return schema.$ref.split('/').pop();
  }
  if (Array.isArray(schema.type)) {
    return schema.type
      .map((t) => (t === 'null' ? 'null' : schemaToTsType({ ...schema, type: t })))
      .join(' | ');
  }
  switch (schema.type) {
    case 'string':
      return schema.enum ? schema.enum.map((v) => `'${v}'`).join(' | ') : 'string';
    case 'integer':
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return `Array<${schemaToTsType(schema.items)}>`;
    case 'object': {
      if (!schema.properties) return 'Record<string, unknown>';
      const required = new Set(schema.required || []);
      const fields = Object.entries(schema.properties).map(([key, prop]) => {
        const opt = required.has(key) ? '' : '?';
        return `  ${key}${opt}: ${schemaToTsType(prop)};`;
      });
      return `{\n${fields.join('\n')}\n}`;
    }
    default:
      return 'unknown';
  }
}

async function main() {
  const app = createApp();
  const spec = buildFullOpenApiSpec(app);
  await fs.mkdir(srcDir, { recursive: true });

  // 1. Write openapi.json snapshot inside packages/client
  await fs.writeFile(path.join(clientDir, 'openapi.json'), JSON.stringify(spec, null, 2), 'utf8');

  // 2. Write package.json
  const pkg = {
    name: '@apiwatch/client',
    version: spec.info.version || '1.0.0',
    description: 'Typed client generated from APIWatch OpenAPI 3.1 specification',
    type: 'module',
    main: './src/index.js',
    types: './src/index.d.ts',
    exports: {
      '.': {
        types: './src/index.d.ts',
        default: './src/index.js',
      },
    },
  };
  await fs.writeFile(path.join(clientDir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf8');

  // 3. Generate index.d.ts from OpenAPI components.schemas + paths
  const schemaLines = [];
  for (const [name, schema] of Object.entries(spec.components?.schemas || {})) {
    const tsType = schemaToTsType(schema);
    if (tsType.startsWith('{')) {
      schemaLines.push(`export interface ${name} ${tsType}\n`);
    } else {
      schemaLines.push(`export type ${name} = ${tsType};\n`);
    }
  }

  const dts = `// Auto-generated from OpenAPI ${spec.openapi} (${spec.info.title} v${spec.info.version})
// Do not edit manually; run \`node scripts/generate-client.js\`

${schemaLines.join('\n')}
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
  listServices(params?: { cursor?: string; limit?: number; environment?: string; status?: string }, opts?: RequestOptions): Promise<{ data: Service[]; pagination: Pagination }>;
  createService(body: ServiceCreate, opts?: RequestOptions): Promise<{ data: Service }>;
  getService(id: string, opts?: RequestOptions): Promise<{ data: Service }>;
  updateService(id: string, body: ServiceUpdate, opts?: RequestOptions): Promise<{ data: Service }>;
  deleteService(id: string, opts?: RequestOptions): Promise<{ deleted: boolean; id: string }>;
  listIncidents(params?: { cursor?: string; limit?: number; status?: string; severity?: string }, opts?: RequestOptions): Promise<{ data: Incident[]; pagination: Pagination }>;
  getIncident(id: string, opts?: RequestOptions): Promise<{ data: Incident }>;
  acknowledgeIncident(id: string, opts?: RequestOptions): Promise<{ data: Incident }>;
  resolveIncident(id: string, opts?: RequestOptions): Promise<{ data: Incident }>;
  listDeployments(params?: { cursor?: string; limit?: number; serviceId?: string }, opts?: RequestOptions): Promise<{ data: Deployment[]; pagination: Pagination }>;
  createDeployment(body: DeploymentCreate, opts?: RequestOptions): Promise<{ data: Deployment }>;
  listSlos(params?: { cursor?: string; limit?: number }, opts?: RequestOptions): Promise<{ data: Slo[]; pagination: Pagination }>;
  getAnalyticsAvailability(params?: { range?: string; serviceId?: string }, opts?: RequestOptions): Promise<{ data: Record<string, unknown> }>;
  listWebhooks(params?: { cursor?: string; limit?: number }, opts?: RequestOptions): Promise<{ data: WebhookEndpoint[]; pagination: Pagination }>;
  createWebhook(body: WebhookCreate, opts?: RequestOptions): Promise<{ data: WebhookEndpoint; signingSecret: string }>;
  rotateWebhookSecret(id: string, body?: { retireSecondary?: boolean }, opts?: RequestOptions): Promise<{ data: Record<string, unknown> }>;
  listWebhookDeliveries(id: string, params?: { cursor?: string; limit?: number }, opts?: RequestOptions): Promise<{ data: WebhookDelivery[]; pagination: Pagination }>;
  replayWebhookDelivery(id: string, deliveryId: string, opts?: RequestOptions): Promise<{ data: WebhookDelivery }>;
  listIntegrations(opts?: RequestOptions): Promise<{ data: Integration[] }>;
  generateReport(body: ReportGenerate, opts?: RequestOptions): Promise<{ data: ReportRun }>;
  listReports(params?: { cursor?: string; limit?: number }, opts?: RequestOptions): Promise<{ data: ReportRun[]; pagination: Pagination }>;
  createReportSchedule(body: ReportScheduleCreate, opts?: RequestOptions): Promise<{ data: ReportSchedule }>;
  listReportSchedules(opts?: RequestOptions): Promise<{ data: ReportSchedule[] }>;
  runReportSchedule(id: string, opts?: RequestOptions): Promise<{ data: ReportRun; emailDeliveredTo: string[] }>;
}
`;
  await fs.writeFile(path.join(srcDir, 'index.d.ts'), dts, 'utf8');

  // 4. Generate runtime ESM client (index.js)
  const js = `// Auto-generated from OpenAPI ${spec.openapi} (${spec.info.title} v${spec.info.version})
// Do not edit manually; run \`node scripts/generate-client.js\`

export class APIWatchProblemError extends Error {
  constructor(problem) {
    super(problem?.detail || problem?.title || 'APIWatch API error');
    this.name = 'APIWatchProblemError';
    this.status = problem?.status || 500;
    this.problem = problem;
  }
}

export class APIWatchClient {
  /**
   * @param {object} options
   * @param {string} options.baseUrl
   * @param {string} [options.apiKey]
   * @param {string} [options.bearerToken]
   * @param {Function} [options.fetch]
   */
  constructor({ baseUrl, apiKey = null, bearerToken = null, fetch: customFetch = globalThis.fetch }) {
    if (!baseUrl) throw new Error('baseUrl is required');
    this.baseUrl = baseUrl.replace(/\\/+$/, '');
    this.apiKey = apiKey;
    this.bearerToken = bearerToken;
    this.fetch = customFetch;
  }

  async request(method, path, { query = null, body = undefined, opts = {} } = {}) {
    const qs = new URLSearchParams();
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
    }
    const suffix = qs.toString() ? \`?\${qs.toString()}\` : '';
    const url = \`\${this.baseUrl}\${path}\${suffix}\`;

    const headers = {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    };
    if (this.apiKey) headers['X-API-Key'] = this.apiKey;
    if (this.bearerToken) headers['Authorization'] = \`Bearer \${this.bearerToken}\`;
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    if (opts.ifNoneMatch) headers['If-None-Match'] = opts.ifNoneMatch;
    if (opts.ifMatch) headers['If-Match'] = opts.ifMatch;

    const res = await this.fetch(url, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    if (res.status === 304) {
      return { notModified: true, status: 304, headers: res.headers };
    }

    const contentType = res.headers.get('content-type') || '';
    const parsed = contentType.includes('json') ? await res.json() : await res.text();

    if (!res.ok) {
      if (parsed && typeof parsed === 'object' && parsed.status) {
        throw new APIWatchProblemError(parsed);
      }
      throw new APIWatchProblemError({
        type: 'about:blank',
        title: res.statusText || 'Error',
        status: res.status,
        detail: typeof parsed === 'string' ? parsed : JSON.stringify(parsed),
      });
    }

    return parsed;
  }

  listServices(params, opts) { return this.request('GET', '/services', { query: params, opts }); }
  createService(body, opts) { return this.request('POST', '/services', { body, opts }); }
  getService(id, opts) { return this.request('GET', \`/services/\${id}\`, { opts }); }
  updateService(id, body, opts) { return this.request('PATCH', \`/services/\${id}\`, { body, opts }); }
  deleteService(id, opts) { return this.request('DELETE', \`/services/\${id}\`, { opts }); }

  listIncidents(params, opts) { return this.request('GET', '/incidents', { query: params, opts }); }
  getIncident(id, opts) { return this.request('GET', \`/incidents/\${id}\`, { opts }); }
  acknowledgeIncident(id, opts) { return this.request('POST', \`/incidents/\${id}/acknowledge\`, { opts }); }
  resolveIncident(id, opts) { return this.request('POST', \`/incidents/\${id}/resolve\`, { opts }); }

  listDeployments(params, opts) { return this.request('GET', '/deployments', { query: params, opts }); }
  createDeployment(body, opts) { return this.request('POST', '/deployments', { body, opts }); }

  listSlos(params, opts) { return this.request('GET', '/slos', { query: params, opts }); }
  getAnalyticsAvailability(params, opts) { return this.request('GET', '/analytics/availability', { query: params, opts }); }

  listWebhooks(params, opts) { return this.request('GET', '/webhooks', { query: params, opts }); }
  createWebhook(body, opts) { return this.request('POST', '/webhooks', { body, opts }); }
  rotateWebhookSecret(id, body, opts) { return this.request('POST', \`/webhooks/\${id}/rotate-secret\`, { body, opts }); }
  listWebhookDeliveries(id, params, opts) { return this.request('GET', \`/webhooks/\${id}/deliveries\`, { query: params, opts }); }
  replayWebhookDelivery(id, deliveryId, opts) { return this.request('POST', \`/webhooks/\${id}/deliveries/\${deliveryId}/replay\`, { opts }); }

  listIntegrations(opts) { return this.request('GET', '/integrations', { opts }); }
  generateReport(body, opts) { return this.request('POST', '/reports/generate', { body, opts }); }
  listReports(params, opts) { return this.request('GET', '/reports', { query: params, opts }); }
  createReportSchedule(body, opts) { return this.request('POST', '/reports/schedules', { body, opts }); }
  listReportSchedules(opts) { return this.request('GET', '/reports/schedules', { opts }); }
  runReportSchedule(id, opts) { return this.request('POST', \`/reports/schedules/\${id}/run\`, { opts }); }
}
`;
  await fs.writeFile(path.join(srcDir, 'index.js'), js, 'utf8');
  console.info('Generated @apiwatch/client from OpenAPI 3.1 specification.');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
