import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  Plus,
  Play,
  Clock,
  Globe,
  Trash2,
  CheckCircle2,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import { workflowsApi } from '../../services/workflows.api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import {
  formatInterval,
  formatRegionShort,
  getFriendlyErrorMessage,
} from '../../utils/formatters.js';

export function WorkflowsPage() {
  const [workflows, setWorkflows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [runningId, setRunningId] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const toast = useToast();

  const fetchWorkflows = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await workflowsApi.getWorkflows();
      setWorkflows(res.workflows || []);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflows();
  }, []);

  const handleRunNow = async (id) => {
    setRunningId(id);
    try {
      const outcome = await workflowsApi.runWorkflow(id);
      if (outcome.success) {
        toast.success('Workflow run succeeded.');
      } else {
        toast.warning(`Workflow run failed at step ${outcome.failingStep}.`);
      }
      fetchWorkflows();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't run workflow right now."));
    } finally {
      setRunningId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteId) return;
    setIsDeleting(true);
    try {
      await workflowsApi.deleteWorkflow(deleteId);
      toast.success('Workflow deleted.');
      setDeleteId(null);
      fetchWorkflows();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't delete workflow."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-stone-200 dark:border-stone-800">
        <div>
          <div className="flex items-center space-x-2">
            <Layers className="h-6 w-6 text-orange-600" />
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Multi-Step Workflows
            </h1>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Simulate and monitor complex customer journeys, multi-step checkout flows, and API
            chaining.
          </p>
        </div>

        <Link
          to="/workflows/builder"
          className="flex items-center space-x-2 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white font-medium text-xs rounded-xl shadow-xs transition"
        >
          <Plus className="h-4 w-4" />
          <span>New Workflow</span>
        </Link>
      </div>

      {/* Workflows List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
      ) : loadError ? (
        <ErrorState title="Failed to load workflows" error={loadError} onRetry={fetchWorkflows} />
      ) : workflows.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No workflows configured"
          description="Create an ordered HTTP workflow to simulate checkouts, login authentication flows, or service dependency chains."
          action={
            <Link
              to="/workflows/builder"
              className="inline-flex items-center space-x-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-semibold"
            >
              <Plus className="h-4 w-4" />
              <span>Create Workflow</span>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {workflows.map((wf) => {
            const stepCount = Array.isArray(wf.steps) ? wf.steps.length : 0;
            const isDown = wf.status === 'DOWN';

            return (
              <div
                key={wf.id}
                className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4 hover:border-stone-300 transition"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isDown
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      }`}
                    >
                      {isDown ? 'Degraded' : 'Operational'}
                    </span>
                    <span className="text-[11px] font-mono text-stone-400">
                      {stepCount} {stepCount === 1 ? 'step' : 'steps'}
                    </span>
                  </div>

                  <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                    {wf.name}
                  </h3>
                  {wf.description && (
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                      {wf.description}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-xs text-stone-500">
                  <div className="flex items-center space-x-3">
                    <span className="flex items-center space-x-1">
                      <Clock className="h-3.5 w-3.5 text-stone-400" />
                      <span>{formatInterval(wf.interval)}</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <Globe className="h-3.5 w-3.5 text-stone-400" />
                      <span>
                        {Array.isArray(wf.regions) && wf.regions.length > 0
                          ? wf.regions.map((r) => formatRegionShort(r)).join(', ')
                          : '—'}
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => handleRunNow(wf.id)}
                      disabled={runningId === wf.id}
                      className="p-1.5 hover:bg-emerald-50 text-emerald-600 rounded-lg transition"
                      title="Run workflow check now"
                    >
                      <Play className={`h-4 w-4 ${runningId === wf.id ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(wf.id)}
                      disabled={wf.managedBy === 'CODE'}
                      aria-label={`Delete workflow ${wf.name}`}
                      className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed"
                      title={
                        wf.managedBy === 'CODE'
                          ? 'Managed via config file (cannot be deleted here)'
                          : 'Delete workflow'
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteId)}
        title="Delete Workflow"
        description="Are you sure you want to delete this multi-step workflow? This action cannot be undone."
        confirmLabel="Delete Workflow"
        isPending={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}

export default WorkflowsPage;
