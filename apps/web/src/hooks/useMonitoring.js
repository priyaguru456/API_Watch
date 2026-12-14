/**
 * useMonitoring Hook
 * Queries real-time system health, probe regions, and service check history.
 */
import { useQuery } from '@tanstack/react-query';
import { monitoringApi } from '../services/monitoring.api.js';

export function useSystemHealth() {
  return useQuery({
    queryKey: ['system-health'],
    queryFn: () => monitoringApi.getSystemHealth(),
    refetchInterval: 15000,
  });
}

export function useProbeRegions() {
  return useQuery({
    queryKey: ['monitoring', 'regions'],
    queryFn: () => monitoringApi.getRegions(),
    staleTime: 30000,
  });
}

export function useMonitoringChecks(serviceId, params = {}) {
  return useQuery({
    queryKey: ['monitoring', 'checks', serviceId, params],
    queryFn: () => monitoringApi.getChecks(serviceId, params),
    enabled: Boolean(serviceId),
    staleTime: 5000,
  });
}
