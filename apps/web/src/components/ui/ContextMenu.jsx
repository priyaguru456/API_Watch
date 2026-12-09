import { useEffect, useRef } from 'react';

/**
 * Accessible Context Menu for tables and cards.
 * Supports keyboard navigation (ArrowUp, ArrowDown, Escape, Enter) and outside click dismissal.
 */
export function ContextMenu({ open, x, y, items = [], onClose }) {
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const buttons = Array.from(
          menuRef.current?.querySelectorAll('button:not(:disabled)') || []
        );
        if (!buttons.length) return;
        const idx = buttons.indexOf(document.activeElement);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (idx + 1) % buttons.length
            : (idx - 1 + buttons.length) % buttons.length;
        buttons[nextIdx]?.focus();
      }
    };
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleClickOutside);
    // Focus first item
    setTimeout(() => {
      menuRef.current?.querySelector('button:not(:disabled)')?.focus();
    }, 0);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, onClose]);

  if (!open || items.length === 0) return null;

  const clampedX = Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 210);
  const clampedY = Math.min(
    y,
    (typeof window !== 'undefined' ? window.innerHeight : 800) - items.length * 38 - 16
  );

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Context actions"
      style={{ top: Math.max(8, clampedY), left: Math.max(8, clampedX) }}
      className="fixed z-50 min-w-[190px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 text-xs"
    >
      {items.map((item, idx) =>
        item.divider ? (
          <div
            key={`div-${idx}`}
            className="my-1 border-t border-slate-200 dark:border-slate-800"
          />
        ) : (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              item.onClick?.();
              onClose?.();
            }}
            className={`w-full flex items-center gap-2 px-3 py-2 text-left transition-colors focus:outline-none focus:bg-indigo-50 dark:focus:bg-indigo-950/50 ${
              item.danger
                ? 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            } disabled:opacity-40`}
          >
            {item.icon && <item.icon className="w-3.5 h-3.5 shrink-0" />}
            <span>{item.label}</span>
          </button>
        )
      )}
    </div>
  );
}

export default ContextMenu;
