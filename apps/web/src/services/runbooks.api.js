import { apiClient } from './api.js';

export const runbooksApi = {
  getSettings: () => apiClient.get('/runbooks/settings'),
  updateSettings: (data) => apiClient.patch('/runbooks/settings', data),
  listTemplates: () => apiClient.get('/runbooks/templates'),
  getAnalytics: () => apiClient.get('/runbooks/analytics'),
  match: (params) => apiClient.get('/runbooks/match', { params }),
  list: (params) => apiClient.get('/runbooks', { params }),
  getById: (id) => apiClient.get(`/runbooks/${id}`),
  create: (data) => apiClient.post('/runbooks', data),
  createFromTemplate: (templateKey, data) =>
    apiClient.post(`/runbooks/from-template/${templateKey}`, data),
  importMarkdown: (data) => apiClient.post('/runbooks/import-markdown', data),
  draftFromPostmortems: (data) => apiClient.post('/runbooks/draft-from-postmortems', data),
  update: (id, data) => apiClient.patch(`/runbooks/${id}`, data),
  delete: (id) => apiClient.delete(`/runbooks/${id}`),
  submitReview: (id) => apiClient.post(`/runbooks/${id}/submit-review`),
  publish: (id, data) => apiClient.post(`/runbooks/${id}/publish`, data),
  verify: (id) => apiClient.post(`/runbooks/${id}/verify`),
  exportMarkdown: (id) => apiClient.get(`/runbooks/${id}/export-markdown`),

  // Sessions & Execution
  startSession: (data) => apiClient.post('/runbooks/sessions', data),
  listIncidentSessions: (incidentId) => apiClient.get(`/runbooks/sessions/incident/${incidentId}`),
  getSession: (sessionId) => apiClient.get(`/runbooks/sessions/${sessionId}`),
  updateStepState: (sessionId, stepId, data) =>
    apiClient.patch(`/runbooks/sessions/${sessionId}/steps/${stepId}`, data),
  executeQueryStep: (sessionId, stepId) =>
    apiClient.post(`/runbooks/sessions/${sessionId}/steps/${stepId}/query`),
  requestActionApproval: (sessionId, stepId, data) =>
    apiClient.post(`/runbooks/sessions/${sessionId}/steps/${stepId}/request-approval`, data),
  decideActionApproval: (approvalId, data) =>
    apiClient.post(`/runbooks/approvals/${approvalId}/decide`, data),
  completeSession: (sessionId, data) =>
    apiClient.post(`/runbooks/sessions/${sessionId}/complete`, data),
};

export default runbooksApi;
