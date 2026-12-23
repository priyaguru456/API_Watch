import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Clock, GitBranch, Search } from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { telemetryApi } from '../../services/telemetry.api.js';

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
            <GitBranch className="h-6 w-6 text-indigo-600" />
            <span>Distributed Traces</span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Search OpenTelemetry traces by service, duration, status, and attributes.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-5 gap-3"
      >
        <div className="md:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="attr.http.status_code=500 AND service=payment"
            className="w-full pl-9 pr-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <input
          type="text"
          value={service}
          onChange={(e) => setService(e.target.value)}
          placeholder="Service (e.g. payment)"
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
        />
        <div className="flex gap-2">
          <input
            type="number"
            value={minDurationMs}
            onChange={(e) => setMinDurationMs(e.target.value)}
            placeholder="Min ms"
            className="w-1/2 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-1/2 px-2 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            <option value="">All Status</option>
            <option value="ERROR">ERROR</option>
            <option value="OK">OK</option>
          </select>
        </div>
        <Button type="submit" disabled={loading}>
          {loading ? 'Searching...' : 'Find Traces'}
        </Button>
      </form>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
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
              description="Send OTLP traces to the ingest endpoint or adjust your search filters."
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
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Trace / Root Operation</th>
                  <th className="px-4 py-3">Services</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Spans</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {traces.map((t) => (
                  <tr key={t.traceId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <Link
                        to={`/traces/${t.traceId}`}
                        className="font-semibold text-indigo-600 hover:underline block"
                      >
                        {t.rootSpanName}
                      </Link>
                      <span className="font-mono text-xs text-slate-400">{t.traceId}</span>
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
                        {t.errorCount > 0 ? `ERROR (${t.errorCount})` : 'OK'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">{t.spanCount}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {t.durationMs} ms
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(t.startTs).toLocaleString()}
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
