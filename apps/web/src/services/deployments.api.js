import api from './api.js';

export const deploymentsApi = {
  list(params = {}) {
    return api.get('/deployments', { params });
  },

  getById(id, params = {}) {
    return api.get(`/deployments/${id}`, { params });
  },

  create(data) {
    return api.post('/deployments', data);
  },

  update(id, data) {
    return api.patch(`/deployments/${id}`, data);
  },

  compare(id, params = {}) {
    return api.get(`/deployments/${id}/compare`, { params });
  },

  getDora(params = {}) {
    return api.get('/deployments/dora', { params });
  },

  getFreeze(params = {}) {
    return api.get('/deployments/freeze', { params });
  },

  createFreeze(data) {
    return api.post('/deployments/freeze', data);
  },

  releaseFreeze(freezeId) {
    return api.delete(`/deployments/freeze/${freezeId}`);
  },

  listMappings() {
    return api.get('/deployments/mappings');
  },

  createMapping(data) {
    return api.post('/deployments/mappings', data);
  },

  deleteMapping(mappingId) {
    return api.delete(`/deployments/mappings/${mappingId}`);
  },

  listKeys() {
    return api.get('/deployments/keys');
  },

  createKey(data) {
    return api.post('/deployments/keys', data);
  },

  deleteKey(keyId) {
    return api.delete(`/deployments/keys/${keyId}`);
  },
};

export default deploymentsApi;
