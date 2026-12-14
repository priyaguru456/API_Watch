/**
 * ErrorState Component
 * Displays actionable error messages with status icon, request ID, and retry button.
 */
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button.jsx';

export function ErrorState({
  title = 'Failed to load data',
  error,
  message,
  requestId,
  onRetry,
  retryLabel = 'Try again',
  className = '',
}) {
  const resolvedMessage =
    message ||
    (typeof error === 'string' ? error : error?.message) ||
    'An unexpected error occurred while communicating with the server.';
  const resolvedRequestId = requestId || error?.requestId || null;

  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center p-8 text-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 ${className}`}
    >
      <div className="p-3 rounded-full bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 mb-3">
        <AlertTriangle className="w-6 h-6" aria-hidden="true" />
      </div>
      <h4 className="text-base font-semibold text-red-900 dark:text-red-200 mb-1">{title}</h4>
      <p className="text-sm text-red-700 dark:text-red-300 max-w-md mb-3">{resolvedMessage}</p>
      {resolvedRequestId && (
        <p className="text-[11px] font-mono text-red-600/80 dark:text-red-400/80 bg-red-100/80 dark:bg-red-900/40 px-2.5 py-1 rounded-md mb-4">
          Request ID: {resolvedRequestId}
        </p>
      )}
      {onRetry && (
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}

export default ErrorState;
