import apiClient from './api.js';

function getActiveOrgId() {
  return localStorage.getItem('apiwatch_active_org_id') || '';
}

export const usageApi = {
  getPlans() {
    return apiClient.get('/plans');
  },
  getOrgUsage(orgId = getActiveOrgId()) {
    return apiClient.get(`/orgs/${orgId}/usage`);
  },
  getOrgEntitlements(orgId = getActiveOrgId()) {
    return apiClient.get(`/orgs/${orgId}/entitlements`);
  },
  upsertOverride(payload, orgId = getActiveOrgId()) {
    return apiClient.put(`/orgs/${orgId}/overrides`, payload);
  },
  deleteOverride(key, orgId = getActiveOrgId()) {
    return apiClient.delete(`/orgs/${orgId}/overrides/${encodeURIComponent(key)}`);
  },
  startTrial(payload, orgId = getActiveOrgId()) {
    return apiClient.post(`/orgs/${orgId}/trial`, payload);
  },
  getOrgFeatureFlags(orgId = getActiveOrgId()) {
    return apiClient.get(`/orgs/${orgId}/feature-flags`);
  },
};

export const platformAdminApi = {
  getTenants() {
    return apiClient.get('/admin/tenants');
  },
  getTopConsumers(metric = 'checksExecuted', limit = 10) {
    return apiClient.get('/admin/top-consumers', { params: { metric, limit } });
  },
  getAbuseSignals() {
    return apiClient.get('/admin/abuse-signals');
  },
  suspendTenant(orgId, reason) {
    return apiClient.post(`/admin/tenants/${orgId}/suspend`, { reason });
  },
  unsuspendTenant(orgId) {
    return apiClient.post(`/admin/tenants/${orgId}/unsuspend`);
  },
  changeTenantPlan(orgId, planCode) {
    return apiClient.patch(`/admin/tenants/${orgId}/plan`, { planCode });
  },
};
