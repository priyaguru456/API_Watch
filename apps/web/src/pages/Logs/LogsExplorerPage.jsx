import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  Download,
  Layers,
  Play,
  Radio,
  Search,
  Square,
  Terminal,
  TrendingUp,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { telemetryApi } from '../../services/telemetry.api.js';
import { baseURL } from '../../services/api.js';
import { APP_CONFIG } from '../../constants/app.constants.js';
import {
  formatDateTime,
  formatEnvironment,
  formatStatus,
  getFriendlyErrorMessage,
} from '../../utils/formatters.js';

const TIME_RANGES = [
  { label: 'Last 15m', ms: 15 * 60 * 1000 },
  { label: 'Last 1h', ms: 60 * 60 * 1000 },
  { label: 'Last 6h', ms: 6 * 60 * 60 * 1000 },
  { label: 'Last 24h', ms: 24 * 60 * 60 * 1000 },
  { label: 'Last 7d', ms: 7 * 24 * 60 * 60 * 1000 },
];

const LEVEL_COLORS = {
  TRACE: 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400',
  DEBUG: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
  INFO: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
  WARN: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  ERROR: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  FATAL: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200',
};

export function LogsExplorerPage() {
  const [query, setQuery] = useState('');
  const [rangeMs, setRangeMs] = useState(24 * 60 * 60 * 1000);
  const [activeTab, setActiveTab] = useState('stream'); // 'stream' | 'patterns'
  const [logs, setLogs] = useState([]);
  const [patterns, setPatterns] = useState([]);
  const [savedSearches, setSavedSearches] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isTailing, setIsTailing] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const eventSourceRef = useRef(null);

  const getWindowParams = () => {
    const to = new Date();
    const from = new Date(to.getTime() - rangeMs);
    return { from: from.toISOString(), to: to.toISOString() };
  };

  const fetchLogs = async (targetPage = page) => {
    setLoading(true);
    setError(null);
    try {
      const { from, to } = getWindowParams();
      if (activeTab === 'stream') {
        const res = await telemetryApi.searchLogs({
          q: query,
          from,
          to,
          page: targetPage,
          limit: 50,
        });
        setLogs(res.logs || []);
        setTotal(res.total || 0);
      } else {
        const res = await telemetryApi.getLogPatterns({ q: query, from, to });
        setPatterns(res.patterns || []);
      }
    } catch (err) {
      setError(
        getFriendlyErrorMessage(err, "Couldn't load logs. Check your filters and try again.")
      );
    } finally {
      setLoading(false);
    }
  };

  const fetchSavedSearches = async () => {
    try {
      const res = await telemetryApi.getSavedSearches('logs');
      setSavedSearches(res.searches || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchLogs(1);
    fetchSavedSearches();
    return () => {
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, [activeTab, rangeMs]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    fetchLogs(1);
  };

  const handleSaveSearch = async () => {
    const name = window.prompt('Name for this saved log search:');
    if (!name) return;
    try {
      await telemetryApi.createSavedSearch({ name, type: 'logs', query });
      fetchSavedSearches();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, "Couldn't save this search. Please try again."));
    }
  };

  const toggleLiveTail = () => {
    if (isTailing) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      setIsTailing(false);
      return;
    }

    const token = localStorage.getItem(APP_CONFIG.TOKEN_STORAGE_KEY) || '';
    const orgId = localStorage.getItem('apiwatch_active_org_id') || '';
    const qs = new URLSearchParams({ q: query, token });
    if (orgId) qs.set('organizationId', orgId);
    const es = new EventSource(`${baseURL}/telemetry/logs/tail?${qs.toString()}`);
    es.addEventListener('logs', (ev) => {
      try {
        const parsed = JSON.parse(ev.data);
        if (Array.isArray(parsed.items)) {
          setLogs((prev) => [...parsed.items, ...prev].slice(0, 200));
        }
      } catch {
        // ignore
      }
    });
    es.onerror = () => {
      setIsTailing(false);
      es.close();
    };
    eventSourceRef.current = es;
    setIsTailing(true);
  };

  const { from, to } = getWindowParams();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Terminal className="h-6 w-6 text-orange-600" />
            <span>Logs Explorer</span>
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Search application logs, group repeated messages, and watch new logs arrive in real
            time.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant={isTailing ? 'danger' : 'outline'} size="sm" onClick={toggleLiveTail}>
            {isTailing ? (
              <Square className="h-3.5 w-3.5 mr-1.5" />
            ) : (
              <Play className="h-3.5 w-3.5 mr-1.5" />
            )}
            {isTailing ? 'Pause Live Stream' : 'Live Stream'}
          </Button>
          <a
            href={telemetryApi.exportLogsUrl({ q: query, format: 'csv', from, to })}
            className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export CSV
          </a>
          <a
            href={telemetryApi.exportLogsUrl({ q: query, format: 'json', from, to })}
            className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            JSON
          </a>
        </div>
      </div>

      {/* Query Bar */}
      <form
        onSubmit={handleSearch}
        className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-3"
      >
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[260px]">
            <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search logs (e.g. timeout or service=payment level=ERROR)"
              className="w-full pl-9 pr-3 py-2 text-sm font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
          <select
            value={rangeMs}
            onChange={(e) => setRangeMs(Number(e.target.value))}
            className="px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950"
          >
            {TIME_RANGES.map((r) => (
              <option key={r.label} value={r.ms}>
                {r.label}
              </option>
            ))}
          </select>
          <Button type="submit" disabled={loading}>
            {loading ? 'Searching...' : 'Search'}
          </Button>
          <Button type="button" variant="outline" onClick={handleSaveSearch} title="Save Search">
            <Bookmark className="h-4 w-4" />
          </Button>
        </div>

        {savedSearches.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-stone-400 font-medium">Saved:</span>
            {savedSearches.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setQuery(s.query);
                  fetchLogs(1);
                }}
                className="px-2 py-0.5 rounded-md bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 hover:bg-orange-100"
              >
                {s.name}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="text-xs text-rose-600 dark:text-rose-400 font-mono bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-lg">
            {error}
          </div>
        )}
      </form>

      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800">
        <div className="flex space-x-4">
          <button
            type="button"
            onClick={() => setActiveTab('stream')}
            className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors ${
              activeTab === 'stream'
                ? 'border-orange-600 text-orange-600'
                : 'border-transparent text-stone-500 hover:text-stone-700'
            }`}
          >
            Log Stream ({total})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('patterns')}
            className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'patterns'
                ? 'border-orange-600 text-orange-600'
                : 'border-transparent text-stone-500 hover:text-stone-700'
            }`}
          >
            <Layers className="h-4 w-4" />
            Pattern Clusters
          </button>
        </div>

        {isTailing && (
          <span className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium pb-2">
            <Radio className="h-3.5 w-3.5 animate-pulse" />
            Streaming live logs
          </span>
        )}
      </div>

      {/* Content */}
      {activeTab === 'stream' ? (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
          <div className="divide-y divide-stone-100 dark:divide-stone-800 font-mono text-xs">
            {logs.length === 0 ? (
              <div className="p-8 text-center text-stone-500">
                No logs matched your query in this time range.
              </div>
            ) : (
              logs.map((log) => (
                <div
                  key={log.id || `${log.ts}-${log.message}`}
                  className="hover:bg-stone-50 dark:hover:bg-stone-800/50"
                >
                  <div
                    onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                    className="flex items-start gap-3 px-4 py-2.5 cursor-pointer"
                  >
                    <span
                      className="text-stone-400 shrink-0 w-36"
                      title={new Date(log.ts).toISOString()}
                    >
                      {formatDateTime(log.ts)}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-semibold shrink-0 w-16 text-center ${LEVEL_COLORS[log.level] || LEVEL_COLORS.INFO}`}
                    >
                      {formatStatus(log.level, 'Info')}
                    </span>
                    <span className="text-orange-600 dark:text-orange-400 font-semibold shrink-0 w-32 truncate">
                      {log.serviceName}
                    </span>
                    <span className="flex-1 text-stone-800 dark:text-stone-200 break-all">
                      {log.message}
                    </span>
                    {log.traceId && (
                      <Link
                        to={`/traces/${log.traceId}`}
                        onClick={(e) => e.stopPropagation()}
                        title={`Trace ID: ${log.traceId}`}
                        className="shrink-0 text-[11px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:underline font-sans"
                      >
                        View trace
                      </Link>
                    )}
                  </div>
                  {expandedId === log.id && (
                    <div className="px-4 pb-3 pt-2 bg-stone-50 dark:bg-stone-950/60 border-t border-stone-100 dark:border-stone-800 font-sans text-xs space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <span className="text-stone-400">Environment: </span>
                          <span className="font-medium text-stone-700 dark:text-stone-200">
                            {formatEnvironment(log.environment)}
                          </span>
                        </div>
                        {log.traceId && (
                          <div className="truncate" title={log.traceId}>
                            <span className="text-stone-400">Trace: </span>
                            <span className="font-mono text-[11px] text-stone-700 dark:text-stone-200">
                              {log.traceId.slice(0, 12)}…
                            </span>
                          </div>
                        )}
                        {log.spanId && (
                          <div className="truncate" title={log.spanId}>
                            <span className="text-stone-400">Step: </span>
                            <span className="font-mono text-[11px] text-stone-700 dark:text-stone-200">
                              {log.spanId}
                            </span>
                          </div>
                        )}
                      </div>
                      {log.attributes && Object.keys(log.attributes).length > 0 && (
                        <details className="text-[11px]">
                          <summary className="cursor-pointer text-stone-500 hover:text-stone-700 dark:hover:text-stone-300">
                            Technical details ({Object.keys(log.attributes).length})
                          </summary>
                          <pre className="mt-1.5 text-stone-600 dark:text-stone-300 overflow-x-auto font-mono">
                            {JSON.stringify(log.attributes, null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-stone-50 dark:bg-stone-800/60 text-stone-500 uppercase">
              <tr>
                <th className="px-4 py-3">Count</th>
                <th className="px-4 py-3">Pattern Template</th>
                <th className="px-4 py-3">Services</th>
                <th className="px-4 py-3">First / Last Seen</th>
                <th className="px-4 py-3">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {patterns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-stone-500">
                    No log patterns found.
                  </td>
                </tr>
              ) : (
                patterns.map((p) => (
                  <tr key={p.patternHash} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                    <td className="px-4 py-3 font-bold text-orange-600">{p.count}</td>
                    <td className="px-4 py-3 font-mono text-stone-800 dark:text-stone-200">
                      {p.template}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {p.services.map((s) => (
                          <Badge key={s} variant="neutral">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-stone-500">
                      <div>{formatDateTime(p.firstSeen)}</div>
                      <div>{formatDateTime(p.lastSeen)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <TrendingUp className="h-3.5 w-3.5 text-stone-400" />
                        {formatStatus(p.trendDirection)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default LogsExplorerPage;
