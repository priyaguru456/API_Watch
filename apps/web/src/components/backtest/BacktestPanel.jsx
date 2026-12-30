import { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, Loader2, Play, XCircle } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Badge } from '../ui/Badge.jsx';
import { backtestApi } from '../../services/backtest.api.js';

function formatDelta(delta, suffix = '') {
  if (delta === null || delta === undefined) return '—';
  if (delta === 0) return `0${suffix}`;
  return `${delta > 0 ? '+' : ''}${delta}${suffix}`;
}

export function BacktestPanel({
  mode = 'service', // 'service' | 'rule'
  service = null,
  rule = null,
  title = 'Simulate on last 7 or 30 days',
}) {
  const [rangeDays, setRangeDays] = useState(30);
  const [failureThreshold, setFailureThreshold] = useState(
    service?.failureThreshold ? String(service.failureThreshold) : '5'
  );
  const [successThreshold, setSuccessThreshold] = useState(
    service?.successThreshold ? String(service.successThreshold) : '2'
  );
  const [quorumCount, setQuorumCount] = useState(
    service?.quorumCount ? String(service.quorumCount) : '1'
  );
  const [latencyThresholdMs, setLatencyThresholdMs] = useState('');

  const [isRunning, setIsRunning] = useState(false);
  const [job, setJob] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const pollTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, []);

  const pollJobStatus = async (jobId) => {
    try {
      const res = await backtestApi.getJob(jobId);
      const nextJob = res.job;
      setJob(nextJob);

      if (nextJob.status === 'COMPLETED') {
        setResult(res.result);
        setIsRunning(false);
        return;
      }
      if (nextJob.status === 'FAILED' || nextJob.status === 'CANCELLED') {
        if (nextJob.error) setError(nextJob.error);
        setIsRunning(false);
        return;
      }
      pollTimerRef.current = setTimeout(() => pollJobStatus(jobId), 800);
    } catch (err) {
      setError(err?.message || 'Failed to poll backtest status');
      setIsRunning(false);
    }
  };

  const handleRunSimulation = async (e) => {
    e?.preventDefault();
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    setIsRunning(true);
    setError(null);
    setResult(null);
    setJob(null);

    const proposed = {
      failureThreshold: Number(failureThreshold) || 3,
      successThreshold: Number(successThreshold) || 2,
      quorumCount: Number(quorumCount) || 1,
      ...(latencyThresholdMs.trim() ? { latencyThresholdMs: Number(latencyThresholdMs) } : {}),
    };

    const scope = service?.id
      ? { serviceId: service.id }
      : rule?.serviceIds?.length
        ? { serviceIds: rule.serviceIds }
        : {};

    const payload = {
      rangeDays,
      scope,
      proposed,
    };

    try {
      const res =
        mode === 'rule' && rule?.id
          ? await backtestApi.backtestRule(rule.id, payload)
          : await backtestApi.backtestConfig(payload);

      setJob(res.job);
      if (res.async && res.job?.id) {
        pollTimerRef.current = setTimeout(() => pollJobStatus(res.job.id), 600);
      } else {
        setResult(res.result);
        setIsRunning(false);
      }
    } catch (err) {
      setError(err?.message || 'Backtest simulation failed');
      setIsRunning(false);
    }
  };

  const handleCancel = async () => {
    if (!job?.id) return;
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    try {
      const res = await backtestApi.cancelJob(job.id);
      setJob(res.job);
    } catch {
      // ignore
    } finally {
      setIsRunning(false);
    }
  };

  const comp = result?.comparison;
  const meta = result?.metadata;
  const timeline = result?.timeline || [];

  return (
    <div className="rounded-xl border border-stone-800 bg-stone-900/60 p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BarChart3 className="w-5 h-5 text-orange-400" />
          <div>
            <h3 className="text-base font-semibold text-white">{title}</h3>
            <p className="text-xs text-stone-400">
              Preview how threshold changes would have affected past incidents — no settings are
              changed.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30].map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                rangeDays === days
                  ? 'bg-orange-600 text-white'
                  : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
              }`}
            >
              Last {days} days
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={handleRunSimulation}
        className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block text-xs text-stone-400 mb-1">Failure Threshold</label>
          <Input
            type="number"
            min="1"
            max="50"
            value={failureThreshold}
            onChange={(e) => setFailureThreshold(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-stone-400 mb-1">Recovery Threshold</label>
          <Input
            type="number"
            min="1"
            max="50"
            value={successThreshold}
            onChange={(e) => setSuccessThreshold(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-stone-400 mb-1">Quorum Count</label>
          <Input
            type="number"
            min="1"
            max="20"
            value={quorumCount}
            onChange={(e) => setQuorumCount(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-stone-400 mb-1">Latency Cap (ms)</label>
          <Input
            type="number"
            min="1"
            placeholder="Optional"
            value={latencyThresholdMs}
            onChange={(e) => setLatencyThresholdMs(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={isRunning} className="w-full">
            {isRunning ? (
              <>
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                Running...
              </>
            ) : (
              <>
                <Play className="w-4 h-4 mr-1.5" />
                Simulate
              </>
            )}
          </Button>
          {isRunning && job?.id && (
            <Button type="button" variant="secondary" onClick={handleCancel}>
              <XCircle className="w-4 h-4" />
            </Button>
          )}
        </div>
      </form>

      {isRunning && job && (
        <div className="rounded-lg bg-stone-950/60 border border-stone-800 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs text-stone-300">
            <span>Background simulation ({job.status})</span>
            <span>
              {job.progress || 0}% ({job.rowsScanned || 0} checks scanned)
            </span>
          </div>
          <div className="w-full h-2 bg-stone-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-orange-500 transition-all duration-300"
              style={{ width: `${job.progress || 5}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {meta?.sparseData && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Sparse historical data: </span>
            {meta.sparseDataReason}
          </div>
        </div>
      )}

      {meta?.truncated && (
        <div className="flex items-start gap-2.5 rounded-lg border border-stone-700 bg-stone-800/60 p-3 text-xs text-stone-300">
          <Activity className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
          <span>{meta.truncationReason}</span>
        </div>
      )}

      {comp && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2 text-xs text-stone-400">
            <Badge variant="neutral">{meta.servicesScanned} service(s)</Badge>
            <Badge variant="neutral">{meta.rowsScanned} checks scanned</Badge>
            <Badge variant="neutral">{meta.durationMs}ms</Badge>
          </div>

          {/* Before & After Table */}
          <div className="overflow-x-auto rounded-lg border border-stone-800">
            <table className="w-full text-sm text-left">
              <thead className="bg-stone-950/70 text-xs uppercase text-stone-400">
                <tr>
                  <th className="px-4 py-2.5">Metric</th>
                  <th className="px-4 py-2.5">Current</th>
                  <th className="px-4 py-2.5">Proposed</th>
                  <th className="px-4 py-2.5">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800 text-stone-200">
                <tr>
                  <td className="px-4 py-2.5 font-medium">Incidents Opened</td>
                  <td className="px-4 py-2.5">{comp.current.incidentCount}</td>
                  <td className="px-4 py-2.5 font-semibold text-white">
                    {comp.proposed.incidentCount}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={
                        comp.delta.incidentsDelta < 0
                          ? 'text-emerald-400'
                          : comp.delta.incidentsDelta > 0
                            ? 'text-rose-400'
                            : 'text-stone-400'
                      }
                    >
                      {formatDelta(comp.delta.incidentsDelta)} (
                      {formatDelta(comp.delta.incidentsPctChange, '%')})
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium">Notifications Sent</td>
                  <td className="px-4 py-2.5">{comp.current.notificationCount}</td>
                  <td className="px-4 py-2.5 font-semibold text-white">
                    {comp.proposed.notificationCount}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={
                        comp.delta.notificationsDelta < 0
                          ? 'text-emerald-400'
                          : comp.delta.notificationsDelta > 0
                            ? 'text-rose-400'
                            : 'text-stone-400'
                      }
                    >
                      {formatDelta(comp.delta.notificationsDelta)} (
                      {formatDelta(comp.delta.notificationsPctChange, '%')})
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium">Short-Lived Noise (&le; 5m)</td>
                  <td className="px-4 py-2.5">{comp.current.shortLivedCount}</td>
                  <td className="px-4 py-2.5">{comp.proposed.shortLivedCount}</td>
                  <td className="px-4 py-2.5">{formatDelta(comp.delta.shortLivedDelta)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium">Suppressed Notifications</td>
                  <td className="px-4 py-2.5">{comp.current.suppressedNotificationCount}</td>
                  <td className="px-4 py-2.5">{comp.proposed.suppressedNotificationCount}</td>
                  <td className="px-4 py-2.5">
                    {formatDelta(
                      comp.proposed.suppressedNotificationCount -
                        comp.current.suppressedNotificationCount
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium">Avg Detection Delay</td>
                  <td className="px-4 py-2.5">{comp.current.avgDetectionDelaySeconds}s</td>
                  <td className="px-4 py-2.5">{comp.proposed.avgDetectionDelaySeconds}s</td>
                  <td className="px-4 py-2.5">
                    {formatDelta(comp.delta.avgDetectionDelayDeltaSeconds, 's')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Timeline Chart */}
          {timeline.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                Incident &amp; Failure Timeline
              </h4>
              <div className="h-56 w-full rounded-lg border border-stone-800 bg-stone-950/50 p-3">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="currentIncidents" name="Current Incidents" fill="#f43f5e" />
                    <Bar dataKey="proposedIncidents" name="Proposed Incidents" fill="#ea580c" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
