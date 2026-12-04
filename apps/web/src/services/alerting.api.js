/**
 * Alerting & Notifications API Service
 * Configures notification channels, alert rules, and dispatch testing.
 */
import { apiClient } from './api.js';

export const alertingApi = {
  getChannels: () => apiClient.get('/alerts/channels'),
  createChannel: (data) => apiClient.post('/alerts/channels', data),
  deleteChannel: (id) => apiClient.delete(`/alerts/channels/${id}`),
  testChannel: (id) => apiClient.post(`/alerts/channels/${id}/test`),
  getRules: () => apiClient.get('/alerts/rules'),
  createRule: (data) => apiClient.post('/alerts/rules', data),
  updateRule: (id, data) => apiClient.patch(`/alerts/rules/${id}`, data),
  deleteRule: (id) => apiClient.delete(`/alerts/rules/${id}`),
};

export default alertingApi;
