import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  GitCommit,
  RotateCcw,
  ExternalLink,
  AlertTriangle,
  Info,
  Clock,
  Shield,
  ChevronDown,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useDeployment } from '../../hooks/useDeployments.js';
import { ROUTES } from '../../constants/routes.js';
import {
  formatDateTime,
  formatEnvironment,
  formatLatency,
  formatPercentage,
  formatReasonCode,
  formatRole,
  formatSource,
  formatStatus,
} from '../../utils/formatters.js';

function formatDelta(val, unit = '', invertGood = false) {
  if (val == null || !Number.isFinite(Number(val))) return '—';
  const num = Number(val);
  const sign = num > 0 ? '+' : '';
  const isGood = invertGood ? num <= 0 : num >= 0;
  return (
    <span className={num === 0 ? 'text-stone-500' : isGood ? 'text-emerald-600' : 'text-rose-600'}>
      {sign}
      {num}
      {unit}
    </span>
  );
}

export function DeploymentDetailsPage() {
  const { deploymentId } = useParams();
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [warmupMinutes, setWarmupMinutes] = useState(5);
  const [showProofDetails, setShowProofDetails] = useState(false);

  const { data, isLoading } = useDeployment(deploymentId, { windowMinutes, warmupMinutes });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const deployment = data?.deployment;
  const comparison = data?.comparison;
  const linkedIncidents = data?.linkedIncidents || [];
  const gateDecisions = data?.gateDecisions || deployment?.gateDecisions || [];
  const gateOverrides = data?.gateOverrides || [];

  if (!deployment) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-stone-500">Deployment not found.</p>
        <Link
          to={ROUTES.DEPLOYMENTS}
          className="text-xs text-amber-600 font-semibold hover:underline"
        >
          Back to Deployments
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={ROUTES.DEPLOYMENTS}
          className="text-xs font-semibold text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 flex items-center mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back to Deployments
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-stone-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <GitCommit className="w-5 h-5 text-amber-500" />
              <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-100">
                {deployment.version}
              </h1>
              <Badge
                variant={
                  deployment.status === 'SUCCEEDED'
                    ? 'success'
                    : deployment.status === 'FAILED' || deployment.status === 'ROLLED_BACK'
                      ? 'danger'
                      : 'warning'
                }
              >
                {formatStatus(deployment.status)}
              </Badge>
              {deployment.isRollback && (
                <Badge variant="danger">
                  <RotateCcw className="w-3 h-3 mr-1 inline" /> Rollback
                </Badge>
              )}
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800">
                {formatEnvironment(deployment.environment)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-stone-500">
              <span>Source: {formatSource(deployment.source)}</span>
              {deployment.commitSha && (
                <span className="font-mono" title={deployment.commitSha}>
                  Commit: {deployment.commitSha.slice(0, 7)}
                </span>
              )}
              {deployment.branch && <span>Branch: {deployment.branch}</span>}
              {deployment.author && <span>Author: {deployment.author}</span>}
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {formatDateTime(deployment.startedAt)}
              </span>
            </div>
          </div>

          {deployment.url && (
            <a
              href={deployment.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:underline"
            >
              View in {formatSource(deployment.source)} <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Before / After Metrics Comparison */}
      <div className="p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Before / After Impact Comparison
            </h2>
            <p className="text-xs text-stone-500">
              Equal-length {windowMinutes}m windows before and after deployment (excluding{' '}
              {warmupMinutes}m warmup).
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-stone-500">Window:</label>
            <select
              value={windowMinutes}
              onChange={(e) => setWindowMinutes(Number(e.target.value))}
              className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            >
              <option value={15}>15m</option>
              <option value={30}>30m</option>
              <option value={60}>60m</option>
              <option value={180}>3h</option>
            </select>
            <label className="text-stone-500 ml-2">Warmup:</label>
            <select
              value={warmupMinutes}
              onChange={(e) => setWarmupMinutes(Number(e.target.value))}
              className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            >
              <option value={0}>0m</option>
              <option value={5}>5m</option>
              <option value={10}>10m</option>
              <option value={15}>15m</option>
            </select>
          </div>
        </div>

        {comparison?.sampleSizeNote && (
          <div
            className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
              comparison.lowSampleSize
                ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                : 'bg-stone-50 dark:bg-stone-800/40 text-stone-600 dark:text-stone-300'
            }`}
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{comparison.sampleSizeNote}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: 'Availability',
              before: formatPercentage(comparison?.before?.availability),
              after: formatPercentage(comparison?.after?.availability),
              delta: formatDelta(comparison?.deltas?.availabilityDelta, '%', false),
            },
            {
              label: 'Error Rate',
              before: formatPercentage(comparison?.before?.errorRate),
              after: formatPercentage(comparison?.after?.errorRate),
              delta: formatDelta(comparison?.deltas?.errorRateDelta, '%', true),
            },
            {
              label: 'Slowest 5% (p95)',
              before: formatLatency(comparison?.before?.p95Ms),
              after: formatLatency(comparison?.after?.p95Ms),
              delta: formatDelta(comparison?.deltas?.p95DeltaMs, ' ms', true),
            },
            {
              label: 'Slowest 1% (p99)',
              before: formatLatency(comparison?.before?.p99Ms),
              after: formatLatency(comparison?.after?.p99Ms),
              delta: formatDelta(comparison?.deltas?.p99DeltaMs, ' ms', true),
            },
          ].map((metric) => (
            <div
              key={metric.label}
              className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-1"
            >
              <div className="text-xs font-semibold text-stone-500">{metric.label}</div>
              <div className="text-lg font-bold">{metric.delta}</div>
              <div className="text-[11px] text-stone-500">
                Before: {metric.before} → After: {metric.after}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Release Safety Check */}
      <div className="p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-3">
        <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <Shield className="w-4 h-4 text-amber-500" />
          Release Safety Check
        </h2>

        {deployment.gateProof ? (
          <div className="p-3 rounded-lg bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-700 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Badge variant={deployment.gateProof.verified ? 'success' : 'warning'}>
                  {deployment.gateProof.verified ? 'Verified' : 'Expired at deploy'}
                </Badge>
                {deployment.gateProof.payload && (
                  <span className="text-stone-600 dark:text-stone-300">
                    Result: <strong>{formatStatus(deployment.gateProof.payload.decision)}</strong> •{' '}
                    {formatDateTime(deployment.gateProof.payload.issuedAt)}
                  </span>
                )}
              </div>
              {deployment.gateProof.signature && (
                <button
                  type="button"
                  onClick={() => setShowProofDetails((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-stone-700 dark:hover:text-stone-300"
                >
                  Technical details
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${showProofDetails ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
            </div>
            {showProofDetails && deployment.gateProof.signature && (
              <div className="pt-2 border-t border-stone-200 dark:border-stone-700 text-[11px] text-stone-500 font-mono break-all">
                Verification signature: {deployment.gateProof.signature}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-stone-500">
            No safety check record was attached to this deployment.
          </p>
        )}

        {gateDecisions.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-stone-600 dark:text-stone-400">
              Safety Check History ({gateDecisions.length})
            </div>
            {gateDecisions.map((gd) => (
              <div
                key={gd.id}
                className="p-3 rounded-lg bg-stone-50 dark:bg-stone-800/40 text-xs flex items-center justify-between gap-2 flex-wrap"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge
                    variant={
                      gd.decision === 'ALLOW'
                        ? 'success'
                        : gd.decision === 'WARN'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {formatStatus(gd.decision)}
                  </Badge>
                  {gd.overridden && <Badge variant="info">Overridden</Badge>}
                  {gd.dryRun && <Badge variant="warning">Dry Run</Badge>}
                  <span className="text-stone-600 dark:text-stone-300">
                    {Array.isArray(gd.reasons) && gd.reasons.length > 0
                      ? gd.reasons.map((r) => r.message || formatReasonCode(r.code)).join(' · ')
                      : 'All checks passed'}
                  </span>
                </div>
                <span className="text-stone-400">{formatDateTime(gd.createdAt)}</span>
              </div>
            ))}
          </div>
        )}

        {gateOverrides.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-stone-600 dark:text-stone-400">
              Temporary Overrides ({gateOverrides.length})
            </div>
            {gateOverrides.map((ovr) => (
              <div
                key={ovr.id}
                className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 text-xs flex items-center justify-between gap-2 flex-wrap"
              >
                <span>
                  <strong>{ovr.reason}</strong> — by{' '}
                  {ovr.createdByEmail || formatRole(ovr.createdByRole)}
                </span>
                <span className="text-stone-500">Expires {formatDateTime(ovr.expiresAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Linked Incidents */}
      <div className="p-5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-3">
        <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-500" />
          Related Incidents
        </h2>
        {linkedIncidents.length === 0 ? (
          <p className="text-xs text-stone-500">No incidents linked to this deployment.</p>
        ) : (
          <div className="space-y-2">
            {linkedIncidents.map((inc) => (
              <Link
                key={inc.id}
                to={`/incidents/${inc.id}`}
                className="flex items-center justify-between p-3 rounded-lg bg-stone-50 dark:bg-stone-800/40 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs transition-colors"
              >
                <div>
                  <div className="font-semibold text-stone-900 dark:text-stone-100">
                    {inc.title}
                  </div>
                  <div className="text-stone-500 mt-0.5">{inc.linkTitle}</div>
                </div>
                <Badge variant={inc.status === 'RESOLVED' ? 'success' : 'danger'}>
                  {formatStatus(inc.status)}
                </Badge>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default DeploymentDetailsPage;
