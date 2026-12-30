import { Keyboard, X } from 'lucide-react';
import { SHORTCUT_DEFINITIONS } from '../../hooks/useKeyboardShortcuts.js';

export function ShortcutsHelpModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-orange-500" />
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts help"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2 max-h-[65vh] overflow-y-auto">
          {SHORTCUT_DEFINITIONS.map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800/50 text-xs"
            >
              <span className="text-stone-600 dark:text-stone-300">{s.description}</span>
              <kbd className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono text-[11px] text-stone-800 dark:text-stone-200">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default ShortcutsHelpModal;
