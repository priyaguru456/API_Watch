import { apiClient } from './api.js';

export const infrastructureApi = {
  listHosts: (params) => apiClient.get('/infrastructure/hosts', { params }),
  getHostDetail: (hostname, params) =>
    apiClient.get(`/infrastructure/hosts/${encodeURIComponent(hostname)}`, { params }),
  mapHostService: (hostname, serviceId) =>
    apiClient.post(`/infrastructure/hosts/${encodeURIComponent(hostname)}/services`, { serviceId }),
  unmapHostService: (hostname, serviceId) =>
    apiClient.delete(
      `/infrastructure/hosts/${encodeURIComponent(hostname)}/services/${encodeURIComponent(serviceId)}`
    ),
  queryMetrics: (params) => apiClient.get('/infrastructure/metrics/query', { params }),
  getHeatmap: (params) => apiClient.get('/infrastructure/metrics/heatmap', { params }),
};

export default infrastructureApi;
