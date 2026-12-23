import { useQuery } from '@tanstack/react-query';
import { deploymentsApi } from '../services/deployments.api.js';

export function useDeployments(params = {}) {
  return useQuery({
    queryKey: ['deployments', params],
    queryFn: async () => {
      const res = await deploymentsApi.list(params);
      return res?.data?.data ? res.data : (res ?? null);
    },
  });
}

export function useDeployment(id, params = {}) {
  return useQuery({
    queryKey: ['deployment', id, params],
    queryFn: async () => {
      const res = await deploymentsApi.getById(id, params);
      return res?.data ?? res ?? null;
    },
    enabled: Boolean(id),
  });
}

export function useDoraMetrics(params = {}) {
  return useQuery({
    queryKey: ['dora-metrics', params],
    queryFn: async () => {
      const res = await deploymentsApi.getDora(params);
      return res?.data ?? res ?? null;
    },
  });
}

export function useDeploymentFreeze(params = {}) {
  return useQuery({
    queryKey: ['deployment-freeze', params],
    queryFn: async () => {
      const res = await deploymentsApi.getFreeze(params);
      return res?.data ?? res ?? null;
    },
  });
}

export function useDeploymentMappings() {
  return useQuery({
    queryKey: ['deployment-mappings'],
    queryFn: async () => {
      const res = await deploymentsApi.listMappings();
      return res?.data?.data || res?.data || [];
    },
  });
}

export function useDeliveryKeys() {
  return useQuery({
    queryKey: ['delivery-keys'],
    queryFn: async () => {
      const res = await deploymentsApi.listKeys();
      return res?.data?.data || res?.data || [];
    },
  });
}
