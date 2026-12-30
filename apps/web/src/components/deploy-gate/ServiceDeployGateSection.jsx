import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Shield,
  ShieldAlert,
  Clock,
  Sliders,
  History,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { deployGateApi } from '../../services/deploy-gate.api.js';
import {
  formatDateTime,
  formatEnvironment,
  formatReasonCode,
  formatRole,
  formatStatus,
} from '../../utils/formatters.js';

const REASON_LABELS = {
  LOW_ERROR_BUDGET: 'Low Error Budget',
  OPEN_INCIDENT: 'Open SEV1/SEV2 Incident',
  DEPLOYMENT_FREEZE: 'Deployment Freeze',
  MAINTENANCE_WINDOW: 'Active Maintenance Window',
  HIGH_CHANGE_FAILURE_RATE: 'High Change Failure Rate',
  HIGH_BURN_RATE: 'High Burn Rate',
};

function DecisionBadge({ decision }) {
  if (decision === 'ALLOW') {
    return (
      <Badge variant="success" className="inline-flex items-center gap-1">
        <CheckCircle2 className="w-3 h-3" /> ALLOW
      </Badge>
    );
  }
  if (decision === 'WARN') {
    return (
      <Badge variant="warning" className="inline-flex items-center gap-1">
        <AlertTriangle className="w-3 h-3" /> WARN
      </Badge>
    );
  }
  return (
    <Badge variant="danger" className="inline-flex items-center gap-1">
      <XCircle className="w-3 h-3" /> BLOCK
    </Badge>
  );
}

