import { apiClient } from './api.js';

export const workflowsApi = {
  getWorkflows: () => apiClient.get('/workflows'),
  getWorkflow: (id) => apiClient.get(`/workflows/${id}`),
  createWorkflow: (data) => apiClient.post('/workflows', data),
  updateWorkflow: (id, data) => apiClient.patch(`/workflows/${id}`, data),
  deleteWorkflow: (id) => apiClient.delete(`/workflows/${id}`),
  testRunWorkflow: (data) => apiClient.post('/workflows/test-run', data),
  runWorkflow: (id) => apiClient.post(`/workflows/${id}/run`),
  getWorkflowRuns: (id) => apiClient.get(`/workflows/${id}/runs`),
  getWorkflowRun: (runId) => apiClient.get(`/workflows/runs/${runId}`),
};
