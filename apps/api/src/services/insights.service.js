import { prisma } from '@apiwatch/db';
import {
  RELIABILITY_SCORE_FORMULA,
  computeServiceReliabilityScore,
  clusterRecurringIncidents,
} from '@apiwatch/shared';
import { getActionItemStats } from './postmortem.service.js';

function severityWeight(severity) {
  switch ((severity || '').toUpperCase()) {
    case 'SEV1':
    case 'CRITICAL':
      return 3;
    case 'SEV2':
    case 'HIGH':
      return 2;
    case 'SEV3':
    case 'MEDIUM':
      return 1;
    default:
      return 0.5;
  }
}

export async function computeServiceReliabilityScores({
  db = prisma,
  organizationId,
  windowDays = 30,
  persistSnapshots = false,
  now = new Date(),
}) {
  const since = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);

  const [services, incidents, slos, sloBurnAlerts, aggregates, actionItems, snapshots] =
    await Promise.all([
      db.service.findMany({ where: { organizationId } }),
      db.incident.findMany({
        where: { organizationId, createdAt: { gte: since } },
      }),
      db.slo ? db.slo.findMany({ where: { organizationId } }) : [],
      db.sloBurnAlert ? db.sloBurnAlert.findMany({ where: { organizationId } }) : [],
      db.metricAggregate
        ? db.metricAggregate.findMany({
            where: { organizationId, bucketStart: { gte: since } },
          })
        : [],
      db.postmortemActionItem
        ? db.postmortemActionItem.findMany({
            where: {
              organizationId,
              status: { in: ['OPEN', 'IN_PROGRESS'] },
            },
          })
        : [],
      db.serviceReliabilitySnapshot
        ? db.serviceReliabilitySnapshot.findMany({
            where: { organizationId },
            orderBy: { computedAt: 'asc' },
          })
        : [],
    ]);

  const results = [];

  for (const svc of services) {
    const svcSlos = slos.filter((s) => s.serviceId === svc.id);
    const svcAggs = aggregates.filter((a) => a.serviceId === svc.id);
    const svcIncidents = incidents.filter((i) => i.serviceId === svc.id);
    const svcActions = actionItems.filter(
      (a) =>
        a.serviceId === svc.id &&
        (a.priority === 'CRITICAL' || a.priority === 'HIGH')
    );

    let sloCompliancePct = 100;
    if (svcSlos.length > 0) {
      const sum = svcSlos.reduce(
        (acc, s) => acc + (Number(s.currentCompliance ?? s.targetPercentage ?? 100)),
        0
      );
      sloCompliancePct = sum / svcSlos.length;
    } else if (svcAggs.length > 0) {
      const totalChecks = svcAggs.reduce((acc, a) => acc + (a.totalChecks || 0), 0);
      const failedChecks = svcAggs.reduce((acc, a) => acc + (a.failedChecks || 0), 0);
      if (totalChecks > 0) {
        sloCompliancePct = ((totalChecks - failedChecks) / totalChecks) * 100;
      }
    }

    const weightedIncidentCount = svcIncidents.reduce(
      (acc, inc) => acc + severityWeight(inc.severity),
      0
    );

    const mttrValues = svcIncidents
      .map((i) => i.mttrSeconds)
      .filter((v) => v !== null && v !== undefined);
    const avgMttrSeconds =
      mttrValues.length > 0
        ? mttrValues.reduce((a, b) => a + b, 0) / mttrValues.length
        : 0;

    const svcSloIds = new Set(svcSlos.map((s) => s.id));
    const svcBurnRates = sloBurnAlerts
      .filter((b) => svcSloIds.has(b.sloId))
      .map((b) => Number(b.burnRate) || 0);
    const maxErrorBudgetBurnRate =
      svcBurnRates.length > 0 ? Math.max(...svcBurnRates) : 0;

    const computed = computeServiceReliabilityScore({
      sloCompliancePct,
      weightedIncidentCount,
      avgMttrSeconds,
      maxErrorBudgetBurnRate,
      openCriticalActionItemsCount: svcActions.length,
    });

    const svcSnapshots = snapshots.filter((s) => s.serviceId === svc.id);
    let trend = 'STABLE';
    if (svcSnapshots.length > 0) {
      const prev = svcSnapshots[svcSnapshots.length - 1];
      const delta = computed.score - prev.score;
      if (delta >= 2) trend = 'IMPROVING';
      else if (delta <= -2) trend = 'DECLINING';
    }

    if (persistSnapshots && db.serviceReliabilitySnapshot) {
      await db.serviceReliabilitySnapshot.create({
        data: {
          organizationId,
          serviceId: svc.id,
          score: computed.score,
          grade: computed.grade,
          sloComplianceScore: computed.factors.sloCompliance.score,
          incidentFrequencyScore: computed.factors.incidentFrequency.score,
          mttrScore: computed.factors.mttr.score,
          errorBudgetBurnScore: computed.factors.errorBudgetBurn.score,
          openCriticalActionsScore: computed.factors.openCriticalActions.score,
          factors: computed.factors,
          computedAt: now,
        },
      });
    }

    results.push({
      serviceId: svc.id,
      serviceName: svc.name,
      environment: svc.environment,
      status: svc.status,
      ...computed,
      trend,
      trendDelta:
        svcSnapshots.length > 0
          ? Math.round((computed.score - svcSnapshots[svcSnapshots.length - 1].score) * 10) / 10
          : 0,
      history: svcSnapshots.slice(-10).map((s) => ({
        score: s.score,
        computedAt: s.computedAt,
      })),
    });
  }

  results.sort((a, b) => a.score - b.score);

  return {
    formula: RELIABILITY_SCORE_FORMULA,
    windowDays,
    services: results,
  };
}

