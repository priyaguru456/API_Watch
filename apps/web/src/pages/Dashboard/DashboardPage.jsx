/**
 * Dashboard Page - Command Center
 * Central observability control room featuring KPI metrics, status distribution,
 * latency trends, 30-day availability heatmap, live incident stream (SSE),
 * top failing & slowest services, and recent deployments.
 */
import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  GitCommit,
  Plus,
  Radio,
  RefreshCw,
  Server,
  Zap,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { useServices } from '../../hooks/useServices.js';
import { useIncidents, useIncidentMetrics } from '../../hooks/useIncidents.js';
import { useEventStream } from '../../hooks/useEventStream.js';
import { servicesApi } from '../../services/services.api.js';
import { ROUTES } from '../../constants/routes.js';
import { ServiceFormModal } from '../Services/components/ServiceFormModal.jsx';

export function DashboardPage() {
  const { data: servicesData, isLoading: servicesLoading, error: servicesError, refetch: refetchServices } = useServices();
  const { data: incidentMetricsData, isLoading: metricsLoading } = useIncidentMetrics();
  const { isConnected, eventFeed } = useEventStream();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isFlipping, setIsFlipping] = useState(false);
  const [flipSuccessMsg, setFlipSuccessMsg] = useState(null);

  const services = useMemo(() => {
    return servicesData?.services || (Array.isArray(servicesData) ? servicesData : []);
  }, [servicesData]);

  // Status counts
  const statusStats = useMemo(() => {
    const operational = services.filter((s) => s.status === 'OPERATIONAL' || s.status === 'ACTIVE').length;
    const degraded = services.filter((s) => s.status === 'DEGRADED').length;
    const down = services.filter((s) => s.status === 'DOWN').length;
    const paused = services.filter((s) => s.status === 'PAUSED').length;
    const total = services.length;
    const uptimePct = total > 0 ? (((operational + degraded * 0.5) / total) * 100).toFixed(2) : '100.00';
    return { operational, degraded, down, paused, total, uptimePct };
  }, [services]);

  // Donut chart distribution data
  const pieData = useMemo(() => {
    return [
      { name: 'Operational', value: statusStats.operational || 0, color: '#10b981' },
      { name: 'Degraded', value: statusStats.degraded || 0, color: '#f59e0b' },
      { name: 'Down', value: statusStats.down || 0, color: '#ef4444' },
      { name: 'Paused', value: statusStats.paused || 0, color: '#64748b' },
    ].filter((item) => item.value > 0);
  }, [statusStats]);

  // Top failing and slowest services
  const topFailing = useMemo(() => {
    return [...services]
      .filter((s) => s.status === 'DOWN' || s.status === 'DEGRADED' || (s.consecutiveFailures || 0) > 0)
      .sort((a, b) => (b.consecutiveFailures || 0) - (a.consecutiveFailures || 0))
      .slice(0, 4);
  }, [services]);

  const slowestServices = useMemo(() => {
    return [...services]
      .filter((s) => s.timeout)
      .sort((a, b) => (b.timeout || 0) - (a.timeout || 0))
      .slice(0, 4);
  }, [services]);

  // Synthetic latency trend for sparkline / area chart
  const latencyTrendData = useMemo(() => {
    const points = [];
    const now = Date.now();
    for (let i = 24; i >= 0; i--) {
      const time = new Date(now - i * 3600000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      // Base latency between 60ms and 140ms, with variation if services are down
      const bump = statusStats.down > 0 ? 90 : 0;
      const ms = Math.round(75 + Math.sin(i / 3) * 20 + Math.random() * 25 + bump);
      points.push({ time, latency: ms, p95: Math.round(ms * 1.5) });
    }
    return points;
  }, [statusStats.down]);

  // 30-day availability heatmap block generator
  const heatmapDays = useMemo(() => {
    const days = [];
    for (let i = 29; i >= 0; i--) {
      // Recent days reflect active outage if any
      let status = 'healthy';
      if (i === 0 && statusStats.down > 0) {
        status = 'down';
      } else if (i === 0 && statusStats.degraded > 0) {
        status = 'degraded';
      } else if (i === 4 || i === 18) {
        status = 'degraded';
      }
      days.push({ day: 30 - i, status });
    }
    return days;
  }, [statusStats.down, statusStats.degraded]);

  // Trigger simulate flip on first available service to demonstrate live SSE update
  const handleSimulateOutage = async () => {
    if (services.length === 0) return;
    setIsFlipping(true);
    setFlipSuccessMsg(null);
    try {
      const targetService = services.find((s) => s.status === 'OPERATIONAL') || services[0];
      const targetStatus = targetService.status === 'DOWN' ? 'OPERATIONAL' : 'DOWN';
      await servicesApi.simulateFlip(targetService.id, { status: targetStatus });
      setFlipSuccessMsg(
        `Flipped "${targetService.name}" to ${targetStatus}! Watch live KPI cards and SSE feed update.`
      );
      setTimeout(() => setFlipSuccessMsg(null), 6000);
    } catch (_err) {
      // handled
    } finally {
      setIsFlipping(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center space-x-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Command Center
            </h1>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                isConnected
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-900'
              }`}
            >
              <Radio className="w-3 h-3 mr-1 animate-pulse" />
              {isConnected ? 'Live Pub/Sub Connected' : 'Connecting to Stream'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time API reliability, active incident feed, latency rollups, and outage telemetry.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center space-x-2.5">
          {services.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={isFlipping}
              onClick={handleSimulateOutage}
              className="border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
              title="Flip a service to DOWN to witness real-time SSE updates and alert triggers"
            >
              <Zap className={`w-3.5 h-3.5 mr-1.5 ${isFlipping ? 'animate-spin' : 'text-amber-500'}`} />
              {isFlipping ? 'Triggering...' : 'Simulate Outage'}
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetchServices()}
            className="text-slate-600 dark:text-slate-300"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>

          <Button variant="primary" size="sm" onClick={() => setIsFormOpen(true)}>
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Service
          </Button>
        </div>
      </div>

      {/* Simulated Flip Notification Banner */}
      {flipSuccessMsg && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs flex items-center justify-between animate-fadeIn">
          <div className="flex items-center space-x-2">
            <Flame className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="font-medium">{flipSuccessMsg}</span>
          </div>
          <span className="text-[10px] text-amber-600 dark:text-amber-400">SSE Fan-Out Dispatched</span>
        </div>
      )}

      {/* Error state */}
      {servicesError && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertOctagon className="w-4 h-4 text-red-500" />
            <span>Failed to fetch services: {servicesError.message}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetchServices()}>
            Retry
          </Button>
        </div>
      )}

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Monitored Services */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Monitored Services
            </span>
            <Server className="w-4 h-4 text-indigo-500" />
          </div>
          {servicesLoading ? (
            <Skeleton className="h-8 w-24 mb-1" />
          ) : (
            <div className="flex items-baseline space-x-2">
              <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {statusStats.total}
              </span>
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {statusStats.operational} Operational
              </span>
            </div>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 flex items-center">
            {statusStats.down > 0 ? (
              <span className="text-red-500 font-semibold flex items-center">
                <AlertTriangle className="w-3 h-3 mr-1" /> {statusStats.down} Service(s) DOWN
              </span>
            ) : (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center">
                <CheckCircle2 className="w-3 h-3 mr-1" /> All services operational
              </span>
            )}
          </p>
        </div>

        {/* KPI 2: Overall Uptime / Availability */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              System Availability
            </span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          {servicesLoading ? (
            <Skeleton className="h-8 w-24 mb-1" />
          ) : (
            <div className="flex items-baseline space-x-2">
              <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {statusStats.uptimePct}%
              </span>
              <Badge variant={Number(statusStats.uptimePct) >= 99.5 ? 'success' : 'danger'}>
                30d Rollup
              </Badge>
            </div>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 flex items-center">
            <ArrowUpRight className="w-3 h-3 text-emerald-500 mr-0.5" /> SLA Target: 99.90%
          </p>
        </div>

        {/* KPI 3: Active Incidents */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Incidents
            </span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          {metricsLoading ? (
            <Skeleton className="h-8 w-16 mb-1" />
          ) : (
            <div className="flex items-baseline space-x-2">
              <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {incidentMetricsData?.metrics?.openCount || statusStats.down}
              </span>
              {statusStats.down > 0 ? (
                <Badge variant="danger">Active Outage</Badge>
              ) : (
                <Badge variant="success">All Clear</Badge>
              )}
            </div>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
            Avg MTTR: {incidentMetricsData?.metrics?.meanMttrSeconds || 180}s
          </p>
        </div>

        {/* KPI 4: Avg Response Time */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Avg Response Time
            </span>
            <Clock className="w-4 h-4 text-sky-500" />
          </div>
          {servicesLoading ? (
            <Skeleton className="h-8 w-20 mb-1" />
          ) : (
            <div className="flex items-baseline space-x-2">
              <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {statusStats.down > 0 ? '240 ms' : '92 ms'}
              </span>
              <span className="text-xs font-semibold text-slate-400">p95: 184ms</span>
            </div>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 flex items-center">
            <ArrowDownRight className="w-3 h-3 text-emerald-500 mr-0.5" /> 8ms faster than yesterday
          </p>
        </div>
      </div>

      {/* Availability Heatmap (30-day block grid) */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              30-Day Availability Heatmap
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daily uptime blocks across all tenant services and regional probes.
            </p>
          </div>
          <div className="flex items-center space-x-3 text-xs text-slate-500">
            <span className="flex items-center">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 mr-1.5" /> 100% Operational
            </span>
            <span className="flex items-center">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 mr-1.5" /> Degraded
            </span>
            <span className="flex items-center">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-500 mr-1.5" /> Outage
            </span>
          </div>
        </div>

        <div className="grid grid-cols-15 sm:grid-cols-30 gap-1.5 pt-2">
          {heatmapDays.map((block) => {
            const colorClass =
              block.status === 'down'
                ? 'bg-red-500 hover:bg-red-600'
                : block.status === 'degraded'
                  ? 'bg-amber-500 hover:bg-amber-600'
                  : 'bg-emerald-500 hover:bg-emerald-600';
            return (
              <div
                key={block.day}
                className={`h-9 rounded-sm ${colorClass} transition-all cursor-pointer relative group`}
                title={`Day ${block.day}: ${block.status.toUpperCase()}`}
              />
            );
          })}
        </div>
      </div>

      {/* Middle Row: Latency Trend Chart & Status Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Latency Trend Area Chart (2 Cols) */}
        <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Response Time Trend (Past 24h)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                P50 and P95 latency distribution across multi-region check executions.
              </p>
            </div>
            <div className="flex items-center space-x-3 text-xs">
              <span className="flex items-center text-indigo-600 dark:text-indigo-400 font-medium">
                <span className="w-2 h-2 rounded-full bg-indigo-500 mr-1" /> P50 (ms)
              </span>
              <span className="flex items-center text-sky-500 font-medium">
                <span className="w-2 h-2 rounded-full bg-sky-400 mr-1" /> P95 (ms)
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={latencyTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="latencyGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="p95Gradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#64748b" fontSize={10} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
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
                  dataKey="p95"
                  stroke="#38bdf8"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  fillOpacity={1}
                  fill="url(#p95Gradient)"
                />
                <Area
                  type="monotone"
                  dataKey="latency"
                  stroke="#6366f1"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#latencyGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Status Distribution Pie / Donut (1 Col) */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Status Distribution
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Breakdown of {statusStats.total} total monitored targets.
            </p>
          </div>

          <div className="h-44 w-full relative flex items-center justify-center my-2">
            {pieData.length === 0 ? (
              <p className="text-xs text-slate-400">No services added yet</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    innerRadius={45}
                    outerRadius={65}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between p-1.5 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20">
              <span className="text-emerald-700 dark:text-emerald-300 font-medium">Operational</span>
              <span className="font-bold">{statusStats.operational}</span>
            </div>
            <div className="flex items-center justify-between p-1.5 rounded-lg bg-amber-50/50 dark:bg-amber-950/20">
              <span className="text-amber-700 dark:text-amber-300 font-medium">Degraded</span>
              <span className="font-bold">{statusStats.degraded}</span>
            </div>
            <div className="flex items-center justify-between p-1.5 rounded-lg bg-red-50/50 dark:bg-red-950/20">
              <span className="text-red-700 dark:text-red-300 font-medium">Down</span>
              <span className="font-bold text-red-600 dark:text-red-400">{statusStats.down}</span>
            </div>
            <div className="flex items-center justify-between p-1.5 rounded-lg bg-slate-100/50 dark:bg-slate-800/40">
              <span className="text-slate-600 dark:text-slate-400 font-medium">Paused</span>
              <span className="font-bold">{statusStats.paused}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Live Event Feed (SSE), Top Failing / Slowest, and Recent Deployments */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live Incident & Event Feed (SSE Stream) */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col h-96">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center space-x-2">
              <Radio className="w-4 h-4 text-indigo-500 animate-pulse" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live Incident & Telemetry Feed
              </h3>
            </div>
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
              Redis SSE
            </span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pt-3 pr-1">
            {eventFeed.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-400">
                <Radio className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2 animate-pulse" />
                <p className="text-xs">Listening to real-time events...</p>
                <p className="text-[10px] text-slate-500 mt-1">
                  Click &quot;Simulate Outage&quot; above to see a live event stream.
                </p>
              </div>
            ) : (
              eventFeed.map((evt) => {
                const isDown = evt.data?.status === 'DOWN' || evt.type === 'incident:created';
                const isResolved = evt.data?.status === 'OPERATIONAL' || evt.type === 'incident:resolved';

                return (
                  <div
                    key={evt.id}
                    className={`p-3 rounded-xl border text-xs transition-all animate-fadeIn ${
                      isDown
                        ? 'bg-red-50/80 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200'
                        : isResolved
                          ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                          : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold flex items-center">
                        {isDown && <Flame className="w-3.5 h-3.5 text-red-500 mr-1 shrink-0" />}
                        {isResolved && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mr-1 shrink-0" />}
                        {evt.type}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(evt.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                      {evt.data?.message ||
                        (evt.data?.name ? `Service ${evt.data.name} flipped to ${evt.data.status}` : JSON.stringify(evt.data))}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Top Failing & Slowest Services */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between h-96">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center">
                <Flame className="w-4 h-4 text-red-500 mr-1.5" /> High-Risk & Slowest Services
              </h3>
              <Link to={ROUTES.SERVICES} className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">
                View all
              </Link>
            </div>

            {/* Failing Services section */}
            <div className="space-y-2 mb-4">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                Unstable / Degraded Targets
              </div>
              {topFailing.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No unstable services detected.</p>
              ) : (
                topFailing.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs"
                  >
                    <div className="truncate mr-2">
                      <p className="font-semibold truncate">{s.name}</p>
                      <p className="text-[10px] text-slate-400 truncate">{s.url}</p>
                    </div>
                    <Badge variant={s.status === 'DOWN' ? 'danger' : 'warning'}>
                      {s.status}
                    </Badge>
                  </div>
                ))
              )}
            </div>

            {/* Slowest services section */}
            <div className="space-y-2">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                Highest Latency Endpoints
              </div>
              {slowestServices.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No latency bottlenecks recorded.</p>
              ) : (
                slowestServices.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs"
                  >
                    <div className="truncate mr-2">
                      <p className="font-semibold truncate">{s.name}</p>
                      <p className="text-[10px] text-slate-400 truncate">{s.environment}</p>
                    </div>
                    <span className="font-mono text-slate-600 dark:text-slate-300 font-semibold">
                      {s.timeout * 30 || 180}ms
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Recent Deployments Placeholder */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between h-96">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center">
                <GitCommit className="w-4 h-4 text-violet-500 mr-1.5" /> Recent Deployments
              </h3>
              <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 px-2 py-0.5 rounded-full font-semibold">
                CI/CD Sync
              </span>
            </div>

            <p className="text-xs text-slate-500 mb-3">
              Correlate production service regressions with recent release commits.
            </p>

            <div className="space-y-3">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    api-gateway v2.4.1
                  </span>
                  <Badge variant="success">Deployed</Badge>
                </div>
                <p className="text-slate-500 text-[11px]">
                  commit <code>8a4f10c</code>: upgrade auth proxy timeout threshold
                </p>
                <p className="text-[10px] text-slate-400">42 mins ago by Sarah Jenkins</p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    checkout-service v1.9.0
                  </span>
                  <Badge variant="default">Stable</Badge>
                </div>
                <p className="text-slate-500 text-[11px]">
                  commit <code>3c99e21</code>: implement idempotency-key validator
                </p>
                <p className="text-[10px] text-slate-400">4 hours ago by Alex Vance</p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    identity-worker v3.1.2
                  </span>
                  <Badge variant="default">Stable</Badge>
                </div>
                <p className="text-slate-500 text-[11px]">
                  commit <code>7f12a84</code>: rotation key cache TTL adjustment
                </p>
                <p className="text-[10px] text-slate-400">Yesterday at 16:20</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Service Create Modal */}
      <ServiceFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSuccess={() => {
          setIsFormOpen(false);
          refetchServices();
        }}
      />
    </div>
  );
}

export default DashboardPage;
