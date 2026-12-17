import { apiClient } from './api.js';

export const customersApi = {
  list: (params) => apiClient.get('/customers', { params }),
  create: (data) => apiClient.post('/customers', data),
  update: (id, data) => apiClient.patch(`/customers/${id}`, data),
  remove: (id) => apiClient.delete(`/customers/${id}`),
  setServices: (id, services) => apiClient.put(`/customers/${id}/services`, { services }),
  importJson: (customers) => apiClient.post('/customers/import', { customers }),
  importCsv: (csv) => apiClient.post('/customers/import-csv', { csv }),
  getImpactReport: (params) => apiClient.get('/customers/reports/impact', { params }),
};

export default customersApi;
