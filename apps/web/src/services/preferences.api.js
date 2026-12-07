import { apiClient } from './api.js';

export const preferencesApi = {
  get: () => apiClient.get('/preferences'),
  update: (data) => apiClient.put('/preferences', data),
};

export default preferencesApi;
