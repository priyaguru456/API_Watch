import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { infrastructureApi } from '../../../services/infrastructure.api.js';
import LatencyHeatmap from '../../../components/charts/LatencyHeatmap.jsx';
import { AlertTriangle, CheckCircle2, ExternalLink, GitCommit, Server } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { VirtualList } from '../../../components/ui/VirtualList.jsx';
import { ContextMenu } from '../../../components/ui/ContextMenu.jsx';

function StatusDot({ status }) {
  const s = (status || '').toUpperCase();
  const color =
    s === 'OPERATIONAL' ||
    s === 'ACTIVE' ||
    s === 'SUCCEEDED' ||
    s === 'RESOLVED' ||
    s === 'HEALTHY'
      ? 'bg-emerald-500'
      : s === 'DEGRADED' || s === 'ACKNOWLEDGED' || s === 'STARTED'
        ? 'bg-amber-500'
        : s === 'DOWN' ||
            s === 'FAILED' ||
            s === 'CRITICAL' ||
            s === 'OPEN' ||
            s === 'DETECTED' ||
            s === 'BREACHED'
          ? 'bg-red-500'
          : 'bg-stone-400';
  return <span className={`inline-block w-2 h-2 rounded-full ${color} shrink-0`} />;
}

function renderSimpleMarkdown(text = '') {
  return text.split('\n').map((line, i) => {
    if (line.startsWith('### ')) {
      return (
        <h4 key={i} className="text-xs font-bold text-stone-900 dark:text-stone-100 mt-2 mb-1">
          {line.slice(4)}
        </h4>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h3 key={i} className="text-sm font-bold text-stone-900 dark:text-stone-100 mt-1 mb-1">
          {line.slice(3)}
        </h3>
      );
    }
    if (line.startsWith('- ')) {
      return (
        <li key={i} className="text-xs text-stone-600 dark:text-stone-300 ml-4 list-disc">
          {line.slice(2)}
        </li>
      );
    }
    return (
      <p key={i} className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
        {line}
      </p>
    );
  });
}

