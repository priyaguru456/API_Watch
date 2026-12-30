import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileText,
  Plus,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { postmortemsApi } from '../../services/postmortems.api.js';
import { insightsApi } from '../../services/insights.api.js';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { formatSeverity, formatStatus } from '../../utils/formatters.js';

export function PostmortemsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('');
  const [creatingFor, setCreatingFor] = useState(null);

  const {
    data: pmData,
    isLoading,
    isError: pmError,
    error: pmErrObj,
    refetch,
  } = useQuery({
    queryKey: ['postmortems', statusFilter],
    queryFn: async () => {
      const res = await postmortemsApi.list(statusFilter ? { status: statusFilter } : {});
      return res.data?.postmortems || res.postmortems || [];
    },
  });

  const { data: recurringData } = useQuery({
    queryKey: ['insights-recurring-coverage'],
    queryFn: async () => {
      const res = await insightsApi.getRecurringFailures({ windowDays: 30 });
      return res.data || res;
    },
  });

  const postmortems = pmData || [];
  const missingSev12 = recurringData?.sev12Coverage?.missingIncidents || [];

  const handleQuickCreate = async (incidentId, generateAiDraft = false) => {
    setCreatingFor(incidentId);
    try {
      const res = await postmortemsApi.create({
        incidentIds: [incidentId],
        autoAssembleTimeline: true,
        generateAiDraft,
      });
      const pm = res.data?.postmortem || res.postmortem;
      if (pm?.id) {
        navigate(`/postmortems/${pm.id}`);
      } else {
        refetch();
      }
    } catch (_err) {
      // handled by apiClient
    } finally {
      setCreatingFor(null);
    }
  };

  const statusBadgeVariant = (status) => {
    if (status === 'PUBLISHED') return 'success';
    if (status === 'IN_REVIEW') return 'warning';
    return 'neutral';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-white flex items-center gap-2">
            <FileText className="h-6 w-6 text-orange-500" />
            Postmortems & Learning
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            Blameless incident reviews, 5 Whys root cause analysis, and tracked follow-up action
            items.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {[
            { value: '', label: 'All' },
            { value: 'DRAFT', label: 'Draft' },
            { value: 'IN_REVIEW', label: 'In Review' },
            { value: 'PUBLISHED', label: 'Published' },
          ].map((st) => (
            <button
              key={st.value || 'ALL'}
              onClick={() => setStatusFilter(st.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === st.value
                  ? 'bg-orange-600 text-white'
                  : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* SEV1/SEV2 incidents needing postmortems */}
      {missingSev12.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                Critical &amp; High Incidents Without a Postmortem ({missingSev12.length})
              </h2>
            </div>
            <span className="text-xs text-amber-700 dark:text-amber-300">
              Coverage: {recurringData?.sev12Coverage?.coveragePct ?? 100}%
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {missingSev12.slice(0, 6).map((inc) => (
              <div
                key={inc.id}
                className="flex items-center justify-between gap-3 bg-white dark:bg-stone-900 p-3 rounded-lg border border-amber-200/70 dark:border-stone-800"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant="danger">{formatSeverity(inc.severity)}</Badge>
                    <Link
                      to={`/incidents/${inc.id}`}
                      className="text-xs font-semibold text-stone-900 dark:text-white truncate hover:underline"
                    >
                      {inc.title}
                    </Link>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    {inc.serviceName || 'Unknown service'} •{' '}
                    {new Date(inc.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={creatingFor === inc.id}
                    onClick={() => handleQuickCreate(inc.id, false)}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Create
                  </Button>
                  <Button
                    size="sm"
                    disabled={creatingFor === inc.id}
                    onClick={() => handleQuickCreate(inc.id, true)}
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1" />
                    AI Draft
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Postmortems List */}
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : pmError ? (
        <ErrorState title="Failed to load postmortems" error={pmErrObj} onRetry={refetch} />
      ) : postmortems.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No postmortems found yet"
          description='Open any SEV1/SEV2 incident and click "Create Postmortem" to assemble a timeline automatically.'
          action={
            <Link
              to="/incidents"
              className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium bg-orange-600 hover:bg-orange-700 text-white transition-colors"
            >
              View Incidents
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {postmortems.map((pm) => {
            const actionCount = pm.actionItems?.length || 0;
            const doneCount = (pm.actionItems || []).filter((a) => a.status === 'DONE').length;
            return (
              <Link
                key={pm.id}
                to={`/postmortems/${pm.id}`}
                className="block rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 hover:border-orange-400 dark:hover:border-orange-600 transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={statusBadgeVariant(pm.status)}>
                        {formatStatus(pm.status)}
                      </Badge>
                      {pm.severity && <Badge variant="danger">{formatSeverity(pm.severity)}</Badge>}
                      {pm.aiDrafted && (
                        <Badge variant="info">
                          <Sparkles className="h-3 w-3 mr-1 inline" />
                          AI Drafted
                        </Badge>
                      )}
                      {pm.publicApproved && pm.publicEnabled && (
                        <Badge variant="success">Public Status Page</Badge>
                      )}
                      <h3 className="text-sm font-bold text-stone-900 dark:text-white truncate">
                        {pm.title}
                      </h3>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-1">
                      {pm.summary || 'No summary yet.'}
                    </p>
                    <div className="flex items-center gap-4 text-[11px] text-stone-500 pt-1">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {new Date(pm.createdAt).toLocaleDateString()}
                      </span>
                      <span className="flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        Action Items: {doneCount}/{actionCount}
                      </span>
                      <span>Reviewers: {pm.reviewers?.length || 0}</span>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-stone-400 shrink-0 mt-1" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default PostmortemsPage;
