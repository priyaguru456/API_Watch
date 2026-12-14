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
  replay: (id, payload) => apiClient.post(`/incidents/${id}/replay`, payload),
  getExplain: (id) => apiClient.get(`/incidents/${id}/explain`),
  createStatusPageDraft: (id) => apiClient.post(`/incidents/${id}/status-page-draft`),
  getCorrelationSettings: () => apiClient.get('/incidents/correlation-settings'),
  updateCorrelationSettings: (data) => apiClient.patch('/incidents/correlation-settings', data),
};

export default incidentsApi;
