import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Clock, GitBranch, Search } from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { telemetryApi } from '../../services/telemetry.api.js';
import { formatDateTime, formatLatency } from '../../utils/formatters.js';

export function TracesPage() {
  const [query, setQuery] = useState('');
  const [service, setService] = useState('');
  const [status, setStatus] = useState('');
  const [minDurationMs, setMinDurationMs] = useState('');
  const [traces, setTraces] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchTraces = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await telemetryApi.searchTraces({
        q: query,
        service: service || undefined,
        status: status || undefined,
        minDurationMs: minDurationMs || undefined,
      });
      setTraces(res.traces || []);
    } catch (err) {
      setError(err);
      setTraces([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTraces();
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    fetchTraces();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <GitBranch className="h-6 w-6 text-orange-600" />
            <span>Distributed Traces</span>
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Search request traces across your services by duration, status, and details.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-5 gap-3"
      >
        <div className="md:col-span-2 relative">
          <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter traces (e.g. service=payment status=500)"
            className="w-full pl-9 pr-3 py-2 text-sm font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950"
          />
        </div>
        <input
          type="text"
          value={service}
          onChange={(e) => setService(e.target.value)}
          placeholder="Service (e.g. payment)"
          className="px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950"
        />
        <div className="flex gap-2">
          <input
            type="number"
            value={minDurationMs}
            onChange={(e) => setMinDurationMs(e.target.value)}
            placeholder="Min ms"
            className="w-1/2 px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-1/2 px-2 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950"
          >
            <option value="">All Status</option>
            <option value="ERROR">Error</option>
            <option value="OK">OK</option>
          </select>
        </div>
        <Button type="submit" disabled={loading}>
          {loading ? 'Searching...' : 'Find Traces'}
        </Button>
      </form>

      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : error ? (
          <div className="p-4">
            <ErrorState title="Failed to load traces" error={error} onRetry={fetchTraces} />
          </div>
        ) : traces.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={GitBranch}
              title="No traces found"
              description="No request traces match your filters yet. Connect tracing or adjust your search."
              action={
                <Button variant="secondary" size="sm" onClick={fetchTraces}>
                  Refresh
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 dark:bg-stone-800/60 text-xs text-stone-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Trace / Root Operation</th>
                  <th className="px-4 py-3">Services</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Spans</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {traces.map((t) => (
                  <tr key={t.traceId} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                    <td className="px-4 py-3">
                      <Link
                        to={`/traces/${t.traceId}`}
                        className="font-semibold text-orange-600 hover:underline block"
                      >
                        {t.rootSpanName}
                      </Link>
                      <span className="font-mono text-xs text-stone-400" title={t.traceId}>
                        {t.traceId.slice(0, 12)}…
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {t.services.map((s) => (
                          <Badge key={s} variant="neutral">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={t.errorCount > 0 ? 'danger' : 'success'}>
                        {t.errorCount > 0
                          ? `${t.errorCount} error${t.errorCount === 1 ? '' : 's'}`
                          : 'OK'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">{t.spanCount}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-stone-400" />
                      {formatLatency(t.durationMs)}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-500">
                      {formatDateTime(t.startTs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default TracesPage;
