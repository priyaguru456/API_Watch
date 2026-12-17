import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ExternalLink } from 'lucide-react';

function formatBound(bound, prevBound) {
  if (bound === null || bound === undefined) {
    return prevBound !== undefined ? `>${prevBound}ms` : '+Inf';
  }
  return prevBound !== undefined ? `${prevBound}-${bound}ms` : `<=${bound}ms`;
}

export default function LatencyHeatmap({ heatmap, height = 220 }) {
  const [selectedExemplar, setSelectedExemplar] = useState(null);

  const { explicitBounds = [], buckets = [] } = heatmap || {};

  const { rowLabels, maxCount } = useMemo(() => {
    const numRows = Math.max(
      explicitBounds.length + 1,
      buckets.reduce((m, b) => Math.max(m, (b.counts || []).length), 0)
    );
    const labels = [];
    for (let r = 0; r < numRows; r++) {
      const bound = r < explicitBounds.length ? explicitBounds[r] : null;
      const prev = r > 0 ? explicitBounds[r - 1] : undefined;
      labels.push(formatBound(bound, prev));
    }

    let max = 1;
    for (const b of buckets) {
      for (const c of b.counts || []) {
        if (c > max) max = c;
      }
    }
    return { rowLabels: labels, maxCount: max };
  }, [explicitBounds, buckets]);

  const allExemplars = useMemo(() => {
    const out = [];
    for (const b of buckets) {
      for (const ex of b.exemplars || []) {
        if (ex.traceId) out.push({ ...ex, bucketTs: b.ts });
      }
    }
    return out;
  }, [buckets]);

  if (!buckets || buckets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500">
        <Activity className="h-6 w-6 mb-2 text-slate-400" />
        <p>No histogram latency buckets recorded in this window.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <div
          className="inline-grid gap-0.5 min-w-full"
          style={{
            minHeight: `${height}px`,
            gridTemplateColumns: `76px repeat(${buckets.length}, minmax(16px, 1fr))`,
          }}
        >
          {rowLabels
            .slice()
            .reverse()
            .map((label, revIdx) => {
              const rowIdx = rowLabels.length - 1 - revIdx;
              return (
                <div key={`row-${rowIdx}`} className="contents">
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pr-2 flex items-center justify-end">
                    {label}
                  </div>
                  {buckets.map((b, colIdx) => {
                    const count = Number((b.counts || [])[rowIdx] || 0);
                    const intensity = count > 0 ? Math.max(0.18, count / maxCount) : 0;
                    const cellExemplars = (b.exemplars || []).filter(
                      (ex) => ex.bucketIndex === rowIdx && ex.traceId
                    );
                    return (
                      <div
                        key={`cell-${rowIdx}-${colIdx}`}
                        title={`${label} @ ${new Date(b.ts).toLocaleTimeString()}: ${count} samples${cellExemplars.length ? ` (${cellExemplars.length} exemplar)` : ''}`}
                        onClick={() => {
                          if (cellExemplars.length > 0) setSelectedExemplar(cellExemplars[0]);
                        }}
                        className={`relative h-6 rounded-[2px] border border-slate-200/40 dark:border-slate-800/60 flex items-center justify-center ${
                          cellExemplars.length > 0 ? 'cursor-pointer ring-1 ring-amber-400' : ''
                        }`}
                        style={{
                          backgroundColor:
                            count > 0
                              ? `rgba(79, 70, 229, ${intensity.toFixed(2)})`
                              : 'rgba(148, 163, 184, 0.08)',
                        }}
                      >
                        {cellExemplars.length > 0 && (
                          <span className="h-2 w-2 rounded-full bg-amber-400 shadow" />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
        </div>
      </div>

      {selectedExemplar && (
        <div className="flex items-center justify-between rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs">
          <div>
            <span className="font-semibold text-amber-800 dark:text-amber-200">
              Selected Exemplar:
            </span>{' '}
            <span className="font-mono">{selectedExemplar.value}ms</span> at{' '}
            {new Date(selectedExemplar.ts).toLocaleTimeString()}
          </div>
          <Link
            to={`/traces/${selectedExemplar.traceId}`}
            className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Trace {selectedExemplar.traceId.slice(0, 12)}...
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      )}

      {allExemplars.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-medium text-slate-500">Exemplar Traces:</span>
          {allExemplars.slice(0, 8).map((ex, idx) => (
            <Link
              key={`${ex.traceId}-${idx}`}
              to={`/traces/${ex.traceId}`}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-0.5 text-xs font-mono text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
            >
              {ex.traceId.slice(0, 8)} ({ex.value}ms)
              <ExternalLink className="h-3 w-3" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
