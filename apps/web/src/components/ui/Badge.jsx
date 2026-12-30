/**
 * Badge Component
 * Status indicators and crisp pill tags with optional live dot indicator.
 */
import { cn } from '../../utils/helpers.js';

export function Badge({
  children,
  variant = 'default',
  dot = false,
  pulse = false,
  className = '',
}) {
  const variants = {
    default:
      'bg-[#fff4ec] text-stone-700 border border-[#f0e4da] dark:bg-[#251e1a] dark:text-stone-300 dark:border-[#332922]',
    brand:
      'bg-orange-50 text-orange-700 border border-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
    success:
      'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    warning:
      'bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    danger:
      'bg-red-50 text-red-700 border border-red-200/80 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
    info: 'bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
  };

  const dotColors = {
    default: 'bg-stone-400',
    brand: 'bg-orange-500',
    success: 'bg-emerald-500',
    warning: 'bg-amber-500',
    danger: 'bg-red-500',
    info: 'bg-sky-500',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold',
        variants[variant] || variants.default,
        className
      )}
    >
      {dot && (
        <span
          className={cn(
            'w-1.5 h-1.5 rounded-full shrink-0',
            dotColors[variant] || dotColors.default,
            pulse && 'animate-pulse'
          )}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

export default Badge;
