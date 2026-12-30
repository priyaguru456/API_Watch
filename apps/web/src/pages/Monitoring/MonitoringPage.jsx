/**
 * Monitoring Page
 * Real-time service check console with SSE live stream, region filter,
 * timing breakdown (DNS, Connect, TTFB, Total), assertion failures, and on-demand checks.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Globe,
  Pause,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ROUTES } from '../../constants/routes.js';
import {
  formatDateTime,
  formatErrorCode,
  formatRegion,
  formatStatus,
  getFriendlyErrorMessage,
} from '../../utils/formatters.js';

const LIVE_EVENT_LABELS = {
  'service:status': 'Service status updated',
  'service:updated': 'Service updated',
  'incident:created': 'Incident opened',
  'incident:updated': 'Incident updated',
  'incident:resolved': 'Incident resolved',
  'alert:sent': 'Alert sent',
  'alert:triggered': 'Alert triggered',
};
import { useToast } from '../../context/ToastContext.jsx';
import { useEventStream } from '../../hooks/useEventStream.js';
import { useMonitoringChecks, useProbeRegions } from '../../hooks/useMonitoring.js';
import { useServices } from '../../hooks/useServices.js';
import { monitoringApi } from '../../services/monitoring.api.js';

function formatTimingBar(timing, totalMs) {
  if (!timing || typeof timing !== 'object') {
    return (
      <span className="text-xs text-stone-400">
        {totalMs !== null && totalMs !== undefined ? `${totalMs} ms total` : '—'}
      </span>
    );
  }
  const dns = Number(timing.dns ?? 0);
  const connect = Number(timing.connect ?? 0);
  const ttfb = Number(timing.ttfb ?? 0);
  const total = Number(timing.total ?? totalMs ?? 0);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
      <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300">
        DNS {dns}ms
      </span>
      <span className="px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300">
        TCP {connect}ms
      </span>
      <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
        TTFB {ttfb}ms
      </span>
      <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-semibold">
        Total {total}ms
      </span>
    </div>
  );
}

export function MonitoringPage() {
  const toast = useToast();
  const { isConnected, eventFeed } = useEventStream();
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [selectedRegion, setSelectedRegion] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [streamPaused, setStreamPaused] = useState(false);
  const [isTriggering, setIsTriggering] = useState(false);

  const {
    data: servicesData,
    isLoading: servicesLoading,
    isError: servicesError,
    error: servicesErrObj,
    refetch: refetchServices,
  } = useServices();

  const { data: regionsData } = useProbeRegions();

  const services = useMemo(() => servicesData?.services || [], [servicesData]);
  const regions = useMemo(() => regionsData?.regions || [], [regionsData]);

  useEffect(() => {
    if (!selectedServiceId && services.length > 0) {
      setSelectedServiceId(services[0].id);
    }
  }, [services, selectedServiceId]);

  const activeService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  const {
    data: checksData,
    isLoading: checksLoading,
    isError: checksError,
    error: checksErrObj,
    refetch: refetchChecks,
  } = useMonitoringChecks(selectedServiceId, { limit: 50 });

  const checks = useMemo(() => checksData?.checks || [], [checksData]);

  const availableRegions = useMemo(() => {
    const codes = new Set(regions.map((r) => r.code).filter(Boolean));
    checks.forEach((c) => {
      if (c.region) codes.add(c.region);
    });
    return Array.from(codes);
  }, [regions, checks]);

  const filteredChecks = useMemo(() => {
    return checks.filter((c) => {
      if (selectedRegion !== 'ALL' && c.region !== selectedRegion) return false;
      if (statusFilter === 'PASSED' && !c.isSuccess) return false;
      if (statusFilter === 'FAILED' && c.isSuccess) return false;
      return true;
    });
  }, [checks, selectedRegion, statusFilter]);

  const liveEvents = useMemo(() => {
    if (streamPaused) return [];
    return eventFeed.filter(
      (evt) =>
        evt.type === 'service:status' ||
        evt.type === 'incident:created' ||
        evt.type === 'incident:resolved' ||
        evt.type === 'alert:sent'
    );
  }, [eventFeed, streamPaused]);

  const handleRunLiveCheck = async () => {
    if (!activeService) return;
    setIsTriggering(true);
    try {
      const res = await monitoringApi.triggerCheck({
        url: activeService.url,
        method: activeService.method || 'GET',
        timeout: activeService.timeout || 30,
        assertions: activeService.assertions || [],
      });
      const ok = res?.testResult?.isSuccess;
      if (ok) {
        toast.success(
          `Check passed for ${activeService.name} (HTTP ${res.testResult.statusCode || 200} in ${res.testResult.responseTimeMs ?? 0} ms)`
        );
      } else {
        toast.warning(
          `Check failed for ${activeService.name}: ${res?.testResult?.errorType ? formatErrorCode(res.testResult.errorType) : 'Validation or HTTP failure'}`
        );
      }
      refetchChecks();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't run live check right now."));
    } finally {
      setIsTriggering(false);
    }
  };

  if (servicesLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (servicesError) {
    return (
      <ErrorState
        title="Unable to load monitored services"
        error={servicesErrObj}
        onRetry={refetchServices}
      />
    );
  }

  if (services.length === 0) {
    return (
      <div className="space-y-6">
        <div className="pb-2 border-b border-stone-200 dark:border-stone-800">
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Activity className="w-6 h-6 text-orange-600 dark:text-orange-400" aria-hidden="true" />
            Real-Time Monitoring
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Live service check results, timing breakdown, validation checks, and live updates.
          </p>
        </div>
        <EmptyState
          icon={Server}
          title="No services to monitor yet"
          description="Create a monitored service first to stream live health checks, timing breakdowns, and assertion evaluations."
          action={
            <Link
              to={ROUTES.SERVICES}
              className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium bg-orange-600 hover:bg-orange-700 text-white transition-colors"
            >
              Go to Services
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-stone-200 dark:border-stone-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2 text-stone-900 dark:text-stone-100">
            <Activity className="w-6 h-6 text-orange-600 dark:text-orange-400" aria-hidden="true" />
            Real-Time Monitoring
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Live service check results, timing breakdown, validation results, and live activity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
              isConnected
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`}
              aria-hidden="true"
            />
            {isConnected ? 'Live' : 'Reconnecting...'}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => refetchChecks()}
            disabled={checksLoading}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 mr-1.5 ${checksLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleRunLiveCheck}
            disabled={!activeService || isTriggering}
          >
            <Play className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            {isTriggering ? 'Running Check...' : 'Run Live Check'}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200 dark:border-stone-800">
        <div>
          <label
            htmlFor="monitoring-service-select"
            className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
          >
            Service
          </label>
          <select
            id="monitoring-service-select"
            value={selectedServiceId}
            onChange={(e) => setSelectedServiceId(e.target.value)}
            className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            {services.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.name} ({formatStatus(svc.status)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="monitoring-region-select"
            className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
          >
            Probe Region
          </label>
          <select
            id="monitoring-region-select"
            value={selectedRegion}
            onChange={(e) => setSelectedRegion(e.target.value)}
            className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            <option value="ALL">All Regions</option>
            {availableRegions.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="monitoring-status-select"
            className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
          >
            Check Outcome
          </label>
          <select
            id="monitoring-status-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            <option value="ALL">All Outcomes</option>
            <option value="PASSED">Passed Only</option>
            <option value="FAILED">Failed Only</option>
          </select>
        </div>
      </div>

      {/* Live SSE Event Feed */}
      <div className="bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Clock className="w-4 h-4 text-orange-500" aria-hidden="true" />
            Live Activity
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setStreamPaused((p) => !p)}
          >
            {streamPaused ? (
              <>
                <Play className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> Resume
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> Pause
              </>
            )}
          </Button>
        </div>
        {liveEvents.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {streamPaused
              ? 'Live updates paused.'
              : 'Listening for service status changes, incidents, and alerts...'}
          </p>
        ) : (
          <ul className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
            {liveEvents.slice(0, 8).map((evt) => (
              <li
                key={evt.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-stone-50 dark:bg-stone-800/60"
              >
                <span className="font-semibold text-orange-600 dark:text-orange-400">
                  {LIVE_EVENT_LABELS[evt.type] || 'Status update'}
                </span>
                <span className="text-stone-600 dark:text-stone-300 truncate flex-1">
                  {evt.data?.serviceName ||
                    evt.data?.title ||
                    (evt.data?.status ? formatStatus(evt.data.status) : 'Update received')}
                </span>
                <span className="text-[10px] text-stone-400 shrink-0">
                  {formatDateTime(evt.timestamp)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Checks Table */}
      <div className="bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Recent Check Results ({filteredChecks.length})
          </h2>
          {activeService && (
            <Link
              to={ROUTES.SERVICE_DETAILS.replace(':serviceId', activeService.id)}
              className="text-xs font-medium text-orange-600 dark:text-orange-400 hover:underline"
            >
              View Service Details →
            </Link>
          )}
        </div>

        {checksLoading ? (
          <div className="p-4 space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : checksError ? (
          <div className="p-4">
            <ErrorState
              title="Failed to load check history"
              error={checksErrObj}
              onRetry={refetchChecks}
            />
          </div>
        ) : filteredChecks.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Activity}
              title="No checks match the selected filters"
              description="Run a live check now or adjust the region/outcome filter."
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleRunLiveCheck}
                  disabled={isTriggering}
                >
                  <Play className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                  Run Live Check
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 dark:text-stone-400 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">HTTP</th>
                  <th className="px-4 py-2.5">Region</th>
                  <th className="px-4 py-2.5">Timing Breakdown</th>
                  <th className="px-4 py-2.5">Assertions / Error</th>
                  <th className="px-4 py-2.5">Checked At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                {filteredChecks.map((check) => {
                  const failedAssertions = Array.isArray(check.assertionResults)
                    ? check.assertionResults.filter((a) => !a.passed)
                    : [];
                  return (
                    <tr key={check.id} className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40">
                      <td className="px-4 py-3 whitespace-nowrap">
                        {check.isSuccess ? (
                          <Badge variant="success" className="inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            Passed
                          </Badge>
                        ) : (
                          <Badge variant="danger" className="inline-flex items-center gap-1">
                            <XCircle className="w-3 h-3" aria-hidden="true" />
                            Failed
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">
                        {check.statusCode || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-stone-700 dark:text-stone-300">
                          <Globe className="w-3 h-3 text-stone-400" aria-hidden="true" />
                          {check.region ? formatRegion(check.region) : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {formatTimingBar(check.timing, check.responseTimeMs)}
                      </td>
                      <td className="px-4 py-3">
                        {failedAssertions.length > 0 ? (
                          <div className="space-y-1">
                            {failedAssertions.map((a, idx) => (
                              <div
                                key={idx}
                                className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 mr-2"
                              >
                                <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{a.message || `${a.type || 'Assertion'} failed`}</span>
                              </div>
                            ))}
                          </div>
                        ) : check.errorMessage ? (
                          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                            <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                            {check.errorMessage}
                          </span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400">All passed</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-stone-500 dark:text-stone-400">
                        {new Date(check.checkedAt).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default MonitoringPage;
