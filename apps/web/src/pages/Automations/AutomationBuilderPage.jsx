import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, History, Play, Plus, Save, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { automationsApi } from '../../services/automations.api.js';
import { ROUTES } from '../../constants/routes.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges.js';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { FormError } from '../../components/ui/FormError.jsx';
import { ConditionAstBuilder } from './ConditionAstBuilder.jsx';

const automationFormSchema = z.object({
  name: z.string().trim().min(1, 'Automation name is required'),
  actions: z.array(z.any()).min(1, 'At least one action is required'),
});

const DEFAULT_ACTION = {
  id: '',
  type: 'notify.channel',
  config: { channelName: 'backend-team', message: 'Automated alert' },
  retryPolicy: { maxAttempts: 1, backoffMs: 100 },
  timeoutMs: 5000,
  onFailure: { mode: 'abort' },
};

export function AutomationBuilderPage() {
  const { automationId } = useParams();
  const navigate = useNavigate();
  const isEditing = Boolean(automationId);

  const [tab, setTab] = useState('editor');
  const [catalog, setCatalog] = useState({
    events: [],
    triggers: [],
    actions: [],
    destructiveActions: [],
  });
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggerType, setTriggerType] = useState('check.failed_n');
  const [triggerConfig, setTriggerConfig] = useState({ consecutiveFailures: 3 });
  const [conditions, setConditions] = useState(null);
  const [actions, setActions] = useState([{ ...DEFAULT_ACTION, id: 'action-1' }]);
  const [enabled, setEnabled] = useState(true);
  const [dryRun, setDryRun] = useState(false);

  const [versions, setVersions] = useState([]);
  const [executions, setExecutions] = useState([]);
  const [dryRunResults, setDryRunResults] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [isDirty, setIsDirty] = useState(false);
  const toast = useToast();
  const blocker = useUnsavedChanges(isDirty);

  useEffect(() => {
    automationsApi
      .getCatalog()
      .then((res) => {
        if (res.data) setCatalog(res.data);
      })
      .catch((err) => {
        setError(err);
        toast.error(err?.message || 'Failed to load automations catalog', {
          requestId: err?.requestId,
        });
      });
  }, [toast]);

  useEffect(() => {
    if (!automationId) return;
    automationsApi
      .getById(automationId)
      .then((res) => {
        const auto = res.data?.automation;
        if (!auto) return;
        setName(auto.name || '');
        setDescription(auto.description || '');
        setTriggerType(auto.trigger?.type || 'check.failed_n');
        setTriggerConfig(auto.trigger?.config || {});
        setConditions(auto.conditions || null);
        setActions(Array.isArray(auto.actions) ? auto.actions : []);
        setEnabled(Boolean(auto.enabled));
        setDryRun(Boolean(auto.dryRun));
        setVersions(auto.versions || []);
        setExecutions(auto.executions || []);
        setIsDirty(false);
      })
      .catch((err) => {
        setError(err);
      });
  }, [automationId]);

  const selectedEventMeta = catalog.events?.find((e) => e.eventType === triggerType);
  const suggestedFields = selectedEventMeta?.fields || ['service.name', 'incident.severity'];

  const handleSave = async (e) => {
    e.preventDefault();
    setError(null);
    const parsed = automationFormSchema.safeParse({ name, actions });
    if (!parsed.success) {
      setError({
        message: parsed.error.errors[0]?.message || 'Please fix the validation errors',
        details: parsed.error.errors.map((err) => ({
          field: err.path.join('.'),
          message: err.message,
        })),
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: parsed.data.name,
        description,
        trigger: { type: triggerType, config: triggerConfig },
        conditions,
        actions,
        enabled,
        dryRun,
      };
      if (isEditing) {
        const res = await automationsApi.update(automationId, payload);
        if (res.data?.automation) {
          const verRes = await automationsApi.getVersions(automationId);
          setVersions(verRes.data?.versions || []);
        }
        setIsDirty(false);
        toast.success('Automation updated.');
      } else {
        const res = await automationsApi.create(payload);
        setIsDirty(false);
        toast.success('Automation created.');
        if (res.data?.automation?.id) {
          navigate(`/automations/${res.data.automation.id}`);
        }
      }
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDryRun = async () => {
    if (!automationId) return;
    setError('');
    try {
      const res = await automationsApi.dryRun(automationId, { limit: 5 });
      setDryRunResults(res.data?.results || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  };

  const addAction = () => {
    setActions((prev) => [
      ...prev,
      { ...DEFAULT_ACTION, id: `action-${prev.length + 1}`, config: { ...DEFAULT_ACTION.config } },
    ]);
  };

  const updateAction = (idx, patch) => {
    setActions((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  };

  const removeAction = (idx) => {
    setActions((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveAction = (idx, dir) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= actions.length) return;
    const copy = [...actions];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    setActions(copy);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <Link
            to={ROUTES.AUTOMATIONS}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {isEditing ? name || 'Edit Automation' : 'New Automation'}
            </h1>
            <p className="text-xs text-slate-500">
              Visual rule builder: Trigger → Conditions AST → Ordered Actions
            </p>
          </div>
        </div>
        {isEditing && (
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handleDryRun}
              className="inline-flex items-center space-x-2 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-sm font-medium"
            >
              <Play className="h-4 w-4" />
              <span>Dry Run (Last 5 Events)</span>
            </button>
          </div>
        )}
      </div>

      <FormError error={error} />
      <ConfirmDialog
        isOpen={blocker.state === 'blocked'}
        title="Unsaved Automation Changes"
        description="You have unsaved changes in this automation. Leave without saving?"
        confirmLabel="Discard Changes"
        cancelLabel="Stay"
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />

      {isEditing && (
        <div className="flex space-x-1 border-b border-slate-200 dark:border-slate-800">
          {[
            { id: 'editor', label: 'Visual Editor' },
            { id: 'executions', label: `Execution History (${executions.length})` },
            { id: 'versions', label: `Version History (${versions.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 text-sm font-medium border-b-2 ${
                tab === t.id
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {tab === 'editor' && (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Metadata */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Automation Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="e.g. Payment Failure SEV1 Escalation"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-end space-x-6 pb-2">
                <label className="inline-flex items-center space-x-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Enabled</span>
                </label>
                <label className="inline-flex items-center space-x-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dryRun}
                    onChange={(e) => setDryRun(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Dry-Run Mode (no side effects)</span>
                </label>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional description of what this automation does"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* 1. Trigger */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              1. When (Trigger)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <select
                value={triggerType}
                onChange={(e) => setTriggerType(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {(catalog.events || []).map((ev) => (
                  <option key={ev.eventType} value={ev.eventType}>
                    {ev.label} ({ev.eventType})
                  </option>
                ))}
              </select>
              {triggerType === 'check.failed_n' && (
                <input
                  type="number"
                  min={1}
                  value={triggerConfig.consecutiveFailures ?? 3}
                  onChange={(e) =>
                    setTriggerConfig({
                      ...triggerConfig,
                      consecutiveFailures: Number(e.target.value),
                    })
                  }
                  placeholder="Consecutive failures (N)"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              )}
              {triggerType === 'ssl.expiring' && (
                <input
                  type="number"
                  min={1}
                  value={triggerConfig.daysRemainingThreshold ?? 14}
                  onChange={(e) =>
                    setTriggerConfig({
                      ...triggerConfig,
                      daysRemainingThreshold: Number(e.target.value),
                    })
                  }
                  placeholder="Days remaining threshold"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              )}
            </div>
          </div>

          {/* 2. Conditions */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              2. If (Safe Condition AST)
            </h2>
            <ConditionAstBuilder
              value={conditions}
              onChange={setConditions}
              suggestedFields={suggestedFields}
            />
          </div>

          {/* 3. Ordered Actions */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                3. Then (Ordered Actions)
              </h2>
              <button
                type="button"
                onClick={addAction}
                className="inline-flex items-center space-x-1 text-xs font-medium px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Action</span>
              </button>
            </div>

            <div className="space-y-3">
              {actions.map((act, idx) => {
                const isDestructive = catalog.destructiveActions?.includes(act.type);
                return (
                  <div
                    key={act.id || idx}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-slate-400">#{idx + 1}</span>
                        <select
                          value={act.type}
                          onChange={(e) => updateAction(idx, { type: e.target.value })}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm font-medium"
                        >
                          {(catalog.actions || []).map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        {isDestructive && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-medium">
                            ADMIN required
                          </span>
                        )}
                      </div>
                      <div className="flex items-center space-x-1">
                        <button
                          type="button"
                          onClick={() => moveAction(idx, -1)}
                          className="p-1 text-slate-400 hover:text-slate-700"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveAction(idx, 1)}
                          className="p-1 text-slate-400 hover:text-slate-700"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeAction(idx)}
                          className="p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block text-slate-500 mb-1">Config (JSON)</label>
                        <textarea
                          rows={2}
                          value={JSON.stringify(act.config || {})}
                          onChange={(e) => {
                            try {
                              updateAction(idx, { config: JSON.parse(e.target.value) });
                            } catch {
                              // allow typing until valid JSON
                            }
                          }}
                          className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-2"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-500 mb-1">
                          Retry Attempts / Timeout (ms)
                        </label>
                        <div className="flex space-x-2">
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={act.retryPolicy?.maxAttempts ?? 1}
                            onChange={(e) =>
                              updateAction(idx, {
                                retryPolicy: {
                                  ...(act.retryPolicy || {}),
                                  maxAttempts: Number(e.target.value),
                                },
                              })
                            }
                            className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                          />
                          <input
                            type="number"
                            min={100}
                            value={act.timeoutMs ?? 5000}
                            onChange={(e) =>
                              updateAction(idx, { timeoutMs: Number(e.target.value) })
                            }
                            className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-slate-500 mb-1">On Failure</label>
                        <select
                          value={act.onFailure?.mode || 'abort'}
                          onChange={(e) =>
                            updateAction(idx, {
                              onFailure: { ...(act.onFailure || {}), mode: e.target.value },
                            })
                          }
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        >
                          <option value="abort">Abort execution</option>
                          <option value="continue">Continue to next step</option>
                          <option value="fallback">Run fallback actions</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>
                {saving ? 'Saving...' : isEditing ? 'Save New Version' : 'Create Automation'}
              </span>
            </button>
          </div>
        </form>
      )}

      {dryRunResults && (
        <div className="p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-3">
          <h3 className="font-semibold text-sm text-amber-900 dark:text-amber-200">
            Dry-Run Simulation Results (Zero Side Effects)
          </h3>
          {dryRunResults.length === 0 ? (
            <p className="text-xs text-amber-800 dark:text-amber-300">
              No recent domain events found to simulate against.
            </p>
          ) : (
            dryRunResults.map((r, i) => (
              <div
                key={i}
                className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs space-y-1"
              >
                <div className="font-semibold">
                  Event <code>{r.eventType}</code> ({r.eventId}) —{' '}
                  {r.matched ? 'MATCHED' : `SKIPPED (${r.reason})`}
                </div>
                {r.actionLogs?.map((log) => (
                  <div key={log.id} className="text-slate-600 dark:text-slate-300 pl-2">
                    • {log.actionType}: {log.explanation}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'executions' && (
        <div className="space-y-3">
          {executions.map((ex) => (
            <div
              key={ex.id}
              className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
            >
              <div className="flex justify-between text-sm">
                <span className="font-semibold">
                  {ex.status} · <code>{ex.eventType}</code>
                </span>
                <span className="text-xs text-slate-400">
                  {new Date(ex.startedAt).toLocaleString()}
                </span>
              </div>
              {ex.error && <p className="text-xs text-rose-500">{ex.error}</p>}
            </div>
          ))}
        </div>
      )}

      {tab === 'versions' && (
        <div className="space-y-3">
          {versions.map((v) => (
            <div
              key={v.id}
              className="flex items-center justify-between p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            >
              <div className="flex items-center space-x-3">
                <History className="h-4 w-4 text-indigo-500" />
                <div>
                  <div className="text-sm font-semibold">
                    v{v.version} — {v.name}
                  </div>
                  <div className="text-xs text-slate-500">{v.changeNote || 'Updated'}</div>
                </div>
              </div>
              <span className="text-xs text-slate-400">
                {new Date(v.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default AutomationBuilderPage;
