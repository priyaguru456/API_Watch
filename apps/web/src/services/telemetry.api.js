import { apiClient } from './api.js';

export const telemetryApi = {
  searchLogs: (params = {}) => apiClient.get('/telemetry/logs', { params }).then((r) => r.data),
  getLogPatterns: (params = {}) =>
    apiClient.get('/telemetry/logs/patterns', { params }).then((r) => r.data),
  exportLogsUrl: ({ q = '', format = 'json', from, to } = {}) => {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (format) qs.set('format', format);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const base = apiClient.defaults.baseURL || '/api/v1';
    return `${base}/telemetry/logs/export?${qs.toString()}`;
  },
  getSavedSearches: (type) =>
    apiClient.get('/telemetry/saved-searches', { params: { type } }).then((r) => r.data),
  createSavedSearch: (data) =>
    apiClient.post('/telemetry/saved-searches', data).then((r) => r.data),
  deleteSavedSearch: (id) =>
    apiClient.delete(`/telemetry/saved-searches/${id}`).then((r) => r.data),

  searchTraces: (params = {}) => apiClient.get('/telemetry/traces', { params }).then((r) => r.data),
  getTraceWaterfall: (traceId) => apiClient.get(`/telemetry/traces/${traceId}`).then((r) => r.data),
  deriveDependencies: (params = {}) =>
    apiClient.post('/telemetry/traces/derive-dependencies', params).then((r) => r.data),

  getIngestKeys: () => apiClient.get('/telemetry/ingest-keys').then((r) => r.data),
  createIngestKey: (data) => apiClient.post('/telemetry/ingest-keys', data).then((r) => r.data),
  revokeIngestKey: (keyId) =>
    apiClient.delete(`/telemetry/ingest-keys/${keyId}`).then((r) => r.data),
  getQuota: () => apiClient.get('/telemetry/quota').then((r) => r.data),

  getIncidentTelemetry: (incidentId) =>
    apiClient.get(`/incidents/${incidentId}/telemetry`).then((r) => r.data),
};
