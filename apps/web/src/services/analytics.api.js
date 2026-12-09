/**
 * Analytics API Service
 * Fetches latency percentiles, availability SLA, error rates, top failing, slowest,
 * instability, regional comparison, and environment comparison directly from metric aggregates.
 */
import { apiClient } from './api.js';

export const analyticsApi = {
  getAvailability: (params = {}) => apiClient.get('/analytics/availability', { params }),
  getPercentiles: (params = {}) => apiClient.get('/analytics/percentiles', { params }),
  getErrorRate: (params = {}) => apiClient.get('/analytics/error-rate', { params }),
  getTopFailing: (params = {}) => apiClient.get('/analytics/top-failing', { params }),
  getSlowest: (params = {}) => apiClient.get('/analytics/slowest', { params }),
  getMostUnstable: (params = {}) => apiClient.get('/analytics/most-unstable', { params }),
  getRegionComparison: (params = {}) => apiClient.get('/analytics/region-comparison', { params }),
  getRegionHealth: (params = {}) => apiClient.get('/analytics/region-health', { params }),
  getEnvironmentComparison: (params = {}) =>
    apiClient.get('/analytics/environment-comparison', { params }),
  getExplainAnalyze: () => apiClient.get('/analytics/explain-analyze'),

  // Backwards compatibility
  getOverviewMetrics: (params = {}) => apiClient.get('/analytics/availability', { params }),
  getServiceMetrics: (serviceId, timeRange = '24h') =>
    apiClient.get('/analytics/percentiles', { params: { serviceId, range: timeRange } }),
};

export default analyticsApi;
