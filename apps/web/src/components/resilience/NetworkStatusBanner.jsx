/**
 * NetworkStatusBanner Component
 * Displays an offline banner when the browser loses connectivity and an API-down banner
 * when the backend API is unreachable.
 */
import { useEffect, useState } from 'react';
import { RefreshCw, ServerCrash, WifiOff } from 'lucide-react';
import { apiClient } from '../../services/api.js';

export function NetworkStatusBanner() {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [isApiDown, setIsApiDown] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    const onApiStatus = (e) => {
      if (typeof e?.detail?.down === 'boolean') {
        setIsApiDown(e.detail.down);
      }
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('apiwatch:api-status', onApiStatus);

    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('apiwatch:api-status', onApiStatus);
    };
  }, []);

  const handleRetryConnection = async () => {
    setChecking(true);
    try {
      await apiClient.get('/health');
      setIsApiDown(false);
    } catch {
      setIsApiDown(true);
    } finally {
      setChecking(false);
    }
  };

  if (isOffline) {
    return (
      <div
        role="status"
        aria-live="assertive"
        className="w-full px-4 py-2 bg-amber-600 text-white text-xs font-medium flex items-center justify-center gap-2 shrink-0"
      >
        <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>You are offline. Changes cannot be saved until network connectivity returns.</span>
      </div>
    );
  }

  if (isApiDown) {
    return (
      <div
        role="alert"
        className="w-full px-4 py-2 bg-red-600 text-white text-xs font-medium flex flex-wrap items-center justify-center gap-3 shrink-0"
      >
        <span className="inline-flex items-center gap-2">
          <ServerCrash className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            We can&apos;t reach our servers right now. Live updates and saving changes may not work.
          </span>
        </span>
        <button
          type="button"
          onClick={handleRetryConnection}
          disabled={checking}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white font-semibold transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{checking ? 'Checking...' : 'Retry'}</span>
        </button>
      </div>
    );
  }

  return null;
}

export default NetworkStatusBanner;
