/**
 * useServices Hook
 * Provides queries and mutations for monitored services using TanStack Query.
 */
import { useQuery } from '@tanstack/react-query';
import { servicesApi } from '../services/services.api.js';

export function useServices(params = {}) {
  return useQuery({
    queryKey: ['services', params],
    queryFn: () => servicesApi.getAll(params),
    staleTime: 10000,
  });
}

export function useService(id) {
  return useQuery({
    queryKey: ['service', id],
    queryFn: () => servicesApi.getById(id),
    enabled: Boolean(id),
    staleTime: 10000,
  });
}

export function useServiceChecks(id, params = {}) {
  return useQuery({
    queryKey: ['service-checks', id, params],
    queryFn: () => servicesApi.getChecks(id, params),
    enabled: Boolean(id),
    staleTime: 10000,
  });
}

export default useServices;
