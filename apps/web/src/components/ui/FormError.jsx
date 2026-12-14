/**
 * FormError Component
 * Displays form-level or backend validation errors with request IDs and field details.
 */
import { AlertCircle } from 'lucide-react';

export function FormError({ error, message, details, requestId, className = '' }) {
  const resolvedMessage = message || (typeof error === 'string' ? error : error?.message);
  const resolvedDetails = details || error?.details || null;
  const resolvedRequestId = requestId || error?.requestId || null;

  if (!resolvedMessage && (!resolvedDetails || resolvedDetails.length === 0)) {
    return null;
  }

  return (
    <div
      role="alert"
      className={`p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5 ${className}`}
    >
      <AlertCircle
        className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400"
        aria-hidden="true"
      />
      <div className="flex-1 min-w-0 space-y-1">
        {resolvedMessage && <p className="font-medium break-words">{resolvedMessage}</p>}
        {Array.isArray(resolvedDetails) && resolvedDetails.length > 0 && (
          <ul className="list-disc list-inside space-y-0.5 text-[11px]">
            {resolvedDetails.map((d, idx) => (
              <li key={`${d.field || 'field'}-${idx}`}>
                {d.field ? <span className="font-semibold">{d.field}: </span> : null}
                <span>{d.message}</span>
              </li>
            ))}
          </ul>
        )}
        {resolvedRequestId && (
          <p className="font-mono text-[10px] opacity-80">Request ID: {resolvedRequestId}</p>
        )}
      </div>
    </div>
  );
}

export default FormError;
