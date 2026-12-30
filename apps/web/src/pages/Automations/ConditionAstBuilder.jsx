import { Plus, Trash2 } from 'lucide-react';

const OPERATORS = [
  { value: 'eq', label: 'equals' },
  { value: 'neq', label: 'does not equal' },
  { value: 'contains', label: 'contains' },
  { value: 'not_contains', label: 'does not contain' },
  { value: 'starts_with', label: 'starts with' },
  { value: 'ends_with', label: 'ends with' },
  { value: 'gt', label: 'is greater than' },
  { value: 'gte', label: 'is at least' },
  { value: 'lt', label: 'is less than' },
  { value: 'lte', label: 'is at most' },
  { value: 'exists', label: 'exists' },
  { value: 'not_exists', label: 'does not exist' },
  { value: 'regex', label: 'matches pattern' },
];

export function ConditionAstBuilder({ value, onChange, suggestedFields = [] }) {
  const ast = value || { op: 'and', rules: [] };
  const isGroup = ast.op === 'and' || ast.op === 'or';
  const rules = isGroup ? ast.rules || [] : [ast];
  const groupOp = isGroup ? ast.op : 'and';

  const updateRule = (idx, patch) => {
    const next = rules.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onChange({ op: groupOp, rules: next });
  };

  const addRule = () => {
    const defaultField = suggestedFields[0] || 'service.name';
    onChange({
      op: groupOp,
      rules: [...rules, { field: defaultField, operator: 'contains', value: '' }],
    });
  };

  const removeRule = (idx) => {
    const next = rules.filter((_, i) => i !== idx);
    onChange(next.length === 0 ? null : { op: groupOp, rules: next });
  };

  return (
    <div className="space-y-3 rounded-lg border border-stone-200 dark:border-stone-700 p-4 bg-stone-50 dark:bg-stone-900/50">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Match
          </span>
          <select
            value={groupOp}
            onChange={(e) => onChange({ op: e.target.value, rules })}
            className="text-xs rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-2 py-1"
          >
            <option value="and">ALL of these conditions</option>
            <option value="or">ANY of these conditions</option>
          </select>
        </div>
        <button
          type="button"
          onClick={addRule}
          className="inline-flex items-center space-x-1 text-xs font-medium text-orange-600 dark:text-orange-400 hover:underline"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add condition</span>
        </button>
      </div>

      {rules.length === 0 ? (
        <p className="text-xs text-stone-500">
          No conditions configured — automation runs for every matching trigger event.
        </p>
      ) : (
        <div className="space-y-2">
          {rules.map((rule, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                list="automation-event-fields"
                value={rule.field || ''}
                onChange={(e) => updateRule(idx, { field: e.target.value })}
                placeholder="e.g. Service name or severity"
                className="flex-1 min-w-[160px] text-sm rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-2.5 py-1.5"
              />
              <select
                value={rule.operator || 'eq'}
                onChange={(e) => updateRule(idx, { operator: e.target.value })}
                className="text-sm rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-2.5 py-1.5"
              >
                {OPERATORS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </select>
              {!['exists', 'not_exists'].includes(rule.operator) && (
                <input
                  type="text"
                  value={rule.value ?? ''}
                  onChange={(e) => updateRule(idx, { value: e.target.value })}
                  placeholder="value"
                  className="flex-1 min-w-[140px] text-sm rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-2.5 py-1.5"
                />
              )}
              <button
                type="button"
                onClick={() => removeRule(idx)}
                className="p-1.5 text-stone-400 hover:text-rose-500"
                title="Remove condition"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <datalist id="automation-event-fields">
        {suggestedFields.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
    </div>
  );
}
