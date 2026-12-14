import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Download, Play, ShieldAlert, XCircle } from 'lucide-react';
import { browserMonitorsApi } from '../../services/browser-monitors.api.js';

function VitalBudgetCard({ label, value, budget, unit = 'ms' }) {
  const numericVal = value === null || value === undefined ? null : Number(value);
  const overBudget = numericVal !== null && budget !== undefined && numericVal > Number(budget);
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 flex items-baseline justify-between">
        <span
          className={`text-xl font-bold ${
            overBudget ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'
          }`}
        >
          {numericVal !== null ? `${numericVal}${unit}` : '—'}
        </span>
        <span className="text-xs text-slate-500">
          Budget: {budget}
          {unit}
        </span>
      </div>
    </div>
  );
}

export default function BrowserRunViewerPage() {
  const { monitorId } = useParams();
  const [monitor, setMonitor] = useState(null);
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [runDetail, setRunDetail] = useState(null);
  const [harEntries, setHarEntries] = useState([]);
  const [warning, setWarning] = useState('');
  const [activeTab, setActiveTab] = useState('waterfall');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);

  const loadMonitorAndRuns = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, rRes] = await Promise.all([
        browserMonitorsApi.getMonitor(monitorId),
        browserMonitorsApi.listRuns(monitorId),
      ]);
      setMonitor(mRes.browserMonitor || null);
      const list = rRes.runs || [];
      setRuns(list);
      if (rRes.sensitiveWarning) setWarning(rRes.sensitiveWarning);
      if (list.length > 0) {
        setSelectedRunId((prev) => prev || list[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [monitorId]);

  useEffect(() => {
    loadMonitorAndRuns();
  }, [loadMonitorAndRuns]);

  useEffect(() => {
    if (!selectedRunId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await browserMonitorsApi.getRun(monitorId, selectedRunId);
        if (cancelled) return;
        setRunDetail(res.run || null);
        setHarEntries(res.harEntries || []);
        if (res.sensitiveWarning) setWarning(res.sensitiveWarning);
      } catch {
        // ignore transient fetch errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [monitorId, selectedRunId]);

  async function handleRunNow() {
    setRunning(true);
    try {
      const res = await browserMonitorsApi.runMonitor(monitorId);
      await loadMonitorAndRuns();
      if (res.run?.id) setSelectedRunId(res.run.id);
    } finally {
      setRunning(false);
    }
  }

  const budget = monitor?.webVitalsBudget || { lcpMs: 2500, cls: 0.1, inpMs: 200, ttfbMs: 800 };
  const screenshots = (runDetail?.artifacts || []).filter((a) => a.kind === 'SCREENSHOT');
  const traceArt = (runDetail?.artifacts || []).find((a) => a.kind === 'TRACE');
  const harArt = (runDetail?.artifacts || []).find((a) => a.kind === 'HAR');
  const maxStepMs = Math.max(
    1,
    ...(runDetail?.stepResults || []).map((s) => Number(s.durationMs || 0))
  );

  // Web Vitals trend across recent runs (oldest -> newest)
  const trendRuns = [...runs].slice(0, 12).reverse();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/browser-monitors"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {monitor?.name || 'Browser Monitor'}
            </h1>
            <div className="text-xs text-slate-500 font-mono">{monitor?.targetUrl}</div>
          </div>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={handleRunNow}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
        >
          <Play className="w-4 h-4" />
          {running ? 'Running...' : 'Trigger Run'}
        </button>
      </div>

      {warning && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{warning}</span>
        </div>
      )}

      {/* Web Vitals Trend Chart with Budgets */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Web Vitals & Budgets
          </h2>
          <span className="text-xs text-slate-500">Last {trendRuns.length} runs</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <VitalBudgetCard label="LCP" value={runDetail?.webVitals?.lcpMs} budget={budget.lcpMs} />
          <VitalBudgetCard
            label="CLS"
            value={runDetail?.webVitals?.cls}
            budget={budget.cls}
            unit=""
          />
          <VitalBudgetCard label="INP" value={runDetail?.webVitals?.inpMs} budget={budget.inpMs} />
          <VitalBudgetCard
            label="TTFB"
            value={runDetail?.webVitals?.ttfbMs}
            budget={budget.ttfbMs}
          />
        </div>

        {trendRuns.length > 0 && (
          <div className="pt-2">
            <div className="text-xs text-slate-500 mb-2">
              LCP Trend vs Budget ({budget.lcpMs}ms)
            </div>
            <div className="flex items-end gap-2 h-24 border-b border-slate-200 dark:border-slate-800 pb-1">
              {trendRuns.map((r) => {
                const lcp = Number(r.webVitals?.lcpMs || 0);
                const pct = Math.min(
                  100,
                  Math.round((lcp / Math.max(budget.lcpMs * 1.5, 1000)) * 100)
                );
                const over = lcp > budget.lcpMs;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRunId(r.id)}
                    title={`${r.status} · LCP ${lcp}ms`}
                    className="flex-1 flex flex-col items-center justify-end h-full group"
                  >
                    <div
                      style={{ height: `${Math.max(8, pct)}%` }}
                      className={`w-full rounded-t transition-all ${
                        r.id === selectedRunId ? 'ring-2 ring-indigo-500' : ''
                      } ${over ? 'bg-red-500' : 'bg-emerald-500'}`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <div className="text-sm text-slate-500">Loading runs...</div>
      ) : runs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
          No runs recorded yet. Click Trigger Run to execute this journey.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* Run list */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Recent Runs
            </h3>
            {runs.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRunId(r.id)}
                className={`w-full text-left p-3 rounded-lg border text-xs transition ${
                  r.id === selectedRunId
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-1">
                    {r.status === 'SUCCESS' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-red-500" />
                    )}
                    {r.status}
                  </span>
                  <span>{r.totalDurationMs}ms</span>
                </div>
                <div className="text-slate-500 mt-1">
                  {r.region} · {new Date(r.createdAt).toLocaleString()}
                </div>
              </button>
            ))}
          </div>

          {/* Run detail */}
          <div className="lg:col-span-3 space-y-4">
            {runDetail && (
              <>
                {/* Filmstrip */}
                {screenshots.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Screenshot Filmstrip
                      </h3>
                      <div className="flex items-center gap-3 text-xs">
                        {traceArt?.downloadUrl && (
                          <a
                            href={traceArt.downloadUrl}
                            className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" /> Trace (.zip)
                          </a>
                        )}
                        {harArt?.downloadUrl && (
                          <a
                            href={harArt.downloadUrl}
                            className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" /> Redacted HAR
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-3 overflow-x-auto pb-2">
                      {screenshots.map((shot) => (
                        <a
                          key={shot.id}
                          href={shot.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 w-48 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-950"
                        >
                          <img
                            src={shot.downloadUrl}
                            alt={`Step ${shot.stepIndex ?? ''}`}
                            className="w-full h-28 object-cover"
                          />
                          <div className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400">
                            Step {shot.stepIndex ?? '—'}
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tabs: Waterfall | Console | Network */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="flex border-b border-slate-200 dark:border-slate-800 text-sm">
                    {[
                      { id: 'waterfall', label: 'Step Waterfall' },
                      {
                        id: 'console',
                        label: `Console (${(runDetail.consoleErrors || []).length})`,
                      },
                      { id: 'network', label: `Network (${harEntries.length})` },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-4 py-2.5 font-medium border-b-2 transition ${
                          activeTab === tab.id
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="p-4">
                    {activeTab === 'waterfall' && (
                      <div className="space-y-2">
                        {(runDetail.stepResults || []).map((step) => {
                          const widthPct = Math.max(
                            4,
                            Math.round((Number(step.durationMs || 0) / maxStepMs) * 100)
                          );
                          return (
                            <div
                              key={step.id}
                              className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 space-y-1 text-xs"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-medium text-slate-900 dark:text-white">
                                  {step.stepIndex}. {step.stepName}{' '}
                                  <span className="text-slate-400 font-mono">({step.action})</span>
                                </span>
                                <span
                                  className={
                                    step.isSuccess
                                      ? 'text-emerald-600'
                                      : 'text-red-600 font-semibold'
                                  }
                                >
                                  {step.isSuccess ? 'PASS' : 'FAIL'} · {step.durationMs}ms
                                </span>
                              </div>
                              <div className="h-2 rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  style={{ width: `${widthPct}%` }}
                                  className={`h-full ${
                                    step.isSuccess ? 'bg-indigo-500' : 'bg-red-500'
                                  }`}
                                />
                              </div>
                              {step.selector && (
                                <div className="text-slate-500 font-mono">
                                  Selector: {step.selector}
                                  {step.expectedText ? ` · Expected: "${step.expectedText}"` : ''}
                                </div>
                              )}
                              {step.errorMessage && (
                                <div className="text-red-600 dark:text-red-400">
                                  {step.errorMessage}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {activeTab === 'console' && (
                      <div className="space-y-2 text-xs font-mono">
                        {(runDetail.consoleErrors || []).length === 0 ? (
                          <div className="text-slate-500">No console errors recorded.</div>
                        ) : (
                          runDetail.consoleErrors.map((err, i) => (
                            <div
                              key={`ce-${i}`}
                              className="p-2 rounded bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300"
                            >
                              <div>
                                [{err.type}] {err.text}
                              </div>
                              {err.location && (
                                <div className="text-[11px] opacity-75">{err.location}</div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {activeTab === 'network' && (
                      <div className="overflow-x-auto">
                        {harEntries.length === 0 ? (
                          <div className="text-xs text-slate-500">No network entries recorded.</div>
                        ) : (
                          <table className="w-full text-xs text-left">
                            <thead>
                              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                                <th className="py-1.5 pr-3">Method</th>
                                <th className="py-1.5 pr-3">Status</th>
                                <th className="py-1.5 pr-3">URL (Redacted)</th>
                                <th className="py-1.5 pr-3">Time</th>
                                <th className="py-1.5">Size</th>
                              </tr>
                            </thead>
                            <tbody>
                              {harEntries.map((entry, idx) => (
                                <tr
                                  key={`har-${idx}`}
                                  className="border-b border-slate-100 dark:border-slate-800/60"
                                >
                                  <td className="py-1.5 pr-3 font-mono">{entry.method}</td>
                                  <td className="py-1.5 pr-3">{entry.status}</td>
                                  <td className="py-1.5 pr-3 font-mono truncate max-w-md">
                                    {entry.url}
                                  </td>
                                  <td className="py-1.5 pr-3">{entry.timeMs}ms</td>
                                  <td className="py-1.5">{entry.sizeBytes} B</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
