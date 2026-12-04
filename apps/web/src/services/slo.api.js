import apiClient from './api.js';

export const sloApi = {
  listSlos: (params = {}) => apiClient.get('/slos', { params }),
  getSlo: (id) => apiClient.get(`/slos/${id}`),
  createSlo: (data) => apiClient.post('/slos', data),
  updateSlo: (id, data) => apiClient.patch(`/slos/${id}`, data),
  deleteSlo: (id) => apiClient.delete(`/slos/${id}`),
  evaluateSlo: (id, data = {}) => apiClient.post(`/slos/${id}/evaluate`, data),
  listBurnAlerts: (id) => apiClient.get(`/slos/${id}/alerts`),
  listSlaReports: (params = {}) => apiClient.get('/slos/reports/all', { params }),
  generateSlaReport: (data) => apiClient.post('/slos/reports/generate', data),
  getSlaReport: (id) => apiClient.get(`/slos/reports/${id}`),
};

export default sloApi;