export function ServiceDeployGateSection({ service }) {
  const toast = useToast();
  const [environment, setEnvironment] = useState(service?.environment || 'prod');
  const [verdict, setVerdict] = useState(null);
  const [evaluating, setEvaluating] = useState(false);

  const [policies, setPolicies] = useState([]);
  const [decisions, setDecisions] = useState([]);
  const [overrides, setOverrides] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [showPolicyEditor, setShowPolicyEditor] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyForm, setPolicyForm] = useState({
    name: `${service?.name || 'Service'} Gate Policy`,
    dryRun: false,
    minErrorBudgetPercent: 10,
    maxBurnRate: 6,
    maxChangeFailureRatePercent: 25,
    cfrWindowDays: 14,
    reasonActions: {
      LOW_ERROR_BUDGET: 'BLOCK',
      OPEN_INCIDENT: 'BLOCK',
      DEPLOYMENT_FREEZE: 'BLOCK',
      MAINTENANCE_WINDOW: 'WARN',
      HIGH_CHANGE_FAILURE_RATE: 'WARN',
      HIGH_BURN_RATE: 'BLOCK',
    },
  });

  const [showOverrideForm, setShowOverrideForm] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideHours, setOverrideHours] = useState(2);
  const [savingOverride, setSavingOverride] = useState(false);

  const loadGateData = useCallback(async () => {
    if (!service?.id) return;
    setLoadingMeta(true);
    try {
      const [polRes, decRes, ovrRes] = await Promise.all([
        deployGateApi.listPolicies({ serviceId: service.id }),
        deployGateApi.listDecisions({ serviceId: service.id, limit: 15 }),
        deployGateApi.listOverrides({ serviceId: service.id }),
      ]);
      const loadedPolicies = polRes.data?.data || [];
      setPolicies(loadedPolicies);
      setDecisions(decRes.data?.data || []);
      setOverrides(ovrRes.data?.data || []);

      if (loadedPolicies[0]) {
        const p = loadedPolicies[0];
        setPolicyForm({
          name: p.name || `${service.name} Gate Policy`,
          dryRun: Boolean(p.dryRun),
          minErrorBudgetPercent: p.minErrorBudgetPercent ?? 10,
          maxBurnRate: p.maxBurnRate ?? 6,
          maxChangeFailureRatePercent: p.maxChangeFailureRatePercent ?? 25,
          cfrWindowDays: p.cfrWindowDays ?? 14,
          reasonActions: {
            LOW_ERROR_BUDGET: 'BLOCK',
            OPEN_INCIDENT: 'BLOCK',
            DEPLOYMENT_FREEZE: 'BLOCK',
            MAINTENANCE_WINDOW: 'WARN',
            HIGH_CHANGE_FAILURE_RATE: 'WARN',
            HIGH_BURN_RATE: 'BLOCK',
            ...(p.reasonActions || {}),
          },
        });
      }
    } catch {
      // Ignore initial load errors silently
    } finally {
      setLoadingMeta(false);
    }
  }, [service?.id, service?.name]);

  useEffect(() => {
    loadGateData();
  }, [loadGateData]);

  const handleEvaluate = async () => {
    if (!service?.id) return;
    setEvaluating(true);
    try {
      const res = await deployGateApi.evaluate({ service: service.id, environment });
      setVerdict(res.data?.data || null);
      await loadGateData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to evaluate deploy gate');
    } finally {
      setEvaluating(false);
    }
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    if (!service?.id) return;
    setSavingPolicy(true);
    try {
      const existing = policies[0];
      if (existing) {
        await deployGateApi.updatePolicy(existing.id, {
          ...policyForm,
          minErrorBudgetPercent: Number(policyForm.minErrorBudgetPercent),
          maxBurnRate: Number(policyForm.maxBurnRate),
          maxChangeFailureRatePercent: Number(policyForm.maxChangeFailureRatePercent),
          cfrWindowDays: Number(policyForm.cfrWindowDays),
        });
        toast.success('Deploy gate policy updated');
      } else {
        await deployGateApi.createPolicy({
          ...policyForm,
          serviceId: service.id,
          environment: null,
          minErrorBudgetPercent: Number(policyForm.minErrorBudgetPercent),
          maxBurnRate: Number(policyForm.maxBurnRate),
          maxChangeFailureRatePercent: Number(policyForm.maxChangeFailureRatePercent),
          cfrWindowDays: Number(policyForm.cfrWindowDays),
        });
        toast.success('Deploy gate policy created');
      }
      setShowPolicyEditor(false);
      await loadGateData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreateOverride = async (e) => {
    e.preventDefault();
    if (!service?.id || !overrideReason.trim()) return;
    setSavingOverride(true);
    try {
      const expiresAt = new Date(Date.now() + Number(overrideHours) * 3600 * 1000).toISOString();
      await deployGateApi.createOverride({
        serviceId: service.id,
        environment,
        reason: overrideReason.trim(),
        expiresAt,
      });
      toast.success('Deploy gate override created');
      setOverrideReason('');
      setShowOverrideForm(false);
      await loadGateData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to create override');
    } finally {
      setSavingOverride(false);
    }
  };

  const handleRevokeOverride = async (overrideId) => {
    try {
      await deployGateApi.revokeOverride(overrideId);
      toast.success('Override revoked');
      await loadGateData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to revoke override');
    }
  };

  const activeOverrides = overrides.filter(
    (o) => !o.revokedAt && new Date(o.expiresAt).getTime() > Date.now()
  );

  return (
    <div className="space-y-4">
      {/* Gate Card */}
      <div className="p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-amber-500" />
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Deploy Gate
              </h2>
              <p className="text-xs text-stone-500">
                Automated release safety check based on error budget, open incidents, and freeze
                windows.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Gate environment"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800"
            >
              <option value="prod">Production</option>
              <option value="staging">Staging</option>
              <option value="dev">Development</option>
              <option value="test">Test</option>
              <option value="preview">Preview</option>
            </select>
            <Button size="sm" variant="secondary" onClick={() => setShowPolicyEditor((v) => !v)}>
              <Sliders className="w-3.5 h-3.5 mr-1" />
              Policy
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setShowOverrideForm((v) => !v)}>
              <KeyRound className="w-3.5 h-3.5 mr-1" />
              Override
            </Button>
            <Button size="sm" onClick={handleEvaluate} isLoading={evaluating}>
              <RefreshCw className="w-3.5 h-3.5 mr-1" />
              Evaluate Gate
            </Button>
          </div>
        </div>

        {/* Live Verdict */}
        {verdict && (
          <div className="p-4 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <DecisionBadge decision={verdict.decision} />
                {verdict.dryRun && <Badge variant="warning">Dry Run</Badge>}
                {verdict.overridden && <Badge variant="info">Overridden</Badge>}
                <span className="text-xs text-stone-500">
                  Original: {formatStatus(verdict.rawDecision)} • Policy: {verdict.policy?.name}
                </span>
              </div>
              {verdict.proof?.signature && (
                <span
                  className="text-[11px] text-emerald-600 dark:text-emerald-400"
                  title={`Verification signature: ${verdict.proof.signature}`}
                >
                  Verified · Expires {formatDateTime(verdict.proof.expiresAt)}
                </span>
              )}
            </div>

            {verdict.reasons?.length > 0 ? (
              <ul className="space-y-1.5">
                {verdict.reasons.map((r, idx) => (
                  <li
                    key={`${r.code}-${idx}`}
                    className="text-xs flex items-start gap-2 text-stone-700 dark:text-stone-300"
                  >
                    <Badge variant={r.action === 'BLOCK' ? 'danger' : 'warning'}>{r.action}</Badge>
                    <span>
                      <strong>{REASON_LABELS[r.code] || r.code}:</strong> {r.message}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                All reliability checks passed — safe to deploy.
              </p>
            )}
          </div>
        )}

        {/* Active Overrides */}
        {activeOverrides.length > 0 && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 space-y-2">
            <div className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              Active Override(s)
            </div>
            {activeOverrides.map((ovr) => (
              <div
                key={ovr.id}
                className="flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 gap-2"
              >
                <div>
                  <span className="font-semibold">[{formatEnvironment(ovr.environment)}]</span>{' '}
                  {ovr.reason} — by {ovr.createdByEmail || formatRole(ovr.createdByRole)} (expires{' '}
                  {formatDateTime(ovr.expiresAt)})
                </div>
                <Button size="sm" variant="ghost" onClick={() => handleRevokeOverride(ovr.id)}>
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Override Form */}
        {showOverrideForm && (
          <form
            onSubmit={handleCreateOverride}
            className="p-4 rounded-lg bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-700 space-y-3"
          >
            <div className="text-xs font-bold text-stone-800 dark:text-stone-200">
              Create Time-Bound Override (OWNER / ADMIN only)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                  Mandatory Reason
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="e.g. Hotfix for SEV1 payment regression (ticket #1234)"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                  Expires In (hours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={overrideHours}
                  onChange={(e) => setOverrideHours(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowOverrideForm(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" isLoading={savingOverride}>
                Grant Override
              </Button>
            </div>
          </form>
        )}

        {/* Policy Editor */}
        {showPolicyEditor && (
          <form
            onSubmit={handleSavePolicy}
            className="p-4 rounded-lg bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-700 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                Service Gate Policy Editor
              </span>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyForm.dryRun}
                  onChange={(e) => setPolicyForm((f) => ({ ...f, dryRun: e.target.checked }))}
                />
                <span>Dry-run mode (never blocks)</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                  Min Error Budget (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={100}
                  value={policyForm.minErrorBudgetPercent}
                  onChange={(e) =>
                    setPolicyForm((f) => ({ ...f, minErrorBudgetPercent: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                  Max Burn Rate (x)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0.1}
                  value={policyForm.maxBurnRate}
                  onChange={(e) => setPolicyForm((f) => ({ ...f, maxBurnRate: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                  Max Change Failure Rate (%)
                </label>
                <input
                  type="number"
                  step="1"
                  min={0}
                  max={100}
                  value={policyForm.maxChangeFailureRatePercent}
                  onChange={(e) =>
                    setPolicyForm((f) => ({ ...f, maxChangeFailureRatePercent: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {Object.entries(REASON_LABELS).map(([code, label]) => (
                <div
                  key={code}
                  className="flex items-center justify-between p-2 rounded bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs"
                >
                  <span className="truncate pr-2">{label}</span>
                  <select
                    value={policyForm.reasonActions[code] || 'WARN'}
                    onChange={(e) =>
                      setPolicyForm((f) => ({
                        ...f,
                        reasonActions: { ...f.reasonActions, [code]: e.target.value },
                      }))
                    }
                    className="px-2 py-1 text-[11px] rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                  >
                    <option value="BLOCK">BLOCK</option>
                    <option value="WARN">WARN</option>
                    <option value="IGNORE">IGNORE</option>
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowPolicyEditor(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" isLoading={savingPolicy}>
                Save Policy
              </Button>
            </div>
          </form>
        )}

        {/* Decision History */}
        <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-600 dark:text-stone-400">
            <span className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" /> Decision History
            </span>
            <span>{decisions.length} recent</span>
          </div>

          {loadingMeta ? (
            <p className="text-xs text-stone-400">Loading gate history...</p>
          ) : decisions.length === 0 ? (
            <p className="text-xs text-stone-400">
              No gate evaluations recorded yet. Click &ldquo;Evaluate Gate&rdquo; to run one.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-[10px] text-stone-500 uppercase">
                    <th className="py-2 pr-3">Decision</th>
                    <th className="py-2 pr-3">Env</th>
                    <th className="py-2 pr-3">Reasons</th>
                    <th className="py-2 pr-3">Flags</th>
                    <th className="py-2 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800/60">
                  {decisions.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 pr-3">
                        <DecisionBadge decision={d.decision} />
                      </td>
                      <td className="py-2 pr-3">{formatEnvironment(d.environment)}</td>
                      <td className="py-2 pr-3 text-stone-600 dark:text-stone-300">
                        {Array.isArray(d.reasons) && d.reasons.length > 0
                          ? d.reasons
                              .map((r) => REASON_LABELS[r.code] || formatReasonCode(r.code))
                              .join(', ')
                          : 'None'}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-1">
                          {d.dryRun && <Badge variant="warning">Dry Run</Badge>}
                          {d.overridden && <Badge variant="info">Overridden</Badge>}
                          {!d.dryRun && !d.overridden && <span className="text-stone-400">—</span>}
                        </div>
                      </td>
                      <td className="py-2 text-right text-stone-400 whitespace-nowrap">
                        <Clock className="w-3 h-3 inline mr-1" />
                        {formatDateTime(d.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ServiceDeployGateSection;
