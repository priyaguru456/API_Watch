/**
 * Monitored Services API Service
 * Handles CRUD operations, live test-requests, checks history, bulk actions, and outage simulations.
 */
import { apiClient } from './api.js';

export const servicesApi = {
  getAll: (params) => apiClient.get('/services', { params }),
  getById: (id) => apiClient.get(`/services/${id}`),
  create: (serviceData) => apiClient.post('/services', serviceData),
  update: (id, serviceData) => apiClient.patch(`/services/${id}`, serviceData),
  delete: (id) => apiClient.delete(`/services/${id}`),
  pause: (id) => apiClient.post(`/services/${id}/pause`),
  resume: (id) => apiClient.post(`/services/${id}/resume`),
  clone: (id, data) => apiClient.post(`/services/${id}/clone`, data),
  testRequest: (data) => apiClient.post('/services/test-request', data),
  getChecks: (id, params) => apiClient.get(`/services/${id}/checks`, { params }),
  simulateFlip: (id, data = {}) => apiClient.post(`/services/${id}/simulate-flip`, data),
  bulkActions: (data) => apiClient.post('/services/bulk-actions', data),
  bulkImport: (formData) => apiClient.post('/services/bulk-import', formData),
};

export default servicesApi;
