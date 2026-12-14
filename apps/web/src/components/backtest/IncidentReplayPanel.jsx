import { useState } from 'react';
import { History, Loader2, Play } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Badge } from '../ui/Badge.jsx';
import { incidentsApi } from '../../services/incidents.api.js';

function decisionBadgeVariant(decision) {
  if (decision === 'INCIDENT_OPENED') return 'danger';
  if (decision === 'INCIDENT_RESOLVED') return 'success';
  if (decision === 'SERVICE_STATUS_CHANGED') return 'warning';
  return 'neutral';
}

export function IncidentReplayPanel({ incident }) {
  const [failureThreshold, setFailureThreshold] = useState('5');
  const [successThreshold, setSuccessThreshold] = useState('2');
  const [quorumCount, setQuorumCount] = useState('1');
  const [latencyThresholdMs, setLatencyThresholdMs] = useState('');
  const [paddingMinutes, setPaddingMinutes] = useState('15');

  const [isReplaying, setIsReplaying] = useState(false);
  const [replay, setReplay] = useState(null);
  const [error, setError] = useState(null);

  const handleReplay = async (e) => {
    e?.preventDefault();
    if (!incident?.id) return;
    setIsReplaying(true);
    setError(null);
    try {
      const res = await incidentsApi.replay(incident.id, {
        paddingMinutes: Number(paddingMinutes) || 15,
        proposed: {
          failureThreshold: Number(failureThreshold) || 3,
          successThreshold: Number(successThreshold) || 2,
          quorumCount: Number(quorumCount) || 1,
          ...(latencyThresholdMs.trim() ? { latencyThresholdMs: Number(latencyThresholdMs) } : {}),
        },
      });
      setReplay(res);
    } catch (err) {
      setError(err?.message || 'Failed to replay incident window');
    } finally {
      setIsReplaying(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
      <div className="flex items-center gap-2.5">
        <History className="w-5 h-5 text-indigo-400" />
        <div>
          <h3 className="text-base font-semibold text-white">Incident Window Replay</h3>
          <p className="text-xs text-slate-400">
            Re-run this incident&apos;s historical checks with alternative thresholds to inspect
            decision points
          </p>
        </div>
      </div>

      <form onSubmit={handleReplay} className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-400 mb-1">Failure Threshold</label>
          <Input
            type="number"
            min="1"
            max="50"
            value={failureThreshold}
            onChange={(e) => setFailureThreshold(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Recovery Threshold</label>
          <Input
            type="number"
            min="1"
            max="50"
            value={successThreshold}
            onChange={(e) => setSuccessThreshold(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Quorum</label>
          <Input
            type="number"
            min="1"
            max="20"
            value={quorumCount}
            onChange={(e) => setQuorumCount(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Latency Cap (ms)</label>
          <Input
            type="number"
            min="1"
            placeholder="Optional"
            value={latencyThresholdMs}
            onChange={(e) => setLatencyThresholdMs(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Padding (min)</label>
          <Input
            type="number"
            min="0"
            max="1440"
            value={paddingMinutes}
            onChange={(e) => setPaddingMinutes(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={isReplaying}>
          {isReplaying ? (
            <>
              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
              Replaying...
            </>
          ) : (
            <>
              <Play className="w-4 h-4 mr-1.5" />
              Replay
            </>
          )}
        </Button>
      </form>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {replay && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-slate-400">Checks in Window</div>
              <div className="text-lg font-semibold text-white">{replay.window.checksCount}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-slate-400">Current vs Proposed Incidents</div>
              <div className="text-lg font-semibold text-white">
                {replay.current.incidentCount} &rarr; {replay.proposed.incidentCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-slate-400">Notifications</div>
              <div className="text-lg font-semibold text-white">
                {replay.current.notificationCount} &rarr; {replay.proposed.notificationCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-slate-400">Detection Delay Delta</div>
              <div className="text-lg font-semibold text-white">
                {replay.comparison.avgDetectionDelayDeltaSeconds > 0 ? '+' : ''}
                {replay.comparison.avgDetectionDelayDeltaSeconds}s
              </div>
            </div>
          </div>

          {replay.checkTimeline.length === 0 ? (
            <div className="text-xs text-slate-400 py-3">
              No historical checks found in this incident&apos;s window.
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950/80 text-slate-400 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Region</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Current Decision</th>
                    <th className="px-3 py-2">Proposed Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-200">
                  {replay.checkTimeline.map((pt) => (
                    <tr key={pt.id}>
                      <td className="px-3 py-2 font-mono text-slate-400">
                        {new Date(pt.checkedAt).toLocaleTimeString()}
                      </td>
                      <td className="px-3 py-2">{pt.region}</td>
                      <td className="px-3 py-2">
                        <span className={pt.isSuccess ? 'text-emerald-400' : 'text-rose-400'}>
                          {pt.isSuccess ? 'PASS' : 'FAIL'} ({pt.statusCode}, {pt.responseTimeMs}ms)
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={decisionBadgeVariant(pt.currentDecision)}>
                          {pt.currentDecision}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={decisionBadgeVariant(pt.proposedDecision)}>
                          {pt.proposedDecision}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
