/**
 * FloatingMetricCard Component
 * Frosted glass KPI card with subtle CSS 3D perspective tilt on hover.
 */
import { useState } from 'react';
import { cn } from '../../utils/helpers.js';

export function FloatingMetricCard({
  icon: Icon,
  label,
  value,
  meta,
  accent = 'orange',
  className = '',
}) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 10, ry: x * 12 });
  };

  const reset = () => setTilt({ rx: 0, ry: 0 });

  const iconStyles =
    accent === 'emerald'
      ? 'bg-emerald-50 text-emerald-600 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-400 dark:ring-emerald-500/30'
      : 'bg-orange-50 text-orange-600 ring-orange-200/70 dark:bg-orange-500/15 dark:text-orange-400 dark:ring-orange-500/30';

  const valueStyles =
    accent === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-stone-900 dark:text-stone-100';

  return (
    <div
      onPointerMove={handleMove}
      onPointerLeave={reset}
      style={{
        transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        transition:
          tilt.rx === 0 && tilt.ry === 0 ? 'transform 350ms ease' : 'transform 80ms linear',
      }}
      className={cn(
        'aw-glass rounded-2xl p-3.5 shadow-lg shadow-stone-900/5 dark:shadow-black/35 will-change-transform',
        className
      )}
    >
      <div className="flex items-center gap-3">
        {Icon && (
          <div className={cn('p-2 rounded-xl ring-1 shrink-0', iconStyles)}>
            <Icon className="w-4 h-4" aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 truncate">
            {label}
          </p>
          <div className="flex items-baseline gap-1.5">
            <span className={cn('text-lg font-extrabold tracking-tight', valueStyles)}>
              {value}
            </span>
            {meta && (
              <span className="text-[10px] font-semibold text-stone-500 dark:text-stone-400">
                {meta}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default FloatingMetricCard;
