/**
 * Backtest & Simulation API Service
 * Runs non-mutating historical simulations and polls/cancels background backtest jobs.
 */
import { apiClient } from './api.js';

export const backtestApi = {
  backtestRule: (ruleId, payload) => apiClient.post(`/alert-rules/${ruleId}/backtest`, payload),
  backtestConfig: (payload) => apiClient.post('/incident-config/backtest', payload),
  getJob: (jobId) => apiClient.get(`/incident-config/backtest/${jobId}`),
  cancelJob: (jobId) => apiClient.post(`/incident-config/backtest/${jobId}/cancel`),
};

export default backtestApi;
