import { apiClient } from './api.js';

export const aiApi = {
  getSettings: () => apiClient.get('/ai/settings'),
  updateSettings: (data) => apiClient.patch('/ai/settings', data),
  getUsage: () => apiClient.get('/ai/usage'),
  getEvidence: (incidentId) => apiClient.get(`/ai/incidents/${incidentId}/evidence`),
  investigate: (incidentId, mode = 'explain') =>
    apiClient.post(`/ai/incidents/${incidentId}/investigate`, { mode }),
  chat: (incidentId, message, history = []) =>
    apiClient.post(`/ai/incidents/${incidentId}/chat`, { message, history }),
  queryAnalytics: (question) => apiClient.post('/ai/analytics/query', { question }),
  listActions: (incidentId) => apiClient.get(`/ai/incidents/${incidentId}/actions`),
  requestActionApproval: (incidentId, payload) =>
    apiClient.post(`/ai/incidents/${incidentId}/actions/request`, payload),
  approveAction: (approvalId, decision = 'APPROVED') =>
    apiClient.post(`/ai/actions/${approvalId}/approve`, { decision }),
};

export default aiApi;
