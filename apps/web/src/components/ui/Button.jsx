/**
 * Button Component
 * Reusable button with warm citrus primary styling, soft/outline/ghost/danger variants, and loading spinner.
 */
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/helpers.js';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  isLoading = false,
  type = 'button',
  onClick,
  ...props
}) {
  const baseStyles =
    'inline-flex items-center justify-center font-semibold rounded-xl transition-all duration-150 cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-canvas active:scale-[0.985] disabled:opacity-55 disabled:cursor-not-allowed disabled:active:scale-100';

  const variants = {
    primary:
      'bg-gradient-to-b from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-600/25 hover:from-orange-500 hover:to-orange-700 hover:shadow-md hover:shadow-orange-600/30 focus:ring-orange-500',
    soft: 'bg-orange-50 text-orange-700 hover:bg-orange-100 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-500/25 focus:ring-orange-400 border border-orange-200/70 dark:border-orange-500/30',
    secondary:
      'bg-[#fff4ec] text-stone-800 hover:bg-[#ffe8d8] border border-[#f0e4da] dark:bg-[#251e1a] dark:text-stone-200 dark:border-[#332922] dark:hover:bg-[#312822] focus:ring-stone-400',
    danger: 'bg-red-600 text-white shadow-sm shadow-red-600/20 hover:bg-red-700 focus:ring-red-500',
    outline:
      'border border-[#e6d7cb] text-stone-700 hover:bg-[#fff4ec] hover:border-orange-300 dark:border-[#3d3129] dark:text-stone-200 dark:hover:bg-[#251e1a] dark:hover:border-orange-500/40 focus:ring-orange-400',
    ghost:
      'text-stone-600 hover:bg-[#fff4ec] hover:text-stone-900 dark:text-stone-300 dark:hover:bg-[#251e1a] dark:hover:text-stone-100 focus:ring-orange-400',
    emerald:
      'bg-emerald-600 text-white shadow-sm shadow-emerald-600/25 hover:bg-emerald-700 focus:ring-emerald-500',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-6 py-3 text-sm sm:text-base',
  };

  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      onClick={onClick}
      className={cn(baseStyles, variants[variant] || variants.primary, sizes[size], className)}
      {...props}
    >
      {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

export default Button;
