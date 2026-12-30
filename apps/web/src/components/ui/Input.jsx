/**
 * Input Component
 * Reusable form input with optional leading icon, trailing slot, and crisp orange focus glow.
 */
import { cn } from '../../utils/helpers.js';

export function Input({
  label,
  error,
  id,
  className = '',
  leadingIcon: LeadingIcon,
  trailing,
  hint,
  ...props
}) {
  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold uppercase tracking-wide text-stone-600 dark:text-stone-300 mb-1.5"
        >
          {label}
        </label>
      )}
      <div className="relative">
        {LeadingIcon && (
          <LeadingIcon
            className="w-4 h-4 text-stone-400 dark:text-stone-500 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
        )}
        <input
          id={id}
          className={cn(
            'w-full py-2.5 border rounded-xl text-sm transition-all focus:outline-none focus:ring-4',
            'bg-white text-stone-900 placeholder:text-stone-400 border-[#e7d8cc] hover:border-orange-300 focus:border-orange-500 focus:ring-orange-500/15',
            'dark:bg-[#14100e] dark:text-stone-100 dark:placeholder:text-stone-500 dark:border-[#352b24] dark:hover:border-orange-500/40 dark:focus:border-orange-500 dark:focus:ring-orange-500/20',
            'disabled:opacity-60 disabled:cursor-not-allowed',
            LeadingIcon ? 'pl-10' : 'pl-3.5',
            trailing ? 'pr-11' : 'pr-3.5',
            error &&
              'border-red-500 hover:border-red-500 focus:border-red-500 focus:ring-red-500/15',
            className
          )}
          {...props}
        />
        {trailing && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
            {trailing}
          </div>
        )}
      </div>
      {hint && !error && (
        <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">{hint}</p>
      )}
      {error && (
        <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      )}
    </div>
  );
}

export default Input;
