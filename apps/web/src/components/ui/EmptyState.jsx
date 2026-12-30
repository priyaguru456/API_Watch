/**
 * EmptyState Component
 * Displays warm, actionable empty list placeholders.
 */
import { Inbox } from 'lucide-react';

export function EmptyState({
  icon: Icon = Inbox,
  title = 'No data available',
  description = 'Get started by creating your first item.',
  action,
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center p-10 text-center rounded-2xl border border-dashed border-[#e8d9cd] dark:border-[#3a2f28] bg-[#fffaf5]/80 dark:bg-[#1b1613]/60 ${className}`}
    >
      {Icon && (
        <div className="p-3.5 rounded-2xl bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 ring-1 ring-orange-200/60 dark:ring-orange-500/25 mb-3.5">
          <Icon className="w-6 h-6" aria-hidden="true" />
        </div>
      )}
      <h4 className="text-base font-semibold text-stone-900 dark:text-stone-100 mb-1">{title}</h4>
      <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mb-5">{description}</p>
      {action}
    </div>
  );
}

export default EmptyState;
