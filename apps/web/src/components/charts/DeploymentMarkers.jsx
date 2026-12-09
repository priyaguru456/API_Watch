import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ReferenceLine } from 'recharts';
import { GitCommit, RotateCcw, ExternalLink } from 'lucide-react';

/**
 * Finds the nearest X-axis value in chartData for a deployment's startedAt timestamp.
 */
export function matchDeploymentToChartX(deployment, chartData = [], xKey = 'timestamp') {
  if (!deployment?.startedAt || !Array.isArray(chartData) || chartData.length === 0) {
    return null;
  }
  const depMs = new Date(deployment.startedAt).getTime();
  if (Number.isNaN(depMs)) return null;

  let bestPoint = null;
  let bestDiff = Infinity;

  for (const point of chartData) {
    const rawX = point?.[xKey];
    if (!rawX) continue;
    const ptMs = new Date(rawX).getTime();
    if (Number.isNaN(ptMs)) continue;
    const diff = Math.abs(ptMs - depMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestPoint = rawX;
    }
  }

  return bestPoint;
}

/**
 * Renders Recharts ReferenceLine markers for deployments on any LineChart or AreaChart.
 */
export function renderDeploymentReferenceLines({
  deployments = [],
  chartData = [],
  xKey = 'timestamp',
}) {
  if (
    !Array.isArray(deployments) ||
    deployments.length === 0 ||
    !Array.isArray(chartData) ||
    chartData.length === 0
  ) {
    return null;
  }

  return deployments.slice(0, 10).map((dep) => {
    const matchedX = matchDeploymentToChartX(dep, chartData, xKey);
    if (!matchedX) return null;

    const isProblem = dep.status === 'FAILED' || dep.isRollback || dep.status === 'ROLLED_BACK';
    const stroke = isProblem ? '#ef4444' : '#8b5cf6';

    return (
      <ReferenceLine
        key={`dep-marker-${dep.id}`}
        x={matchedX}
        stroke={stroke}
        strokeDasharray="4 4"
        strokeWidth={1.5}
        label={{
          value: `🚀 ${dep.version}`,
          position: 'insideTopRight',
          fill: stroke,
          fontSize: 10,
        }}
      />
    );
  });
}

/**
 * Interactive deployment marker bar with hover details and direct links to /deployments/:id.
 * Designed to sit alongside any time-series chart.
 */
export function DeploymentMarkerBar({ deployments = [] }) {
  const [hoveredId, setHoveredId] = useState(null);

  if (!Array.isArray(deployments) || deployments.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
      <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
        <GitCommit className="w-3.5 h-3.5 text-violet-500" />
        Deployments in window:
      </span>
      {deployments.slice(0, 8).map((dep) => {
        const isProblem = dep.status === 'FAILED' || dep.isRollback || dep.status === 'ROLLED_BACK';
        return (
          <div
            key={dep.id}
            className="relative"
            onMouseEnter={() => setHoveredId(dep.id)}
            onMouseLeave={() => setHoveredId(null)}
          >
            <Link
              to={`/deployments/${dep.id}`}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                isProblem
                  ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                  : 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800'
              }`}
            >
              {dep.isRollback && <RotateCcw className="w-3 h-3" />}
              <span>{dep.version}</span>
              <span className="opacity-70">({dep.environment})</span>
            </Link>

            {hoveredId === dep.id && (
              <div className="absolute left-0 bottom-full mb-2 z-50 w-64 p-3 rounded-xl bg-slate-900 text-slate-100 shadow-xl border border-slate-700 text-xs space-y-1.5 pointer-events-none">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{dep.version}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] uppercase">
                    {dep.status}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 space-y-0.5">
                  <div>
                    Source: {dep.source} • Env: {dep.environment}
                  </div>
                  {dep.commitSha && (
                    <div className="font-mono">Commit: {dep.commitSha.slice(0, 10)}</div>
                  )}
                  {dep.author && <div>Author: {dep.author}</div>}
                  <div>At: {new Date(dep.startedAt).toLocaleString()}</div>
                  {dep.isRollback && (
                    <div className="text-rose-300 font-semibold">Rollback detected</div>
                  )}
                </div>
                <div className="text-[10px] text-violet-300 flex items-center gap-1 pt-1">
                  <ExternalLink className="w-3 h-3" /> Click to view deployment &amp; impact
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
