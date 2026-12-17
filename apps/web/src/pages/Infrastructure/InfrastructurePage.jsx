import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Server,
  Cpu,
  HardDrive,
  Activity,
  Container,
  RefreshCw,
  ArrowLeft,
  Link as LinkIcon,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { infrastructureApi } from '../../services/infrastructure.api.js';
import { apiClient } from '../../services/api.js';
import { ROUTES } from '../../constants/routes.js';
import LatencyHeatmap from '../../components/charts/LatencyHeatmap.jsx';

const TIME_RANGES = [
  { id: '1h', label: '1h', hours: 1 },
  { id: '6h', label: '6h', hours: 6 },
  { id: '24h', label: '24h', hours: 24 },
  { id: '7d', label: '7d', hours: 168 },
  { id: '30d', label: '30d', hours: 720 },
];

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = Number(bytes);
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(1)} ${units[i]}`;
}

function StatusBadge({ status }) {
  const styles =
    status === 'ONLINE'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
      : status === 'STALE'
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
        : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${styles}`}
    >
      {status}
    </span>
  );
}

function MetricChartCard({ title, unit = '%', data = [], color = '#4f46e5', resolution }) {
  const chartData = (data || []).map((pt) => ({
    ts: new Date(pt.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    value: pt.avg !== null && pt.avg !== undefined ? Number(pt.avg.toFixed(2)) : 0,
    p95: pt.p95 !== null && pt.p95 !== undefined ? Number(pt.p95.toFixed(2)) : undefined,
  }));

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        {resolution && (
          <span className="text-[11px] font-mono text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
            rollup: {resolution}
          </span>
        )}
      </div>
      {chartData.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-slate-400">
          No data points in range
        </div>
      ) : (
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
              <XAxis dataKey="ts" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} unit={unit === '%' ? '%' : ''} width={42} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="value"
                stroke={color}
                fill={color}
                fillOpacity={0.18}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export default function InfrastructurePage() {
  const { hostname: routeHostname } = useParams();
  const navigate = useNavigate();

  const [hosts, setHosts] = useState([]);
  const [services, setServices] = useState([]);
  const [hostDetail, setHostDetail] = useState(null);
  const [heatmap, setHeatmap] = useState(null);
  const [timeRange, setTimeRange] = useState('1h');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHosts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [hostsRes, svcRes] = await Promise.all([
        infrastructureApi.listHosts(),
        apiClient.get('/services').catch(() => ({ data: { services: [] } })),
      ]);
      setHosts(hostsRes.data?.hosts || []);
      setServices(svcRes.data?.services || svcRes.data?.data || []);
    } catch (err) {
      setError(err?.response?.data?.error || err.message || 'Failed to load infrastructure hosts');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHostDetail = useCallback(
    async (hostname) => {
      setLoading(true);
      setError('');
      try {
        const rangeObj = TIME_RANGES.find((t) => t.id === timeRange) || TIME_RANGES[0];
        const to = new Date();
        const from = new Date(to.getTime() - rangeObj.hours * 60 * 60 * 1000);
        const [detailRes, hmRes] = await Promise.all([
          infrastructureApi.getHostDetail(hostname, {
            from: from.toISOString(),
            to: to.toISOString(),
          }),
          infrastructureApi
            .getHeatmap({
              host: hostname,
              from: from.toISOString(),
              to: to.toISOString(),
            })
            .catch(() => ({ data: null })),
        ]);
        setHostDetail(detailRes.data);
        setHeatmap(hmRes.data);
      } catch (err) {
        setError(err?.response?.data?.error || err.message || 'Failed to load host detail');
      } finally {
        setLoading(false);
      }
    },
    [timeRange]
  );

  useEffect(() => {
    loadHosts();
  }, [loadHosts]);

  useEffect(() => {
    if (routeHostname) {
      loadHostDetail(decodeURIComponent(routeHostname));
    } else {
      setHostDetail(null);
    }
  }, [routeHostname, loadHostDetail]);

  async function handleMapService(e) {
    e.preventDefault();
    if (!routeHostname || !selectedServiceId) return;
    await infrastructureApi.mapHostService(decodeURIComponent(routeHostname), selectedServiceId);
    setSelectedServiceId('');
    loadHostDetail(decodeURIComponent(routeHostname));
  }

  async function handleUnmapService(serviceId) {
    if (!routeHostname) return;
    await infrastructureApi.unmapHostService(decodeURIComponent(routeHostname), serviceId);
    loadHostDetail(decodeURIComponent(routeHostname));
  }

  if (routeHostname && hostDetail) {
    const h = hostDetail.host;
    const s = hostDetail.series || {};
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(ROUTES.INFRASTRUCTURE)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Hosts
            </button>
            <div>
              <div className="flex items-center gap-2">
                <Server className="h-5 w-5 text-indigo-500" />
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">{h.hostname}</h1>
                <StatusBadge status={h.status} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {h.os || 'linux'} / {h.arch || 'x64'} • {h.cpuCores || '?'} cores •{' '}
                {formatBytes(h.memoryBytes)} RAM • env: {h.environment}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
              {TIME_RANGES.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setTimeRange(r.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    timeRange === r.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <button
              onClick={() => loadHostDetail(h.hostname)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Host Detail Charts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <MetricChartCard
            title="CPU Utilization (%)"
            unit="%"
            data={s['system.cpu.utilization']?.points}
            resolution={s['system.cpu.utilization']?.resolution}
            color="#4f46e5"
          />
          <MetricChartCard
            title="Memory Utilization (%)"
            unit="%"
            data={s['system.memory.utilization']?.points}
            resolution={s['system.memory.utilization']?.resolution}
            color="#0ea5e9"
          />
          <MetricChartCard
            title="Load Average (1m)"
            unit=""
            data={s['system.load.1m']?.points}
            resolution={s['system.load.1m']?.resolution}
            color="#f59e0b"
          />
          <MetricChartCard
            title="Disk Utilization (%)"
            unit="%"
            data={s['system.disk.utilization']?.points}
            resolution={s['system.disk.utilization']?.resolution}
            color="#10b981"
          />
        </div>

        {/* Container Table */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center gap-2 mb-3">
            <Container className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Containers ({hostDetail.containers?.length || 0})
            </h2>
          </div>
          {!hostDetail.containers || hostDetail.containers.length === 0 ? (
            <p className="text-xs text-slate-500">
              No container metrics reported for this host. Mount /var/run/docker.sock read-only in
              apiwatch-agent to enable container telemetry.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Image</th>
                    <th className="py-2 pr-4">State</th>
                    <th className="py-2 pr-4">Health</th>
                    <th className="py-2 pr-4">CPU %</th>
                    <th className="py-2 pr-4">Memory</th>
                    <th className="py-2">Restarts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {hostDetail.containers.map((c) => (
                    <tr key={c.containerId}>
                      <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100">
                        {c.name}
                      </td>
                      <td className="py-2 pr-4 font-mono text-slate-500">{c.image}</td>
                      <td className="py-2 pr-4">{c.state}</td>
                      <td className="py-2 pr-4">{c.healthStatus}</td>
                      <td className="py-2 pr-4">
                        {c.cpuUtilization !== null ? `${c.cpuUtilization.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2 pr-4">{formatBytes(c.memoryUsageBytes)}</td>
                      <td className="py-2">{c.restarts ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Mapped Services */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <LinkIcon className="h-4 w-4 text-indigo-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Mapped Services (Dependency Graph)
              </h2>
            </div>
            <form onSubmit={handleMapService} className="flex items-center gap-2">
              <select
                value={selectedServiceId}
                onChange={(e) => setSelectedServiceId(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs"
              >
                <option value="">Link service...</option>
                {services.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!selectedServiceId}
                className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Map
              </button>
            </form>
          </div>
          <div className="flex flex-wrap gap-2">
            {(hostDetail.mappedServices || []).map((m) => (
              <span
                key={m.serviceId}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs"
              >
                <span className="font-medium">{m.serviceName || m.serviceId}</span>
                <span className="text-[10px] text-slate-500">({m.source})</span>
                <button
                  onClick={() => handleUnmapService(m.serviceId)}
                  className="text-slate-400 hover:text-rose-500"
                  title="Unmap service"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
            {(!hostDetail.mappedServices || hostDetail.mappedServices.length === 0) && (
              <span className="text-xs text-slate-500">No services mapped to this host yet.</span>
            )}
          </div>
        </div>

        {/* Latency Distribution Heatmap & Exemplars */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Latency Distribution Heatmap & Exemplar Traces
            </h2>
          </div>
          <LatencyHeatmap heatmap={heatmap} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Server className="h-6 w-6 text-indigo-500" />
            Infrastructure
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Host metrics, Docker containers, service mappings, and latency heatmaps from OTLP
            rollups.
          </p>
        </div>
        <button
          onClick={loadHosts}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="py-3 px-4">Hostname</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">OS / Arch</th>
              <th className="py-3 px-4">CPU %</th>
              <th className="py-3 px-4">Memory %</th>
              <th className="py-3 px-4">Load (1m)</th>
              <th className="py-3 px-4">Disk %</th>
              <th className="py-3 px-4">Mapped Services</th>
              <th className="py-3 px-4">Last Seen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading && hosts.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-400">
                  Loading hosts...
                </td>
              </tr>
            ) : hosts.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-400">
                  No hosts reporting yet. Run <code className="font-mono">apps/agent</code> with an
                  ingest key (<code className="font-mono">metrics:write</code>) to start reporting.
                </td>
              </tr>
            ) : (
              hosts.map((h) => (
                <tr
                  key={h.id}
                  onClick={() => navigate(`/infrastructure/${encodeURIComponent(h.hostname)}`)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <td className="py-3 px-4 font-semibold text-indigo-600 dark:text-indigo-400">
                    {h.hostname}
                  </td>
                  <td className="py-3 px-4">
                    <StatusBadge status={h.status} />
                  </td>
                  <td className="py-3 px-4 text-slate-500">
                    {h.os || '—'} / {h.arch || '—'}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {h.cpuUtilization !== null ? `${h.cpuUtilization.toFixed(1)}%` : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {h.memoryUtilization !== null ? `${h.memoryUtilization.toFixed(1)}%` : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {h.load1m !== null ? h.load1m.toFixed(2) : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {h.diskUtilization !== null ? `${h.diskUtilization.toFixed(1)}%` : '—'}
                  </td>
                  <td className="py-3 px-4">
                    {(h.mappedServices || []).length > 0
                      ? h.mappedServices.map((m) => m.serviceName || m.serviceId).join(', ')
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-slate-500">
                    {h.lastSeenAt ? new Date(h.lastSeenAt).toLocaleString() : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
