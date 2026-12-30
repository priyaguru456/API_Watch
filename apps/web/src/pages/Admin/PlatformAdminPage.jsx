import { useEffect, useState } from 'react';
import { AlertOctagon, Ban, CheckCircle2, ShieldAlert, TrendingUp, Users } from 'lucide-react';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { platformAdminApi } from '../../services/usage.api.js';
import {
  formatBytes,
  formatEnumLabel,
  formatPlan,
  formatSeverity,
  getFriendlyErrorMessage,
} from '../../utils/formatters.js';

export function PlatformAdminPage() {
  const toast = useToast();
  const [tenants, setTenants] = useState([]);
  const [consumers, setConsumers] = useState([]);
  const [signals, setSignals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [suspendReasons, setSuspendReasons] = useState({});

  async function load() {
    try {
      setLoading(true);
      const [tRes, cRes, sRes] = await Promise.all([
        platformAdminApi.getTenants(),
        platformAdminApi.getTopConsumers('checksExecuted', 10),
        platformAdminApi.getAbuseSignals(),
      ]);
      setTenants(tRes.tenants || []);
      setConsumers(cRes.consumers || []);
      setSignals(sRes.signals || []);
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

  async function handleSuspend(orgId) {
    try {
      const reason = suspendReasons[orgId] || 'Abuse or quota violation';
      await platformAdminApi.suspendTenant(orgId, reason);
      toast.success('Tenant suspended');
      await load();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't suspend workspace."));
    }
  }

  async function handleUnsuspend(orgId) {
    try {
      await platformAdminApi.unsuspendTenant(orgId);
      toast.success('Workspace reactivated');
      await load();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't reactivate workspace."));
    }
  }

  async function handlePlanChange(orgId, planCode) {
    try {
      await platformAdminApi.changeTenantPlan(orgId, planCode);
      toast.success('Plan updated');
      await load();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't update plan."));
    }
  }

  if (loading) {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <ErrorState title="Failed to load platform admin console" error={error} onRetry={load} />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 dark:text-white">
          Platform Admin Console
        </h1>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Multi-tenant overview, top consumers, abuse signals, and tenant suspension controls.
        </p>
      </div>

      {/* Abuse Signals */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-500" />
          <h2 className="text-base font-semibold">Abuse Signals ({signals.length})</h2>
        </div>
        {signals.length === 0 ? (
          <p className="text-xs text-stone-500">No active abuse signals detected.</p>
        ) : (
          <div className="space-y-2">
            {signals.map((sig) => (
              <div
                key={sig.id}
                className="flex items-center justify-between p-3 rounded-lg bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 text-xs"
              >
                <div className="flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 text-rose-600 shrink-0" />
                  <div>
                    <span className="font-bold">{sig.organizationName}</span> ·{' '}
                    <span className="font-medium">{formatEnumLabel(sig.type)}</span> — {sig.message}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold">
                  {formatSeverity(sig.severity)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Top Consumers */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-orange-500" />
          <h2 className="text-base font-semibold">Top Consumers (Monthly Checks)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-stone-500 border-b border-stone-200 dark:border-stone-800">
              <tr>
                <th className="py-2 pr-4">Tenant</th>
                <th className="py-2 pr-4">Plan</th>
                <th className="py-2 pr-4">Checks</th>
                <th className="py-2 pr-4">API Calls</th>
                <th className="py-2 pr-4">AI Tokens</th>
                <th className="py-2">Data Ingested</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {consumers.map((c) => (
                <tr key={c.organizationId}>
                  <td className="py-2 pr-4 font-semibold">{c.name}</td>
                  <td className="py-2 pr-4">{formatPlan(c.planCode)}</td>
                  <td className="py-2 pr-4">
                    {Number(c.usage.checksExecuted || 0).toLocaleString()}
                  </td>
                  <td className="py-2 pr-4">{Number(c.usage.apiCalls || 0).toLocaleString()}</td>
                  <td className="py-2 pr-4">{Number(c.usage.aiTokens || 0).toLocaleString()}</td>
                  <td className="py-2">{formatBytes(c.usage.ingestBytes || 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tenants Table */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-orange-500" />
          <h2 className="text-base font-semibold">All Tenants ({tenants.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-stone-500 border-b border-stone-200 dark:border-stone-800">
              <tr>
                <th className="py-2 pr-4">Organization</th>
                <th className="py-2 pr-4">Plan</th>
                <th className="py-2 pr-4">Services / Members</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {tenants.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 pr-4">
                    <div className="font-semibold">{t.name}</div>
                  </td>
                  <td className="py-2.5 pr-4">
                    <select
                      value={t.basePlanCode}
                      onChange={(e) => handlePlanChange(t.id, e.target.value)}
                      className="px-2 py-1 rounded border border-stone-300 dark:border-stone-700 bg-transparent"
                    >
                      <option value="FREE">Free</option>
                      <option value="PRO">Pro</option>
                      <option value="TEAM">Team</option>
                      <option value="ENTERPRISE">Enterprise</option>
                    </select>
                  </td>
                  <td className="py-2.5 pr-4">
                    {t.serviceCount} services · {t.memberCount} members
                  </td>
                  <td className="py-2.5 pr-4">
                    {t.isSuspended ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-semibold">
                        <Ban className="w-3 h-3" /> Suspended
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> Active
                      </span>
                    )}
                  </td>
                  <td className="py-2.5">
                    {t.isSuspended ? (
                      <button
                        onClick={() => handleUnsuspend(t.id)}
                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                      >
                        Unsuspend
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Reason"
                          value={suspendReasons[t.id] || ''}
                          onChange={(e) =>
                            setSuspendReasons((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          className="px-2 py-1 rounded border border-stone-300 dark:border-stone-700 bg-transparent w-32"
                        />
                        <button
                          onClick={() => handleSuspend(t.id)}
                          className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                        >
                          Suspend
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default PlatformAdminPage;
