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

function UsageBarChart({ series, metric, label, color = '#c2410c' }) {
  const points = (series || []).slice(-14);
  const maxVal = Math.max(1, ...points.map((d) => Number(d[metric] || 0)));

  return (
    <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-stone-800 dark:text-stone-100">{label}</span>
        <span className="text-xs text-stone-500">Last {points.length || 0} day(s)</span>
      </div>
      {points.length === 0 ? (
        <div className="h-32 flex items-center justify-center text-xs text-stone-400">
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
                <span className="text-[9px] text-stone-400 mt-1 truncate w-full text-center">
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

  const ENTITLEMENT_LABELS = {
    maxServices: 'Max services',
    minIntervalSeconds: 'Min check interval (s)',
    maxRegions: 'Max regions',
    maxWorkflows: 'Max workflows',
    maxStatusPages: 'Max status pages',
    maxMembers: 'Max team members',
    aiTokensPerMonth: 'Monthly AI token limit',
    apiRateLimitPerMin: 'API rate limit (/min)',
    customDomains: 'Custom domains',
    ssoEnabled: 'SSO enabled',
  };

  function formatPlanLabel(code) {
    const map = {
      FREE: 'Free',
      STARTER: 'Starter',
      PRO: 'Pro',
      TEAM: 'Team',
      ENTERPRISE: 'Enterprise',
    };
    return map[String(code || 'FREE').toUpperCase()] || String(code || 'Free');
  }

  function formatOverrideValue(val) {
    if (typeof val === 'boolean') return val ? 'Enabled' : 'Disabled';
    if (typeof val === 'number') return val.toLocaleString();
    if (val == null) return '—';
    return String(val);
  }

  async function handleDeleteOverride(key) {
    try {
      await usageApi.deleteOverride(key);
      await load();
    } catch (err) {
      setError(err);
    }
  }

  async function handleStartTrial(planCode) {
    try {
      await usageApi.startTrial({ trialPlanCode: planCode, days: 14 });
      await load();
    } catch (err) {
      setError(err);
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
          <h1 className="text-2xl font-bold text-stone-900 dark:text-white">
            Plan, Usage &amp; Entitlements
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Real-time quota metering, monthly projections, trial status, and audited overrides.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="px-3 py-1.5 rounded-lg text-xs font-bold tracking-wider bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800">
            Active Plan: {formatPlanLabel(data?.effectivePlanCode)}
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
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-600 hover:bg-orange-700 text-white transition"
            >
              Start 14-Day Pro Trial
            </button>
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
            <strong>Usage notice ({w.pct}%):</strong> {w.metric} is at {w.pct}% of your monthly
            limit.
          </span>
        </div>
      ))}

      {/* Quota & Projected Overage Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-stone-500 text-xs mb-1">
            <span>Services Used</span>
            <Activity className="w-4 h-4 text-orange-500" />
          </div>
          <div className="text-2xl font-bold">
            {counts.services} / {entitlements.maxServices}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            Min interval: {entitlements.minIntervalSeconds}s · Max regions:{' '}
            {entitlements.maxRegions}
          </div>
        </div>

        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-stone-500 text-xs mb-1">
            <span>Data Ingested (Month)</span>
            <Database className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold">{formatBytes(totals.ingestBytes)}</div>
          <div className="text-xs text-stone-500 mt-1">
            Limit: {formatBytes(entitlements.ingestBytesPerMonth)} · Projected:{' '}
            {formatBytes(proj.ingestBytes?.projected)}
          </div>
          {proj.ingestBytes?.projectedOverage > 0 && (
            <div className="text-xs font-semibold text-rose-600 mt-1">
              Projected overage: +{formatBytes(proj.ingestBytes.projectedOverage)}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-stone-500 text-xs mb-1">
            <span>AI Tokens (Month)</span>
            <Cpu className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold">{formatNumber(totals.aiTokens)}</div>
          <div className="text-xs text-stone-500 mt-1">
            Limit: {formatNumber(entitlements.aiTokensPerMonth)} · Projected:{' '}
            {formatNumber(proj.aiTokens?.projected)}
          </div>
          {proj.aiTokens?.projectedOverage > 0 && (
            <div className="text-xs font-semibold text-rose-600 mt-1">
              Projected overage: +{formatNumber(proj.aiTokens.projectedOverage)}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-stone-500 text-xs mb-1">
            <span>Checks &amp; API Calls</span>
            <FileBarChart className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold">{formatNumber(totals.checksExecuted)}</div>
          <div className="text-xs text-stone-500 mt-1">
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
          color="#c2410c"
        />
        <UsageBarChart series={series} metric="apiCalls" label="API Calls / Day" color="#0284c7" />
        <UsageBarChart series={series} metric="aiTokens" label="AI Tokens / Day" color="#d97706" />
      </div>

      {/* Entitlements Matrix & Admin Overrides */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-4 h-4 text-orange-600" />
            <h2 className="text-base font-semibold">Plan Limits &amp; Features</h2>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-stone-500 text-xs">Workflows</dt>
              <dd className="font-semibold">
                {counts.workflows} / {entitlements.maxWorkflows}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500 text-xs">Status Pages</dt>
              <dd className="font-semibold">
                {counts.statusPages} / {entitlements.maxStatusPages}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500 text-xs">Members</dt>
              <dd className="font-semibold">
                {counts.members} / {entitlements.maxMembers}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500 text-xs">Custom Domains / SSO</dt>
              <dd className="font-semibold">
                {entitlements.customDomains ? `Yes (${entitlements.maxCustomDomains})` : 'No'} ·{' '}
                {entitlements.ssoEnabled ? 'SSO On' : 'SSO Off'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-orange-600" />
            <h2 className="text-base font-semibold">Admin Entitlement Overrides (Audited)</h2>
          </div>
          <form onSubmit={handleSaveOverride} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={overrideKey}
              onChange={(e) => setOverrideKey(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-xs"
            >
              {Object.entries(ENTITLEMENT_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={overrideValue}
              onChange={(e) => setOverrideValue(e.target.value)}
              placeholder="Value"
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-xs"
            />
            <input
              type="text"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Audit reason"
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-xs"
            />
            <button
              type="submit"
              disabled={saving}
              className="sm:col-span-3 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
            >
              {saving ? 'Saving...' : 'Apply Audited Override'}
            </button>
          </form>

          {(data?.overrides || []).length > 0 && (
            <div className="space-y-1.5">
              {data.overrides.map((ov) => (
                <div
                  key={ov.id}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-stone-50 dark:bg-stone-800/60 text-xs"
                >
                  <div>
                    <span className="font-semibold">
                      {ENTITLEMENT_LABELS[ov.entitlementKey] || ov.entitlementKey}
                    </span>
                    : <span>{formatOverrideValue(ov.value)}</span>
                    {ov.reason && <span className="text-stone-400 ml-2">({ov.reason})</span>}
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
