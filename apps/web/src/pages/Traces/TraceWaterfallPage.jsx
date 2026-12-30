import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Database, Globe, Zap } from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { telemetryApi } from '../../services/telemetry.api.js';
import { ROUTES } from '../../constants/routes.js';
import { formatLatency, formatStatus } from '../../utils/formatters.js';

const SPAN_KIND_LABELS = {
  SERVER: 'Incoming request',
  CLIENT: 'Outgoing call',
  INTERNAL: 'Internal step',
  PRODUCER: 'Message sent',
  CONSUMER: 'Message received',
};

const SPAN_STATUS_LABELS = {
  STATUS_CODE_OK: 'OK',
  STATUS_CODE_ERROR: 'Error',
  STATUS_CODE_UNSET: 'Unset',
  OK: 'OK',
  ERROR: 'Error',
  UNSET: 'Unset',
};

const ATTR_LABELS = {
  'http.method': 'HTTP Method',
  'http.status_code': 'Status Code',
  'http.route': 'Route',
  'http.url': 'URL',
  'db.system': 'Database',
  'db.statement': 'Query',
  'net.peer.name': 'Host',
  'service.name': 'Service',
};

export function TraceWaterfallPage() {
  const { traceId } = useParams();
  const [trace, setTrace] = useState(null);
  const [logs, setLogs] = useState([]);
  const [selectedSpan, setSelectedSpan] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    telemetryApi
      .getTraceWaterfall(traceId)
      .then((res) => {
        setTrace(res.trace);
        setLogs(res.logs || []);
        setSelectedSpan(res.trace?.spans?.[0] || null);
      })
      .catch(() => setTrace(null))
      .finally(() => setLoading(false));
  }, [traceId]);

  if (loading) {
    return <div className="p-8 text-sm text-stone-500">Loading trace waterfall...</div>;
  }

  if (!trace) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-stone-500">Trace not found.</p>
        <Link to={ROUTES.TRACES} className="text-xs text-orange-600 font-semibold hover:underline">
          Back to Traces
        </Link>
      </div>
    );
  }

  const totalMs = Math.max(0.001, trace.totalDurationMs);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            to={ROUTES.TRACES}
            className="text-xs text-orange-600 hover:underline inline-flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Traces
          </Link>
          <h1 className="text-xl font-bold tracking-tight">
            {trace.rootSpan?.name || 'Unnamed request'}
          </h1>
          <p className="font-mono text-xs text-stone-500" title={traceId}>
            ID: {traceId.slice(0, 12)}…
          </p>
        </div>
      </div>

      {/* Diagnostic Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3">
          <div className="text-xs text-stone-500">Total Duration</div>
          <div className="text-lg font-bold font-mono">{formatLatency(trace.totalDurationMs)}</div>
        </div>
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3">
          <div className="text-xs text-stone-500">Spans / Services</div>
          <div className="text-lg font-bold">
            {trace.spanCount} / {trace.serviceCount}
          </div>
        </div>
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3">
          <div className="text-xs text-stone-500">Error Spans</div>
          <div
            className={`text-lg font-bold ${trace.errorCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}
          >
            {trace.errorCount}
          </div>
        </div>
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3">
          <div className="text-xs text-stone-500">Database Queries</div>
          <div className="text-lg font-bold">{trace.dbSpans?.length || 0}</div>
        </div>
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3">
          <div className="text-xs text-stone-500">External Calls</div>
          <div className="text-lg font-bold">{trace.externalSpans?.length || 0}</div>
        </div>
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3">
          <div className="text-xs text-stone-500">Slowest Step</div>
          <div className="text-xs font-semibold truncate">{trace.slowestSpan?.name || '—'}</div>
          <div className="text-xs font-mono text-amber-600">
            {formatLatency(trace.slowestSpan?.durationMs)}
          </div>
        </div>
      </div>

      {/* Service Latency Breakdown */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4">
        <h2 className="text-sm font-semibold mb-3">Service Latency Breakdown (Self Time)</h2>
        <div className="space-y-2">
          {trace.serviceLatencyBreakdown.map((svc) => (
            <div key={svc.serviceName} className="flex items-center gap-3 text-xs">
              <span className="w-36 font-semibold truncate">{svc.serviceName}</span>
              <div className="flex-1 h-2.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${svc.errorCount > 0 ? 'bg-rose-500' : 'bg-orange-500'}`}
                  style={{ width: `${Math.max(2, svc.pctOfTrace)}%` }}
                />
              </div>
              <span className="w-28 text-right font-mono">
                {svc.selfMs} ms ({svc.pctOfTrace}%)
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Waterfall + Span Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-500 uppercase">
            Request Timeline (slowest path highlighted)
          </div>
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {trace.spans.map((span) => {
              const leftPct = Math.min(98, (span.startOffsetMs / totalMs) * 100);
              const widthPct = Math.max(1.5, (span.durationMs / totalMs) * 100);
              const isSelected = selectedSpan?.spanId === span.spanId;
              return (
                <div
                  key={span.spanId}
                  onClick={() => setSelectedSpan(span)}
                  className={`flex items-center gap-3 px-4 py-2 cursor-pointer text-xs ${
                    isSelected
                      ? 'bg-orange-50/70 dark:bg-orange-950/40'
                      : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
                  }`}
                >
                  <div
                    className="w-1/2 flex items-center gap-1.5 truncate"
                    style={{ paddingLeft: `${span.depth * 16}px` }}
                  >
                    <span className="font-semibold text-orange-600 dark:text-orange-400 shrink-0">
                      {span.serviceName}
                    </span>
                    <span className="truncate">{span.name}</span>
                    {span.onCriticalPath && (
                      <Zap className="h-3 w-3 text-amber-500 shrink-0" title="Critical Path" />
                    )}
                    {span.isDb && (
                      <Database className="h-3 w-3 text-sky-500 shrink-0" title="Database Span" />
                    )}
                    {span.isExternal && (
                      <Globe className="h-3 w-3 text-emerald-500 shrink-0" title="External Call" />
                    )}
                    {span.isError && (
                      <AlertCircle className="h-3 w-3 text-rose-500 shrink-0" title="Error Span" />
                    )}
                  </div>
                  <div className="w-1/2 flex items-center gap-2">
                    <div className="flex-1 h-4 bg-stone-100 dark:bg-stone-800 rounded relative">
                      <div
                        className={`absolute top-0.5 bottom-0.5 rounded ${
                          span.isError
                            ? 'bg-rose-500'
                            : span.onCriticalPath
                              ? 'bg-amber-500'
                              : 'bg-orange-500'
                        }`}
                        style={{
                          left: `${leftPct}%`,
                          width: `${Math.min(100 - leftPct, widthPct)}%`,
                        }}
                      />
                    </div>
                    <span className="w-16 text-right font-mono text-[11px]">
                      {formatLatency(span.durationMs)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Span Details */}
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold">Span Inspector</h3>
          {selectedSpan ? (
            <div className="space-y-3 text-xs">
              <div>
                <div className="font-semibold">{selectedSpan.name}</div>
                <div className="text-stone-500">
                  {selectedSpan.serviceName} •{' '}
                  {SPAN_KIND_LABELS[selectedSpan.kind] || formatStatus(selectedSpan.kind)}
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <Badge variant={selectedSpan.isError ? 'danger' : 'success'}>
                  {SPAN_STATUS_LABELS[selectedSpan.statusCode] ||
                    formatStatus(selectedSpan.statusCode)}
                </Badge>
                {selectedSpan.onCriticalPath && <Badge variant="warning">Slowest Path</Badge>}
                {selectedSpan.isDb && <Badge variant="info">Database</Badge>}
                {selectedSpan.isExternal && <Badge variant="neutral">External</Badge>}
              </div>
              {selectedSpan.statusMessage && (
                <div className="p-2 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-mono">
                  {selectedSpan.statusMessage}
                </div>
              )}
              <div>
                <div className="font-semibold text-stone-500 mb-1">Details</div>
                {Object.keys(selectedSpan.attributes || {}).length === 0 ? (
                  <p className="text-stone-400">No additional details recorded.</p>
                ) : (
                  <div className="space-y-1.5">
                    {Object.entries(selectedSpan.attributes || {}).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex justify-between gap-2 border-b border-stone-100 dark:border-stone-800 pb-1"
                      >
                        <span className="text-stone-500 shrink-0">{ATTR_LABELS[k] || k}</span>
                        <span className="text-right text-stone-800 dark:text-stone-200 break-all font-mono text-[11px]">
                          {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                        </span>
                      </div>
                    ))}
                    <details className="pt-1 text-[11px]">
                      <summary className="cursor-pointer text-stone-400 hover:text-stone-600">
                        View raw JSON
                      </summary>
                      <pre className="mt-1 p-2 rounded bg-stone-50 dark:bg-stone-950 overflow-x-auto">
                        {JSON.stringify(selectedSpan.attributes || {}, null, 2)}
                      </pre>
                    </details>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-stone-500">Select a span to inspect attributes.</p>
          )}
        </div>
      </div>

      {/* Correlated Logs for this Trace */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4">
        <h2 className="text-sm font-semibold mb-3">Correlated Logs ({logs.length})</h2>
        {logs.length === 0 ? (
          <p className="text-xs text-stone-500">No logs are linked to this trace.</p>
        ) : (
          <div className="space-y-1.5 font-mono text-xs">
            {logs.map((l) => (
              <div
                key={l.id}
                className="flex items-start gap-3 py-1 border-b border-stone-100 dark:border-stone-800"
              >
                <span className="text-stone-400 shrink-0">
                  {new Date(l.ts).toLocaleTimeString([], {
                    hour12: false,
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
                <Badge variant={l.level === 'ERROR' || l.level === 'FATAL' ? 'danger' : 'neutral'}>
                  {formatStatus(l.level, 'Info')}
                </Badge>
                <span className="text-orange-600 shrink-0">{l.serviceName}</span>
                <span className="break-all">{l.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default TraceWaterfallPage;