export async function getRecurringFailureAnalysis({
  db = prisma,
  organizationId,
  windowDays = 30,
  now = new Date(),
}) {
  const since = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);

  const [incidents, deployments, services, postmortemIncidents] = await Promise.all([
    db.incident.findMany({
      where: { organizationId, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
    }),
    db.deployment
      ? db.deployment.findMany({
          where: { organizationId, deployedAt: { gte: since } },
        })
      : [],
    db.service.findMany({ where: { organizationId } }),
    db.postmortemIncident
      ? db.postmortemIncident.findMany({ where: { organizationId } })
      : [],
  ]);

  const serviceNameMap = new Map(services.map((s) => [s.id, s.name]));
  const analysis = clusterRecurringIncidents(incidents, deployments);

  const enrichCluster = (c) => ({
    ...c,
    serviceName: c.serviceId ? serviceNameMap.get(c.serviceId) || c.serviceId : 'Multiple / Unassigned',
  });

  const coveredIncidentIds = new Set(postmortemIncidents.map((pi) => pi.incidentId));
  const sev12Incidents = incidents.filter(
    (i) => i.severity === 'SEV1' || i.severity === 'SEV2'
  );
  const missingPostmortemIncidents = sev12Incidents.filter(
    (i) => !coveredIncidentIds.has(i.id)
  );

  return {
    windowDays,
    totalIncidents: incidents.length,
    clusters: analysis.clusters.map(enrichCluster),
    repeatOffenders: analysis.repeatOffenders.map(enrichCluster),
    topReliabilityRisks: analysis.topReliabilityRisks.map(enrichCluster),
    sev12Coverage: {
      total: sev12Incidents.length,
      covered: sev12Incidents.length - missingPostmortemIncidents.length,
      coveragePct:
        sev12Incidents.length > 0
          ? Math.round(
              ((sev12Incidents.length - missingPostmortemIncidents.length) /
                sev12Incidents.length) *
                1000
            ) / 10
          : 100,
      missingIncidents: missingPostmortemIncidents.map((i) => ({
        id: i.id,
        title: i.title,
        severity: i.severity,
        serviceId: i.serviceId,
        serviceName: i.serviceId ? serviceNameMap.get(i.serviceId) : null,
        createdAt: i.createdAt,
      })),
    },
  };
}

