/**
 * Incidents API Service
 * Manages incident creation, lifecycle transitions, assignment, comments, and metrics.
 */
import { apiClient } from './api.js';

export const incidentsApi = {
  getAll: (params) => apiClient.get('/incidents', { params }),
  getById: (id) => apiClient.get(`/incidents/${id}`),
  create: (data) => apiClient.post('/incidents', data),
  updateStatus: (id, status, details = {}) =>
    apiClient.patch(`/incidents/${id}/status`, { status, ...details }),
  assign: (id, assignedTo) => apiClient.post(`/incidents/${id}/assign`, { assignedTo }),
  addComment: (id, content) => apiClient.post(`/incidents/${id}/comments`, { content }),
  addLink: (id, linkData) => apiClient.post(`/incidents/${id}/links`, linkData),
  getTimeline: (id) => apiClient.get(`/incidents/${id}/timeline`),
  getMetrics: () => apiClient.get('/incidents/metrics'),
};

export default incidentsApi;
