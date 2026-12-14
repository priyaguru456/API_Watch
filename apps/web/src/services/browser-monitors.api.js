import { apiClient } from './api.js';

export const browserMonitorsApi = {
  listMonitors: () => apiClient.get('/browser-monitors'),
  getMonitor: (id) => apiClient.get(`/browser-monitors/${id}`),
  createMonitor: (data) => apiClient.post('/browser-monitors', data),
  updateMonitor: (id, data) => apiClient.patch(`/browser-monitors/${id}`, data),
  deleteMonitor: (id) => apiClient.delete(`/browser-monitors/${id}`),
  runMonitor: (id, data = {}) => apiClient.post(`/browser-monitors/${id}/run`, data),
  testRunMonitor: (data) => apiClient.post('/browser-monitors/test-run', data),
  listRuns: (id) => apiClient.get(`/browser-monitors/${id}/runs`),
  getRun: (id, runId) => apiClient.get(`/browser-monitors/${id}/runs/${runId}`),
};
