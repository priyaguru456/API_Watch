import apiClient, { baseURL } from './api.js';

export const statusPageApi = {
  // Management Endpoints (Authenticated)
  getTemplates: () => apiClient.get('/status-pages/templates'),
  listStatusPages: () => apiClient.get('/status-pages'),
  getStatusPage: (id) => apiClient.get(`/status-pages/${id}`),
  createStatusPage: (data) => apiClient.post('/status-pages', data),
  updateStatusPage: (id, data) => apiClient.patch(`/status-pages/${id}`, data),
  deleteStatusPage: (id) => apiClient.delete(`/status-pages/${id}`),
  getDomainInstructions: (id) => apiClient.get(`/status-pages/${id}/domain-instructions`),
  verifyDomain: (id) => apiClient.post(`/status-pages/${id}/verify-domain`),

  // Component Groups
  createGroup: (statusPageId, data) => apiClient.post(`/status-pages/${statusPageId}/groups`, data),
  updateGroup: (statusPageId, groupId, data) =>
    apiClient.patch(`/status-pages/${statusPageId}/groups/${groupId}`, data),
  deleteGroup: (statusPageId, groupId) =>
    apiClient.delete(`/status-pages/${statusPageId}/groups/${groupId}`),

  // Components
  createComponent: (statusPageId, data) =>
    apiClient.post(`/status-pages/${statusPageId}/components`, data),
  updateComponent: (statusPageId, componentId, data) =>
    apiClient.patch(`/status-pages/${statusPageId}/components/${componentId}`, data),
  reorderComponents: (statusPageId, items) =>
    apiClient.post(`/status-pages/${statusPageId}/components/reorder`, { items }),
  deleteComponent: (statusPageId, componentId) =>
    apiClient.delete(`/status-pages/${statusPageId}/components/${componentId}`),

  // Announcements & Updates
  createAnnouncement: (statusPageId, data) =>
    apiClient.post(`/status-pages/${statusPageId}/announcements`, data),
  addUpdate: (statusPageId, announcementId, data) =>
    apiClient.post(`/status-pages/${statusPageId}/announcements/${announcementId}/updates`, data),
  deleteAnnouncement: (statusPageId, announcementId) =>
    apiClient.delete(`/status-pages/${statusPageId}/announcements/${announcementId}`),

  // Subscribers
  listSubscribers: (statusPageId) => apiClient.get(`/status-pages/${statusPageId}/subscribers`),
  removeSubscriber: (statusPageId, subscriberId) =>
    apiClient.delete(`/status-pages/${statusPageId}/subscribers/${subscriberId}`),

  // Public Endpoints (Unauthenticated, Read-only)
  getPublicStatusPage: async (slug, password = null) => {
    const headers = {};
    if (password) {
      headers['X-Status-Page-Password'] = password;
    }
    const res = await fetch(`${baseURL}/public/status/${slug}`, { headers });
    const data = await res.json();
    if (!res.ok && res.status !== 401) {
      throw new Error(data.message || data.error || 'Failed to load status page');
    }
    return data;
  },
  subscribePublic: (slug, data) => apiClient.post(`/public/status/${slug}/subscribe`, data),
};

export default statusPageApi;
