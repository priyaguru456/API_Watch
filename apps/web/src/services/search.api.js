import { apiClient } from './api.js';

export const searchApi = {
  search: (q, limit = 25) => apiClient.get('/search', { params: { q, limit } }),
};

export default searchApi;
