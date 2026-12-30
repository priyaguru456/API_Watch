import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  BookOpen,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { automationsApi } from '../../services/automations.api.js';
import { ROUTES } from '../../constants/routes.js';
import { useToast } from '../../context/ToastContext.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';

export function AutomationsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [tab, setTab] = useState('rules');
  const [automations, setAutomations] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [executions, setExecutions] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [killSwitch, setKillSwitch] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [autoRes, recRes, execRes, appRes, ksRes] = await Promise.all([
        automationsApi.list(),
        automationsApi.getRecipes(),
        automationsApi.listExecutions({ limit: 50 }),
        automationsApi.listApprovals(),
        automationsApi.getKillSwitch(),
      ]);
      setAutomations(autoRes.data?.automations || []);
      setRecipes(recRes.data?.recipes || []);
      setExecutions(execRes.data?.executions || []);
      setApprovals(appRes.data?.approvals || []);
      setKillSwitch(Boolean(ksRes.data?.killSwitch));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleToggle = async (auto) => {
    try {
      await automationsApi.toggle(auto.id, !auto.enabled);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await automationsApi.remove(deleteTarget.id);
      toast.success(`Deleted automation "${deleteTarget.name}"`);
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      toast.error(err?.message || 'Failed to delete automation', { requestId: err?.requestId });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleInstallRecipe = async (recipeId) => {
    try {
      const res = await automationsApi.installRecipe(recipeId);
      const created = res.data?.automation;
      if (created?.id) {
        navigate(`/automations/${created.id}`);
      } else {
        await loadAll();
        setTab('rules');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  };

  const handleToggleKillSwitch = async () => {
    try {
      const res = await automationsApi.setKillSwitch(!killSwitch);
      setKillSwitch(Boolean(res.data?.killSwitch));
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  };

  const handleRerun = async (executionId) => {
    try {
      await automationsApi.rerunExecution(executionId);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  };

  const handleDecideApproval = async (approvalId, decision) => {
    try {
      await automationsApi.decideApproval(approvalId, decision);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  };

  const pendingApprovalsCount = approvals.filter((a) => a.status === 'PENDING').length;
  const failedExecutionsCount = executions.filter((e) => e.status === 'FAILED').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Automations</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Automated event-driven workflows with test mode and approval steps.
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <button
            type="button"
            onClick={handleToggleKillSwitch}
            className={`inline-flex items-center space-x-2 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              killSwitch
                ? 'bg-rose-600 text-white border-rose-700 hover:bg-rose-700'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-300 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>{killSwitch ? 'All Automations Paused' : 'Pause All Automations'}</span>
          </button>
          <Link
            to={ROUTES.AUTOMATION_BUILDER}
            className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium"
          >
            <Plus className="h-4 w-4" />
            <span>New Automation</span>
          </Link>
        </div>
      </div>

      {killSwitch && (
        <div className="flex items-center space-x-3 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200">
          <AlertOctagon className="h-5 w-5 shrink-0" />
          <div className="text-sm">
            <strong>All automations are paused.</strong> Live automations won&apos;t run until you
            resume them.
          </div>
        </div>
      )}

      {error && <ErrorState title="Failed to load automations" error={error} onRetry={loadAll} />}

      {/* Tabs */}
      <div className="flex items-center space-x-1 border-b border-stone-200 dark:border-stone-800">
        {[
          { id: 'rules', label: `Rules (${automations.length})` },
          { id: 'recipes', label: `Recipes Library (${recipes.length})` },
          {
            id: 'executions',
            label: `Executions${failedExecutionsCount ? ` (${failedExecutionsCount} failed)` : ''}`,
          },
          {
            id: 'approvals',
            label: `Approvals${pendingApprovalsCount ? ` (${pendingApprovalsCount})` : ''}`,
          },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === t.id
                ? 'border-orange-600 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ) : (
        <>
          {/* Rules Tab */}
          {tab === 'rules' && (
            <div className="space-y-3">
              {automations.length === 0 ? (
                <EmptyState
                  icon={BookOpen}
                  title="No automations configured yet"
                  description="Start from a pre-built recipe or build a custom event-driven runbook."
                  action={
                    <button
                      type="button"
                      onClick={() => setTab('recipes')}
                      className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm"
                    >
                      <BookOpen className="h-4 w-4" />
                      <span>Browse Recipes</span>
                    </button>
                  }
                />
              ) : (
                automations.map((auto) => (
                  <div
                    key={auto.id}
                    className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <Link
                          to={`/automations/${auto.id}`}
                          className="font-semibold text-stone-900 dark:text-stone-100 hover:text-orange-600"
                        >
                          {auto.name}
                        </Link>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                          v{auto.version}
                        </span>
                        {auto.dryRun && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                            Test Mode
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-500">
                        Trigger:{' '}
                        <span>
                          {String(auto.trigger?.type || 'Event')
                            .replaceAll('.', ' ')
                            .replaceAll('_', ' ')
                            .replace(/\b\w/g, (c) => c.toUpperCase())}
                        </span>{' '}
                        · {Array.isArray(auto.actions) ? auto.actions.length : 0} action(s)
                      </p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => handleToggle(auto)}
                        className={`px-3 py-1 rounded-full text-xs font-medium ${
                          auto.enabled
                            ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-500'
                        }`}
                      >
                        {auto.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <Link
                        to={`/automations/${auto.id}`}
                        className="px-3 py-1 rounded-lg text-xs font-medium border border-stone-300 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800"
                      >
                        Edit / History
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(auto)}
                        className="p-1.5 text-stone-400 hover:text-rose-500"
                        title="Delete automation"
                        aria-label={`Delete automation ${auto.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Recipes Tab */}
          {tab === 'recipes' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {recipes.map((recipe) => (
                <div
                  key={recipe.id}
                  className="flex flex-col justify-between p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-4"
                >
                  <div className="space-y-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                      {recipe.category}
                    </span>
                    <h3 className="font-semibold text-base">{recipe.name}</h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {recipe.description}
                    </p>
                    <div className="pt-2 text-xs text-stone-500">
                      <div>
                        Trigger: <code className="font-mono">{recipe.trigger?.type}</code>
                      </div>
                      <div>Actions: {recipe.actions?.map((a) => a.type).join(' → ')}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleInstallRecipe(recipe.id)}
                    className="w-full inline-flex items-center justify-center space-x-2 px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Use Recipe</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Executions & Failures Tab */}
          {tab === 'executions' && (
            <div className="space-y-3">
              {executions.length === 0 ? (
                <div className="p-8 text-center text-sm text-stone-500">No executions yet.</div>
              ) : (
                executions.map((ex) => (
                  <div
                    key={ex.id}
                    className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center space-x-2">
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            ex.status === 'SUCCEEDED'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : ex.status === 'DRY_RUN'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                : ex.status.startsWith('BLOCKED') || ex.status === 'FAILED'
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                  : 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300'
                          }`}
                        >
                          {String(ex.status || 'Unknown')
                            .replaceAll('_', ' ')
                            .toLowerCase()
                            .replace(/\b\w/g, (c) => c.toUpperCase())}
                        </span>
                        <span className="font-medium text-sm">
                          {ex.automation?.name || 'Deleted automation'}
                        </span>
                        <span className="text-xs text-stone-500">
                          {String(ex.eventType || '')
                            .replaceAll('.', ' ')
                            .replaceAll('_', ' ')
                            .replace(/\b\w/g, (c) => c.toUpperCase())}
                        </span>
                      </div>
                      <div className="flex items-center space-x-2">
                        {ex.status === 'FAILED' && (
                          <button
                            type="button"
                            onClick={() => handleRerun(ex.id)}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-orange-600 text-white text-xs font-medium hover:bg-orange-700"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Re-run</span>
                          </button>
                        )}
                        <span className="text-xs text-stone-400">
                          {new Date(ex.startedAt).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    {ex.error && <p className="text-xs text-rose-500">{ex.error}</p>}
                    {Array.isArray(ex.actionLogs) && ex.actionLogs.length > 0 && (
                      <div className="pl-3 border-l-2 border-stone-200 dark:border-stone-700 space-y-1">
                        {ex.actionLogs.map((log) => (
                          <div key={log.id} className="text-xs text-stone-600 dark:text-stone-300">
                            <span className="font-mono font-semibold">{log.actionType}</span> [
                            {log.status}]: {log.explanation || log.error}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* Approvals Tab */}
          {tab === 'approvals' && (
            <div className="space-y-3">
              {approvals.length === 0 ? (
                <div className="p-8 text-center text-sm text-stone-500">No approval requests.</div>
              ) : (
                approvals.map((app) => (
                  <div
                    key={app.id}
                    className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <ShieldAlert className="h-4 w-4 text-amber-500" />
                        <span className="font-medium text-sm">{app.prompt}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800">
                          {String(app.status || '')
                            .replaceAll('_', ' ')
                            .toLowerCase()
                            .replace(/\b\w/g, (c) => c.toUpperCase())}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 flex items-center space-x-1">
                        <Clock className="h-3 w-3" />
                        <span>Expires: {new Date(app.expiresAt).toLocaleString()}</span>
                      </p>
                    </div>
                    {app.status === 'PENDING' && (
                      <div className="flex items-center space-x-2">
                        <button
                          type="button"
                          onClick={() => handleDecideApproval(app.id, 'APPROVED')}
                          className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecideApproval(app.id, 'REJECTED')}
                          className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete automation"
        description={`Are you sure you want to delete "${deleteTarget?.name || 'this automation'}"? This action cannot be undone.`}
        confirmLabel="Delete"
        isPending={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default AutomationsPage;
