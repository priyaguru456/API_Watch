/**
 * Incident Details Page
 * Comprehensive incident diagnostic room with status lifecycle controls,
 * assignment, timeline event stream, and investigation discussion comments.
 */
import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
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
import { useAuth } from '../../hooks/useAuth.js';
import { ROUTES } from '../../constants/routes.js';

export function IncidentDetailsPage() {
  const { incidentId } = useParams();
  const { user } = useAuth();
  const { data: incidentData, isLoading, refetch } = useIncident(incidentId);

  const [commentText, setCommentText] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const incident = incidentData?.incident || incidentData;

  const handleUpdateStatus = async (newStatus) => {
    setActionLoading(true);
    try {
      await incidentsApi.updateStatus(incidentId, newStatus, {
        comment: `Operator transitioned status to ${newStatus}`,
        rootCause: newStatus === 'RESOLVED' ? 'Service recovered; SLA verified.' : undefined,
      });
      refetch();
    } catch (_err) {}
    finally {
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
    } catch (_err) {}
    finally {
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
    } catch (_err) {}
    finally {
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
        <Link to={ROUTES.INCIDENTS} className="text-xs text-indigo-600 font-semibold hover:underline">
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

      {/* Metric Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">Started At</span>
          <p className="text-xs font-bold mt-1 text-slate-900 dark:text-slate-100">
            {new Date(incident.detectedAt || incident.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">Assigned Responder</span>
          <p className="text-xs font-bold mt-1 text-slate-900 dark:text-slate-100">
            {incident.assignedTo || 'Unassigned'}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">Resolved At</span>
          <p className="text-xs font-bold mt-1 text-slate-900 dark:text-slate-100">
            {incident.resolvedAt ? new Date(incident.resolvedAt).toLocaleTimeString() : 'In Progress'}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-semibold text-slate-400 uppercase">Duration / MTTR</span>
          <p className="text-xs font-bold mt-1 text-slate-900 dark:text-slate-100">
            {incident.mttrSeconds ? `${incident.mttrSeconds}s` : 'Active Outage'}
          </p>
        </div>
      </div>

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
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{evt.type}</span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(evt.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{evt.description}</p>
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
              <Button type="submit" variant="primary" size="sm" disabled={isAssigning || !assignee.trim()}>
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
            <form onSubmit={handleAddComment} className="flex items-center space-x-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <input
                type="text"
                placeholder="Write an investigation note..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <Button type="submit" variant="primary" size="sm" disabled={isPostingComment || !commentText.trim()}>
                <Send className="w-3.5 h-3.5" />
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default IncidentDetailsPage;
