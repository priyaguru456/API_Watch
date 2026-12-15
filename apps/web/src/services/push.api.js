import { apiClient } from './api.js';

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const pushApi = {
  getVapidPublicKey: () => apiClient.get('/push/vapid-public-key'),
  listSubscriptions: () => apiClient.get('/push/subscriptions'),
  registerSubscription: (data) => apiClient.post('/push/subscriptions', data),
  revokeSubscription: (id) => apiClient.delete(`/push/subscriptions/${id}`),
  getPreferences: () => apiClient.get('/push/preferences'),
  updatePreferences: (data) => apiClient.put('/push/preferences', data),
  sendTest: () => apiClient.post('/push/test'),
};

export default pushApi;
