import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Globe, Play, Plus, ShieldAlert, Trash2, Eye, Edit3 } from 'lucide-react';
import { browserMonitorsApi } from '../../services/browser-monitors.api.js';

const ACTIONS = [
  'goto',
  'click',
  'fill',
  'select',
  'press',
  'waitForSelector',
  'expectText',
  'expectVisible',
  'expectUrl',
  'screenshot',
];

function createEmptyStep(action = 'goto') {
  if (action === 'goto') return { action: 'goto', name: 'Navigate', url: 'https://' };
  if (action === 'fill') return { action: 'fill', name: 'Fill field', selector: '', value: '' };
  if (action === 'select')
    return { action: 'select', name: 'Select option', selector: '', value: '' };
  if (action === 'press') return { action: 'press', name: 'Press key', selector: '', key: 'Enter' };
  if (action === 'expectText') {
    return {
      action: 'expectText',
      name: 'Expect text',
      selector: '',
      expectedText: '',
      matchMode: 'contains',
    };
  }
  if (action === 'expectUrl') {
    return { action: 'expectUrl', name: 'Expect URL', expectedUrl: '', matchMode: 'contains' };
  }
  if (action === 'screenshot')
    return { action: 'screenshot', name: 'Capture screenshot', fullPage: false };
  return { action, name: action, selector: '' };
}

