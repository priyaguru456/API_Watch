import { apiClient } from './api.js';

export const studioApi = {
  executeRequest: (data) => apiClient.post('/studio/execute', data),
  importPostman: (collection) => apiClient.post('/studio/import/postman', { collection }),
  importOpenApi: (spec) => apiClient.post('/studio/import/openapi', { spec }),
  getCollections: () => apiClient.get('/studio/collections'),
  createCollection: (data) => apiClient.post('/studio/collections', data),
  getCollection: (id) => apiClient.get(`/studio/collections/${id}`),
  updateCollection: (id, data) => apiClient.patch(`/studio/collections/${id}`, data),
  deleteCollection: (id) => apiClient.delete(`/studio/collections/${id}`),
  exportCollection: (id) => apiClient.get(`/studio/collections/${id}/export`),
  getRequests: (collectionId) =>
    apiClient.get('/studio/requests', { params: collectionId ? { collectionId } : {} }),
  createRequest: (data) => apiClient.post('/studio/requests', data),
  getRequest: (id) => apiClient.get(`/studio/requests/${id}`),
  updateRequest: (id, data) => apiClient.patch(`/studio/requests/${id}`, data),
  deleteRequest: (id) => apiClient.delete(`/studio/requests/${id}`),
  promoteToMonitor: (data) => apiClient.post('/studio/promote-to-monitor', data),
  getEnvironments: () => apiClient.get('/studio/environments'),
  createEnvironment: (data) => apiClient.post('/studio/environments', data),
  updateEnvironment: (id, data) => apiClient.patch(`/studio/environments/${id}`, data),
  deleteEnvironment: (id) => apiClient.delete(`/studio/environments/${id}`),
  getHistory: () => apiClient.get('/studio/history'),
  clearHistory: () => apiClient.delete('/studio/history'),
};
