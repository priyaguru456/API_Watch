import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  Flame,
  Info,
  Mail,
  Send,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { insightsApi } from '../../services/insights.api.js';
import { postmortemsApi } from '../../services/postmortems.api.js';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { formatSeverity, formatStatus } from '../../utils/formatters.js';

const SCORE_WEIGHT_LABELS = {
  sloCompliance: 'Reliability Target',
  incidentFrequency: 'Incident Frequency',
  mttr: 'Recovery Time',
  errorBudgetBurn: 'Budget Usage',
  openCriticalActions: 'Open Action Items',
};

export function InsightsPage() {
  const [windowDays, setWindowDays] = useState(30);
  const [showFormula, setShowFormula] = useState(false);
  const [digestStatus, setDigestStatus] = useState('');
  const [reminderStatus, setReminderStatus] = useState('');

  const { data: scoresData, isLoading: loadingScores } = useQuery({
    queryKey: ['insights-scores', windowDays],
    queryFn: async () => {
      const res = await insightsApi.getReliabilityScores({ windowDays });
      return res.data || res;
    },
  });

  const { data: recurringData, isLoading: loadingRecurring } = useQuery({
    queryKey: ['insights-recurring', windowDays],
    queryFn: async () => {
      const res = await insightsApi.getRecurringFailures({ windowDays });
      return res.data || res;
    },
  });

  const { data: actionStatsData, refetch: refetchActions } = useQuery({
    queryKey: ['insights-action-stats'],
    queryFn: async () => {
      const res = await insightsApi.getActionItemStats();
      return (res.data || res).stats;
    },
  });

  const { data: digestData, refetch: refetchDigest } = useQuery({
    queryKey: ['insights-weekly-digest'],
    queryFn: async () => {
      const res = await insightsApi.getWeeklyDigest();
      return res.data || res;
    },
  });

  const handleSendDigest = async () => {
    setDigestStatus('Sending...');
    try {
      const res = await insightsApi.sendWeeklyDigest();
      const d = res.data || res;
      setDigestStatus(
        `Digest sent (Email channels: ${d.emailSentCount}, Slack channels: ${d.slackSentCount})`
      );
      refetchDigest();
    } catch {
      setDigestStatus('Failed to send digest');
    }
  };

  const handleRemindOverdue = async () => {
    setReminderStatus('Sending reminders...');
    try {
      const res = await postmortemsApi.remindOverdue();
      const d = res.data || res;
      setReminderStatus(`Sent ${d.remindedCount || 0} overdue reminder(s)`);
      refetchActions();
    } catch {
      setReminderStatus('Failed to send reminders');
    }
  };

  const services = scoresData?.services || [];
  const formula = scoresData?.formula;
  const repeatOffenders = recurringData?.repeatOffenders || [];
  const topRisks = recurringData?.topReliabilityRisks || [];
  const clusters = recurringData?.clusters || [];
  const sev12Coverage = recurringData?.sev12Coverage;
  const digest = digestData?.digest;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-orange-500" />
            Reliability Insights & Learning
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            Service reliability scores, recurring failure clusters, action item completion, and
            weekly digests.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setWindowDays(d)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                windowDays === d
                  ? 'bg-orange-600 text-white'
                  : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300'
              }`}
            >
              {d}d
            </button>
          ))}
          <Button size="sm" variant="secondary" onClick={() => setShowFormula((v) => !v)}>
            <Info className="h-3.5 w-3.5 mr-1" />
            Score Formula
          </Button>
        </div>
      </div>

      {/* Documented Score Formula */}
      {showFormula && formula && (
        <div className="rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50/70 dark:bg-orange-950/30 p-4 space-y-2 text-xs">
          <h3 className="font-bold text-orange-900 dark:text-orange-200">
            Reliability Score Formula (v{formula.version})
          </h3>
          <p className="text-orange-800 dark:text-orange-300">{formula.description}</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
            {Object.entries(formula.weights).map(([k, w]) => (
              <div
                key={k}
                className="bg-white dark:bg-stone-900 p-2 rounded-lg border border-orange-100 dark:border-stone-800"
              >
                <div className="font-semibold text-stone-700 dark:text-stone-200">
                  {SCORE_WEIGHT_LABELS[k] || k}
                </div>
                <div className="text-orange-600 font-bold">{Math.round(w * 100)}%</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
          <p className="text-xs text-stone-500">Critical &amp; Major Review Coverage</p>
          <p className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
            {sev12Coverage ? `${sev12Coverage.coveragePct}%` : '—'}
          </p>
          <p className="text-[11px] text-stone-500 mt-1">
            {sev12Coverage
              ? `${sev12Coverage.covered}/${sev12Coverage.total} incidents covered`
              : ''}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
          <p className="text-xs text-stone-500">Repeat Failure Clusters</p>
          <p className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
            {repeatOffenders.length}
          </p>
          <p className="text-[11px] text-stone-500 mt-1">
            Out of {clusters.length} total clusters ({windowDays}d)
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
          <p className="text-xs text-stone-500">Action Item Completion Rate</p>
          <p className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
            {actionStatsData ? `${actionStatsData.completionRate}%` : '—'}
          </p>
          <p className="text-[11px] text-stone-500 mt-1">
            {actionStatsData
              ? `${actionStatsData.done} done / ${actionStatsData.open + actionStatsData.inProgress} open`
              : ''}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
          <p className="text-xs text-stone-500">Overdue Action Items</p>
          <p className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">
            {actionStatsData?.overdue ?? 0}
          </p>
          <button
            onClick={handleRemindOverdue}
            className="text-[11px] text-orange-600 hover:underline mt-1 flex items-center gap-1"
          >
            <Bell className="h-3 w-3" />
            Send overdue reminders
          </button>
          {reminderStatus && (
            <p className="text-[10px] text-emerald-600 mt-0.5">{reminderStatus}</p>
          )}
        </div>
      </div>

      {/* Service Reliability Scores */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
            <Activity className="h-4 w-4 text-orange-500" />
            Service Reliability Scores
          </h2>
          <span className="text-xs text-stone-500">Sorted lowest-first to highlight risk</span>
        </div>

        {loadingScores ? (
          <Skeleton className="h-40 w-full" />
        ) : services.length === 0 ? (
          <p className="text-xs text-stone-500">No services found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 text-stone-500">
                  <th className="py-2 pr-4">Service</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2 pr-4">Trend</th>
                  <th className="py-2 pr-4">Target (30%)</th>
                  <th className="py-2 pr-4">Incidents (25%)</th>
                  <th className="py-2 pr-4" title="Mean Time to Resolve (MTTR)">
                    Recovery (20%)
                  </th>
                  <th className="py-2 pr-4">Budget (15%)</th>
                  <th className="py-2">Actions (10%)</th>
                </tr>
              </thead>
              <tbody>
                {services.map((svc) => (
                  <tr
                    key={svc.serviceId}
                    className="border-b border-stone-100 dark:border-stone-800/60"
                  >
                    <td className="py-2.5 pr-4 font-semibold">
                      <Link to={`/services/${svc.serviceId}`} className="hover:text-orange-600">
                        {svc.serviceName}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="font-bold text-sm">{svc.score}</span>{' '}
                      <Badge
                        variant={
                          svc.grade === 'A'
                            ? 'success'
                            : svc.grade === 'B' || svc.grade === 'C'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {svc.grade}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="inline-flex items-center gap-1">
                        {svc.trend === 'IMPROVING' ? (
                          <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                        ) : svc.trend === 'DECLINING' ? (
                          <TrendingDown className="h-3.5 w-3.5 text-red-500" />
                        ) : null}
                        {formatStatus(svc.trend)}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4">{svc.factors?.sloCompliance?.score}</td>
                    <td className="py-2.5 pr-4">{svc.factors?.incidentFrequency?.score}</td>
                    <td className="py-2.5 pr-4">{svc.factors?.mttr?.score}</td>
                    <td className="py-2.5 pr-4">{svc.factors?.errorBudgetBurn?.score}</td>
                    <td className="py-2.5">{svc.factors?.openCriticalActions?.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recurring Failure Analysis & Top Reliability Risks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
            <Flame className="h-4 w-4 text-red-500" />
            Repeat Offenders & Failure Clusters
          </h2>
          {loadingRecurring ? (
            <Skeleton className="h-40 w-full" />
          ) : repeatOffenders.length === 0 ? (
            <p className="text-xs text-stone-500">
              No repeat offender clusters detected in this window.
            </p>
          ) : (
            <div className="space-y-3">
              {repeatOffenders.map((cluster) => (
                <div
                  key={cluster.id}
                  className="p-3 rounded-lg border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-stone-900 dark:text-white">
                      {cluster.label}
                    </span>
                    <Badge variant="danger">{cluster.incidentCount} incidents</Badge>
                  </div>
                  <p className="text-[11px] text-stone-500">
                    Service: <strong>{cluster.serviceName}</strong> • Peak hour:{' '}
                    {String(cluster.peakHourUtc).padStart(2, '0')}:00 UTC
                    {cluster.correlatedDeployments?.length > 0
                      ? ` • Related releases: ${cluster.correlatedDeployments.length}`
                      : ''}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {cluster.supportingIncidents.map((inc) => (
                      <Link
                        key={inc.id}
                        to={`/incidents/${inc.id}`}
                        className="text-[11px] px-2 py-0.5 rounded bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 hover:border-orange-500"
                      >
                        {formatSeverity(inc.severity)} · {inc.title}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Action Item Completion by Team */}
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-orange-500" />
            Action Item Completion Rate by Team
          </h2>
          {actionStatsData?.byTeam?.length ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={actionStatsData.byTeam}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="team" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey="completionRate"
                    name="Completion %"
                    fill="#ea580c"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-stone-500">No action items recorded yet.</p>
          )}
        </div>
      </div>

      {/* Top Reliability Risks */}
      {topRisks.length > 0 && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
          <h2 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Top Reliability Risks
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {topRisks.slice(0, 4).map((risk) => (
              <div
                key={risk.id}
                className="p-3 rounded-lg border border-stone-100 dark:border-stone-800 flex items-center justify-between"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{risk.label}</p>
                  <p className="text-[11px] text-stone-500">
                    {risk.serviceName} • {risk.incidentCount} incident(s)
                  </p>
                </div>
                <Badge variant="warning">Risk {risk.riskScore}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Weekly Insights Digest */}
      {digest && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
                <Mail className="h-4 w-4 text-orange-500" />
                Weekly Insights Digest (Email & Slack)
              </h2>
              <p className="text-xs text-stone-500">
                {new Date(digest.periodStart).toLocaleDateString()} –{' '}
                {new Date(digest.periodEnd).toLocaleDateString()}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {digestStatus && <span className="text-xs text-emerald-600">{digestStatus}</span>}
              <Button size="sm" onClick={handleSendDigest}>
                <Send className="h-3.5 w-3.5 mr-1" />
                Send Digest Now
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/40 space-y-1.5">
              <h3 className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Improvements
              </h3>
              <ul className="list-disc ml-4 space-y-1 text-stone-700 dark:text-stone-300">
                {digest.improvements.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="p-3 rounded-lg bg-red-50/70 dark:bg-red-950/20 border border-red-200/70 dark:border-red-900/40 space-y-1.5">
              <h3 className="font-bold text-red-800 dark:text-red-300 flex items-center gap-1">
                <TrendingDown className="h-3.5 w-3.5" />
                Regressions
              </h3>
              <ul className="list-disc ml-4 space-y-1 text-stone-700 dark:text-stone-300">
                {digest.regressions.length ? (
                  digest.regressions.map((item, i) => <li key={i}>{item}</li>)
                ) : (
                  <li>No regressions detected this week.</li>
                )}
              </ul>
            </div>

            <div className="p-3 rounded-lg bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200/70 dark:border-orange-900/40 space-y-1.5">
              <h3 className="font-bold text-orange-800 dark:text-orange-300 flex items-center gap-1">
                <Flame className="h-3.5 w-3.5" />
                Suggested Focus Areas
              </h3>
              <ul className="list-disc ml-4 space-y-1 text-stone-700 dark:text-stone-300">
                {digest.focusAreas.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default InsightsPage;