export default function BrowserMonitorsPage() {
  const [monitors, setMonitors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [runningId, setRunningId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const [form, setForm] = useState({
    name: '',
    targetUrl: 'https://',
    interval: 300,
    regions: 'us-east-1',
    quorumCount: 1,
    failureThreshold: 3,
    secretRefs: '',
    screenshotOnSuccess: false,
    lcpMs: 2500,
    cls: 0.1,
    inpMs: 200,
    ttfbMs: 800,
    steps: [createEmptyStep('goto')],
  });

  const loadMonitors = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await browserMonitorsApi.listMonitors();
      setMonitors(res.browserMonitors || []);
      if (res.sensitiveWarning) setWarning(res.sensitiveWarning);
    } catch (err) {
      setError(err?.message || 'Failed to load browser monitors');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMonitors();
  }, [loadMonitors]);

  function openNewBuilder() {
    setEditingId(null);
    setTestResult(null);
    setForm({
      name: '',
      targetUrl: 'https://',
      interval: 300,
      regions: 'us-east-1',
      quorumCount: 1,
      failureThreshold: 3,
      secretRefs: '',
      screenshotOnSuccess: false,
      lcpMs: 2500,
      cls: 0.1,
      inpMs: 200,
      ttfbMs: 800,
      steps: [createEmptyStep('goto')],
    });
    setBuilderOpen(true);
  }

  function openEditBuilder(m) {
    setEditingId(m.id);
    setTestResult(null);
    setForm({
      name: m.name || '',
      targetUrl: m.targetUrl || 'https://',
      interval: m.interval || 300,
      regions: Array.isArray(m.regions) ? m.regions.join(', ') : 'us-east-1',
      quorumCount: m.quorumCount || 1,
      failureThreshold: m.failureThreshold || 3,
      secretRefs: Array.isArray(m.secretRefs) ? m.secretRefs.join(', ') : '',
      screenshotOnSuccess: Boolean(m.screenshotOnSuccess),
      lcpMs: m.webVitalsBudget?.lcpMs ?? 2500,
      cls: m.webVitalsBudget?.cls ?? 0.1,
      inpMs: m.webVitalsBudget?.inpMs ?? 200,
      ttfbMs: m.webVitalsBudget?.ttfbMs ?? 800,
      steps: Array.isArray(m.steps) && m.steps.length > 0 ? m.steps : [createEmptyStep('goto')],
    });
    setBuilderOpen(true);
  }

  function buildPayload() {
    return {
      name: form.name.trim(),
      targetUrl: form.targetUrl.trim(),
      interval: Number(form.interval) || 300,
      regions: form.regions
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean),
      quorumCount: Number(form.quorumCount) || 1,
      failureThreshold: Number(form.failureThreshold) || 3,
      secretRefs: form.secretRefs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      screenshotOnSuccess: Boolean(form.screenshotOnSuccess),
      webVitalsBudget: {
        lcpMs: Number(form.lcpMs) || 2500,
        cls: Number(form.cls) || 0.1,
        inpMs: Number(form.inpMs) || 200,
        ttfbMs: Number(form.ttfbMs) || 800,
      },
      steps: form.steps,
    };
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = buildPayload();
      if (editingId) {
        await browserMonitorsApi.updateMonitor(editingId, payload);
      } else {
        await browserMonitorsApi.createMonitor(payload);
      }
      setBuilderOpen(false);
      await loadMonitors();
    } catch (err) {
      setError(err?.message || 'Failed to save browser monitor');
    } finally {
      setSaving(false);
    }
  }

  async function handleTestRun() {
    setSaving(true);
    setError('');
    setTestResult(null);
    try {
      const payload = buildPayload();
      const res = await browserMonitorsApi.testRunMonitor({
        targetUrl: payload.targetUrl,
        steps: payload.steps,
        secretRefs: payload.secretRefs,
        webVitalsBudget: payload.webVitalsBudget,
        screenshotOnSuccess: true,
      });
      setTestResult(res);
    } catch (err) {
      setError(err?.message || 'Test run failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleRunNow(id) {
    setRunningId(id);
    setError('');
    try {
      await browserMonitorsApi.runMonitor(id);
      await loadMonitors();
    } catch (err) {
      setError(err?.message || 'Failed to run browser monitor');
    } finally {
      setRunningId(null);
    }
  }

  async function handleDelete(id) {
    setError('');
    try {
      await browserMonitorsApi.deleteMonitor(id);
      await loadMonitors();
    } catch (err) {
      setError(err?.message || 'Failed to delete browser monitor');
    }
  }

  function updateStep(index, patch) {
    setForm((prev) => {
      const next = [...prev.steps];
      next[index] = { ...next[index], ...patch };
      return { ...prev, steps: next };
    });
  }

  function changeStepAction(index, newAction) {
    setForm((prev) => {
      const next = [...prev.steps];
      next[index] = createEmptyStep(newAction);
      return { ...prev, steps: next };
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Globe className="w-6 h-6 text-indigo-500" />
            Browser Monitors
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Declarative Playwright journeys in an isolated egress-filtered sandbox with screenshots,
            traces, HAR, and Web Vitals.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewBuilder}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
        >
          <Plus className="w-4 h-4" />
          New Browser Monitor
        </button>
      </div>

      {warning && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{warning}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-3 text-sm text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {builderOpen && (
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {editingId ? 'Edit Browser Monitor' : 'Declarative Script Builder'}
            </h2>
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="text-sm text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">Monitor Name</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Checkout Login Flow"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Target URL (Verified Domain Required)
              </span>
              <input
                type="url"
                required
                value={form.targetUrl}
                onChange={(e) => setForm({ ...form, targetUrl: e.target.value })}
                placeholder="https://app.example.com/login"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Interval (seconds)
              </span>
              <input
                type="number"
                min={30}
                max={86400}
                value={form.interval}
                onChange={(e) => setForm({ ...form, interval: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Regions (comma-separated)
              </span>
              <input
                type="text"
                value={form.regions}
                onChange={(e) => setForm({ ...form, regions: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Vault Secret Refs (comma-separated)
              </span>
              <input
                type="text"
                value={form.secretRefs}
                onChange={(e) => setForm({ ...form, secretRefs: e.target.value })}
                placeholder="LOGIN_PASSWORD, TEST_TOTP"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-300">Quorum</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={form.quorumCount}
                  onChange={(e) => setForm({ ...form, quorumCount: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Failure Threshold
                </span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={form.failureThreshold}
                  onChange={(e) => setForm({ ...form, failureThreshold: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs">
              <span className="text-slate-600 dark:text-slate-400">LCP Budget (ms)</span>
              <input
                type="number"
                value={form.lcpMs}
                onChange={(e) => setForm({ ...form, lcpMs: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="text-slate-600 dark:text-slate-400">CLS Budget</span>
              <input
                type="number"
                step="0.01"
                value={form.cls}
                onChange={(e) => setForm({ ...form, cls: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="text-slate-600 dark:text-slate-400">INP Budget (ms)</span>
              <input
                type="number"
                value={form.inpMs}
                onChange={(e) => setForm({ ...form, inpMs: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="text-slate-600 dark:text-slate-400">TTFB Budget (ms)</span>
              <input
                type="number"
                value={form.ttfbMs}
                onChange={(e) => setForm({ ...form, ttfbMs: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm"
              />
            </label>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Declarative Steps ({form.steps.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setForm({ ...form, steps: [...form.steps, createEmptyStep('click')] })
                }
                className="text-xs px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium"
              >
                + Add Step
              </button>
            </div>

            {form.steps.map((step, idx) => (
              <div
                key={`step-${idx}`}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <span className="md:col-span-1 text-xs font-mono text-slate-500">#{idx + 1}</span>
                <select
                  value={step.action}
                  onChange={(e) => changeStepAction(idx, e.target.value)}
                  className="md:col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                >
                  {ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={step.name || ''}
                  onChange={(e) => updateStep(idx, { name: e.target.value })}
                  placeholder="Step label"
                  className="md:col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                />
                {step.action === 'goto' && (
                  <input
                    type="text"
                    value={step.url || ''}
                    onChange={(e) => updateStep(idx, { url: e.target.value })}
                    placeholder="https://..."
                    className="md:col-span-6 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                  />
                )}
                {['click', 'waitForSelector', 'expectVisible'].includes(step.action) && (
                  <input
                    type="text"
                    value={step.selector || ''}
                    onChange={(e) => updateStep(idx, { selector: e.target.value })}
                    placeholder="CSS selector (e.g. button[type=submit])"
                    className="md:col-span-6 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                  />
                )}
                {['fill', 'select'].includes(step.action) && (
                  <>
                    <input
                      type="text"
                      value={step.selector || ''}
                      onChange={(e) => updateStep(idx, { selector: e.target.value })}
                      placeholder="CSS selector"
                      className="md:col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={step.value || ''}
                      onChange={(e) => updateStep(idx, { value: e.target.value })}
                      placeholder="Value or {{secret.NAME}}"
                      className="md:col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                    />
                  </>
                )}
                {step.action === 'press' && (
                  <>
                    <input
                      type="text"
                      value={step.selector || ''}
                      onChange={(e) => updateStep(idx, { selector: e.target.value })}
                      placeholder="Selector (optional)"
                      className="md:col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={step.key || ''}
                      onChange={(e) => updateStep(idx, { key: e.target.value })}
                      placeholder="Key (e.g. Enter)"
                      className="md:col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                    />
                  </>
                )}
                {step.action === 'expectText' && (
                  <>
                    <input
                      type="text"
                      value={step.selector || ''}
                      onChange={(e) => updateStep(idx, { selector: e.target.value })}
                      placeholder="CSS selector"
                      className="md:col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={step.expectedText || ''}
                      onChange={(e) => updateStep(idx, { expectedText: e.target.value })}
                      placeholder="Expected text"
                      className="md:col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                    />
                  </>
                )}
                {step.action === 'expectUrl' && (
                  <input
                    type="text"
                    value={step.expectedUrl || ''}
                    onChange={(e) => updateStep(idx, { expectedUrl: e.target.value })}
                    placeholder="Expected URL substring"
                    className="md:col-span-6 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                  />
                )}
                {step.action === 'screenshot' && (
                  <label className="md:col-span-6 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={Boolean(step.fullPage)}
                      onChange={(e) => updateStep(idx, { fullPage: e.target.checked })}
                    />
                    Full page screenshot
                  </label>
                )}
                <button
                  type="button"
                  disabled={form.steps.length <= 1}
                  onClick={() =>
                    setForm({ ...form, steps: form.steps.filter((_, i) => i !== idx) })
                  }
                  className="md:col-span-1 text-xs text-red-500 hover:text-red-700 disabled:opacity-30"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.screenshotOnSuccess}
                onChange={(e) => setForm({ ...form, screenshotOnSuccess: e.target.checked })}
              />
              Capture step screenshots on success (filmstrip)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleTestRun}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Test Run
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Browser Monitor'}
              </button>
            </div>
          </div>

          {testResult && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-1">
              <div className="font-semibold">
                Test Run: {testResult.success ? 'PASSED' : 'FAILED'} (
                {testResult.run?.totalDurationMs || 0} ms)
              </div>
              {testResult.run?.errorMessage && (
                <div className="text-red-600 dark:text-red-400">{testResult.run.errorMessage}</div>
              )}
            </div>
          )}
        </form>
      )}

      {loading ? (
        <div className="text-sm text-slate-500">Loading browser monitors...</div>
      ) : monitors.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
          No browser monitors configured yet. Create one to monitor login, SPA, or checkout
          journeys.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {monitors.map((m) => {
            const latestRun = Array.isArray(m.runs) && m.runs[0] ? m.runs[0] : null;
            return (
              <div
                key={m.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/browser-monitors/${m.id}`}
                      className="text-base font-semibold text-slate-900 dark:text-white hover:text-indigo-600"
                    >
                      {m.name}
                    </Link>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        m.status === 'DOWN'
                          ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 font-mono">{m.targetUrl}</div>
                  <div className="text-xs text-slate-500">
                    {Array.isArray(m.steps) ? m.steps.length : 0} steps · Every {m.interval}s ·
                    Regions: {Array.isArray(m.regions) ? m.regions.join(', ') : 'us-east-1'}
                    {latestRun
                      ? ` · Last run: ${latestRun.status} (${latestRun.totalDurationMs}ms)`
                      : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    to={`/browser-monitors/${m.id}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Runs & Vitals
                  </Link>
                  <button
                    type="button"
                    disabled={runningId === m.id}
                    onClick={() => handleRunNow(m.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {runningId === m.id ? 'Running...' : 'Run Now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditBuilder(m)}
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
                    title="Edit"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
