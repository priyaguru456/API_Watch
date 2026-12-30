/**
 * Skeleton Component
 * Loading placeholder skeleton with warm pulsing animation.
 */
import { cn } from '../../utils/helpers.js';

export function Skeleton({ className = '' }) {
  return (
    <div className={cn('animate-pulse rounded-xl bg-[#f3e8df] dark:bg-[#2a221d]', className)} />
  );
}

export default Skeleton;
