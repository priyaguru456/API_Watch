/**
 * Service Details Page
 * Comprehensive diagnostic view featuring latency charts, check history,
 * assertion evaluation failure breakdown, and live controls.
 */
import { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  Globe,
  Play,
  RefreshCw,
  Server,
  Trash2,
  Zap,
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useService, useServiceChecks } from '../../hooks/useServices.js';
import { useDeployments } from '../../hooks/useDeployments.js';
import {
  DeploymentMarkerBar,
  renderDeploymentReferenceLines,
} from '../../components/charts/DeploymentMarkers.jsx';
import { servicesApi } from '../../services/services.api.js';
import { ROUTES } from '../../constants/routes.js';
import {
  formatDateTime,
  formatEnvironment,
  formatInterval,
  formatLatency,
  formatRegion,
  formatStatus,
  getFriendlyErrorMessage,
} from '../../utils/formatters.js';
import { ServiceFormModal } from './components/ServiceFormModal.jsx';
import { ManagedByCodeBanner } from '../../components/ManagedByCodeBanner.jsx';
import { BacktestPanel } from '../../components/backtest/BacktestPanel.jsx';
import { ServiceDeployGateSection } from '../../components/deploy-gate/ServiceDeployGateSection.jsx';

export function ServiceDetailsPage() {
  const { serviceId } = useParams();
  const navigate = useNavigate();
  const {
    data: serviceData,
    isLoading: serviceLoading,
    refetch: refetchService,
  } = useService(serviceId);
  const {
    data: checksData,
    isLoading: checksLoading,
    refetch: refetchChecks,
  } = useServiceChecks(serviceId);
  const { data: deploymentsResp } = useDeployments({ serviceId, limit: 10 });
  const serviceDeployments = deploymentsResp?.data || [];

  const toast = useToast();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const service = serviceData?.service || serviceData;
  const checks = checksData?.checks || [];

  const chartData = checks
    .slice()
    .reverse()
    .map((c) => ({
      time: new Date(c.checkedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      latency: c.responseTimeMs,
      statusCode: c.statusCode,
    }));

  const handleTestCheckNow = async () => {
    if (!service) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await servicesApi.testRequest({
        url: service.url,
        method: service.method,
        timeout: service.timeout,
        assertions: service.assertions || [],
      });
      setTestResult(res.testResult);
      refetchChecks();
      refetchService();
    } catch (err) {
      setTestResult({
        isSuccess: false,
        errorMessage: getFriendlyErrorMessage(err, 'Live check failed. Please try again.'),
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSimulateFlip = async () => {
    if (!service) return;
    try {
      const targetStatus = service.status === 'DOWN' ? 'OPERATIONAL' : 'DOWN';
      await servicesApi.simulateFlip(service.id, { status: targetStatus });
      refetchService();
      refetchChecks();
    } catch (err) {
      console.error('[ServiceDetailsPage] Failed to simulate status flip:', err);
      setTestResult({
        isSuccess: false,
        errorMessage: getFriendlyErrorMessage(err, "Couldn't simulate status change."),
      });
    }
  };

  const handleDelete = () => {
    setIsDeleteOpen(true);
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await servicesApi.delete(serviceId);
      toast.success('Service deleted.');
      navigate(ROUTES.SERVICES);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't delete this service."));
      setIsDeleting(false);
    }
  };

  if (serviceLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!service) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-stone-500">Service not found or removed.</p>
        <Link
          to={ROUTES.SERVICES}
          className="text-xs text-orange-600 font-semibold hover:underline"
        >
          Return to Services
        </Link>
      </div>
    );
  }

  const isDown = service.status === 'DOWN';

  return (
    <div className="space-y-6">
      {/* Back button & Breadcrumbs */}
      <div>
        <Link
          to={ROUTES.SERVICES}
          className="text-xs font-semibold text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 flex items-center mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back to Services
        </Link>

        {/* Header summary */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-stone-800">
          <div className="space-y-1">
            <div className="flex items-center space-x-3">
              <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
                {service.name}
              </h1>
              <Badge
                variant={isDown ? 'danger' : service.status === 'DEGRADED' ? 'warning' : 'success'}
              >
                {formatStatus(service.status)}
              </Badge>
              <span className="text-xs font-semibold text-stone-500">
                {formatEnvironment(service.environment)}
              </span>
            </div>
            <div className="flex items-center space-x-2 text-xs font-mono text-stone-500">
              <span className="font-bold text-stone-800 dark:text-stone-200">{service.method}</span>
              <span>{service.url}</span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              disabled={isTesting}
              onClick={handleTestCheckNow}
              className="border-orange-300 text-orange-700 dark:border-orange-800 dark:text-orange-300"
            >
              <Play className={`w-3.5 h-3.5 mr-1.5 ${isTesting ? 'animate-spin' : ''}`} />
              {isTesting ? 'Probing...' : 'Test Request'}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleSimulateFlip}
              className={
                isDown ? 'border-emerald-500 text-emerald-600' : 'border-amber-500 text-amber-600'
              }
            >
              <Zap className="w-3.5 h-3.5 mr-1.5" />
              {isDown ? 'Recover to UP' : 'Simulate Outage'}
            </Button>

            <Button
              variant="outline"
              size="sm"
              disabled={service.managedBy === 'CODE'}
              title={
                service.managedBy === 'CODE'
                  ? 'Managed via config file — update in your repository to edit'
                  : 'Edit service'
              }
              onClick={() => setIsEditOpen(true)}
            >
              Edit
            </Button>

            <Button
              variant="danger"
              size="sm"
              disabled={service.managedBy === 'CODE'}
              title={
                service.managedBy === 'CODE'
                  ? 'Managed via config file — update in your repository to delete'
                  : 'Delete service'
              }
              onClick={handleDelete}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>

      <ManagedByCodeBanner resource={service} resourceLabel="service" />

      {/* Live Probe Result Box */}
      {testResult && (
        <div
          className={`p-4 rounded-xl border text-xs space-y-2 animate-fadeIn ${
            testResult.isSuccess
              ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-50/80 dark:bg-red-950/30 border-red-300 text-red-900 dark:text-red-200'
          }`}
        >
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center">
              {testResult.isSuccess ? (
                <CheckCircle2 className="w-4 h-4 mr-1.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 mr-1.5 text-red-600" />
              )}
              Live Check: {testResult.isSuccess ? 'Passed' : 'Failed'}
            </span>
            <span>
              {testResult.statusCode ? `HTTP ${testResult.statusCode}` : 'No response'} •{' '}
              {formatLatency(testResult.responseTimeMs)}
            </span>
          </div>
          {testResult.errorMessage && <p className="font-mono">{testResult.errorMessage}</p>}
        </div>
      )}

      {/* Metric Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
          <span className="text-[10px] font-semibold text-stone-400 uppercase">Current Status</span>
          <p className="text-xl font-bold mt-1 text-stone-900 dark:text-stone-100">
            {formatStatus(service.status)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
          <span className="text-[10px] font-semibold text-stone-400 uppercase">Check Interval</span>
          <p className="text-xl font-bold mt-1 text-stone-900 dark:text-stone-100">
            {formatInterval(service.interval)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
          <span className="text-[10px] font-semibold text-stone-400 uppercase">
            Consecutive Failures
          </span>
          <p className="text-xl font-bold mt-1 text-stone-900 dark:text-stone-100">
            {service.consecutiveFailures || 0} / {service.failureThreshold || 3}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
          <span className="text-[10px] font-semibold text-stone-400 uppercase">Timeout</span>
          <p className="text-xl font-bold mt-1 text-stone-900 dark:text-stone-100">
            {service.timeout}s
          </p>
        </div>
      </div>

      {/* Latency History Chart */}
      <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-xs">
        <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 mb-1">
          Recent Response Time History (ms)
        </h3>
        <p className="text-xs text-stone-500 mb-4">
          Response time recorded across recent health checks.
        </p>

        <div className="h-64 w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-stone-400">
              No check samples recorded yet. Click &quot;Test Request&quot; above to capture
              telemetry.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="serviceLatencyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ea580c" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#ea580c" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="latency"
                  stroke="#ea580c"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#serviceLatencyGrad)"
                />
                {renderDeploymentReferenceLines({
                  deployments: serviceDeployments,
                  chartData,
                  xKey: 'time',
                })}
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
        <DeploymentMarkerBar deployments={serviceDeployments} />
      </div>

      {/* Check History & Assertion Failures */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Check History & Assertion Results
            </h3>
            <p className="text-xs text-stone-500">
              Latest execution results, region, and error diagnostics.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetchChecks()}>
            <RefreshCw className="w-3 h-3 mr-1" /> Refresh
          </Button>
        </div>

        {checks.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-400">
            No check results recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-800/40 text-[10px] text-stone-500 uppercase font-semibold">
                  <th className="p-3">Status</th>
                  <th className="p-3">Status Code</th>
                  <th className="p-3">Response Time</th>
                  <th className="p-3">Region</th>
                  <th className="p-3">Validation Result</th>
                  <th className="p-3 text-right">Checked At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800/60">
                {checks.map((c) => (
                  <tr key={c.id} className={!c.isSuccess ? 'bg-red-50/20 dark:bg-red-950/10' : ''}>
                    <td className="p-3">
                      <Badge variant={c.isSuccess ? 'success' : 'danger'}>
                        {c.isSuccess ? 'Passed' : 'Failed'}
                      </Badge>
                    </td>
                    <td className="p-3 font-bold font-mono">{c.statusCode || '—'}</td>
                    <td className="p-3">{formatLatency(c.responseTimeMs)}</td>
                    <td className="p-3 text-stone-500">
                      {c.region ? formatRegion(c.region) : '—'}
                    </td>
                    <td className="p-3 text-stone-700 dark:text-stone-300">
                      {c.errorMessage ? (
                        <span className="text-red-600 dark:text-red-400">{c.errorMessage}</span>
                      ) : (
                        <span className="text-stone-400">All checks passed</span>
                      )}
                    </td>
                    <td className="p-3 text-right text-stone-400">{formatDateTime(c.checkedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Deploy Gate Card, Policy Editor & Decision History */}
      {service && <ServiceDeployGateSection service={service} />}

      {/* Simulate on last 7 or 30 days */}
      <BacktestPanel mode="service" service={service} title="Simulate on last 7 or 30 days" />

      {/* Service Form Modal for Editing */}
      <ServiceFormModal
        isOpen={isEditOpen}
        initialData={service}
        onClose={() => setIsEditOpen(false)}
        onSuccess={() => {
          setIsEditOpen(false);
          refetchService();
        }}
      />

      <ConfirmDialog
        isOpen={isDeleteOpen}
        title="Delete Service"
        description={`Delete service "${service?.name || ''}"? This action cannot be undone.`}
        confirmLabel="Delete Service"
        isPending={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setIsDeleteOpen(false)}
      />
    </div>
  );
}

export default ServiceDetailsPage;
