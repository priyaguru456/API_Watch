import { prisma } from '@apiwatch/db';

function computeMedian(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return Math.round(sorted[mid]);
}

export async function getRunbookAnalytics({ db = prisma, organizationId, now = new Date() }) {
  const [runbooks, sessions, incidents] = await Promise.all([
    db.runbook.findMany({ where: { organizationId, isTemplate: false } }),
    db.runbookSession.findMany({ where: { organizationId } }),
    db.incident.findMany({ where: { organizationId } }),
  ]);

  const totalSessions = sessions.length;
  const completedSessions = sessions.filter((s) => s.status === 'COMPLETED').length;
  const abandonedSessions = sessions.filter((s) => s.status === 'ABANDONED').length;
  const inProgressSessions = sessions.filter((s) => s.status === 'IN_PROGRESS').length;
  const completionRate =
    totalSessions > 0 ? Number(((completedSessions / totalSessions) * 100).toFixed(1)) : 0;

  // Step durations aggregated across sessions
  const stepDurationsMap = new Map();
  for (const session of sessions) {
    const states = Array.isArray(session.stepStates) ? session.stepStates : [];
    for (const st of states) {
      if (typeof st.durationSeconds === 'number' && st.durationSeconds >= 0) {
        const key = `${st.stepKey || st.stepId}::${st.title || st.stepKey}`;
        if (!stepDurationsMap.has(key)) {
          stepDurationsMap.set(key, {
            stepKey: st.stepKey || st.stepId,
            title: st.title || st.stepKey,
            type: st.type || 'MANUAL',
            durations: [],
          });
        }
        stepDurationsMap.get(key).durations.push(st.durationSeconds);
      }
    }
  }

  const stepDurations = [...stepDurationsMap.values()]
    .map((entry) => ({
      stepKey: entry.stepKey,
      title: entry.title,
      type: entry.type,
      sampleCount: entry.durations.length,
      avgDurationSeconds: Math.round(
        entry.durations.reduce((sum, d) => sum + d, 0) / entry.durations.length
      ),
      medianDurationSeconds: computeMedian(entry.durations),
    }))
    .sort((a, b) => (b.medianDurationSeconds || 0) - (a.medianDurationSeconds || 0));

  // Per-runbook usage & completion
  const sessionsByRunbook = new Map();
  for (const s of sessions) {
    if (!sessionsByRunbook.has(s.runbookId)) sessionsByRunbook.set(s.runbookId, []);
    sessionsByRunbook.get(s.runbookId).push(s);
  }

  const runbookUsage = runbooks.map((rb) => {
    const rbSessions = sessionsByRunbook.get(rb.id) || [];
    const rbCompleted = rbSessions.filter((s) => s.status === 'COMPLETED').length;
    const durations = rbSessions
      .map((s) => s.durationSeconds)
      .filter((d) => typeof d === 'number' && d >= 0);

    return {
      runbookId: rb.id,
      title: rb.title,
      status: rb.status,
      sessionCount: rbSessions.length,
      completedCount: rbCompleted,
      completionRate:
        rbSessions.length > 0 ? Number(((rbCompleted / rbSessions.length) * 100).toFixed(1)) : 0,
      medianSessionDurationSeconds: computeMedian(durations),
      lastUsedAt: rb.lastUsedAt,
    };
  });

  // Median recovery time with vs without a runbook (observational counts only, no causal claims)
  const incidentIdsWithRunbook = new Set(sessions.map((s) => s.incidentId));
  const resolvedWithRunbook = [];
  const resolvedWithoutRunbook = [];

  for (const inc of incidents) {
    if (inc.status !== 'RESOLVED') continue;
    const mttr =
      typeof inc.mttrSeconds === 'number'
        ? inc.mttrSeconds
        : inc.resolvedAt && inc.startedAt
          ? Math.max(
              0,
              Math.round(
                (new Date(inc.resolvedAt).getTime() - new Date(inc.startedAt).getTime()) / 1000
              )
            )
          : null;
    if (mttr === null) continue;

    if (incidentIdsWithRunbook.has(inc.id)) {
      resolvedWithRunbook.push(mttr);
    } else {
      resolvedWithoutRunbook.push(mttr);
    }
  }

  // Stale runbook detection
  const nowMs = now.getTime();
  const staleRunbooks = [];
  for (const rb of runbooks) {
    if (rb.status === 'ARCHIVED') continue;
    const thresholdDays = rb.staleAfterDays || 90;
    const referenceDate = rb.lastVerifiedAt || rb.publishedAt || rb.updatedAt || rb.createdAt;
    const ageDays = Math.floor((nowMs - new Date(referenceDate).getTime()) / (1000 * 60 * 60 * 24));
    if (ageDays >= thresholdDays) {
      staleRunbooks.push({
        runbookId: rb.id,
        title: rb.title,
        status: rb.status,
        lastVerifiedAt: rb.lastVerifiedAt,
        lastUsedAt: rb.lastUsedAt,
        staleAfterDays: thresholdDays,
        daysSinceVerified: ageDays,
        reason: rb.lastVerifiedAt
          ? `Not verified in ${ageDays} days (threshold: ${thresholdDays}d)`
          : `Never verified (${ageDays} days since update/publish)`,
      });
    }
  }

  return {
    summary: {
      totalRunbooks: runbooks.length,
      publishedRunbooks: runbooks.filter((r) => r.status === 'PUBLISHED').length,
      unreviewedAiDrafts: runbooks.filter((r) => r.aiDrafted && !r.aiReviewed).length,
      totalSessions,
      completedSessions,
      abandonedSessions,
      inProgressSessions,
      completionRate,
      staleCount: staleRunbooks.length,
    },
    recoveryComparison: {
      note: 'Observational counts and median recovery times only; no causal claim is implied.',
      withRunbook: {
        incidentCount: resolvedWithRunbook.length,
        medianMttrSeconds: computeMedian(resolvedWithRunbook),
      },
      withoutRunbook: {
        incidentCount: resolvedWithoutRunbook.length,
        medianMttrSeconds: computeMedian(resolvedWithoutRunbook),
      },
    },
    runbookUsage,
    stepDurations,
    staleRunbooks,
  };
}
