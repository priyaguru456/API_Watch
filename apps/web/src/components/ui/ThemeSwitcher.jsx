/**
 * ThemeSwitcher Component
 * Three-way segmented control: System Default, Light Mode, Dark Mode.
 */
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { cn } from '../../utils/helpers.js';

const THEME_OPTIONS = [
  { id: 'system', label: 'System', title: 'System Default', icon: Monitor },
  { id: 'light', label: 'Light', title: 'Light Mode', icon: Sun },
  { id: 'dark', label: 'Dark', title: 'Dark Mode', icon: Moon },
];

export function ThemeSwitcher({ showLabels = false, size = 'sm', className = '', onChange }) {
  const { theme, setTheme } = useTheme();

  const handleSelect = (mode) => {
    setTheme(mode);
    onChange?.(mode);
  };

  return (
    <div
      role="group"
      aria-label="Theme mode"
      className={cn(
        'inline-flex items-center rounded-xl border border-[#f0e4da] dark:border-[#332922] bg-[#fff4ec]/80 dark:bg-[#251e1a]/80 p-0.5 gap-0.5',
        className
      )}
    >
      {THEME_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => handleSelect(opt.id)}
            aria-label={opt.title}
            aria-pressed={active}
            title={opt.title}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-500/40',
              size === 'sm' ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
              active
                ? 'bg-white dark:bg-[#1b1613] text-orange-600 dark:text-orange-400 shadow-xs ring-1 ring-orange-200/70 dark:ring-orange-500/30'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            )}
          >
            <Icon className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
            {showLabels && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default ThemeSwitcher;
