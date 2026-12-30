import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Zap, TrendingDown, Globe2, Server, ShieldCheck } from 'lucide-react';
import { analyticsApi } from '../../services/analytics.api.js';
import { useDeployments } from '../../hooks/useDeployments.js';
import {
  DeploymentMarkerBar,
  renderDeploymentReferenceLines,
} from '../../components/charts/DeploymentMarkers.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { RegionHealthMap } from './components/RegionHealthMap.jsx';
import {
  formatDateTime,
  formatEnvironment,
  formatLatency,
  formatPercentage,
  formatRegion,
  formatTimeRange,
} from '../../utils/formatters.js';

export function AnalyticsPage() {
  const [range, setRange] = useState('24h');

  // Queries reading aggregates only
  const { data: availabilityData, isLoading: loadingAvail } = useQuery({
    queryKey: ['analytics-availability', range],
    queryFn: async () => {
      const res = await analyticsApi.getAvailability({ range });
      return res?.data ?? res ?? null;
    },
  });

  const { data: percentilesData, isLoading: loadingPercentiles } = useQuery({
    queryKey: ['analytics-percentiles', range],
    queryFn: async () => {
      const res = await analyticsApi.getPercentiles({ range });
      return res?.data?.data || res?.data || [];
    },
  });

  const { data: errorRateData } = useQuery({
    queryKey: ['analytics-error-rate', range],
    queryFn: async () => {
      const res = await analyticsApi.getErrorRate({ range });
      return res?.data ?? res ?? null;
    },
  });

  const { data: topFailingData } = useQuery({
    queryKey: ['analytics-top-failing', range],
    queryFn: async () => {
      const res = await analyticsApi.getTopFailing({ range });
      return res?.data?.topFailing || res?.topFailing || [];
    },
  });

  const { data: slowestData } = useQuery({
    queryKey: ['analytics-slowest', range],
    queryFn: async () => {
      const res = await analyticsApi.getSlowest({ range });
      return res?.data?.slowest || res?.slowest || [];
    },
  });

  const { data: regionData } = useQuery({
    queryKey: ['analytics-regions', range],
    queryFn: async () => {
      const res = await analyticsApi.getRegionComparison({ range });
      return res?.data?.regions || res?.regions || [];
    },
  });

  const { data: regionHealthData } = useQuery({
    queryKey: ['analytics-region-health', range],
    queryFn: async () => {
      const res = await analyticsApi.getRegionHealth({ range });
      return res?.data ?? res ?? null;
    },
  });

  const { data: envData } = useQuery({
    queryKey: ['analytics-env', range],
    queryFn: async () => {
      const res = await analyticsApi.getEnvironmentComparison({ range });
      return res?.data?.environments || res?.environments || [];
    },
  });

  const { data: deploymentsResp } = useDeployments({ limit: 20 });
  const chartDeployments = deploymentsResp?.data || [];

  const availability = availabilityData?.availability;
  const totalChecks = availabilityData?.totalChecks ?? 0;
  const failedChecks = availabilityData?.failedChecks ?? 0;
  const percentiles = percentilesData || [];
  const errorTimeline = errorRateData?.timeline || [];
  const topFailing = topFailingData || [];
  const slowest = slowestData || [];
  const regions = regionData || [];
  const environments = envData || [];

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Performance & Reliability Analytics
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Response times, error rates, and uptime across regions and environments.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {['1h', '24h', '7d', '30d'].map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              title={formatTimeRange(r)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                range === r
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* TOP STAT CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <div className="flex items-center justify-between text-stone-500 text-xs font-medium mb-1">
            <span>Overall Availability</span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100">
            {totalChecks > 0 ? formatPercentage(availability) : '—'}
          </div>
          <p className="text-xs text-stone-500 mt-1">
            {totalChecks > 0
              ? `${totalChecks - failedChecks} / ${totalChecks} checks passed`
              : 'No checks recorded yet'}
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <div className="flex items-center justify-between text-stone-500 text-xs font-medium mb-1">
            <span>Error Rate</span>
            <TrendingDown className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100">
            {totalChecks > 0 ? formatPercentage(errorRateData?.overallErrorRate) : '—'}
          </div>
          <p className="text-xs text-stone-500 mt-1">{failedChecks} failed requests</p>
        </div>

        <div className="p-5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <div className="flex items-center justify-between text-stone-500 text-xs font-medium mb-1">
            <span title="95% of requests finish faster than this time">
              Slowest 5% Response (p95)
            </span>
            <Zap className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100">
            {percentiles.length > 0 ? formatLatency(percentiles[percentiles.length - 1]?.p95) : '—'}
          </div>
          <p className="text-xs text-stone-500 mt-1">Most recent interval</p>
        </div>

        <div className="p-5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <div className="flex items-center justify-between text-stone-500 text-xs font-medium mb-1">
            <span>Active Regions</span>
            <Globe2 className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100">
            {regions.length}
          </div>
          <p className="text-xs text-stone-500 mt-1">Multi-region checks</p>
        </div>
      </div>

      {/* LATENCY PERCENTILES CHART */}
      <div className="p-6 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Response Time Distribution
            </h3>
            <p className="text-xs text-stone-500">
              Median (p50) through slowest 1% (p99) across recent health checks
            </p>
          </div>
        </div>

        <div className="h-72 w-full">
          {percentiles.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-stone-400">
              No response time data recorded for {formatTimeRange(range).toLowerCase()}.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={percentiles}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis
                  dataKey="timestamp"
                  tickFormatter={(t) =>
                    new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  }
                  stroke="#94a3b8"
                  fontSize={12}
                />
                <YAxis stroke="#94a3b8" fontSize={12} unit="ms" />
                <Tooltip
                  labelFormatter={(t) => formatDateTime(t)}
                  formatter={(value, name) => [formatLatency(value), name]}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="p50"
                  stroke="#10b981"
                  strokeWidth={2}
                  dot={false}
                  name="p50"
                />
                <Line
                  type="monotone"
                  dataKey="p75"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={false}
                  name="p75"
                />
                <Line
                  type="monotone"
                  dataKey="p90"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={false}
                  name="p90"
                />
                <Line
                  type="monotone"
                  dataKey="p95"
                  stroke="#ec4899"
                  strokeWidth={2}
                  dot={false}
                  name="p95"
                />
                <Line
                  type="monotone"
                  dataKey="p99"
                  stroke="#ef4444"
                  strokeWidth={2}
                  dot={false}
                  name="p99"
                />
                {renderDeploymentReferenceLines({
                  deployments: chartDeployments,
                  chartData: percentiles,
                  xKey: 'timestamp',
                })}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
        <DeploymentMarkerBar deployments={chartDeployments} />
      </div>

      {/* ERROR RATE TIMELINE CHART */}
      <div className="p-6 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
        <div>
          <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
            Error Rate Trend (%)
          </h3>
          <p className="text-xs text-stone-500">Percentage of failed checks over time</p>
        </div>

        <div className="h-56 w-full">
          {errorTimeline.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-stone-400">
              No error rate data recorded for {formatTimeRange(range).toLowerCase()}.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={errorTimeline}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis
                  dataKey="timestamp"
                  tickFormatter={(t) =>
                    new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  }
                  stroke="#94a3b8"
                  fontSize={12}
                />
                <YAxis stroke="#94a3b8" fontSize={12} unit="%" />
                <Tooltip
                  labelFormatter={(t) => formatDateTime(t)}
                  formatter={(value) => [formatPercentage(value), 'Error Rate']}
                />
                <Line
                  type="monotone"
                  dataKey="errorRate"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  dot={false}
                  name="Error Rate %"
                />
                {renderDeploymentReferenceLines({
                  deployments: chartDeployments,
                  chartData: errorTimeline,
                  xKey: 'timestamp',
                })}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
        <DeploymentMarkerBar deployments={chartDeployments} />
      </div>

      {/* TWO COLUMNS: TOP FAILING & SLOWEST */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Failing */}
        <div className="p-5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <h3 className="font-bold text-stone-900 dark:text-stone-100 mb-3 flex items-center space-x-2">
            <TrendingDown className="w-4 h-4 text-rose-500" />
            <span>Top Failing Endpoints</span>
          </h3>
          {topFailing.length === 0 ? (
            <p className="text-xs text-stone-500 py-4 text-center">
              No failing endpoints reported in this range.
            </p>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800 text-sm">
              {topFailing.map((item) => (
                <div key={item.serviceId} className="py-2.5 flex justify-between items-center">
                  <div>
                    <div className="font-medium text-stone-900 dark:text-stone-100">
                      {item.name}
                    </div>
                    <div className="text-xs text-stone-500">
                      {formatEnvironment(item.environment)}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-rose-600">{item.failedChecks} failures</span>
                    <div className="text-xs text-stone-500">
                      {formatPercentage(item.failureRate)} fail rate
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Slowest */}
        <div className="p-5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <h3 className="font-bold text-stone-900 dark:text-stone-100 mb-3 flex items-center space-x-2">
            <Zap className="w-4 h-4 text-amber-500" />
            <span>Slowest Endpoints</span>
          </h3>
          {slowest.length === 0 ? (
            <p className="text-xs text-stone-500 py-4 text-center">
              No latency aggregates available.
            </p>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800 text-sm">
              {slowest.map((item) => (
                <div key={item.serviceId} className="py-2.5 flex justify-between items-center">
                  <div>
                    <div className="font-medium text-stone-900 dark:text-stone-100">
                      {item.name}
                    </div>
                    <div className="text-xs text-stone-500">
                      {formatEnvironment(item.environment)}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-stone-900 dark:text-stone-100">
                      {formatLatency(item.p95Ms)}
                    </span>
                    <div className="text-xs text-stone-500">
                      avg {formatLatency(item.avgResponseTimeMs)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* MAP-STYLE REGION HEALTH VIEW */}
      <RegionHealthMap
        regions={regionHealthData?.regions || []}
        summary={regionHealthData?.summary}
      />

      {/* REGIONAL & ENVIRONMENT COMPARISON */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Regions */}
        <div className="p-5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <h3 className="font-bold text-stone-900 dark:text-stone-100 mb-3 flex items-center space-x-2">
            <Globe2 className="w-4 h-4 text-blue-500" />
            <span>Regional Comparison</span>
          </h3>
          {regions.length === 0 ? (
            <p className="text-xs text-stone-500 py-4 text-center">
              No regional breakdown available.
            </p>
          ) : (
            <div className="space-y-3">
              {regions.map((r) => (
                <div
                  key={r.region}
                  className="p-3 bg-stone-50 dark:bg-stone-800/50 rounded-lg flex items-center justify-between text-sm"
                >
                  <span className="font-semibold">{formatRegion(r.region)}</span>
                  <div className="flex space-x-4 text-xs">
                    <span>
                      Availability:{' '}
                      <strong className="text-emerald-600">
                        {formatPercentage(r.availability)}
                      </strong>
                    </span>
                    <span>
                      Avg Response: <strong>{formatLatency(r.avgLatencyMs)}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Environments */}
        <div className="p-5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <h3 className="font-bold text-stone-900 dark:text-stone-100 mb-3 flex items-center space-x-2">
            <Server className="w-4 h-4 text-purple-500" />
            <span>Environment Comparison</span>
          </h3>
          {environments.length === 0 ? (
            <p className="text-xs text-stone-500 py-4 text-center">
              No environment aggregates available.
            </p>
          ) : (
            <div className="space-y-3">
              {environments.map((e) => (
                <div
                  key={e.environment}
                  className="p-3 bg-stone-50 dark:bg-stone-800/50 rounded-lg flex items-center justify-between text-sm"
                >
                  <div className="flex items-center space-x-2">
                    <Badge variant="outline">{formatEnvironment(e.environment)}</Badge>
                    <span className="text-xs text-stone-500">({e.servicesCount} services)</span>
                  </div>
                  <div className="flex space-x-4 text-xs">
                    <span>
                      Availability:{' '}
                      <strong className="text-emerald-600">
                        {formatPercentage(e.availability)}
                      </strong>
                    </span>
                    <span>
                      Avg Response: <strong>{formatLatency(e.avgLatencyMs)}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default AnalyticsPage;