export async function generateWeeklyInsightsDigest({
  db = prisma,
  organizationId,
  now = new Date(),
}) {
  const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  const [
    allIncidents,
    actionStats,
    actionItems,
    postmortems,
    scoresRes,
    recurringRes,
  ] = await Promise.all([
    db.incident.findMany({
      where: { organizationId, createdAt: { gte: twoWeeksAgo } },
    }),
    getActionItemStats({ db, organizationId }),
    db.postmortemActionItem
      ? db.postmortemActionItem.findMany({ where: { organizationId } })
      : [],
    db.postmortem
      ? db.postmortem.findMany({ where: { organizationId } })
      : [],
    computeServiceReliabilityScores({ db, organizationId, windowDays: 7, now }),
    getRecurringFailureAnalysis({ db, organizationId, windowDays: 14, now }),
  ]);

  const thisWeekIncidents = allIncidents.filter(
    (i) => new Date(i.createdAt).getTime() >= oneWeekAgo.getTime()
  );
  const prevWeekIncidents = allIncidents.filter(
    (i) => new Date(i.createdAt).getTime() < oneWeekAgo.getTime()
  );

  const completedThisWeek = actionItems.filter(
    (a) =>
      a.status === 'DONE' &&
      a.completedAt &&
      new Date(a.completedAt).getTime() >= oneWeekAgo.getTime()
  );
  const publishedThisWeek = postmortems.filter(
    (p) =>
      p.status === 'PUBLISHED' &&
      p.publishedAt &&
      new Date(p.publishedAt).getTime() >= oneWeekAgo.getTime()
  );

  const improvements = [];
  if (thisWeekIncidents.length < prevWeekIncidents.length) {
    improvements.push(
      `Incident volume decreased from ${prevWeekIncidents.length} to ${thisWeekIncidents.length} week-over-week.`
    );
  }
  if (completedThisWeek.length > 0) {
    improvements.push(
      `${completedThisWeek.length} postmortem action item(s) completed this week (overall completion rate: ${actionStats.completionRate}%).`
    );
  }
  if (publishedThisWeek.length > 0) {
    improvements.push(
      `${publishedThisWeek.length} postmortem(s) reviewed and published this week.`
    );
  }
  for (const svc of scoresRes.services.filter((s) => s.trend === 'IMPROVING').slice(0, 3)) {
    improvements.push(
      `${svc.serviceName} reliability score improved to ${svc.score} (${svc.grade}).`
    );
  }
  if (improvements.length === 0) {
    improvements.push('No major regressions in tracked postmortem completion this week.');
  }

  const regressions = [];
  if (thisWeekIncidents.length > prevWeekIncidents.length) {
    regressions.push(
      `Incident volume increased from ${prevWeekIncidents.length} to ${thisWeekIncidents.length} week-over-week.`
    );
  }
  const sev12ThisWeek = thisWeekIncidents.filter(
    (i) => i.severity === 'SEV1' || i.severity === 'SEV2'
  );
  if (sev12ThisWeek.length > 0) {
    regressions.push(
      `${sev12ThisWeek.length} SEV1/SEV2 incident(s) occurred this week.`
    );
  }
  if (actionStats.overdue > 0) {
    regressions.push(
      `${actionStats.overdue} postmortem action item(s) are currently overdue.`
    );
  }
  for (const svc of scoresRes.services.filter((s) => s.trend === 'DECLINING').slice(0, 3)) {
    regressions.push(
      `${svc.serviceName} reliability score declined to ${svc.score} (${svc.grade}).`
    );
  }

  const focusAreas = [];
  if (recurringRes.repeatOffenders.length > 0) {
    const top = recurringRes.repeatOffenders[0];
    focusAreas.push(
      `Address repeat failure cluster "${top.label}" (${top.incidentCount} incidents on ${top.serviceName}).`
    );
  }
  if (recurringRes.sev12Coverage.missingIncidents.length > 0) {
    focusAreas.push(
      `Create postmortems for ${recurringRes.sev12Coverage.missingIncidents.length} uncovered SEV1/SEV2 incident(s).`
    );
  }
  if (actionStats.overdue > 0) {
    focusAreas.push(`Clear ${actionStats.overdue} overdue action item(s) across teams.`);
  }
  const lowestSvc = scoresRes.services[0];
  if (lowestSvc && lowestSvc.score < 85) {
    focusAreas.push(
      `Prioritize reliability hardening for ${lowestSvc.serviceName} (score ${lowestSvc.score}, grade ${lowestSvc.grade}).`
    );
  }
  if (focusAreas.length === 0) {
    focusAreas.push('Maintain current SLO error budget margins and review upcoming deployments.');
  }

  const periodStart = oneWeekAgo;
  const periodEnd = now;

  const slackBlocks = [
    {
      type: 'header',
      text: { type: 'plain_text', text: 'APIWatch Weekly Reliability Insights Digest' },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Improvements*\n${improvements.map((i) => `• ${i}`).join('\n')}`,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Regressions*\n${regressions.length ? regressions.map((r) => `• ${r}`).join('\n') : '• None detected'}`,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Suggested Focus Areas*\n${focusAreas.map((f) => `• ${f}`).join('\n')}`,
      },
    },
  ];

  const emailSubject = `[APIWatch] Weekly Reliability Insights Digest (${periodStart.toISOString().slice(0, 10)} – ${periodEnd.toISOString().slice(0, 10)})`;
  const emailText = [
    emailSubject,
    '',
    'IMPROVEMENTS:',
    ...improvements.map((i) => `- ${i}`),
    '',
    'REGRESSIONS:',
    ...(regressions.length ? regressions.map((r) => `- ${r}`) : ['- None detected']),
    '',
    'SUGGESTED FOCUS AREAS:',
    ...focusAreas.map((f) => `- ${f}`),
  ].join('\n');

  return {
    periodStart,
    periodEnd,
    improvements,
    regressions,
    focusAreas,
    metrics: {
      thisWeekIncidents: thisWeekIncidents.length,
      prevWeekIncidents: prevWeekIncidents.length,
      actionItemCompletionRate: actionStats.completionRate,
      overdueActionItems: actionStats.overdue,
      repeatOffenderCount: recurringRes.repeatOffenders.length,
    },
    email: {
      subject: emailSubject,
      text: emailText,
    },
    slack: {
      text: emailSubject,
      blocks: slackBlocks,
    },
  };
}

export async function sendWeeklyInsightsDigest({
  db = prisma,
  organizationId,
  deliverEmail,
  deliverSlack,
  now = new Date(),
}) {
  const digest = await generateWeeklyInsightsDigest({ db, organizationId, now });

  const channels = db.alertChannel
    ? await db.alertChannel.findMany({ where: { organizationId, isEnabled: true } })
    : [];

  let emailSentCount = 0;
  let slackSentCount = 0;

  for (const ch of channels) {
    if (ch.type === 'EMAIL') {
      if (typeof deliverEmail === 'function') {
        await deliverEmail(ch, digest.email);
      }
      emailSentCount++;
    } else if (ch.type === 'SLACK') {
      if (typeof deliverSlack === 'function') {
        await deliverSlack(ch, digest.slack);
      }
      slackSentCount++;
    }
  }

  const run = db.weeklyDigestRun
    ? await db.weeklyDigestRun.create({
        data: {
          organizationId,
          periodStart: digest.periodStart,
          periodEnd: digest.periodEnd,
          improvements: digest.improvements,
          regressions: digest.regressions,
          focusAreas: digest.focusAreas,
          emailSentCount,
          slackSentCount,
          payload: digest,
        },
      })
    : null;

  return { digest, run, emailSentCount, slackSentCount };
}
