import apiClient from './api.js';

export const anomalyApi = {
  listEvents: (params = {}) => apiClient.get('/anomalies/events', { params }),
  getEvent: (id) => apiClient.get(`/anomalies/events/${id}`),
  submitFeedback: (id, feedback) =>
    apiClient.post(`/anomalies/events/${id}/feedback`, { feedback }),
  getSettings: () => apiClient.get('/anomalies/settings'),
  updateSettings: (data) => apiClient.put('/anomalies/settings', data),
  detectNow: (serviceId) => apiClient.post('/anomalies/detect', { serviceId }),
  getBenchmark: () => apiClient.get('/anomalies/benchmark'),
};

export default anomalyApi;
