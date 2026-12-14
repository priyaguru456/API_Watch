/**
 * Axios API Base Client
 * Configures base URL, timeout, authentication headers, organization scoping,
 * 401 refresh-once + redirect, structured ApiError with requestId, and API-down signaling.
 */
import axios from 'axios';
import { APP_CONFIG } from '../constants/app.constants.js';
import { ROUTES } from '../constants/routes.js';

export const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export class ApiError extends Error {
  constructor(
    message,
    { status = 0, requestId = null, code = null, details = null, isNetworkError = false } = {}
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.requestId = requestId;
    this.code = code;
    this.details = details;
    this.isNetworkError = isNetworkError;
  }
}

function getCookie(name) {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function notifyApiStatus(down) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('apiwatch:api-status', { detail: { down } }));
  }
}

function clearSessionAndRedirectToLogin() {
  localStorage.removeItem(APP_CONFIG.TOKEN_STORAGE_KEY);
  localStorage.removeItem('apiwatch_active_org_id');
  localStorage.removeItem('apiwatch_user');
  if (typeof window !== 'undefined') {
    const currentPath = window.location.pathname + window.location.search;
    const isAuthOrPublic =
      window.location.pathname === ROUTES.LOGIN ||
      window.location.pathname === ROUTES.REGISTER ||
      window.location.pathname.startsWith('/status/') ||
      window.location.pathname.startsWith('/share/dashboard/');
    if (!isAuthOrPublic) {
      const redirect = encodeURIComponent(currentPath);
      window.location.assign(`${ROUTES.LOGIN}?redirect=${redirect}`);
    }
  }
}

export const apiClient = axios.create({
  baseURL,
  timeout: 10000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let refreshPromise = null;

async function refreshAccessTokenOnce() {
  if (!refreshPromise) {
    const csrfToken = getCookie('csrf_token');
    refreshPromise = axios
      .post(
        `${baseURL}/auth/refresh`,
        {},
        {
          withCredentials: true,
          timeout: 10000,
          headers: csrfToken ? { 'x-csrf-token': csrfToken } : {},
        }
      )
      .then((res) => {
        const token = res?.data?.accessToken;
        if (!token) {
          throw new Error('Refresh response did not include an access token');
        }
        localStorage.setItem(APP_CONFIG.TOKEN_STORAGE_KEY, token);
        return token;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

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

// Response interceptor: normalize errors, refresh once on 401, signal API availability
apiClient.interceptors.response.use(
  (response) => {
    notifyApiStatus(false);
    return response.data;
  },
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status || 0;
    const data = error.response?.data;
    const requestId = data?.requestId || error.response?.headers?.['x-request-id'] || null;

    if (!error.response) {
      notifyApiStatus(true);
      return Promise.reject(
        new ApiError(error.message || 'Network error: API server is unreachable.', {
          status: 0,
          requestId,
          isNetworkError: true,
        })
      );
    }

    notifyApiStatus(false);

    const requestUrl = originalRequest?.url || '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/refresh');

    if (status === 401 && !isAuthEndpoint && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      try {
        const newToken = await refreshAccessTokenOnce();
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(originalRequest);
      } catch (_refreshErr) {
        clearSessionAndRedirectToLogin();
        return Promise.reject(
          new ApiError('Your session has expired. Please sign in again.', {
            status: 401,
            requestId,
          })
        );
      }
    }

    if (status === 401 && !isAuthEndpoint) {
      clearSessionAndRedirectToLogin();
    }

    const message =
      (typeof data?.message === 'string' && data.message) ||
      (typeof data?.error === 'string' && data.error) ||
      data?.error?.message ||
      error.message ||
      'Request failed';

    return Promise.reject(
      new ApiError(message, {
        status,
        requestId,
        code: data?.code || data?.error?.code || null,
        details: data?.details || data?.error?.details || null,
      })
    );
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
