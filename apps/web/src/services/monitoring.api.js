/**
 * Monitoring API Service
 * Fetches real service check results, probe regions, system health, and triggers live test requests.
 */
import { apiClient } from './api.js';

export const monitoringApi = {
  getSystemHealth: () => apiClient.get('/health'),
  getServices: (params) => apiClient.get('/services', { params }),
  getChecks: (serviceId, params) => apiClient.get(`/services/${serviceId}/checks`, { params }),
  getRegions: () => apiClient.get('/probes/regions'),
  triggerCheck: (payload) => apiClient.post('/services/test-request', payload),
};

export default monitoringApi;
