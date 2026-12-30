import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  GitCommit,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Clock,
  Activity,
  TrendingUp,
  Key,
  Link2,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import {
  useDeployments,
  useDoraMetrics,
  useDeploymentFreeze,
  useDeploymentMappings,
  useDeliveryKeys,
} from '../../hooks/useDeployments.js';
import { useServices } from '../../hooks/useServices.js';
import { deploymentsApi } from '../../services/deployments.api.js';
import {
  formatDateTime,
  formatDuration,
  formatEnvironment,
  formatSource,
  formatStatus,
} from '../../utils/formatters.js';

function statusBadgeVariant(status) {
  if (status === 'SUCCEEDED') return 'success';
  if (status === 'FAILED' || status === 'ROLLED_BACK') return 'danger';
  return 'warning';
}

export function DeploymentsPage() {
  const [environment, setEnvironment] = useState('');
  const [source, setSource] = useState('');
  const [doraRange, setDoraRange] = useState('30d');
  const [activeTab, setActiveTab] = useState('timeline'); // timeline | dora | settings
  const [showNewForm, setShowNewForm] = useState(false);

  // Manual deployment form state
  const [version, setVersion] = useState('');
  const [envField, setEnvField] = useState('prod');
  const [serviceId, setServiceId] = useState('');
  const [commitSha, setCommitSha] = useState('');
  const [branch, setBranch] = useState('main');
  const [author, setAuthor] = useState('');
  const [project, setProject] = useState('');
  const [depStatus, setDepStatus] = useState('SUCCEEDED');
  const [submitting, setSubmitting] = useState(false);

  // Freeze form
  const [freezeReason, setFreezeReason] = useState('');

  // Mapping & Key forms
  const [mappingPattern, setMappingPattern] = useState('');
  const [mappingServiceId, setMappingServiceId] = useState('');
  const [keyName, setKeyName] = useState('');
  const [keySource, setKeySource] = useState('GITHUB');
  const [createdSecret, setCreatedSecret] = useState(null);

  const queryParams = {
    ...(environment ? { environment } : {}),
    ...(source ? { source } : {}),
    limit: 50,
  };

  const {
    data: deploymentsData,
    isLoading,
    isError: deploymentsError,
    error: deploymentsErrObj,
    refetch: refetchDeployments,
  } = useDeployments(queryParams);
  const { data: doraData, refetch: refetchDora } = useDoraMetrics({
    range: doraRange,
    ...(environment ? { environment } : {}),
  });
  const { data: freezeData, refetch: refetchFreeze } = useDeploymentFreeze();
  const { data: mappings = [], refetch: refetchMappings } = useDeploymentMappings();
  const { data: keys = [], refetch: refetchKeys } = useDeliveryKeys();
  const { data: servicesData } = useServices();

  const deployments = deploymentsData?.data || [];
  const services = servicesData?.services || (Array.isArray(servicesData) ? servicesData : []);
  const activeFreezes = freezeData?.freezes || [];
  const doraSummary = doraData?.summary;
  const doraBreakdown = doraData?.breakdown || [];

  const handleCreateDeployment = async (e) => {
    e.preventDefault();
    if (!version.trim()) return;
    setSubmitting(true);
    try {
      await deploymentsApi.create({
        version: version.trim(),
        environment: envField,
        serviceId: serviceId || null,
        commitSha: commitSha || null,
        branch: branch || null,
        author: author || null,
        project: project || null,
        status: depStatus,
        source: 'MANUAL',
      });
      setVersion('');
      setCommitSha('');
      setProject('');
      setShowNewForm(false);
      refetchDeployments();
      refetchDora();
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleFreeze = async (e) => {
    e.preventDefault();
    if (!freezeReason.trim()) return;
    await deploymentsApi.createFreeze({
      reason: freezeReason.trim(),
      environment: environment || null,
      source: 'MANUAL',
    });
    setFreezeReason('');
    refetchFreeze();
  };

  const handleReleaseFreeze = async (id) => {
    await deploymentsApi.releaseFreeze(id);
    refetchFreeze();
  };

  const handleCreateMapping = async (e) => {
    e.preventDefault();
    if (!mappingPattern.trim() || !mappingServiceId) return;
    await deploymentsApi.createMapping({
      pattern: mappingPattern.trim(),
      serviceId: mappingServiceId,
    });
    setMappingPattern('');
    refetchMappings();
  };

  const handleCreateKey = async (e) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    const res = await deploymentsApi.createKey({
      name: keyName.trim(),
      source: keySource,
    });
    setCreatedSecret(res.data?.secret || null);
    setKeyName('');
    refetchKeys();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <GitCommit className="w-6 h-6 text-amber-500" />
            Deployments &amp; Delivery Health
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Track releases, detect rollbacks, link suspected changes to incidents, and measure
            delivery health.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={() => setShowNewForm((v) => !v)}>
            <Plus className="w-4 h-4 mr-1" /> Record Deployment
          </Button>
        </div>
      </div>

      {/* Deployment Freeze Alert Banner */}
      {activeFreezes.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                Deployment Freeze Active ({activeFreezes.length})
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-300">
                {activeFreezes[0].reason} • Source: {formatSource(activeFreezes[0].source)}
                {activeFreezes[0].environment
                  ? ` • Environment: ${formatEnvironment(activeFreezes[0].environment)}`
                  : ''}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleReleaseFreeze(activeFreezes[0].id)}
          >
            Release Freeze
          </Button>
        </div>
      )}

      {/* Manual Deployment Form */}
      {showNewForm && (
        <form
          onSubmit={handleCreateDeployment}
          className="p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-4"
        >
          <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
            Record Manual Deployment
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Version (e.g. v2.14.0)"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent"
            />
            <select
              value={envField}
              onChange={(e) => setEnvField(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            >
              <option value="prod">Production</option>
              <option value="staging">Staging</option>
              <option value="preview">Preview</option>
              <option value="test">Test</option>
              <option value="dev">Development</option>
            </select>
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            >
              <option value="">-- Optional Service --</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({formatEnvironment(s.environment)})
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Commit hash (optional)"
              value={commitSha}
              onChange={(e) => setCommitSha(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent"
            />
            <input
              type="text"
              placeholder="Project / Repo (e.g. acme/api)"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent"
            />
            <select
              value={depStatus}
              onChange={(e) => setDepStatus(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            >
              <option value="SUCCEEDED">Succeeded</option>
              <option value="STARTED">In Progress</option>
              <option value="FAILED">Failed</option>
              <option value="ROLLED_BACK">Rolled Back</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowNewForm(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Deployment'}
            </Button>
          </div>
        </form>
      )}

      {/* Tabs & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-3">
        <div className="flex items-center gap-2">
          {[
            { id: 'timeline', label: 'Deployment Timeline' },
            { id: 'dora', label: 'DORA Metrics' },
            { id: 'settings', label: 'Mappings, Keys & Freeze' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'bg-amber-600 text-white'
                  : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
          >
            <option value="">All Environments</option>
            <option value="prod">Production</option>
            <option value="staging">Staging</option>
            <option value="preview">Preview</option>
            <option value="test">Test</option>
            <option value="dev">Development</option>
          </select>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
          >
            <option value="">All Sources</option>
            <option value="GITHUB">GitHub</option>
            <option value="GITLAB">GitLab</option>
            <option value="JENKINS">Jenkins</option>
            <option value="VERCEL">Vercel</option>
            <option value="MANUAL">Manual</option>
            <option value="API">API</option>
          </select>
        </div>
      </div>

      {/* TAB 1: TIMELINE */}
      {activeTab === 'timeline' && (
        <div className="space-y-3">
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : deploymentsError ? (
            <ErrorState
              title="Failed to load deployments"
              error={deploymentsErrObj}
              onRetry={refetchDeployments}
            />
          ) : deployments.length === 0 ? (
            <EmptyState
              icon={GitCommit}
              title="No deployments recorded yet"
              description="Record a deployment manually or configure a CI/CD webhook to track release impact."
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setShowNewForm(true)}
                >
                  Record Deployment
                </Button>
              }
            />
          ) : (
            deployments.map((dep) => (
              <Link
                key={dep.id}
                to={`/deployments/${dep.id}`}
                className="block p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 hover:border-amber-400 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-bold text-sm text-stone-900 dark:text-stone-100">
                      {dep.version}
                    </span>
                    <Badge variant={statusBadgeVariant(dep.status)}>
                      {formatStatus(dep.status)}
                    </Badge>
                    {dep.isRollback && (
                      <Badge variant="danger">
                        <RotateCcw className="w-3 h-3 mr-1 inline" /> Rollback
                      </Badge>
                    )}
                    <span className="text-xs px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-medium">
                      {formatEnvironment(dep.environment)}
                    </span>
                    <span className="text-xs text-stone-500">{formatSource(dep.source)}</span>
                    {dep.service?.name && (
                      <span className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                        {dep.service.name}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-stone-400 flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5" />
                    {formatDateTime(dep.startedAt)}
                    <ExternalLink className="w-3.5 h-3.5 text-amber-500" />
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-stone-500">
                  {dep.commitSha && (
                    <span className="font-mono" title={dep.commitSha}>
                      commit {dep.commitSha.slice(0, 7)}
                    </span>
                  )}
                  {dep.branch && <span>branch: {dep.branch}</span>}
                  {dep.author && <span>by {dep.author}</span>}
                  {dep.project && <span>repo: {dep.project}</span>}
                </div>
              </Link>
            ))
          )}
        </div>
      )}

      {/* TAB 2: DORA METRICS */}
      {activeTab === 'dora' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-stone-800 dark:text-stone-200">
              DORA Delivery Performance ({doraRange})
            </h2>
            <select
              value={doraRange}
              onChange={(e) => setDoraRange(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
              <div className="text-xs text-stone-500 flex items-center justify-between">
                <span>Deployment Frequency</span>
                <TrendingUp className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold mt-1">
                {doraSummary?.deploymentFrequency?.perDay ?? 0} / day
              </div>
              <div className="text-xs text-stone-500 mt-1">
                {doraSummary?.deploymentFrequency?.totalDeployments ?? 0} total •{' '}
                <span className="font-semibold text-amber-600">
                  {doraSummary?.deploymentFrequency?.rating || 'Low'}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
              <div className="text-xs text-stone-500 flex items-center justify-between">
                <span>Change Failure Rate</span>
                <ShieldAlert className="w-4 h-4 text-rose-500" />
              </div>
              <div className="text-2xl font-bold mt-1">
                {doraSummary?.changeFailureRate?.percentage ?? 0}%
              </div>
              <div className="text-xs text-stone-500 mt-1">
                {doraSummary?.changeFailureRate?.failedDeployments ?? 0} failed/incident •{' '}
                <span className="font-semibold text-emerald-600">
                  {doraSummary?.changeFailureRate?.rating || 'Elite'}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
              <div className="text-xs text-stone-500 flex items-center justify-between">
                <span>Mean Time to Restore</span>
                <Activity className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold mt-1">
                {formatDuration(doraSummary?.meanTimeToRestoreSeconds ?? 0)}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                Based on {doraSummary?.mttrSampleCount ?? 0} resolved incident(s)
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
              <div className="text-xs text-stone-500 flex items-center justify-between">
                <span>Lead Time for Changes</span>
                <Clock className="w-4 h-4 text-blue-500" />
              </div>
              <div className="text-2xl font-bold mt-1">
                {formatDuration(doraSummary?.leadTimeForChangesSeconds)}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                {doraSummary?.leadTimeSampleCount ?? 0} commit timestamp(s)
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 text-xs font-bold uppercase tracking-wider text-stone-500">
              Breakdown by Team &amp; Environment
            </div>
            {doraBreakdown.length === 0 ? (
              <div className="p-6 text-center text-xs text-stone-500">
                No deployment data in range.
              </div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50 dark:bg-stone-800/50 text-stone-500">
                  <tr>
                    <th className="px-4 py-2.5">Team</th>
                    <th className="px-4 py-2.5">Environment</th>
                    <th className="px-4 py-2.5">Deploys</th>
                    <th className="px-4 py-2.5">Frequency</th>
                    <th className="px-4 py-2.5" title="Change Failure Rate (CFR)">
                      Failure Rate
                    </th>
                    <th className="px-4 py-2.5" title="Mean Time to Restore (MTTR)">
                      Recovery Time
                    </th>
                    <th className="px-4 py-2.5">Lead Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {doraBreakdown.map((row) => (
                    <tr key={`${row.team}-${row.environment}`}>
                      <td className="px-4 py-2.5 font-semibold">{row.team}</td>
                      <td className="px-4 py-2.5">{formatEnvironment(row.environment)}</td>
                      <td className="px-4 py-2.5">{row.deploymentFrequency.totalDeployments}</td>
                      <td className="px-4 py-2.5">
                        {row.deploymentFrequency.perWeek}/wk ({row.deploymentFrequency.rating})
                      </td>
                      <td className="px-4 py-2.5">{row.changeFailureRate.percentage}%</td>
                      <td className="px-4 py-2.5">
                        {formatDuration(row.meanTimeToRestoreSeconds)}
                      </td>
                      <td className="px-4 py-2.5">
                        {formatDuration(row.leadTimeForChangesSeconds)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MAPPINGS, KEYS & FREEZE */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Freeze Control */}
          <div className="p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-500" /> Deployment Freeze Controls
            </h3>
            <form onSubmit={handleToggleFreeze} className="flex gap-2">
              <input
                type="text"
                placeholder="Reason for freeze (e.g. Incident #42 or Holiday freeze)"
                value={freezeReason}
                onChange={(e) => setFreezeReason(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent"
              />
              <Button type="submit" variant="primary" size="sm">
                Freeze
              </Button>
            </form>
            <div className="space-y-2">
              {activeFreezes.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-xs"
                >
                  <span>
                    {f.reason} ({formatSource(f.source)})
                  </span>
                  <button
                    onClick={() => handleReleaseFreeze(f.id)}
                    className="text-rose-600 font-semibold hover:underline"
                  >
                    Release
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Service Mappings */}
          <div className="p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-amber-500" /> Project / Repo Mappings
            </h3>
            <form onSubmit={handleCreateMapping} className="flex gap-2">
              <input
                type="text"
                placeholder="Repo pattern (e.g. acme/payments-*)"
                value={mappingPattern}
                onChange={(e) => setMappingPattern(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent"
              />
              <select
                value={mappingServiceId}
                onChange={(e) => setMappingServiceId(e.target.value)}
                className="px-2 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              >
                <option value="">Service...</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Button type="submit" variant="primary" size="sm">
                Add
              </Button>
            </form>
            <div className="space-y-1.5">
              {mappings.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between p-2 rounded-lg bg-stone-50 dark:bg-stone-800/40 text-xs"
                >
                  <span className="text-xs">
                    <span className="font-mono">{m.pattern}</span>
                    <span className="text-stone-400 mx-1.5">→</span>
                    <span className="font-medium">
                      {m.service?.name ||
                        services.find((s) => s.id === m.serviceId)?.name ||
                        'Unassigned'}
                    </span>
                  </span>
                  <button
                    onClick={async () => {
                      await deploymentsApi.deleteMapping(m.id);
                      refetchMappings();
                    }}
                    className="text-stone-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Delivery Keys */}
          <div className="p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-3 lg:col-span-2">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Key className="w-4 h-4 text-orange-500" /> Webhook Delivery Keys
            </h3>
            <form onSubmit={handleCreateKey} className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Key name (e.g. GitHub Prod Webhook)"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                className="flex-1 min-w-48 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent"
              />
              <select
                value={keySource}
                onChange={(e) => setKeySource(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              >
                <option value="GITHUB">GitHub</option>
                <option value="GITLAB">GitLab</option>
                <option value="JENKINS">Jenkins</option>
                <option value="VERCEL">Vercel</option>
              </select>
              <Button type="submit" variant="primary" size="sm">
                Generate Secret
              </Button>
            </form>
            {createdSecret && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs">
                Copy this webhook secret now (shown once):{' '}
                <code className="font-mono font-bold">{createdSecret}</code>
              </div>
            )}
            <div className="space-y-1.5">
              {keys.map((k) => (
                <div
                  key={k.id}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-stone-50 dark:bg-stone-800/40 text-xs"
                >
                  <div>
                    <span className="font-semibold">{k.name}</span>{' '}
                    <span className="text-stone-500">
                      ({formatSource(k.source)}) • Key prefix:{' '}
                      <span className="font-mono">{k.secretPrefix}</span>
                    </span>
                  </div>
                  <button
                    onClick={async () => {
                      await deploymentsApi.deleteKey(k.id);
                      refetchKeys();
                    }}
                    className="text-stone-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DeploymentsPage;
