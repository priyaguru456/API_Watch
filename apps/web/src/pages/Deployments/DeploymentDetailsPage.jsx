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
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useDeployment } from '../../hooks/useDeployments.js';
import { ROUTES } from '../../constants/routes.js';

function formatDelta(val, unit = '', invertGood = false) {
  if (val === null || val === undefined) return 'N/A';
  const sign = val > 0 ? '+' : '';
  const isGood = invertGood ? val <= 0 : val >= 0;
  return (
    <span className={val === 0 ? 'text-slate-500' : isGood ? 'text-emerald-600' : 'text-rose-600'}>
      {sign}
      {val}
      {unit}
    </span>
  );
}

export function DeploymentDetailsPage() {
  const { deploymentId } = useParams();
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [warmupMinutes, setWarmupMinutes] = useState(5);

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
        <p className="text-sm text-slate-500">Deployment not found.</p>
        <Link
          to={ROUTES.DEPLOYMENTS}
          className="text-xs text-violet-600 font-semibold hover:underline"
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
          className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back to Deployments
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <GitCommit className="w-5 h-5 text-violet-500" />
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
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
                {deployment.status}
              </Badge>
              {deployment.isRollback && (
                <Badge variant="danger">
                  <RotateCcw className="w-3 h-3 mr-1 inline" /> Rollback
                </Badge>
              )}
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                {deployment.environment}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <span>Source: {deployment.source}</span>
              {deployment.commitSha && (
                <span className="font-mono">SHA: {deployment.commitSha}</span>
              )}
              {deployment.branch && <span>Branch: {deployment.branch}</span>}
              {deployment.author && <span>Author: {deployment.author}</span>}
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {new Date(deployment.startedAt).toLocaleString()}
              </span>
            </div>
          </div>

          {deployment.url && (
            <a
              href={deployment.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-violet-600 hover:underline"
            >
              View in {deployment.source} <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Before / After Metrics Comparison */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Before / After Impact Comparison
            </h2>
            <p className="text-xs text-slate-500">
              Equal-length {windowMinutes}m windows before and after deployment (excluding{' '}
              {warmupMinutes}m warmup).
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-slate-500">Window:</label>
            <select
              value={windowMinutes}
              onChange={(e) => setWindowMinutes(Number(e.target.value))}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value={15}>15m</option>
              <option value={30}>30m</option>
              <option value={60}>60m</option>
              <option value={180}>3h</option>
            </select>
            <label className="text-slate-500 ml-2">Warmup:</label>
            <select
              value={warmupMinutes}
              onChange={(e) => setWarmupMinutes(Number(e.target.value))}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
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
                : 'bg-slate-50 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300'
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
              before:
                comparison?.before?.availability !== null
                  ? `${comparison?.before?.availability}%`
                  : 'N/A',
              after:
                comparison?.after?.availability !== null
                  ? `${comparison?.after?.availability}%`
                  : 'N/A',
              delta: formatDelta(comparison?.deltas?.availabilityDelta, '%', false),
            },
            {
              label: 'Error Rate',
              before:
                comparison?.before?.errorRate !== null
                  ? `${comparison?.before?.errorRate}%`
                  : 'N/A',
              after:
                comparison?.after?.errorRate !== null ? `${comparison?.after?.errorRate}%` : 'N/A',
              delta: formatDelta(comparison?.deltas?.errorRateDelta, '%', true),
            },
            {
              label: 'P95 Latency',
              before: comparison?.before?.p95Ms !== null ? `${comparison?.before?.p95Ms}ms` : 'N/A',
              after: comparison?.after?.p95Ms !== null ? `${comparison?.after?.p95Ms}ms` : 'N/A',
              delta: formatDelta(comparison?.deltas?.p95DeltaMs, 'ms', true),
            },
            {
              label: 'P99 Latency',
              before: comparison?.before?.p99Ms !== null ? `${comparison?.before?.p99Ms}ms` : 'N/A',
              after: comparison?.after?.p99Ms !== null ? `${comparison?.after?.p99Ms}ms` : 'N/A',
              delta: formatDelta(comparison?.deltas?.p99DeltaMs, 'ms', true),
            },
          ].map((metric) => (
            <div
              key={metric.label}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-1"
            >
              <div className="text-xs font-semibold text-slate-500">{metric.label}</div>
              <div className="text-lg font-bold">{metric.delta}</div>
              <div className="text-[11px] text-slate-500">
                Before: {metric.before} → After: {metric.after}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Deploy Gate Audit & Signed Proof */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Shield className="w-4 h-4 text-violet-500" />
          Deploy Gate Audit & Signed Proof
        </h2>

        {deployment.gateProof ? (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant={deployment.gateProof.verified ? 'success' : 'warning'}>
                {deployment.gateProof.verified ? 'HMAC VERIFIED' : 'PROOF EXPIRED AT ATTACH'}
              </Badge>
              <span className="font-mono text-slate-500">
                sig: {String(deployment.gateProof.signature || '').slice(0, 18)}...
              </span>
            </div>
            {deployment.gateProof.payload && (
              <div className="text-slate-500">
                Verdict: <strong>{deployment.gateProof.payload.decision}</strong> • Issued:{' '}
                {new Date(deployment.gateProof.payload.issuedAt).toLocaleString()}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No signed deploy gate proof attached to this deployment.
          </p>
        )}

        {gateDecisions.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Audited Decisions ({gateDecisions.length})
            </div>
            {gateDecisions.map((gd) => (
              <div
                key={gd.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-xs flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      gd.decision === 'ALLOW'
                        ? 'success'
                        : gd.decision === 'WARN'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {gd.decision}
                  </Badge>
                  {gd.overridden && <Badge variant="info">OVERRIDDEN</Badge>}
                  {gd.dryRun && <Badge variant="warning">DRY-RUN</Badge>}
                  <span className="text-slate-600 dark:text-slate-300">
                    {Array.isArray(gd.reasons) && gd.reasons.length > 0
                      ? gd.reasons.map((r) => r.code).join(', ')
                      : 'All checks passed'}
                  </span>
                </div>
                <span className="text-slate-400">{new Date(gd.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}

        {gateOverrides.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Service Overrides ({gateOverrides.length})
            </div>
            {gateOverrides.map((ovr) => (
              <div
                key={ovr.id}
                className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 text-xs flex items-center justify-between gap-2"
              >
                <span>
                  <strong>{ovr.reason}</strong> — by {ovr.createdByEmail || ovr.createdByRole}
                </span>
                <span className="text-slate-500">
                  exp {new Date(ovr.expiresAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Linked Incidents */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-500" />
          Linked Incidents (Suspected Changes)
        </h2>
        {linkedIncidents.length === 0 ? (
          <p className="text-xs text-slate-500">No incidents correlated with this deployment.</p>
        ) : (
          <div className="space-y-2">
            {linkedIncidents.map((inc) => (
              <Link
                key={inc.id}
                to={`/incidents/${inc.id}`}
                className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs transition-colors"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {inc.title}
                  </div>
                  <div className="text-slate-500 mt-0.5">{inc.linkTitle}</div>
                </div>
                <Badge variant={inc.status === 'RESOLVED' ? 'success' : 'danger'}>
                  {inc.status}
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
