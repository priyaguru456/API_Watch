/**
 * Dependency Map API Service
 * Handles service dependencies, graph topology, blast radius, path queries, and bulk imports.
 */
import { apiClient } from './api.js';

export const dependenciesApi = {
  getGraph: (params = {}) => apiClient.get('/dependencies/graph', { params }),
  getBlastRadius: (serviceId) => apiClient.get(`/dependencies/blast-radius/${serviceId}`),
  getPaths: (from, to) => apiClient.get('/dependencies/paths', { params: { from, to } }),
  list: (params = {}) => apiClient.get('/dependencies', { params }),
  create: (data) => apiClient.post('/dependencies', data),
  update: (id, data) => apiClient.patch(`/dependencies/${id}`, data),
  delete: (id) => apiClient.delete(`/dependencies/${id}`),
  bulkImport: (payload) => apiClient.post('/dependencies/import', payload),
  propagate: () => apiClient.post('/dependencies/propagate'),
};

export default dependenciesApi;
