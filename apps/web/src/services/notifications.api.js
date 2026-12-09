import { apiClient } from './api.js';

export const notificationsApi = {
  list: (unread = false) =>
    apiClient.get('/notifications', { params: unread ? { unread: 'true' } : {} }),
  markRead: (id) => apiClient.post(`/notifications/${id}/read`),
  markAllRead: () => apiClient.post('/notifications/read-all'),
  create: (data) => apiClient.post('/notifications', data),
  getMuteRules: () => apiClient.get('/notifications/mute-rules'),
  createMuteRule: (data) => apiClient.post('/notifications/mute-rules', data),
  deleteMuteRule: (id) => apiClient.delete(`/notifications/mute-rules/${id}`),
};

export default notificationsApi;
