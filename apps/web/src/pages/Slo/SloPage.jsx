import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Target,
  Plus,
  Flame,
  AlertTriangle,
  FileCheck,
  TrendingUp,
  RefreshCw,
  Clock,
  Shield,
  Activity,
  CheckCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid,
} from 'recharts';
import sloApi from '../../services/slo.api.js';
import servicesApi from '../../services/services.api.js';
import { Button } from '../../components/ui/Button.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import {
  formatDuration,
  formatEnvironment,
  formatPercentage,
  formatSeverity,
  formatStatus,
} from '../../utils/formatters.js';

export function SloPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('slos'); // 'slos' | 'reports'
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedSlo, setSelectedSlo] = useState(null);
  const [selectedReport, setSelectedReport] = useState(null);

  // Form states
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formSliType, setFormSliType] = useState('availability');
  const [formTarget, setFormTarget] = useState(99.0);
  const [formLatencyThreshold, setFormLatencyThreshold] = useState(300);
  const [formWindowDays, setFormWindowDays] = useState(30);
  const [formServiceId, setFormServiceId] = useState('');

  // Queries
  const {
    data: slosData,
    isLoading: isSlosLoading,
    isError: isSlosError,
    error: slosErrObj,
    refetch: refetchSlos,
  } = useQuery({
    queryKey: ['slos'],
    queryFn: () => sloApi.listSlos(),
  });

  const { data: servicesData } = useQuery({
    queryKey: ['services-lookup'],
    queryFn: () => servicesApi.getServices({ limit: 100 }),
  });

  const { data: reportsData, isLoading: isReportsLoading } = useQuery({
    queryKey: ['sla-reports'],
    queryFn: () => sloApi.listSlaReports(),
    enabled: activeTab === 'reports',
  });

  const { data: sloDetailsData } = useQuery({
    queryKey: ['slo-details', selectedSlo?.id],
    queryFn: () => sloApi.getSlo(selectedSlo.id),
    enabled: Boolean(selectedSlo?.id),
  });

  // Mutations
  const createSloMutation = useMutation({
    mutationFn: (data) => sloApi.createSlo(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['slos'] });
      setIsCreateModalOpen(false);
      resetForm();
    },
  });

  const evaluateMutation = useMutation({
    mutationFn: (sloId) => sloApi.evaluateSlo(sloId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['slos'] });
      if (selectedSlo) {
        queryClient.invalidateQueries({ queryKey: ['slo-details', selectedSlo.id] });
      }
    },
  });

  const generateReportMutation = useMutation({
    mutationFn: (data) => sloApi.generateSlaReport(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sla-reports'] });
      setIsReportModalOpen(false);
    },
  });

  function resetForm() {
    setFormName('');
    setFormDescription('');
    setFormSliType('availability');
    setFormTarget(99.0);
    setFormLatencyThreshold(300);
    setFormWindowDays(30);
    setFormServiceId('');
  }

  function handleCreateSlo(e) {
    e.preventDefault();
    createSloMutation.mutate({
      name: formName,
      description: formDescription || null,
      sliType: formSliType,
      target: parseFloat(formTarget),
      latencyThresholdMs: formSliType === 'latency' ? parseInt(formLatencyThreshold, 10) : null,
      windowDays: parseInt(formWindowDays, 10),
      serviceId: formServiceId || null,
    });
  }

  const slos = slosData?.data || [];
  const reports = reportsData?.data || [];
  const services = servicesData?.data || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-200 dark:border-stone-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center">
            <Target className="w-6 h-6 mr-2.5 text-orange-600 dark:text-orange-400" />
            Reliability Targets (SLOs) &amp; Reports
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            Set uptime and speed targets, monitor remaining downtime budget, and download compliance
            reports.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          {activeTab === 'slos' ? (
            <Button onClick={() => setIsCreateModalOpen(true)}>
              <Plus className="w-4 h-4 mr-1.5" />
              Define SLO
            </Button>
          ) : (
            <Button onClick={() => setIsReportModalOpen(true)}>
              <FileCheck className="w-4 h-4 mr-1.5" />
              Generate SLA Report
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 border-b border-stone-200 dark:border-stone-800">
        <button
          onClick={() => setActiveTab('slos')}
          className={`px-4 py-2 font-medium text-xs transition-colors border-b-2 ${
            activeTab === 'slos'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'
          }`}
        >
          Active SLOs ({slos.length})
        </button>
        <button
          onClick={() => setActiveTab('reports')}
          className={`px-4 py-2 font-medium text-xs transition-colors border-b-2 ${
            activeTab === 'reports'
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'
          }`}
        >
          SLA Attainment Reports
        </button>
      </div>

      {/* Active SLOs View */}
      {activeTab === 'slos' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* SLO List */}
          <div className="lg:col-span-2 space-y-4">
            {isSlosLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-32 w-full rounded-2xl" />
                <Skeleton className="h-32 w-full rounded-2xl" />
              </div>
            ) : isSlosError ? (
              <ErrorState title="Failed to load SLOs" error={slosErrObj} onRetry={refetchSlos} />
            ) : slos.length === 0 ? (
              <EmptyState
                icon={Target}
                title="No SLOs Defined"
                description="Define your first Service Level Objective to manage error budgets, track burn rates, and prevent outages."
                action={<Button onClick={() => setIsCreateModalOpen(true)}>Create SLO</Button>}
              />
            ) : (
              slos.map((slo) => {
                const metrics = slo.metrics || {};
                const hasSli = metrics.sli != null && Number.isFinite(Number(metrics.sli));
                const hasBudget =
                  metrics.remainingBudgetPercent != null &&
                  Number.isFinite(Number(metrics.remainingBudgetPercent));
                const budgetPct = hasBudget ? Number(metrics.remainingBudgetPercent) : null;
                const isBreached = hasSli && Number(metrics.sli) < slo.target;
                const isSelected = selectedSlo?.id === slo.id;

                return (
                  <div
                    key={slo.id}
                    onClick={() => setSelectedSlo(slo)}
                    className={`p-5 rounded-2xl border transition-all cursor-pointer bg-white dark:bg-stone-900 ${
                      isSelected
                        ? 'border-orange-600 shadow-md ring-1 ring-orange-600'
                        : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2">
                          <h3 className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                            {slo.name}
                          </h3>
                          <Badge variant={slo.sliType === 'availability' ? 'default' : 'secondary'}>
                            {slo.sliType === 'availability' ? 'Uptime' : 'Response Time'}
                          </Badge>
                          {slo.activeAlertsCount > 0 && (
                            <Badge variant="destructive" className="flex items-center gap-1">
                              <Flame className="w-3 h-3" />
                              {slo.activeAlertsCount} Urgent Alert
                              {slo.activeAlertsCount === 1 ? '' : 's'}
                            </Badge>
                          )}
                        </div>
                        {slo.description && (
                          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-1">
                            {slo.description}
                          </p>
                        )}
                        <p className="text-[11px] text-stone-400 mt-1">
                          Scope: {slo.service?.name || 'All Services'} • Last {slo.windowDays} days
                        </p>
                      </div>

                      <div className="text-right">
                        <span
                          className={`text-lg font-extrabold ${
                            !hasSli
                              ? 'text-stone-400'
                              : isBreached
                                ? 'text-red-500'
                                : 'text-emerald-500'
                          }`}
                        >
                          {hasSli ? formatPercentage(metrics.sli) : '—'}
                        </span>
                        <p className="text-[10px] text-stone-400">Target: {slo.target}%</p>
                      </div>
                    </div>

                    {/* Progress Bar for Error Budget */}
                    <div className="mt-4">
                      <div className="flex justify-between text-[11px] mb-1 font-medium">
                        <span className="text-stone-500 dark:text-stone-400">
                          Remaining Downtime Budget
                        </span>
                        <span
                          className={
                            budgetPct != null && budgetPct <= 0
                              ? 'text-red-500 font-bold'
                              : 'text-stone-700 dark:text-stone-300'
                          }
                        >
                          {budgetPct != null ? formatPercentage(budgetPct, 1) : 'No data yet'}
                        </span>
                      </div>
                      <div className="w-full bg-stone-100 dark:bg-stone-800 h-2 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            budgetPct == null
                              ? 'bg-stone-300 dark:bg-stone-700'
                              : budgetPct <= 10
                                ? 'bg-red-500'
                                : budgetPct <= 40
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                          }`}
                          style={{
                            width: `${budgetPct != null ? Math.max(0, Math.min(100, budgetPct)) : 0}%`,
                          }}
                        />
                      </div>
                    </div>

                    {/* Burn Rate & Evaluation Bar */}
                    <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800/60 flex items-center justify-between text-xs">
                      <div className="flex items-center space-x-4">
                        <span
                          className="flex items-center text-stone-500"
                          title="1x means budget is being consumed at the normal pace. Higher values mean errors are happening faster than allowed."
                        >
                          <Flame className="w-3.5 h-3.5 mr-1 text-orange-500" />
                          Usage speed:{' '}
                          <strong className="ml-1 text-stone-900 dark:text-stone-100">
                            {metrics.burnRate != null ? `${metrics.burnRate}x` : '—'}
                          </strong>
                        </span>
                        {metrics.projectedBreachAt && (
                          <span className="flex items-center text-red-500">
                            <Clock className="w-3.5 h-3.5 mr-1" />
                            Projected miss:{' '}
                            {new Date(metrics.projectedBreachAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          evaluateMutation.mutate(slo.id);
                        }}
                        disabled={evaluateMutation.isPending}
                      >
                        <RefreshCw
                          className={`w-3 h-3 mr-1 ${evaluateMutation.isPending ? 'animate-spin' : ''}`}
                        />
                        Evaluate
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Budget Burn-Down Chart & Details Side Panel */}
          <div className="space-y-4">
            {selectedSlo ? (
              <div className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                    Remaining Error Budget Over Time
                  </h3>
                  <Badge variant="outline">{selectedSlo.windowDays}-day window</Badge>
                </div>

                {/* Burn-Down Recharts */}
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={sloDetailsData?.data?.metrics?.burnDownTimeline || []}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                      <XAxis
                        dataKey="timestamp"
                        tickFormatter={(v) =>
                          new Date(v).toLocaleDateString(undefined, {
                            month: 'numeric',
                            day: 'numeric',
                          })
                        }
                        fontSize={10}
                      />
                      <YAxis domain={[-10, 100]} fontSize={10} tickFormatter={(v) => `${v}%`} />
                      <RechartsTooltip
                        formatter={(val) => [`${val}%`, 'Remaining Budget']}
                        labelFormatter={(v) => new Date(v).toLocaleString()}
                      />
                      <Line
                        type="monotone"
                        dataKey="remainingBudget"
                        stroke="#c2410c"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-stone-500">Allowed Error Rate:</span>
                    <span className="font-semibold text-stone-800 dark:text-stone-200">
                      {formatPercentage(100 - selectedSlo.target)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Urgent Alert Trigger:</span>
                    <span className="font-semibold text-orange-500">14× normal rate</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Warning Alert Trigger:</span>
                    <span className="font-semibold text-amber-500">6× normal rate</span>
                  </div>
                </div>

                {/* Multi-Window Alerts Feed */}
                {selectedSlo.firingAlerts && selectedSlo.firingAlerts.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-red-500 flex items-center">
                      <Flame className="w-3.5 h-3.5 mr-1" />
                      Active Budget Alerts
                    </h4>
                    {selectedSlo.firingAlerts.map((al) => (
                      <div
                        key={al.id}
                        className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs"
                      >
                        <div className="flex justify-between font-bold text-red-700 dark:text-red-400">
                          <span>{formatSeverity(al.severity)} budget usage</span>
                          <span>{al.burnRate}x</span>
                        </div>
                        <p className="text-[11px] text-red-600 dark:text-red-300 mt-1">
                          Exceeded threshold over {formatDuration(al.longWindowMinutes * 60)} and{' '}
                          {formatDuration(al.shortWindowMinutes * 60)}.
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center text-stone-400 text-xs">
                Select an SLO from the list to view its real-time budget burn-down timeline and
                multi-window alert triggers.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SLA Reports View */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          {isReportsLoading ? (
            <div className="p-8 text-center text-stone-500">Loading SLA reports...</div>
          ) : reports.length === 0 ? (
            <div className="p-12 text-center rounded-2xl border border-dashed border-stone-300 dark:border-stone-800 bg-white dark:bg-stone-900">
              <FileCheck className="w-10 h-10 mx-auto text-stone-400 mb-3" />
              <h3 className="font-semibold text-stone-800 dark:text-stone-200">
                No SLA Reports Generated
              </h3>
              <p className="text-xs text-stone-500 max-w-sm mx-auto mt-1 mb-4">
                Generate verifiable uptime compliance reports with a built-in integrity check.
              </p>
              <Button onClick={() => setIsReportModalOpen(true)}>Generate SLA Report</Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {reports.map((rep) => {
                const isMet = rep.status === 'MET';
                return (
                  <div
                    key={rep.id}
                    onClick={() => setSelectedReport(rep)}
                    className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:border-stone-300 dark:hover:border-stone-700 transition-all cursor-pointer space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                          {rep.title}
                        </h4>
                        <p className="text-[11px] text-stone-400">Last {rep.period}</p>
                      </div>
                      <Badge variant={isMet ? 'default' : 'destructive'}>
                        {formatStatus(rep.status)}
                      </Badge>
                    </div>

                    <div className="flex justify-between items-end pt-2">
                      <div>
                        <span className="text-xs text-stone-500">Measured Uptime</span>
                        <p
                          className={`text-xl font-extrabold ${isMet ? 'text-emerald-500' : 'text-red-500'}`}
                        >
                          {formatPercentage(rep.attainedSli)}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-stone-500">Target</span>
                        <p className="text-sm font-bold text-stone-700 dark:text-stone-300">
                          {formatPercentage(rep.target)}
                        </p>
                      </div>
                    </div>

                    {rep.evidenceHash && (
                      <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center text-[11px] text-emerald-600 dark:text-emerald-400">
                        <Shield className="w-3.5 h-3.5 mr-1 shrink-0" />
                        <span>Verified report</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create SLO Modal */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Create Service Level Objective (SLO)"
      >
        <form onSubmit={handleCreateSlo} className="space-y-4">
          <Input
            label="SLO Name"
            placeholder="e.g. Core API 99.9% Availability"
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            required
          />
          <Input
            label="Description"
            placeholder="Details or business purpose"
            value={formDescription}
            onChange={(e) => setFormDescription(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                SLI Type
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={formSliType}
                onChange={(e) => setFormSliType(e.target.value)}
              >
                <option value="availability">Availability (% of requests succeeding)</option>
                <option value="latency">Response time threshold (max ms)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Target (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="50"
                max="100"
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={formTarget}
                onChange={(e) => setFormTarget(e.target.value)}
                required
              />
            </div>
          </div>

          {formSliType === 'latency' && (
            <Input
              type="number"
              label="Max Latency Threshold (ms)"
              value={formLatencyThreshold}
              onChange={(e) => setFormLatencyThreshold(e.target.value)}
              required
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Service Scope
              </label>
              <select
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={formServiceId}
                onChange={(e) => setFormServiceId(e.target.value)}
              >
                <option value="">All Services in Org</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatEnvironment(s.environment)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Window (Days)
              </label>
              <input
                type="number"
                min="1"
                max="365"
                className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
                value={formWindowDays}
                onChange={(e) => setFormWindowDays(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createSloMutation.isPending}>
              {createSloMutation.isPending ? 'Saving...' : 'Create SLO'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Generate Report Modal */}
      <Modal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        title="Generate Uptime Report"
      >
        <div className="space-y-4">
          <p className="text-xs text-stone-500">
            Creates a summary snapshot of target attainment for the selected period with a built-in
            integrity check.
          </p>
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Select SLO
            </label>
            <select
              className="w-full text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-stone-900 dark:text-stone-100"
              onChange={(e) => {
                const s = slos.find((x) => x.id === e.target.value);
                if (s) {
                  generateReportMutation.mutate({
                    sloId: s.id,
                    serviceId: s.serviceId,
                    period: `${s.windowDays}d`,
                    title: `${s.name} SLA Report`,
                  });
                }
              }}
              defaultValue=""
            >
              <option value="" disabled>
                Choose an SLO to generate report
              </option>
              {slos.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.target}%)
                </option>
              ))}
            </select>
          </div>
        </div>
      </Modal>

      {/* Report Proof Modal */}
      {selectedReport && (
        <Modal
          isOpen={Boolean(selectedReport)}
          onClose={() => setSelectedReport(null)}
          title="Uptime Report Details"
        >
          <div className="space-y-4 text-xs">
            <div className="flex justify-between items-center p-3 rounded-xl bg-stone-100 dark:bg-stone-800">
              <span className="font-semibold text-stone-700 dark:text-stone-300">Status</span>
              <Badge variant={selectedReport.status === 'MET' ? 'default' : 'destructive'}>
                {formatStatus(selectedReport.status)}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 text-stone-600 dark:text-stone-400">
              <div>
                Measured Result:{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {formatPercentage(selectedReport.attainedSli)}
                </strong>
              </div>
              <div>
                Target:{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {formatPercentage(selectedReport.target)}
                </strong>
              </div>
              <div>
                Period:{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  Last {selectedReport.period}
                </strong>
              </div>
              <div>
                Generated:{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {new Date(selectedReport.createdAt).toLocaleDateString()}
                </strong>
              </div>
            </div>

            <details className="text-[11px] text-stone-500">
              <summary className="cursor-pointer hover:text-stone-700 dark:hover:text-stone-300">
                Verification details
              </summary>
              <p className="mt-1.5 font-mono p-2 rounded-lg bg-stone-900 text-emerald-400 break-all">
                {selectedReport.evidenceHash || 'Not signed'}
              </p>
            </details>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default SloPage;
