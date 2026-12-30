/**
 * Dropdown Component
 * Simple selection dropdown component.
 */
export function Dropdown({ label, value, onChange, options = [], className = '' }) {
  return (
    <div className={className}>
      {label && <label className="block text-xs font-medium text-stone-500 mb-1">{label}</label>}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
