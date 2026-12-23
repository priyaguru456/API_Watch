import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Cpu,
  Database,
  FileBarChart,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { usageApi } from '../../services/usage.api.js';
import { useFeatureFlag } from '../../hooks/useFeatureFlags.js';

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 ** 2) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 ** 3) return `${(num / 1024 ** 2).toFixed(1)} MB`;
  return `${(num / 1024 ** 3).toFixed(2)} GB`;
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString();
}

function UsageBarChart({ series, metric, label, color = '#4f46e5' }) {
  const points = (series || []).slice(-14);
  const maxVal = Math.max(1, ...points.map((d) => Number(d[metric] || 0)));

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</span>
        <span className="text-xs text-slate-500">Last {points.length || 0} day(s)</span>
      </div>
      {points.length === 0 ? (
        <div className="h-32 flex items-center justify-center text-xs text-slate-400">
          No usage recorded yet this month
        </div>
      ) : (
        <div className="h-32 flex items-end gap-1.5 pt-2">
          {points.map((d) => {
            const val = Number(d[metric] || 0);
            const heightPct = Math.max(4, Math.round((val / maxVal) * 100));
            return (
              <div
                key={d.date}
                className="flex-1 flex flex-col items-center justify-end h-full group"
                title={`${d.date}: ${formatNumber(val)}`}
              >
                <div
                  className="w-full rounded-t transition-all"
                  style={{ height: `${heightPct}%`, backgroundColor: color }}
                />
                <span className="text-[9px] text-slate-400 mt-1 truncate w-full text-center">
                  {d.date.slice(5)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function UsagePage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [overrideKey, setOverrideKey] = useState('maxServices');
  const [overrideValue, setOverrideValue] = useState('100');
  const [overrideReason, setOverrideReason] = useState('');
  const [saving, setSaving] = useState(false);

  const { enabled: billingPortalEnabled } = useFeatureFlag('billing_portal_v2', false);

  async function load() {
    try {
      setLoading(true);
      const res = await usageApi.getOrgUsage();
      setData(res);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSaveOverride(e) {
    e.preventDefault();
    try {
      setSaving(true);
      let parsedVal = overrideValue;
      if (overrideValue === 'true') parsedVal = true;
      else if (overrideValue === 'false') parsedVal = false;
      else if (!Number.isNaN(Number(overrideValue))) parsedVal = Number(overrideValue);

      await usageApi.upsertOverride({
        entitlementKey: overrideKey,
        value: parsedVal,
        reason: overrideReason || 'Admin override via Usage dashboard',
      });
      setOverrideReason('');
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteOverride(key) {
    try {
      await usageApi.deleteOverride(key);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleStartTrial(planCode) {
    try {
      await usageApi.startTrial({ trialPlanCode: planCode, days: 14 });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-4">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 max-w-6xl mx-auto">
        <ErrorState title="Failed to load organization usage" error={error} onRetry={load} />
      </div>
    );
  }

  const entitlements = data?.entitlements || {};
  const totals = data?.usage?.totals || {};
  const series = data?.usage?.dailySeries || [];
  const proj = data?.projection?.metrics || {};
  const counts = data?.resourceCounts || {};

  const warnings = [
    proj.ingestBytes?.warningLevel && {
      metric: 'Monthly Ingest Bytes',
      level: proj.ingestBytes.warningLevel,
      pct: proj.ingestBytes.percentUsed,
    },
    proj.aiTokens?.warningLevel && {
      metric: 'Monthly AI Tokens',
      level: proj.aiTokens.warningLevel,
      pct: proj.aiTokens.percentUsed,
    },
  ].filter(Boolean);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Plan, Usage &amp; Entitlements
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time quota metering, monthly projections, trial status, and audited overrides.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
            Active Plan: {data?.effectivePlanCode || 'FREE'}
          </span>
          {data?.isTrial && (
            <span className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Trial ends {new Date(data.trialEndsAt).toLocaleDateString()}
            </span>
          )}
          {!data?.isTrial && data?.effectivePlanCode === 'FREE' && (
            <button
              onClick={() => handleStartTrial('PRO')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition"
            >
              Start 14-Day PRO Trial
            </button>
          )}
          {billingPortalEnabled && (
            <span className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-100 text-emerald-800">
              Billing Portal V2 Enabled
            </span>
          )}
        </div>
      </div>

      {/* Soft Warning & Grace Period Banners */}
      {data?.isInGracePeriod && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex items-center gap-3 text-sm text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
          <div>
            <strong>Grace Period Active:</strong> Existing checks remain running, but creating new
            services, workflows, or status pages is paused until{' '}
            {new Date(data.gracePeriodEndsAt).toLocaleString()}.
          </div>
        </div>
      )}

      {warnings.map((w) => (
        <div
          key={w.metric}
          className={`p-3.5 rounded-xl border flex items-center gap-3 text-sm ${
            w.level === '100%'
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>{w.level} Soft Warning:</strong> {w.metric} is at {w.pct}% of monthly quota.
          </span>
        </div>
      ))}

      {/* Quota & Projected Overage Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span>Services Used</span>
            <Activity className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold">
            {counts.services} / {entitlements.maxServices}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Min interval: {entitlements.minIntervalSeconds}s · Max regions:{' '}
            {entitlements.maxRegions}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span>Ingest Bytes (Month)</span>
            <Database className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold">{formatBytes(totals.ingestBytes)}</div>
          <div className="text-xs text-slate-500 mt-1">
            Limit: {formatBytes(entitlements.ingestBytesPerMonth)} · Projected:{' '}
            {formatBytes(proj.ingestBytes?.projected)}
          </div>
          {proj.ingestBytes?.projectedOverage > 0 && (
            <div className="text-xs font-semibold text-rose-600 mt-1">
              Projected overage: +{formatBytes(proj.ingestBytes.projectedOverage)}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span>AI Tokens (Month)</span>
            <Cpu className="w-4 h-4 text-violet-500" />
          </div>
          <div className="text-2xl font-bold">{formatNumber(totals.aiTokens)}</div>
          <div className="text-xs text-slate-500 mt-1">
            Limit: {formatNumber(entitlements.aiTokensPerMonth)} · Projected:{' '}
            {formatNumber(proj.aiTokens?.projected)}
          </div>
          {proj.aiTokens?.projectedOverage > 0 && (
            <div className="text-xs font-semibold text-rose-600 mt-1">
              Projected overage: +{formatNumber(proj.aiTokens.projectedOverage)}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span>Checks &amp; API Calls</span>
            <FileBarChart className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold">{formatNumber(totals.checksExecuted)}</div>
          <div className="text-xs text-slate-500 mt-1">
            API Calls: {formatNumber(totals.apiCalls)} · Rate limit:{' '}
            {entitlements.apiRateLimitPerMin}/min
          </div>
        </div>
      </div>

      {/* Daily Usage Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <UsageBarChart
          series={series}
          metric="checksExecuted"
          label="Checks Executed / Day"
          color="#4f46e5"
        />
        <UsageBarChart series={series} metric="apiCalls" label="API Calls / Day" color="#0284c7" />
        <UsageBarChart series={series} metric="aiTokens" label="AI Tokens / Day" color="#7c3aed" />
      </div>

      {/* Entitlements Matrix & Admin Overrides */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <h2 className="text-base font-semibold">Effective Entitlements</h2>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-slate-500 text-xs">Workflows</dt>
              <dd className="font-semibold">
                {counts.workflows} / {entitlements.maxWorkflows}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 text-xs">Status Pages</dt>
              <dd className="font-semibold">
                {counts.statusPages} / {entitlements.maxStatusPages}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 text-xs">Members</dt>
              <dd className="font-semibold">
                {counts.members} / {entitlements.maxMembers}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 text-xs">Custom Domains / SSO</dt>
              <dd className="font-semibold">
                {entitlements.customDomains ? `Yes (${entitlements.maxCustomDomains})` : 'No'} ·{' '}
                {entitlements.ssoEnabled ? 'SSO On' : 'SSO Off'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-600" />
            <h2 className="text-base font-semibold">Admin Entitlement Overrides (Audited)</h2>
          </div>
          <form onSubmit={handleSaveOverride} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={overrideKey}
              onChange={(e) => setOverrideKey(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
            >
              <option value="maxServices">maxServices</option>
              <option value="minIntervalSeconds">minIntervalSeconds</option>
              <option value="maxRegions">maxRegions</option>
              <option value="maxWorkflows">maxWorkflows</option>
              <option value="maxStatusPages">maxStatusPages</option>
              <option value="maxMembers">maxMembers</option>
              <option value="aiTokensPerMonth">aiTokensPerMonth</option>
              <option value="apiRateLimitPerMin">apiRateLimitPerMin</option>
              <option value="customDomains">customDomains</option>
              <option value="ssoEnabled">ssoEnabled</option>
            </select>
            <input
              type="text"
              value={overrideValue}
              onChange={(e) => setOverrideValue(e.target.value)}
              placeholder="Value"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
            />
            <input
              type="text"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Audit reason"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
            />
            <button
              type="submit"
              disabled={saving}
              className="sm:col-span-3 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              {saving ? 'Saving...' : 'Apply Audited Override'}
            </button>
          </form>

          {(data?.overrides || []).length > 0 && (
            <div className="space-y-1.5">
              {data.overrides.map((ov) => (
                <div
                  key={ov.id}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold">{ov.entitlementKey}</span> ={' '}
                    <span>{JSON.stringify(ov.value)}</span>
                    {ov.reason && <span className="text-slate-400 ml-2">({ov.reason})</span>}
                  </div>
                  <button
                    onClick={() => handleDeleteOverride(ov.entitlementKey)}
                    className="text-rose-500 hover:text-rose-700"
                    title="Remove override"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default UsagePage;
