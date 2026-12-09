import { apiClient } from './api.js';

export const dashboardsApi = {
  list: () => apiClient.get('/dashboards'),
  getTemplates: () => apiClient.get('/dashboards/templates'),
  getById: (id) => apiClient.get(`/dashboards/${id}`),
  create: (data) => apiClient.post('/dashboards', data),
  importJson: (data) => apiClient.post('/dashboards/import', data),
  update: (id, data) => apiClient.patch(`/dashboards/${id}`, data),
  remove: (id) => apiClient.delete(`/dashboards/${id}`),
  duplicate: (id, name) => apiClient.post(`/dashboards/${id}/duplicate`, { name }),
  getVersions: (id) => apiClient.get(`/dashboards/${id}/versions`),
  restoreVersion: (id, versionId) =>
    apiClient.post(`/dashboards/${id}/versions/${versionId}/restore`),
  listShareTokens: (id) => apiClient.get(`/dashboards/${id}/share-tokens`),
  createShareToken: (id, data) => apiClient.post(`/dashboards/${id}/share-tokens`, data),
  revokeShareToken: (id, tokenId) => apiClient.delete(`/dashboards/${id}/share-tokens/${tokenId}`),
  queryBatch: (payload) => apiClient.post('/dashboards/query', payload),
  // Public read-only token endpoints
  getShared: (token) => apiClient.get(`/public/dashboards/${token}`),
  querySharedBatch: (token, payload) =>
    apiClient.post(`/public/dashboards/${token}/query`, payload),
};

export default dashboardsApi;
