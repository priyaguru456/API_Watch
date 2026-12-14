/**
 * Toast Context & Viewport
 * Provides consistent application-wide toast notifications with icons, request IDs, and auto-dismiss.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const VARIANT_STYLES = {
  success: {
    container:
      'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100',
    Icon: CheckCircle2,
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    role: 'status',
  },
  error: {
    container:
      'bg-red-50 dark:bg-red-950/90 border-red-200 dark:border-red-800 text-red-900 dark:text-red-100',
    Icon: AlertCircle,
    iconClass: 'text-red-600 dark:text-red-400',
    role: 'alert',
  },
  warning: {
    container:
      'bg-amber-50 dark:bg-amber-950/90 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100',
    Icon: AlertTriangle,
    iconClass: 'text-amber-600 dark:text-amber-400',
    role: 'alert',
  },
  info: {
    container:
      'bg-indigo-50 dark:bg-indigo-950/90 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-100',
    Icon: Info,
    iconClass: 'text-indigo-600 dark:text-indigo-400',
    role: 'status',
  },
};

export function ToastViewport({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-full max-w-sm px-4 sm:px-0 pointer-events-none"
    >
      {toasts.map((item) => {
        const style = VARIANT_STYLES[item.variant] || VARIANT_STYLES.info;
        const Icon = style.Icon;
        return (
          <div
            key={item.id}
            role={style.role}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-lg backdrop-blur-xs text-xs ${style.container}`}
          >
            <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.iconClass}`} aria-hidden="true" />
            <div className="flex-1 min-w-0">
              {item.title && <p className="font-semibold mb-0.5">{item.title}</p>}
              <p className="break-words">{item.message}</p>
              {item.requestId && (
                <p className="mt-1 font-mono text-[10px] opacity-75">
                  Request ID: {item.requestId}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              aria-label="Dismiss notification"
              className="shrink-0 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (variant, message, options = {}) => {
      if (!message) return null;
      const id = options.id || `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const duration = options.duration ?? (variant === 'error' ? 7000 : 4500);

      setToasts((prev) => {
        const filtered = prev.filter((t) => t.id !== id);
        return [
          ...filtered.slice(-4),
          {
            id,
            variant,
            title: options.title || null,
            message,
            requestId: options.requestId || null,
          },
        ];
      });

      if (duration > 0) {
        const existingTimer = timersRef.current.get(id);
        if (existingTimer) clearTimeout(existingTimer);
        const timer = setTimeout(() => dismiss(id), duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss]
  );

  const toast = useMemo(
    () => ({
      success: (message, options) => push('success', message, options),
      error: (message, options) => push('error', message, options),
      warning: (message, options) => push('warning', message, options),
      info: (message, options) => push('info', message, options),
      dismiss,
    }),
    [push, dismiss]
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      success: () => {},
      error: () => {},
      warning: () => {},
      info: () => {},
      dismiss: () => {},
    };
  }
  return ctx;
}

export default ToastProvider;
