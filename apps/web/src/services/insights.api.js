import { apiClient } from './api.js';

export const insightsApi = {
  getReliabilityScores: (params) => apiClient.get('/insights/reliability-scores', { params }),
  getRecurringFailures: (params) => apiClient.get('/insights/recurring-failures', { params }),
  getActionItemStats: () => apiClient.get('/insights/action-items'),
  getWeeklyDigest: () => apiClient.get('/insights/weekly-digest'),
  sendWeeklyDigest: () => apiClient.post('/insights/weekly-digest/send'),
};

export default insightsApi;
