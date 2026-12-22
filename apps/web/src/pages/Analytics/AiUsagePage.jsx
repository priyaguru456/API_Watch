import { useEffect, useState } from 'react';
import { Sparkles, Activity, ShieldCheck, Search } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { aiApi } from '../../services/ai.api.js';

export function AiUsagePage() {
  const toast = useToast();
  const [usage, setUsage] = useState(null);
  const [loadingUsage, setLoadingUsage] = useState(true);
  const [usageError, setUsageError] = useState(null);
  const [question, setQuestion] = useState('p95 of payments last 24 hours versus yesterday');
  const [nlResult, setNlResult] = useState(null);
  const [querying, setQuerying] = useState(false);

  const loadUsage = async () => {
    try {
      setLoadingUsage(true);
      setUsageError(null);
      const res = await aiApi.getUsage();
      setUsage(res.data?.usage || res.usage);
    } catch (err) {
      setUsageError(err);
    } finally {
      setLoadingUsage(false);
    }
  };

  useEffect(() => {
    loadUsage();
  }, []);

  const handleToggleOptIn = async () => {
    if (!usage) return;
    try {
      await aiApi.updateSettings({ aiOptIn: !usage.aiOptIn });
      toast.success(`AI Copilot ${!usage.aiOptIn ? 'enabled' : 'disabled'}`);
      loadUsage();
    } catch (err) {
      toast.error(err?.message || 'Failed to update AI settings', { requestId: err?.requestId });
    }
  };

  const handleRunNlAnalytics = async (e) => {
    e.preventDefault();
    if (!question.trim()) return;
    setQuerying(true);
    try {
      const res = await aiApi.queryAnalytics(question.trim());
      setNlResult(res.data || res);
    } catch (_err) {
      setNlResult({ summary: 'Failed to run analytics query.' });
    } finally {
      setQuerying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-500" /> AI Copilot Usage & Natural-Language
            Analytics
          </h1>
          <p className="text-xs text-slate-500 mt-1">{usage?.dataUseNotice}</p>
        </div>
        {usage && (
          <Button
            size="sm"
            variant={usage.aiOptIn ? 'primary' : 'secondary'}
            onClick={handleToggleOptIn}
          >
            {usage.aiOptIn ? 'AI Copilot: Opted In' : 'AI Copilot: Disabled (Opt In)'}
          </Button>
        )}
      </div>

      {/* Natural Language Analytics */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Search className="w-4 h-4 text-indigo-500" /> Natural-Language Analytics (Parameterized,
          Read-Only)
        </h2>
        <form onSubmit={handleRunNlAnalytics} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. p95 of payments last 24 hours versus yesterday"
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <Button type="submit" size="sm" disabled={querying}>
            Run Query
          </Button>
        </form>
        {nlResult && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs space-y-1">
            <p className="font-semibold text-slate-800 dark:text-slate-100">{nlResult.summary}</p>
            {nlResult.result && (
              <p className="text-slate-500 font-mono">
                metric={nlResult.result.metric} · window={nlResult.result.hours}h · current=
                {String(nlResult.result.currentValue)} · prev=
                {String(nlResult.result.previousValue)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Usage & Budget Cards */}
      {loadingUsage ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : usageError ? (
        <ErrorState
          title="Failed to load AI usage metrics"
          error={usageError}
          onRetry={loadUsage}
        />
      ) : (
        usage && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">Monthly Tokens Used</p>
              <p className="text-2xl font-bold mt-1">{usage.monthlyTokensUsed.toLocaleString()}</p>
              <p className="text-[11px] text-slate-400">
                Budget: {usage.monthlyBudget.toLocaleString()}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">Cache Hit Rate</p>
              <p className="text-2xl font-bold mt-1">{usage.cacheHitRate}%</p>
              <p className="text-[11px] text-slate-400">{usage.cacheHits} cached responses</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">Estimated Cost (MTD)</p>
              <p className="text-2xl font-bold mt-1">${usage.totalCostUsd}</p>
              <p className="text-[11px] text-slate-400">{usage.totalRequestsThisMonth} requests</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">Tool Audit Entries</p>
              <p className="text-2xl font-bold mt-1">{usage.recentToolCalls?.length || 0}</p>
              <p className="text-[11px] text-slate-400">RBAC + Org Isolated</p>
            </div>
          </div>
        )
      )}

      {/* Recent Tool Audit Log */}
      {usage?.recentToolCalls?.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" /> Recent Copilot Tool Audit Log
          </h2>
          <div className="space-y-2 text-xs">
            {usage.recentToolCalls.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/40"
              >
                <span className="font-mono font-semibold">{t.toolName}</span>
                <div className="flex items-center gap-2">
                  <Badge variant={t.status === 'SUCCESS' ? 'success' : 'danger'}>{t.status}</Badge>
                  <span className="text-slate-400">{t.durationMs}ms</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default AiUsagePage;
