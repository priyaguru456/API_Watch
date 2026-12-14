import { useEffect, useState, useCallback } from 'react';
import { runbooksApi } from '../../../services/runbooks.api.js';

export function IncidentRunbooksPanel({
  incidentId,
  suggestedRunbooks = [],
  onTimelineUpdated = null,
}) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noteInputs, setNoteInputs] = useState({});
  const [approvalReasons, setApprovalReasons] = useState({});
  const [outcome, setOutcome] = useState('MITIGATED');

  const loadSessions = useCallback(async () => {
    if (!incidentId) return;
    try {
      const res = await runbooksApi.listIncidentSessions(incidentId);
      setSessions(res.data?.sessions || []);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  // Live SSE subscription so multiple responders see step updates immediately
  useEffect(() => {
    if (!incidentId || typeof EventSource === 'undefined') return undefined;
    const token =
      typeof localStorage !== 'undefined' ? localStorage.getItem('apiwatch_access_token') : null;
    const url = token
      ? `/api/v1/events?token=${encodeURIComponent(token)}`
      : '/api/v1/events';

    let es;
    try {
      es = new EventSource(url);
      const handleEvent = (ev) => {
        try {
          const data = JSON.parse(ev.data || '{}');
          if (data.incidentId === incidentId) {
            loadSessions();
            if (onTimelineUpdated) onTimelineUpdated();
          }
        } catch {
          // Ignore malformed event
        }
      };
      es.addEventListener('runbook.session_started', handleEvent);
      es.addEventListener('runbook.session_updated', handleEvent);
      es.addEventListener('runbook.session_completed', handleEvent);
    } catch {
      // Fallback gracefully if EventSource fails
    }

    return () => {
      if (es) es.close();
    };
  }, [incidentId, loadSessions, onTimelineUpdated]);

  async function handleStartSession(runbookId) {
    setError('');
    try {
      await runbooksApi.startSession({ runbookId, incidentId });
      await loadSessions();
      if (onTimelineUpdated) onTimelineUpdated();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to start runbook session');
    }
  }

  async function handleToggleStep(sessionId, step) {
    setError('');
    const nextStatus = step.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    try {
      await runbooksApi.updateStepState(sessionId, step.stepId, {
        status: nextStatus,
        notes: noteInputs[step.stepId] ?? step.notes ?? undefined,
      });
      await loadSessions();
      if (onTimelineUpdated) onTimelineUpdated();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to update step');
    }
  }

  async function handleSaveNotes(sessionId, step) {
    setError('');
    try {
      await runbooksApi.updateStepState(sessionId, step.stepId, {
        notes: noteInputs[step.stepId] ?? step.notes ?? '',
      });
      await loadSessions();
      if (onTimelineUpdated) onTimelineUpdated();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to save step notes');
    }
  }

  async function handleDecision(sessionId, step, branchLabel) {
    setError('');
    try {
      await runbooksApi.updateStepState(sessionId, step.stepId, {
        status: 'COMPLETED',
        decisionChosen: branchLabel,
      });
      await loadSessions();
      if (onTimelineUpdated) onTimelineUpdated();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to record decision');
    }
  }

  async function handleRunQuery(sessionId, step) {
    setError('');
    try {
      await runbooksApi.executeQueryStep(sessionId, step.stepId);
      await loadSessions();
      if (onTimelineUpdated) onTimelineUpdated();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to execute query step');
    }
  }

  async function handleRequestApproval(sessionId, step) {
    setError('');
    try {
      await runbooksApi.requestActionApproval(sessionId, step.stepId, {
        reason: approvalReasons[step.stepId] || 'Requested from incident response checklist',
      });
      await loadSessions();
      if (onTimelineUpdated) onTimelineUpdated();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to request action approval');
    }
  }

  async function handleDecideApproval(approvalId, decision) {
    setError('');
    try {
      const reason = approvalReasons[approvalId] || `${decision} by responder`;
      await runbooksApi.decideActionApproval(approvalId, { decision, reason });
      await loadSessions();
      if (onTimelineUpdated) onTimelineUpdated();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to process approval decision');
    }
  }

  async function handleCompleteSession(sessionId) {
    setError('');
    try {
      await runbooksApi.completeSession(sessionId, { outcome });
      await loadSessions();
      if (onTimelineUpdated) onTimelineUpdated();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to complete session');
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            Runbooks & Guided Procedures
          </h3>
          <p className="text-xs text-slate-400">
            Matched by service, tags, alert rule, or error signature. Updates sync live to all
            responders and write to the incident timeline.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded border border-rose-800 bg-rose-950/60 p-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Suggested Runbooks */}
      {suggestedRunbooks.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Suggested Runbooks ({suggestedRunbooks.length})
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {suggestedRunbooks.map((m) => {
              const rb = m.runbook || m;
              return (
                <div
                  key={rb.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-100">{rb.title}</div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      Matched by: {(m.reasons || []).join(', ') || 'service'} (score {m.score})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStartSession(rb.id)}
                    className="shrink-0 rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    Start Runbook
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active & Past Sessions */}
      {loading ? (
        <div className="text-xs text-slate-400">Loading runbook sessions...</div>
      ) : sessions.length === 0 ? (
        <div className="text-xs text-slate-400">
          No runbook sessions started for this incident yet.
        </div>
      ) : (
        <div className="space-y-4">
          {sessions.map((session) => {
            const steps = Array.isArray(session.stepStates) ? session.stepStates : [];
            const approvalsById = new Map(
              (session.actionApprovals || []).map((a) => [a.id, a])
            );
            const completedCount = steps.filter((s) => s.status === 'COMPLETED').length;

            return (
              <div
                key={session.id}
                className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-slate-100">
                      {session.runbook?.title || 'Runbook Session'}
                    </span>
                    <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                      {session.status}
                    </span>
                    {session.outcome && (
                      <span className="ml-2 rounded bg-emerald-900/60 px-2 py-0.5 text-xs text-emerald-300">
                        {session.outcome}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400">
                    {completedCount}/{steps.length} steps completed
                  </div>
                </div>

                <div className="space-y-2">
                  {steps.map((step, idx) => {
                    const approval = step.approvalId ? approvalsById.get(step.approvalId) : null;
                    return (
                      <div
                        key={step.stepId || step.stepKey || idx}
                        className="rounded border border-slate-800 bg-slate-900/60 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-2 font-medium text-slate-100">
                            <input
                              type="checkbox"
                              disabled={
                                session.status !== 'IN_PROGRESS' || step.type === 'ACTION'
                              }
                              checked={step.status === 'COMPLETED'}
                              onChange={() => handleToggleStep(session.id, step)}
                            />
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-indigo-300">
                              {step.type}
                            </span>
                            <span>{step.title}</span>
                          </label>
                          <span className="text-[11px] text-slate-400">{step.status}</span>
                        </div>

                        {step.type === 'LINK' && step.config?.url && (
                          <div className="mt-2">
                            <a
                              href={step.config.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-400 underline"
                            >
                              {step.config.label || step.config.url}
                            </a>
                          </div>
                        )}

                        {step.type === 'QUERY' && (
                          <div className="mt-2 space-y-2">
                            <div className="flex items-center gap-2">
                              <code className="rounded bg-slate-950 px-2 py-1 text-[11px] text-slate-300">
                                {step.config?.source || 'METRICS'}: {step.config?.query || '*'}
                              </code>
                              {session.status === 'IN_PROGRESS' && (
                                <button
                                  type="button"
                                  onClick={() => handleRunQuery(session.id, step)}
                                  className="rounded bg-slate-800 px-2.5 py-1 text-xs hover:bg-slate-700"
                                >
                                  Run Read-Only Query
                                </button>
                              )}
                            </div>
                            {step.queryResult && (
                              <div className="rounded border border-slate-800 bg-slate-950 p-2 text-[11px] text-slate-300">
                                <div>{step.queryResult.summary}</div>
                                <div className="text-slate-500">
                                  Window: {step.queryResult.windowStart} →{' '}
                                  {step.queryResult.windowEnd}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {step.type === 'DECISION' && Array.isArray(step.config?.branches) && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="text-slate-400">{step.config.prompt}</span>
                            {step.config.branches.map((b) => (
                              <button
                                key={b.label}
                                type="button"
                                disabled={session.status !== 'IN_PROGRESS'}
                                onClick={() => handleDecision(session.id, step, b.label)}
                                className={`rounded border px-2 py-1 text-xs ${
                                  step.decisionChosen === b.label
                                    ? 'border-indigo-500 bg-indigo-900/60 text-indigo-200'
                                    : 'border-slate-700 hover:bg-slate-800'
                                }`}
                              >
                                {b.label}
                              </button>
                            ))}
                            {step.branchTargetStepKey && (
                              <span className="text-emerald-400">
                                → Next: {step.branchTargetStepKey}
                              </span>
                            )}
                          </div>
                        )}

                        {step.type === 'ACTION' && (
                          <div className="mt-2 space-y-2">
                            {!approval && session.status === 'IN_PROGRESS' && (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={approvalReasons[step.stepId] || ''}
                                  onChange={(e) =>
                                    setApprovalReasons((p) => ({
                                      ...p,
                                      [step.stepId]: e.target.value,
                                    }))
                                  }
                                  placeholder="Reason for requesting action..."
                                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRequestApproval(session.id, step)}
                                  className="rounded bg-amber-700 px-2.5 py-1 text-xs text-white hover:bg-amber-600"
                                >
                                  Request Human Approval
                                </button>
                              </div>
                            )}
                            {approval && (
                              <div className="rounded border border-amber-800/60 bg-amber-950/30 p-2">
                                <div>
                                  Approval Status: <strong>{approval.status}</strong> (
                                  {approval.actionType})
                                </div>
                                {approval.status === 'PENDING' && (
                                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      value={approvalReasons[approval.id] || ''}
                                      onChange={(e) =>
                                        setApprovalReasons((p) => ({
                                          ...p,
                                          [approval.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Approval / rejection reason..."
                                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleDecideApproval(approval.id, 'APPROVED')}
                                      className="rounded bg-emerald-700 px-2.5 py-1 text-xs text-white"
                                    >
                                      Approve & Execute
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDecideApproval(approval.id, 'REJECTED')}
                                      className="rounded bg-rose-700 px-2.5 py-1 text-xs text-white"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                )}
                                {approval.decisionReason && (
                                  <div className="mt-1 text-slate-400">
                                    Reason: {approval.decisionReason}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {session.status === 'IN_PROGRESS' && (
                          <div className="mt-2 flex items-center gap-2">
                            <input
                              type="text"
                              value={noteInputs[step.stepId] ?? step.notes ?? ''}
                              onChange={(e) =>
                                setNoteInputs((p) => ({ ...p, [step.stepId]: e.target.value }))
                              }
                              placeholder="Add step notes or evidence..."
                              className="flex-1 rounded border border-slate-800 bg-slate-950 px-2 py-1 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveNotes(session.id, step)}
                              className="rounded border border-slate-700 px-2 py-1 text-xs hover:bg-slate-800"
                            >
                              Save Note
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {session.status === 'IN_PROGRESS' && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                    <select
                      value={outcome}
                      onChange={(e) => setOutcome(e.target.value)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                    >
                      <option value="MITIGATED">MITIGATED</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="ESCALATED">ESCALATED</option>
                      <option value="NO_EFFECT">NO_EFFECT</option>
                      <option value="ABANDONED">ABANDONED</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleCompleteSession(session.id)}
                      className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                    >
                      Complete Runbook Session
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default IncidentRunbooksPanel;
