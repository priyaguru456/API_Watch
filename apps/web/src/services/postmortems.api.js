import { apiClient } from './api.js';

export const postmortemsApi = {
  list: (params) => apiClient.get('/postmortems', { params }),
  getById: (id) => apiClient.get(`/postmortems/${id}`),
  create: (data) => apiClient.post('/postmortems', data),
  update: (id, data) => apiClient.patch(`/postmortems/${id}`, data),
  assembleTimeline: (id) => apiClient.post(`/postmortems/${id}/assemble-timeline`),
  generateAiDraft: (id) => apiClient.post(`/postmortems/${id}/ai-draft`),
  requestReview: (id, reviewerIds) =>
    apiClient.post(`/postmortems/${id}/request-review`, { reviewerIds }),
  submitReview: (id, status, decisionNote) =>
    apiClient.post(`/postmortems/${id}/review`, { status, decisionNote }),
  publish: (id) => apiClient.post(`/postmortems/${id}/publish`),
  updatePublic: (id, data) => apiClient.put(`/postmortems/${id}/public`, data),
  addComment: (id, section, body) =>
    apiClient.post(`/postmortems/${id}/comments`, { section, body }),
  resolveComment: (id, commentId, resolved) =>
    apiClient.patch(`/postmortems/${id}/comments/${commentId}`, { resolved }),
  exportUrl: (id, format = 'markdown') => `/api/v1/postmortems/${id}/export?format=${format}`,
  exportFile: (id, format = 'markdown') =>
    apiClient.get(`/postmortems/${id}/export`, {
      params: { format },
      responseType: format === 'pdf' ? 'blob' : 'text',
    }),

  // Action Items
  listActionItems: (params) => apiClient.get('/postmortems/action-items', { params }),
  getActionItemStats: () => apiClient.get('/postmortems/action-items/stats'),
  createActionItem: (data) => apiClient.post('/postmortems/action-items', data),
  updateActionItem: (id, data) => apiClient.patch(`/postmortems/action-items/${id}`, data),
  deleteActionItem: (id) => apiClient.delete(`/postmortems/action-items/${id}`),
  remindOverdue: () => apiClient.post('/postmortems/action-items/remind-overdue'),
};

export default postmortemsApi;
