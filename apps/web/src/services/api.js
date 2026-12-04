/**
 * Axios API Base Client
 * Configures base URL, timeout, authentication headers, organization scoping, and response interceptors.
 */
import axios from 'axios';
import { APP_CONFIG } from '../constants/app.constants.js';

export const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const apiClient = axios.create({
  baseURL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach bearer token and organization ID
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(APP_CONFIG.TOKEN_STORAGE_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    const activeOrgId = localStorage.getItem('apiwatch_active_org_id');
    if (activeOrgId) {
      config.headers['X-Organization-Id'] = activeOrgId;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: handle 401 unauth
apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem(APP_CONFIG.TOKEN_STORAGE_KEY);
    }
    const message = error.response?.data?.message || error.response?.data?.error || error.message;
    return Promise.reject(new Error(message));
  }
);

/**
 * Constructs an authenticated EventSource SSE URL for browser connection.
 * @param {string} organizationId
 * @returns {string}
 */
export function getEventsSseUrl(organizationId) {
  const token = localStorage.getItem(APP_CONFIG.TOKEN_STORAGE_KEY) || '';
  return `${baseURL}/events?token=${encodeURIComponent(token)}&organizationId=${encodeURIComponent(organizationId || '')}`;
}

export default apiClient;
