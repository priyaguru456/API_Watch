import api from './api.js';

export const deployGateApi = {
  evaluate(params = {}) {
    return api.get('/deploy-gate/evaluate', { params });
  },

  getSummary(params = {}) {
    return api.get('/deploy-gate/summary', { params });
  },

  listPolicies(params = {}) {
    return api.get('/deploy-gate/policies', { params });
  },

  createPolicy(data) {
    return api.post('/deploy-gate/policies', data);
  },

  updatePolicy(id, data) {
    return api.patch(`/deploy-gate/policies/${id}`, data);
  },

  deletePolicy(id) {
    return api.delete(`/deploy-gate/policies/${id}`);
  },

  listOverrides(params = {}) {
    return api.get('/deploy-gate/overrides', { params });
  },

  createOverride(data) {
    return api.post('/deploy-gate/overrides', data);
  },

  revokeOverride(id) {
    return api.post(`/deploy-gate/overrides/${id}/revoke`);
  },

  listDecisions(params = {}) {
    return api.get('/deploy-gate/decisions', { params });
  },

  verifyProof(data) {
    return api.post('/deploy-gate/verify-proof', data);
  },
};

export default deployGateApi;
