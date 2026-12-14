// Auto-generated from OpenAPI 3.1.0 (APIWatch Platform & Internal REST API v1.0.0)
// Do not edit manually; run `node scripts/generate-client.js`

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
  constructor({
    baseUrl,
    apiKey = null,
    bearerToken = null,
    fetch: customFetch = globalThis.fetch,
  }) {
    if (!baseUrl) throw new Error('baseUrl is required');
    this.baseUrl = baseUrl.replace(/\/+$/, '');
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
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const url = `${this.baseUrl}${path}${suffix}`;

    const headers = {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    };
    if (this.apiKey) headers['X-API-Key'] = this.apiKey;
    if (this.bearerToken) headers['Authorization'] = `Bearer ${this.bearerToken}`;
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

  listServices(params, opts) {
    return this.request('GET', '/services', { query: params, opts });
  }
  createService(body, opts) {
    return this.request('POST', '/services', { body, opts });
  }
  getService(id, opts) {
    return this.request('GET', `/services/${id}`, { opts });
  }
  updateService(id, body, opts) {
    return this.request('PATCH', `/services/${id}`, { body, opts });
  }
  deleteService(id, opts) {
    return this.request('DELETE', `/services/${id}`, { opts });
  }

  listIncidents(params, opts) {
    return this.request('GET', '/incidents', { query: params, opts });
  }
  getIncident(id, opts) {
    return this.request('GET', `/incidents/${id}`, { opts });
  }
  acknowledgeIncident(id, opts) {
    return this.request('POST', `/incidents/${id}/acknowledge`, { opts });
  }
  resolveIncident(id, opts) {
    return this.request('POST', `/incidents/${id}/resolve`, { opts });
  }

  listDeployments(params, opts) {
    return this.request('GET', '/deployments', { query: params, opts });
  }
  createDeployment(body, opts) {
    return this.request('POST', '/deployments', { body, opts });
  }

  listSlos(params, opts) {
    return this.request('GET', '/slos', { query: params, opts });
  }
  getAnalyticsAvailability(params, opts) {
    return this.request('GET', '/analytics/availability', { query: params, opts });
  }

  listWebhooks(params, opts) {
    return this.request('GET', '/webhooks', { query: params, opts });
  }
  createWebhook(body, opts) {
    return this.request('POST', '/webhooks', { body, opts });
  }
  rotateWebhookSecret(id, body, opts) {
    return this.request('POST', `/webhooks/${id}/rotate-secret`, { body, opts });
  }
  listWebhookDeliveries(id, params, opts) {
    return this.request('GET', `/webhooks/${id}/deliveries`, { query: params, opts });
  }
  replayWebhookDelivery(id, deliveryId, opts) {
    return this.request('POST', `/webhooks/${id}/deliveries/${deliveryId}/replay`, { opts });
  }

  listIntegrations(opts) {
    return this.request('GET', '/integrations', { opts });
  }
  generateReport(body, opts) {
    return this.request('POST', '/reports/generate', { body, opts });
  }
  listReports(params, opts) {
    return this.request('GET', '/reports', { query: params, opts });
  }
  createReportSchedule(body, opts) {
    return this.request('POST', '/reports/schedules', { body, opts });
  }
  listReportSchedules(opts) {
    return this.request('GET', '/reports/schedules', { opts });
  }
  runReportSchedule(id, opts) {
    return this.request('POST', `/reports/schedules/${id}/run`, { opts });
  }
}
