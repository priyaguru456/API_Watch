import api from './api.js';

export const automationsApi = {
  list() {
    return api.get('/automations');
  },
  getById(id) {
    return api.get(`/automations/${id}`);
  },
  create(data) {
    return api.post('/automations', data);
  },
  update(id, data) {
    return api.patch(`/automations/${id}`, data);
  },
  toggle(id, enabled) {
    return api.post(`/automations/${id}/toggle`, { enabled });
  },
  remove(id) {
    return api.delete(`/automations/${id}`);
  },
  getRecipes() {
    return api.get('/automations/recipes');
  },
  installRecipe(recipeId, body = {}) {
    return api.post(`/automations/from-recipe/${recipeId}`, body);
  },
  getCatalog() {
    return api.get('/automations/catalog');
  },
  getKillSwitch() {
    return api.get('/automations/settings/kill-switch');
  },
  setKillSwitch(killSwitch) {
    return api.put('/automations/settings/kill-switch', { killSwitch });
  },
  listExecutions(params = {}) {
    return api.get('/automations/executions', { params });
  },
  rerunExecution(executionId) {
    return api.post(`/automations/executions/${executionId}/rerun`);
  },
  listApprovals(params = {}) {
    return api.get('/automations/approvals', { params });
  },
  decideApproval(approvalId, decision, note = '') {
    return api.post(`/automations/approvals/${approvalId}/decide`, { decision, note });
  },
  dryRun(id, body = {}) {
    return api.post(`/automations/${id}/dry-run`, body);
  },
  getVersions(id) {
    return api.get(`/automations/${id}/versions`);
  },
};
