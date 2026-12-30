import { X } from 'lucide-react';
import { WIDGET_REGISTRY } from '../widgets/widgetRegistry.js';
import { WidgetRenderer } from '../widgets/WidgetRenderer.jsx';
import { formatEnumLabel } from '../../../utils/formatters.js';

export function WidgetSettingsDrawer({ widget, queryResult, onChange, onClose }) {
  if (!widget) return null;
  const meta = WIDGET_REGISTRY[widget.widgetType];
  const fields = meta?.fields || [];

  const updateConfig = (key, value) => {
    onChange({
      ...widget,
      config: { ...(widget.config || {}), [key]: value },
    });
  };

  return (
    <div
      role="dialog"
      aria-label="Widget settings"
      className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white dark:bg-stone-900 border-l border-stone-200 dark:border-stone-800 shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800">
        <div>
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">Widget Settings</h2>
          <p className="text-[11px] text-stone-500">
            {meta?.label || formatEnumLabel(widget.widgetType, 'Custom Widget')}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close widget settings"
          className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
            Widget Title
          </label>
          <input
            type="text"
            value={widget.title}
            onChange={(e) => onChange({ ...widget, title: e.target.value })}
            className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100"
          />
        </div>

        {fields.map((field) => {
          const val = widget.config?.[field.key] ?? meta?.defaultConfig?.[field.key];
          if (field.type === 'select') {
            return (
              <div key={field.key}>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  {field.label}
                </label>
                <select
                  value={val || ''}
                  onChange={(e) => updateConfig(field.key, e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100"
                >
                  {field.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          }
          if (field.type === 'boolean') {
            return (
              <label
                key={field.key}
                className="flex items-center justify-between py-1 cursor-pointer"
              >
                <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
                  {field.label}
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) => updateConfig(field.key, e.target.checked)}
                  className="rounded border-stone-300 text-orange-600 focus:ring-orange-500"
                />
              </label>
            );
          }
          if (field.type === 'number') {
            return (
              <div key={field.key}>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  {field.label}
                </label>
                <input
                  type="number"
                  min={field.min}
                  max={field.max}
                  value={val ?? ''}
                  onChange={(e) => updateConfig(field.key, Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100"
                />
              </div>
            );
          }
          if (field.type === 'textarea') {
            return (
              <div key={field.key}>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  {field.label}
                </label>
                <textarea
                  rows={5}
                  value={val || ''}
                  onChange={(e) => updateConfig(field.key, e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-mono"
                />
              </div>
            );
          }
          return (
            <div key={field.key}>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                {field.label}
              </label>
              <input
                type="text"
                placeholder={field.placeholder}
                value={val || ''}
                onChange={(e) => updateConfig(field.key, e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100"
              />
            </div>
          );
        })}

        {/* Live Preview */}
        <div className="pt-3 border-t border-stone-200 dark:border-stone-800">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-2">
            Live Preview
          </p>
          <div className="h-44 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-950 p-3 overflow-hidden">
            <p className="text-xs font-semibold text-stone-800 dark:text-stone-100 mb-2 truncate">
              {widget.title}
            </p>
            <div className="h-32">
              <WidgetRenderer widget={widget} queryResult={queryResult} isLoading={false} />
            </div>
          </div>
        </div>
      </div>

      <div className="px-5 py-3 border-t border-stone-200 dark:border-stone-800 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-500"
        >
          Done
        </button>
      </div>
    </div>
  );
}

export default WidgetSettingsDrawer;
