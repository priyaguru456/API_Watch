import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

/**
 * Registers the PWA service worker, handles update prompts (SKIP_WAITING),
 * and surfaces an offline read-only banner when network connectivity is lost.
 */
export function PwaManager() {
  const [waitingWorker, setWaitingWorker] = useState(null);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return undefined;
    }

    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    const onControllerChange = () => {
      // Only reload when replacing an existing active SW, never on initial SW claim
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        if (registration.waiting) {
          setWaitingWorker(registration.waiting);
        }

        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              setWaitingWorker(newWorker);
            }
          });
        });

        return registration;
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const handleApplyUpdate = () => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  return (
    <>
      {isOffline && (
        <div
          role="status"
          data-testid="pwa-offline-banner"
          className="fixed top-0 inset-x-0 z-50 bg-amber-500 text-stone-950 px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 shadow-md"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>You&apos;re offline — showing your last saved incidents &amp; schedule</span>
        </div>
      )}

      {waitingWorker && (
        <div
          role="alert"
          data-testid="pwa-update-banner"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-96 z-50 bg-stone-900 text-white border border-orange-500/40 rounded-xl p-3 shadow-xl flex items-center justify-between gap-3"
        >
          <div className="text-xs">
            <p className="font-semibold">Update available</p>
            <p className="text-stone-300">Reload to get the latest version of APIWatch.</p>
          </div>
          <button
            type="button"
            onClick={handleApplyUpdate}
            className="min-h-[44px] px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reload
          </button>
        </div>
      )}
    </>
  );
}

export default PwaManager;
