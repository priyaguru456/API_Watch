/**
 * Incident Details Page
 * Comprehensive incident diagnostic room with status lifecycle controls,
 * assignment, timeline event stream, and investigation discussion comments.
 */
import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Flame,
  MessageSquare,
  Send,
  ShieldAlert,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useIncident } from '../../hooks/useIncidents.js';
import { incidentsApi } from '../../services/incidents.api.js';
import { postmortemsApi } from '../../services/postmortems.api.js';
import { telemetryApi } from '../../services/telemetry.api.js';
import { useAuth } from '../../hooks/useAuth.js';
import { ROUTES } from '../../constants/routes.js';
import { IncidentCopilotPanel } from '../../components/incidents/IncidentCopilotPanel.jsx';
import { IncidentReplayPanel } from '../../components/backtest/IncidentReplayPanel.jsx';
import { IncidentRunbooksPanel } from './components/IncidentRunbooksPanel.jsx';
import { MobileIncidentView } from '../../components/incidents/MobileIncidentView.jsx';

export function IncidentDetailsPage() {
  const { incidentId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: incidentData, isLoading, refetch } = useIncident(incidentId);

  const [commentText, setCommentText] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [draftStatusMsg, setDraftStatusMsg] = useState('');

  const handleCreateStatusPageDraft = async () => {
    setCreatingDraft(true);
    setDraftStatusMsg('');
    try {
      const res = await incidentsApi.createStatusPageDraft(incidentId);
      const count = res.data?.drafts?.length ?? 0;
      setDraftStatusMsg(
        count > 0
          ? `Created/updated ${count} DRAFT status page update(s) (not published).`
          : 'No matching status page components found for affected services.'
      );
    } catch {
      setDraftStatusMsg('Failed to create status page draft.');
    } finally {
      setCreatingDraft(false);
    }
  };
  const [actionLoading, setActionLoading] = useState(false);
  const [telemetry, setTelemetry] = useState({ correlatedTraces: [], correlatedLogs: [] });
  const [linkedPostmortem, setLinkedPostmortem] = useState(null);

  useEffect(() => {
    if (!incidentId) return;
    telemetryApi
      .getIncidentTelemetry(incidentId)
      .then((res) => setTelemetry(res))
      .catch(() => {});
    postmortemsApi
      .list({ incidentId })
      .then((res) => {
        const list = res.data?.postmortems || res.postmortems || [];
        if (list.length > 0) setLinkedPostmortem(list[0]);
      })
      .catch(() => {});
  }, [incidentId]);

  const incident = incidentData?.incident || incidentData;

  const handleUpdateStatus = async (newStatus) => {
    setActionLoading(true);
    try {
      await incidentsApi.updateStatus(incidentId, newStatus, {
        comment: `Operator transitioned status to ${newStatus}`,
        rootCause: newStatus === 'RESOLVED' ? 'Service recovered; SLA verified.' : undefined,
      });
      refetch();
    } catch (err) {
      console.error('[IncidentDetailsPage] Failed to update incident status:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    if (!assignee.trim()) return;
    setIsAssigning(true);
    try {
      await incidentsApi.assign(incidentId, assignee.trim());
      setAssignee('');
      refetch();
    } catch (err) {
      console.error('[IncidentDetailsPage] Failed to assign incident:', err);
    } finally {
      setIsAssigning(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setIsPostingComment(true);
    try {
      await incidentsApi.addComment(incidentId, commentText.trim());
      setCommentText('');
      refetch();
    } catch (err) {
      console.error('[IncidentDetailsPage] Failed to post incident comment:', err);
    } finally {
      setIsPostingComment(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!incident) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-slate-500">Incident not found.</p>
        <Link
          to={ROUTES.INCIDENTS}
          className="text-xs text-indigo-600 font-semibold hover:underline"
        >
          Return to Incidents
        </Link>
      </div>
    );
  }

  const isResolved = incident.status === 'RESOLVED';
  const isAcknowledged = incident.status === 'ACKNOWLEDGED';

  return (
    <div className="space-y-6">
      {/* Back to incidents */}
      <div>
        <Link
          to={ROUTES.INCIDENTS}
          className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back to Incidents
        </Link>

        {/* Incident Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center space-x-3">
              <Badge variant={incident.severity === 'SEV1' ? 'danger' : 'warning'}>
                {incident.severity || 'SEV2'}
              </Badge>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {incident.title}
              </h1>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                  isResolved
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 animate-pulse'
                }`}
              >
                {incident.status}
              </span>
            </div>

            {incident.service && (
              <p className="text-xs text-slate-500 flex items-center">
                Affected Target:{' '}
                <Link
                  to={`/services/${incident.service.id}`}
                  className="ml-1 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center"
                >
                  {incident.service.name} <ExternalLink className="w-3 h-3 ml-0.5" />
                </Link>
              </p>
            )}
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center space-x-2">
            {linkedPostmortem ? (
              <Link
                to={`/postmortems/${linkedPostmortem.id}`}
                className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
              >
                <FileText className="w-3.5 h-3.5 mr-1.5" /> View Postmortem
              </Link>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={actionLoading}
                onClick={async () => {
                  setActionLoading(true);
                  try {
                    const res = await postmortemsApi.create({
                      incidentIds: [incidentId],
                      autoAssembleTimeline: true,
                    });
                    const pm = res.data?.postmortem || res.postmortem;
                    if (pm?.id) navigate(`/postmortems/${pm.id}`);
                  } finally {
                    setActionLoading(false);
                  }
                }}
              >
                <FileText className="w-3.5 h-3.5 mr-1.5" /> Create Postmortem
              </Button>
            )}
            {!isResolved && !isAcknowledged && (
              <Button
                variant="outline"
                size="sm"
                disabled={actionLoading}
                onClick={() => handleUpdateStatus('ACKNOWLEDGED')}
                className="border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300"
              >
                <UserCheck className="w-3.5 h-3.5 mr-1.5" /> Acknowledge
              </Button>
            )}

            {!isResolved && (
              <Button
                variant="primary"
                size="sm"
                disabled={actionLoading}
                onClick={() => handleUpdateStatus('RESOLVED')}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Resolve Incident
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* One-Handed Mobile Incident View */}
      <MobileIncidentView
        incident={incident}
        user={user}
        actionLoading={actionLoading}
        onUpdateStatus={handleUpdateStatus}
        onAssignToMe={async (assigneeId) => {
          setIsAssigning(true);
          try {
            await incidentsApi.assign(incidentId, assigneeId);
            refetch();
          } finally {
            setIsAssigning(false);
          }
        }}
        onAddNote={async (text) => {
          await incidentsApi.addComment(incidentId, text);
          refetch();
        }}
        onRefresh={refetch}
      />

      {/* Metric Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">Started At</span>
          <p className="text-xs font-bold mt-1 text-slate-900 dark:text-slate-100">
            {new Date(incident.detectedAt || incident.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">
            Assigned Responder
          </span>
          <p className="text-xs font-bold mt-1 text-slate-900 dark:text-slate-100">
            {incident.assignedTo || 'Unassigned'}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">Resolved At</span>
          <p className="text-xs font-bold mt-1 text-slate-900 dark:text-slate-100">
            {incident.resolvedAt
              ? new Date(incident.resolvedAt).toLocaleTimeString()
              : 'In Progress'}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">
            Duration / MTTR
          </span>
          <p className="text-xs font-bold mt-1 text-slate-900 dark:text-slate-100">
            {incident.mttrSeconds ? `${incident.mttrSeconds}s` : 'Active Outage'}
          </p>
        </div>
      </div>

      {/* Impact Panel: Dependency Paths, Customer Table & Correlation Explainability */}
      {(incident.probableOriginReason ||
        (incident.impactedServices && incident.impactedServices.length > 0) ||
        (incident.affectedCustomers && incident.affectedCustomers.length > 0) ||
        (incident.correlationDecisions && incident.correlationDecisions.length > 0) ||
        (incident.impactScore ?? 0) > 0 ||
        (incident.suppressedAlertCount ?? 0) > 0) && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center">
                <Flame className="w-4 h-4 mr-2 text-amber-500" />
                Impact &amp; Correlation Panel
              </h3>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                Score {incident.impactScore ?? 0}
              </span>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                {incident.impactCount ?? incident.impactedServices?.length ?? 0} services
              </span>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
                {incident.affectedCustomerCount ?? incident.affectedCustomers?.length ?? 0}{' '}
                customers
              </span>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                {incident.suppressedAlertCount ?? 0} alerts avoided
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCreateStatusPageDraft}
                disabled={creatingDraft}
                className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                {creatingDraft ? 'Preparing Draft...' : 'Pre-fill Status Page Draft'}
              </button>
              <Link
                to={`${ROUTES.DEPENDENCIES}?at=${encodeURIComponent(
                  new Date(incident.detectedAt || incident.createdAt).toISOString()
                )}${incident.serviceId ? `&focus=${incident.serviceId}` : ''}`}
                className="inline-flex items-center text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Replay Dependency Map at Incident Time <ExternalLink className="w-3.5 h-3.5 ml-1" />
              </Link>
            </div>
          </div>

          {draftStatusMsg && (
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300">
              {draftStatusMsg}
            </div>
          )}

          {incident.probableOriginReason && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs">
              <span className="font-bold text-amber-800 dark:text-amber-300">
                Probable Origin: {incident.probableOriginReason.serviceName}
              </span>
              <p className="text-amber-700 dark:text-amber-400 mt-0.5">
                {incident.probableOriginReason.reasoning}
              </p>
            </div>
          )}

          {Array.isArray(incident.links) && incident.links.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Suspected Changes &amp; Linked Resources
              </p>
              <div className="space-y-2">
                {incident.links.map((lnk) => (
                  <div
                    key={lnk.id}
                    className="p-3 rounded-xl border border-violet-200 dark:border-violet-800/60 bg-violet-50/50 dark:bg-violet-950/20 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant={lnk.type === 'SUSPECTED_CHANGE' ? 'warning' : 'default'}>
                          {lnk.metadata?.label || lnk.type}
                        </Badge>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {lnk.title}
                        </span>
                      </div>
                      {lnk.metadata?.note && (
                        <p className="text-slate-500 mt-1">{lnk.metadata.note}</p>
                      )}
                    </div>
                    {lnk.deploymentId ? (
                      <Link
                        to={`/deployments/${lnk.deploymentId}`}
                        className="text-violet-600 font-semibold hover:underline flex items-center gap-1 shrink-0 ml-3"
                      >
                        Inspect <ExternalLink className="w-3 h-3" />
                      </Link>
                    ) : lnk.url ? (
                      <a
                        href={lnk.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-violet-600 font-semibold hover:underline flex items-center gap-1 shrink-0 ml-3"
                      >
                        Open <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(incident.impactedServices) && incident.impactedServices.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Impacted Upstream Services
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {incident.impactedServices.map((imp) => (
                  <div
                    key={imp.serviceId}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {imp.name}
                      </span>
                      <div className="flex items-center space-x-1.5">
                        <Badge variant={imp.strength === 'HARD' ? 'danger' : 'warning'}>
                          {imp.strength}
                        </Badge>
                        <Badge variant="secondary">{imp.criticality}</Badge>
                        <span className="text-[10px] text-slate-400">depth {imp.depth}</span>
                      </div>
                    </div>
                    {(Array.isArray(imp.pathNames) && imp.pathNames.length > 0) ||
                    (Array.isArray(imp.path) && imp.path.length > 0) ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 truncate">
                        Path:{' '}
                        {Array.isArray(imp.pathNames) && imp.pathNames.length > 0
                          ? imp.pathNames.join(' → ')
                          : imp.path
                              .map((e) =>
                                typeof e === 'string'
                                  ? e
                                  : `${e.fromServiceName} → ${e.toServiceName}`
                              )
                              .join(' → ')}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(incident.affectedCustomers) && incident.affectedCustomers.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Affected Customers (Ranked by Impact)
              </p>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Customer</th>
                      <th className="px-3 py-2 font-semibold">Tier</th>
                      <th className="px-3 py-2 font-semibold">External ID</th>
                      <th className="px-3 py-2 font-semibold">Impacted Services</th>
                      <th className="px-3 py-2 font-semibold text-right">Impact Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {incident.affectedCustomers.map((cust) => (
                      <tr
                        key={cust.customerId}
                        className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                      >
                        <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">
                          {cust.name}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              cust.tier === 'ENTERPRISE' || cust.tier === 'VIP'
                                ? 'danger'
                                : 'secondary'
                            }
                          >
                            {cust.tier}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-slate-500">{cust.externalId || '—'}</td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          {(cust.matchedServices || [])
                            .map((ms) => `${ms.serviceName} (w:${ms.weight})`)
                            .join(', ')}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {cust.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {Array.isArray(incident.correlationDecisions) &&
            incident.correlationDecisions.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Correlation &amp; Suppression Decisions
                </p>
                <div className="space-y-1.5">
                  {incident.correlationDecisions.map((dec, idx) => (
                    <div
                      key={`${dec.serviceId}-${idx}`}
                      className="p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="text-emerald-900 dark:text-emerald-200 font-medium">
                        {dec.decision}
                      </span>
                      <span className="text-[10px] text-emerald-700 dark:text-emerald-400 shrink-0">
                        {dec.serviceName}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>
      )}

      {/* Guided Runbooks & Live Checklist */}
      <IncidentRunbooksPanel
        incidentId={incidentId}
        suggestedRunbooks={incidentData?.suggestedRunbooks || []}
        onTimelineUpdated={refetch}
      />

      {/* AI Investigation Copilot & Plain Evidence Pack */}
      <IncidentCopilotPanel incidentId={incidentId} />

      {/* Main 2-Col Grid: Timeline & Investigation Comments */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Timeline Events (2 Cols) */}
        <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-200 dark:border-slate-800 flex items-center">
            <Clock className="w-4 h-4 mr-2 text-indigo-500" /> Incident Timeline & Event Log
          </h3>

          <div className="space-y-4 relative pl-4 border-l-2 border-slate-200 dark:border-slate-800">
            {(incident.events || []).length === 0 ? (
              <p className="text-xs text-slate-400">No events logged yet.</p>
            ) : (
              incident.events.map((evt) => (
                <div key={evt.id} className="relative">
                  <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-indigo-500 ring-4 ring-white dark:ring-slate-900" />
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {evt.type}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(evt.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    {evt.description}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Column: Responder Assignment & Discussion Comments (1 Col) */}
        <div className="space-y-6">
          {/* Assignment Box */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center">
              <UserPlus className="w-4 h-4 mr-1.5 text-indigo-500" /> Assign Incident
            </h4>
            <form onSubmit={handleAssign} className="flex items-center space-x-2">
              <input
                type="text"
                placeholder="Assignee (email or name)..."
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isAssigning || !assignee.trim()}
              >
                Assign
              </Button>
            </form>
          </div>

          {/* Comments & Notes */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col h-80">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider pb-2 border-b border-slate-200 dark:border-slate-800 flex items-center">
              <MessageSquare className="w-4 h-4 mr-1.5 text-indigo-500" /> Investigation Notes
            </h4>

            {/* Comment list */}
            <div className="flex-1 overflow-y-auto space-y-2.5 py-3 pr-1">
              {(incident.comments || []).length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">No comments posted yet.</p>
              ) : (
                incident.comments.map((comment) => (
                  <div
                    key={comment.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {comment.user?.name || 'Engineer'}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(comment.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{comment.content}</p>
                  </div>
                ))
              )}
            </div>

            {/* Add comment input */}
            <form
              onSubmit={handleAddComment}
              className="flex items-center space-x-2 pt-2 border-t border-slate-200 dark:border-slate-800"
            >
              <input
                type="text"
                placeholder="Write an investigation note..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isPostingComment || !commentText.trim()}
              >
                <Send className="w-3.5 h-3.5" />
              </Button>
            </form>
          </div>
        </div>
      </div>

      {/* Correlated OpenTelemetry Traces & Logs */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-indigo-500" />
            Correlated Traces &amp; Error Logs
          </h4>
          <Link to={ROUTES.LOGS} className="text-xs text-indigo-600 hover:underline">
            Open Logs Explorer
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h5 className="text-xs font-semibold text-slate-500 uppercase">
              Correlated Traces ({telemetry.correlatedTraces?.length || 0})
            </h5>
            {(telemetry.correlatedTraces || []).length === 0 ? (
              <p className="text-xs text-slate-400">
                No correlated traces in this incident window.
              </p>
            ) : (
              telemetry.correlatedTraces.slice(0, 6).map((t) => (
                <Link
                  key={t.traceId}
                  to={`/traces/${t.traceId}`}
                  className="block p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-indigo-600">{t.rootSpanName}</span>
                    <Badge variant={t.errorCount > 0 ? 'danger' : 'success'}>
                      {t.errorCount > 0 ? `${t.errorCount} errors` : 'OK'} • {t.durationMs}ms
                    </Badge>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                    {t.traceId} • {t.services?.join(', ')}
                  </div>
                </Link>
              ))
            )}
          </div>

          <div className="space-y-2">
            <h5 className="text-xs font-semibold text-slate-500 uppercase">
              Correlated Logs ({telemetry.correlatedLogs?.length || 0})
            </h5>
            {(telemetry.correlatedLogs || []).length === 0 ? (
              <p className="text-xs text-slate-400">No correlated logs in this incident window.</p>
            ) : (
              telemetry.correlatedLogs.slice(0, 8).map((l, idx) => (
                <div
                  key={l.id || idx}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 font-mono text-[11px]"
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="font-semibold text-rose-600">
                      {l.level} • {l.serviceName}
                    </span>
                    {l.traceId && (
                      <Link to={`/traces/${l.traceId}`} className="text-indigo-600 hover:underline">
                        trace:{l.traceId.slice(0, 8)}
                      </Link>
                    )}
                  </div>
                  <div className="text-slate-700 dark:text-slate-300 break-all">{l.message}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <IncidentReplayPanel incident={incident} />
    </div>
  );
}

export default IncidentDetailsPage;