function InfraMetricWidget({ config }) {
  const [series, setSeries] = useState([]);
  const [resolution, setResolution] = useState('auto');
  useEffect(() => {
    let active = true;
    infrastructureApi
      .queryMetrics({
        metricName: config?.metricName || 'system.cpu.utilization',
        ...(config?.host ? { host: config.host } : {}),
        resolution: config?.resolution || 'auto',
      })
      .then((res) => {
        if (!active) return;
        const payload = res?.data || res;
        setResolution(payload?.resolution || '1m');
        setSeries(
          (payload?.points || []).map((pt) => ({
            ts: new Date(pt.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            value: pt.avg !== null && pt.avg !== undefined ? Number(pt.avg.toFixed(2)) : 0,
          }))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [config?.metricName, config?.host, config?.resolution]);

  if (series.length === 0) {
    return (
      <p className="text-xs text-stone-400">No metric data available yet for this time range.</p>
    );
  }

  const METRIC_LABELS = {
    'system.cpu.utilization': 'CPU Utilization',
    'system.memory.utilization': 'Memory Utilization',
    'system.disk.utilization': 'Disk Utilization',
    'system.network.io': 'Network I/O',
  };
  const RESOLUTION_LABELS = {
    '1m': '1-min avg',
    '1h': '1-hour avg',
    '1d': 'Daily avg',
    auto: 'Auto',
  };

  const ChartComp = config?.chartStyle === 'line' ? LineChart : AreaChart;
  return (
    <div className="h-full flex flex-col">
      <div className="text-[10px] text-stone-400 mb-1">
        {METRIC_LABELS[config?.metricName] || 'Server Metric'} (
        {RESOLUTION_LABELS[resolution] || resolution})
      </div>
      <div className="flex-1 min-h-[140px]">
        <ResponsiveContainer width="100%" height="100%">
          <ChartComp data={series}>
            <XAxis dataKey="ts" tick={{ fontSize: 10 }} />
            <YAxis tick={{ fontSize: 10 }} width={36} />
            <Tooltip />
            {config?.chartStyle === 'line' ? (
              <Line type="monotone" dataKey="value" stroke="#c2410c" dot={false} strokeWidth={2} />
            ) : (
              <Area
                type="monotone"
                dataKey="value"
                stroke="#c2410c"
                fill="#c2410c"
                fillOpacity={0.2}
                strokeWidth={2}
              />
            )}
          </ChartComp>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function HostListWidget({ config, navigate }) {
  const [hosts, setHosts] = useState([]);
  useEffect(() => {
    let active = true;
    infrastructureApi
      .listHosts()
      .then((res) => {
        if (!active) return;
        let list = res?.hosts || res?.data?.hosts || [];
        if (config?.statusFilter && config.statusFilter !== 'ALL') {
          list = list.filter((h) => h.status === config.statusFilter);
        }
        setHosts(list.slice(0, config?.limit || 20));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [config?.statusFilter, config?.limit]);

  if (hosts.length === 0) {
    return <p className="text-xs text-stone-400">No infrastructure hosts reporting.</p>;
  }

  return (
    <div className="space-y-1.5 overflow-auto max-h-full text-xs">
      {hosts.map((h) => (
        <div
          key={h.id}
          onClick={() => navigate(`/infrastructure/${encodeURIComponent(h.hostname)}`)}
          className="flex items-center justify-between px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <StatusDot
              status={
                h.status === 'ONLINE' ? 'OPERATIONAL' : h.status === 'STALE' ? 'DEGRADED' : 'DOWN'
              }
            />
            <span className="font-medium text-stone-800 dark:text-stone-200">{h.hostname}</span>
          </div>
          <div className="font-mono text-stone-500 flex gap-3">
            <span>CPU {h.cpuUtilization !== null ? `${h.cpuUtilization.toFixed(1)}%` : '—'}</span>
            <span>
              MEM {h.memoryUtilization !== null ? `${h.memoryUtilization.toFixed(1)}%` : '—'}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function LatencyHeatmapWidget({ config }) {
  const [heatmap, setHeatmap] = useState(null);
  useEffect(() => {
    let active = true;
    infrastructureApi
      .getHeatmap({
        metricName: config?.metricName || 'http.server.request.duration',
        ...(config?.host ? { host: config.host } : {}),
        ...(config?.serviceName ? { serviceName: config.serviceName } : {}),
      })
      .then((res) => {
        if (active) setHeatmap(res?.data || res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [config?.metricName, config?.host, config?.serviceName]);

  return <LatencyHeatmap heatmap={heatmap} height={160} />;
}

export function WidgetRenderer({ widget, queryResult, isLoading, onAcknowledgeIncident }) {
  const navigate = useNavigate();
  const [ctxMenu, setCtxMenu] = useState({ open: false, x: 0, y: 0, items: [] });

  const openMenu = (e, items) => {
    e.preventDefault();
    e.stopPropagation();
    setCtxMenu({ open: true, x: e.clientX, y: e.clientY, items });
  };

  if (isLoading && !queryResult) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-full space-y-2 animate-pulse px-2">
          <div className="h-4 bg-stone-200 dark:bg-stone-800 rounded w-1/2" />
          <div className="h-8 bg-stone-200 dark:bg-stone-800 rounded w-full" />
        </div>
      </div>
    );
  }

  // Per-widget API error isolation
  if (queryResult && queryResult.ok === false) {
    return (
      <div
        role="alert"
        data-testid={`widget-api-error-${widget.i}`}
        className="h-full flex flex-col items-center justify-center p-3 text-center rounded-lg bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40"
      >
        <AlertTriangle className="w-4 h-4 text-red-500 mb-1" />
        <p className="text-xs font-semibold text-red-700 dark:text-red-300">Widget unavailable</p>
        <p className="text-[11px] text-red-600/80 dark:text-red-400/80 mt-0.5 line-clamp-2">
          Unable to load data right now. Please try refreshing.
        </p>
      </div>
    );
  }

  const data = queryResult?.data || {};
  const cfg = widget.config || {};

  switch (widget.widgetType) {
    case 'kpi': {
      const sparkData = (data.sparkline || []).map((pt, idx) => ({ idx, v: pt.v }));
      return (
        <div className="h-full flex flex-col justify-between">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
                {data.value ?? '—'}
              </span>
              {data.unit && (
                <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                  {data.unit}
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
              {data.label || cfg.metric}
            </p>
          </div>
          {sparkData.length > 1 && (
            <div className="h-10 w-full mt-1">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={sparkData}>
                  <Area
                    type="monotone"
                    dataKey="v"
                    stroke="#ea580c"
                    fill="#ea580c"
                    fillOpacity={0.18}
                    strokeWidth={1.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      );
    }

    case 'time_series': {
      const series = (data.series || []).map((p) => ({
        time: new Date(p.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        value: p.value,
      }));
      if (series.length === 0) {
        return (
          <p className="text-xs text-stone-400 text-center py-6">
            No time-series aggregate data in range.
          </p>
        );
      }
      const ChartComp = data.chartStyle === 'line' ? LineChart : AreaChart;
      return (
        <div className="h-full w-full min-h-[120px]">
          <ResponsiveContainer width="100%" height="100%">
            <ChartComp data={series}>
              <XAxis dataKey="time" tick={{ fontSize: 10 }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" width={36} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '8px',
                  fontSize: '11px',
                  color: '#f8fafc',
                }}
              />
              {data.chartStyle === 'line' ? (
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#ea580c"
                  strokeWidth={2}
                  dot={false}
                />
              ) : (
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#ea580c"
                  fill="#ea580c"
                  fillOpacity={0.2}
                  strokeWidth={2}
                />
              )}
            </ChartComp>
          </ResponsiveContainer>
        </div>
      );
    }

    case 'bar_chart': {
      const bars = data.bars || [];
      if (bars.length === 0) {
        return (
          <p className="text-xs text-stone-400 text-center py-6">No categorical data available.</p>
        );
      }
      return (
        <div className="h-full w-full min-h-[120px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars}>
              <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" width={32} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '8px',
                  fontSize: '11px',
                  color: '#f8fafc',
                }}
              />
              <Bar dataKey="value" fill="#ea580c" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      );
    }

    case 'table': {
      const rows = data.rows || [];
      const cols = data.columns || ['name', 'status'];
      const COLUMN_LABELS = {
        name: 'Name',
        status: 'Status',
        environment: 'Environment',
        uptime: 'Uptime',
        latency: 'Response Time',
        severity: 'Severity',
        version: 'Version',
        serviceName: 'Service',
      };
      const formatCell = (col, val) => {
        if (val == null) return '—';
        if (typeof val === 'object') return '—';
        if (col === 'status' || col === 'severity') {
          return String(val)
            .replaceAll('_', ' ')
            .toLowerCase()
            .replace(/\b\w/g, (ch) => ch.toUpperCase());
        }
        if (col === 'environment') {
          const envs = {
            prod: 'Production',
            staging: 'Staging',
            dev: 'Development',
            test: 'Test',
            preview: 'Preview',
          };
          return envs[String(val).toLowerCase()] || String(val);
        }
        return String(val);
      };
      return (
        <>
          <div className="h-full flex flex-col">
            <div
              className="grid gap-2 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500 border-b border-stone-200 dark:border-stone-800"
              style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}
            >
              {cols.map((c) => (
                <span key={c} className="truncate">
                  {COLUMN_LABELS[c] || c.replaceAll('_', ' ')}
                </span>
              ))}
            </div>
            <div className="flex-1 min-h-0">
              <VirtualList
                items={rows}
                estimateSize={36}
                emptyState={
                  <p className="text-xs text-stone-400 text-center py-6">No rows found.</p>
                }
                renderItem={(row) => (
                  <div
                    tabIndex={0}
                    onContextMenu={(e) =>
                      openMenu(e, [
                        {
                          label: 'Open Details',
                          icon: ExternalLink,
                          onClick: () => {
                            if (data.dataset === 'services') navigate(`/services/${row.id}`);
                            else if (data.dataset === 'incidents') navigate(`/incidents/${row.id}`);
                            else if (data.dataset === 'deployments')
                              navigate(`/deployments/${row.id}`);
                          },
                        },
                      ])
                    }
                    className="grid gap-2 px-2 py-2 text-xs border-b border-stone-100 dark:border-stone-800/60 hover:bg-stone-50 dark:hover:bg-stone-800/40 cursor-pointer"
                    style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}
                  >
                    {cols.map((c) => (
                      <span
                        key={c}
                        className="truncate flex items-center gap-1.5 text-stone-700 dark:text-stone-200"
                      >
                        {c === 'status' && <StatusDot status={row[c]} />}
                        <span className="truncate">{formatCell(c, row[c])}</span>
                      </span>
                    ))}
                  </div>
                )}
              />
            </div>
          </div>
          <ContextMenu {...ctxMenu} onClose={() => setCtxMenu((m) => ({ ...m, open: false }))} />
        </>
      );
    }

    case 'incident_list': {
      const items = data.items || [];
      return (
        <>
          <VirtualList
            items={items}
            estimateSize={52}
            emptyState={
              <div className="h-full flex flex-col items-center justify-center text-stone-400 py-4">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 mb-1" />
                <p className="text-xs">No matching incidents</p>
              </div>
            }
            renderItem={(inc) => (
              <div
                tabIndex={0}
                onContextMenu={(e) =>
                  openMenu(e, [
                    {
                      label: 'View Incident',
                      icon: ExternalLink,
                      onClick: () => navigate(`/incidents/${inc.id}`),
                    },
                    ...(inc.status !== 'ACKNOWLEDGED' &&
                    inc.status !== 'RESOLVED' &&
                    onAcknowledgeIncident
                      ? [
                          {
                            label: 'Acknowledge Incident',
                            icon: CheckCircle2,
                            onClick: () => onAcknowledgeIncident(inc.id),
                          },
                        ]
                      : []),
                  ])
                }
                onClick={() => navigate(`/incidents/${inc.id}`)}
                className="flex items-center justify-between gap-2 px-2.5 py-2 border-b border-stone-100 dark:border-stone-800/60 hover:bg-stone-50 dark:hover:bg-stone-800/40 cursor-pointer rounded-lg"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <StatusDot status={inc.status} />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-stone-800 dark:text-stone-100 truncate">
                      {inc.title}
                    </p>
                    <p className="text-[10px] text-stone-400 truncate">
                      {String(inc.severity || '')
                        .toLowerCase()
                        .replace(/\b\w/g, (ch) => ch.toUpperCase())}{' '}
                      • {inc.serviceName || 'Platform'}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 shrink-0">
                  {String(inc.status || '')
                    .replaceAll('_', ' ')
                    .toLowerCase()
                    .replace(/\b\w/g, (ch) => ch.toUpperCase())}
                </span>
              </div>
            )}
          />
          <ContextMenu {...ctxMenu} onClose={() => setCtxMenu((m) => ({ ...m, open: false }))} />
        </>
      );
    }

    case 'service_health_grid': {
      const items = data.items || [];
      const cols = Math.min(Math.max(Number(data.columns || cfg.columns || 3), 1), 6);
      if (items.length === 0) {
        return (
          <p className="text-xs text-stone-400 text-center py-6">
            No services match current filters.
          </p>
        );
      }
      return (
        <>
          <div
            className="grid gap-2 overflow-y-auto h-full pr-1"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {items.map((svc) => (
              <button
                key={svc.id}
                type="button"
                onClick={() => navigate(`/services/${svc.id}`)}
                onContextMenu={(e) =>
                  openMenu(e, [
                    {
                      label: 'Inspect Service',
                      icon: Server,
                      onClick: () => navigate(`/services/${svc.id}`),
                    },
                  ])
                }
                className="flex flex-col justify-between p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/60 hover:border-orange-500/60 text-left transition-colors"
              >
                <div className="flex items-center justify-between gap-1.5 w-full">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">
                    {svc.name}
                  </span>
                  <StatusDot status={svc.status} />
                </div>
                <span className="text-[10px] text-stone-400 mt-1">{svc.environment}</span>
              </button>
            ))}
          </div>
          <ContextMenu {...ctxMenu} onClose={() => setCtxMenu((m) => ({ ...m, open: false }))} />
        </>
      );
    }

    case 'slo_gauge': {
      const hasBudget =
        data.errorBudgetRemainingPct != null &&
        Number.isFinite(Number(data.errorBudgetRemainingPct));
      if (!hasBudget) {
        return (
          <div className="h-full flex flex-col items-center justify-center text-center">
            <p className="text-xs text-stone-400">No reliability target configured yet.</p>
          </div>
        );
      }
      const budget = Math.max(0, Math.min(100, Number(data.errorBudgetRemainingPct)));
      const color =
        budget > 50 ? 'text-emerald-500' : budget > 20 ? 'text-amber-500' : 'text-red-500';
      return (
        <div className="h-full flex flex-col items-center justify-center text-center">
          <div className={`text-3xl font-bold ${color}`}>{budget.toFixed(1)}%</div>
          <p className="text-[11px] font-medium text-stone-700 dark:text-stone-200 mt-1 truncate max-w-full">
            {data.name || 'Remaining Downtime Budget'}
          </p>
          <p className="text-[10px] text-stone-400 mt-0.5">
            Current {data.currentSli != null ? `${data.currentSli}%` : '—'} / Target{' '}
            {data.target != null ? `${data.target}%` : '—'}
            {data.burnRate != null ? ` • ${data.burnRate}× pace` : ''}
          </p>
        </div>
      );
    }

    case 'availability_heatmap': {
      const days = data.days || [];
      return (
        <div className="h-full flex flex-col justify-center">
          <div className="flex flex-wrap gap-1">
            {days.map((d) => {
              const bg =
                d.uptimePct >= 99.9
                  ? 'bg-emerald-500'
                  : d.uptimePct >= 99.0
                    ? 'bg-emerald-400/70'
                    : d.uptimePct >= 95.0
                      ? 'bg-amber-500'
                      : 'bg-red-500';
              return (
                <div
                  key={d.date}
                  title={`${d.date}: ${d.uptimePct}%`}
                  className={`w-3.5 h-3.5 rounded-xs ${bg}`}
                />
              );
            })}
          </div>
          <p className="text-[10px] text-stone-400 mt-2">{days.length}-day availability history</p>
        </div>
      );
    }

    case 'deployment_list': {
      const items = data.items || [];
      return (
        <VirtualList
          items={items}
          estimateSize={46}
          emptyState={
            <p className="text-xs text-stone-400 text-center py-6">No deployments in range.</p>
          }
          renderItem={(dep) => (
            <div
              onClick={() => navigate(`/deployments/${dep.id}`)}
              className="flex items-center justify-between gap-2 px-2 py-2 border-b border-stone-100 dark:border-stone-800/60 hover:bg-stone-50 dark:hover:bg-stone-800/40 cursor-pointer rounded-lg"
            >
              <div className="flex items-center gap-2 min-w-0">
                <GitCommit className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-stone-800 dark:text-stone-100 truncate">
                    {dep.version || 'Deployment'}
                  </p>
                  <p className="text-[10px] text-stone-400 truncate">
                    {dep.serviceName || 'Service'} •{' '}
                    {dep.environment === 'prod'
                      ? 'Production'
                      : dep.environment === 'staging'
                        ? 'Staging'
                        : dep.environment === 'dev'
                          ? 'Development'
                          : dep.environment || 'Production'}
                  </p>
                </div>
              </div>
              <StatusDot status={dep.status} />
            </div>
          )}
        />
      );
    }

    case 'top_n': {
      const items = data.items || [];
      if (items.length === 0) {
        return (
          <p className="text-xs text-stone-400 text-center py-6">No ranking data available.</p>
        );
      }
      const max = Math.max(...items.map((i) => i.value || 0), 1);
      return (
        <div className="space-y-2 overflow-y-auto h-full pr-1">
          {items.map((item, idx) => (
            <div key={item.id || idx} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-stone-700 dark:text-stone-200 truncate">
                  {idx + 1}. {item.name}
                </span>
                <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 shrink-0">
                  {item.value} {item.unit}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                <div
                  className="h-full bg-orange-500 rounded-full"
                  style={{ width: `${Math.min(100, ((item.value || 0) / max) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      );
    }

    case 'markdown_note': {
      const tone = data.tone || cfg.tone || 'neutral';
      const toneCls =
        tone === 'info'
          ? 'bg-orange-50/70 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/40'
          : tone === 'warning'
            ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/40'
            : 'bg-stone-50/70 dark:bg-stone-900/40 border-stone-200 dark:border-stone-800';
      return (
        <div className={`h-full overflow-y-auto rounded-lg border p-3 ${toneCls}`}>
          {renderSimpleMarkdown(data.content ?? cfg.content ?? '')}
        </div>
      );
    }

    case 'open_action_items': {
      const items = data.actionItems || [];
      if (items.length === 0) {
        return <p className="text-xs text-stone-400">No open action items.</p>;
      }
      return (
        <div className="h-full overflow-y-auto space-y-2 pr-1">
          {items.map((item) => (
            <div
              key={item.id}
              onClick={() => item.postmortemId && navigate(`/postmortems/${item.postmortemId}`)}
              className="flex items-center justify-between gap-2 p-2 rounded-lg border border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 cursor-pointer hover:border-orange-400"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">
                  {item.title}
                </p>
                <p className="text-[10px] text-stone-500">
                  {item.ownerName || 'Unassigned'} • {item.team}
                  {item.dueDate ? ` • Due ${new Date(item.dueDate).toLocaleDateString()}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {item.isOverdue && (
                  <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                    Overdue
                  </span>
                )}
                <span className="px-1.5 py-0.5 rounded bg-stone-200 dark:bg-stone-800 text-[10px] font-semibold">
                  {String(item.priority || '')
                    .toLowerCase()
                    .replace(/\b\w/g, (ch) => ch.toUpperCase())}
                </span>
              </div>
            </div>
          ))}
        </div>
      );
    }

    case 'infra_metric':
      return <InfraMetricWidget config={widget.config} />;

    case 'host_list':
      return <HostListWidget config={widget.config} navigate={navigate} />;

    case 'latency_heatmap':
      return <LatencyHeatmapWidget config={widget.config} />;

    default:
      return (
        <p className="text-xs text-stone-400">
          This widget type is no longer supported. Remove it in Edit mode.
        </p>
      );
  }
}

export default WidgetRenderer;
