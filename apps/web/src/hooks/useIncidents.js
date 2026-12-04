/**
 * useIncidents Hook
 * Queries active, investigating, and resolved incident lists and metrics.
 */
import { useQuery } from '@tanstack/react-query';
import { incidentsApi } from '../services/incidents.api.js';

export function useIncidents(params = {}) {
  return useQuery({
    queryKey: ['incidents', params],
    queryFn: () => incidentsApi.getAll(params),
    staleTime: 10000,
  });
}

export function useIncident(id) {
  return useQuery({
    queryKey: ['incident', id],
    queryFn: () => incidentsApi.getById(id),
    enabled: Boolean(id),
    staleTime: 10000,
  });
}

export function useIncidentMetrics() {
  return useQuery({
    queryKey: ['incident-metrics'],
    queryFn: () => incidentsApi.getMetrics(),
    staleTime: 10000,
  });
}

export default useIncidents;
