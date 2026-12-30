import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  MessageSquarePlus,
  Radio,
  Send,
  UserCheck,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { runbooksApi } from '../../services/runbooks.api.js';
import { ROUTES } from '../../constants/routes.js';

const STEPPER_STAGES = [
  { key: 'DETECTED', label: 'Detected' },
  { key: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { key: 'INVESTIGATING', label: 'Investigating' },
  { key: 'MITIGATING', label: 'Mitigating' },
  { key: 'RESOLVED', label: 'Resolved' },
];

function getStageIndex(status) {
  if (status === 'OPEN') return 0;
  if (status === 'IDENTIFIED') return 2;
  if (status === 'MONITORING') return 3;
  const idx = STEPPER_STAGES.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

/**
 * One-handed mobile incident response panel with large touch targets (>= 48px),
 * status stepper, quick actions (Acknowledge, Assign to me, Add note),
 * live updates indicator, and matched runbook link.
 */
export function MobileIncidentView({
  incident,
  user,
  actionLoading = false,
  onUpdateStatus,
  onAssignToMe,
  onAddNote,
  onRefresh,
}) {
  const [noteText, setNoteText] = useState('');
  const [sendingNote, setSendingNote] = useState(false);
  const [matchedRunbook, setMatchedRunbook] = useState(null);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Live updates polling when online
  useEffect(() => {
    if (isOffline || !onRefresh || incident?.status === 'RESOLVED') return undefined;
    const timer = setInterval(() => {
      onRefresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [isOffline, onRefresh, incident?.status]);

  // Match runbook for incident service & severity
  useEffect(() => {
    if (!incident?.id) return;
    runbooksApi
      .match({
        serviceId: incident.serviceId || undefined,
        severity: incident.severity || undefined,
      })
      .then((res) => {
        const list = res.data?.runbooks || res.runbooks || [];
        if (list.length > 0) setMatchedRunbook(list[0]);
        return null;
      })
      .catch(() => {});
  }, [incident?.id, incident?.serviceId, incident?.severity]);

  if (!incident) return null;

  const currentIdx = getStageIndex(incident.status);
  const isResolved = incident.status === 'RESOLVED';
  const isAcknowledged = incident.status === 'ACKNOWLEDGED';
  const myAssignee = user?.email || user?.name || 'On-Call Responder';
  const isAssignedToMe = incident.assignedTo === myAssignee;

  const handleSubmitNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim() || isOffline) return;
    setSendingNote(true);
    try {
      await onAddNote(noteText.trim());
      setNoteText('');
    } finally {
      setSendingNote(false);
    }
  };

  return (
    <section
      data-testid="mobile-incident-view"
      className="sm:hidden space-y-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4 shadow-sm"
    >
      {/* Live Status & Runbook Header */}
      <div className="flex items-center justify-between gap-2">
        <div
          data-testid="mobile-live-indicator"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
            isOffline
              ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
          }`}
        >
          {isOffline ? (
            <>
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline (Read-Only)</span>
            </>
          ) : (
            <>
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              <span>Live Updates</span>
            </>
          )}
        </div>

        <Link
          to={
            matchedRunbook ? `${ROUTES.RUNBOOKS}?runbookId=${matchedRunbook.id}` : ROUTES.RUNBOOKS
          }
          data-testid="mobile-runbook-link"
          className="min-h-[44px] px-3 py-2 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[140px]">
            {matchedRunbook ? matchedRunbook.title : 'Open Runbook'}
          </span>
        </Link>
      </div>

      {/* Status Stepper */}
      <div data-testid="incident-status-stepper" className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
          Incident Status
        </p>
        <div className="grid grid-cols-5 gap-1.5">
          {STEPPER_STAGES.map((stage, idx) => {
            const reached = idx <= currentIdx;
            const active = idx === currentIdx;
            return (
              <button
                key={stage.key}
                type="button"
                disabled={actionLoading || isOffline}
                onClick={() => onUpdateStatus(stage.key)}
                className={`min-h-[48px] px-1 py-2 rounded-xl text-[11px] font-bold flex flex-col items-center justify-center border transition-colors ${
                  active
                    ? 'bg-orange-600 text-white border-orange-500 shadow-sm'
                    : reached
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-stone-50 text-stone-500 border-stone-200 dark:bg-stone-800/60 dark:text-stone-400 dark:border-stone-700'
                }`}
              >
                <span className="leading-tight text-center">{stage.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* One-Handed Quick Actions */}
      <div data-testid="mobile-quick-actions" className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          data-testid="mobile-ack-button"
          disabled={actionLoading || isResolved || isAcknowledged || isOffline}
          onClick={() => onUpdateStatus('ACKNOWLEDGED')}
          className="min-h-[48px] px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm"
        >
          <UserCheck className="w-5 h-5 shrink-0" />
          <span>{isAcknowledged ? 'Acknowledged' : 'Acknowledge'}</span>
        </button>

        <button
          type="button"
          data-testid="mobile-assign-me-button"
          disabled={actionLoading || isAssignedToMe || isOffline}
          onClick={() => onAssignToMe(myAssignee)}
          className="min-h-[48px] px-4 py-3 rounded-xl bg-stone-900 dark:bg-stone-800 hover:bg-stone-800 dark:hover:bg-stone-700 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 border border-stone-700"
        >
          <UserPlus className="w-5 h-5 shrink-0" />
          <span>{isAssignedToMe ? 'Assigned to me' : 'Assign to me'}</span>
        </button>
      </div>

      {!isResolved && (
        <button
          type="button"
          data-testid="mobile-resolve-button"
          disabled={actionLoading || isOffline}
          onClick={() => onUpdateStatus('RESOLVED')}
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>Resolve Incident</span>
        </button>
      )}

      {/* Quick Add Note */}
      <form onSubmit={handleSubmitNote} className="space-y-2 pt-1">
        <label
          htmlFor="mobile-incident-note"
          className="text-[11px] font-bold uppercase tracking-wider text-stone-400 flex items-center gap-1.5"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          Quick Note
        </label>
        <div className="flex gap-2">
          <input
            id="mobile-incident-note"
            data-testid="mobile-note-input"
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            disabled={sendingNote || isOffline}
            placeholder="Add timeline note..."
            className="flex-1 min-h-[48px] px-3.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
          <button
            type="submit"
            data-testid="mobile-note-submit"
            disabled={sendingNote || !noteText.trim() || isOffline}
            aria-label="Send note"
            className="min-h-[48px] min-w-[48px] px-4 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </form>
    </section>
  );
}

export default MobileIncidentView;
