import crypto from 'node:crypto';
import { prisma } from '@apiwatch/db';
import {
  BadRequestError,
  NotFoundError,
  detectBlameLanguage,
} from '@apiwatch/shared';
import { investigateIncidentWithAi } from './ai-investigation.service.js';

/**
 * Generates a chronological, editable timeline from real incident events,
 * notifications, deployments, and anomaly events.
 */
export async function assemblePostmortemTimeline({
  db = prisma,
  organizationId,
  incidentIds = [],
}) {
  if (!incidentIds.length) return [];

  const incidents = await db.incident.findMany({
    where: {
      organizationId,
      id: { in: incidentIds },
    },
  });

  if (!incidents.length) return [];

  const serviceIds = Array.from(
    new Set(incidents.map((i) => i.serviceId).filter(Boolean))
  );
  const createdTimes = incidents.map((i) => new Date(i.createdAt).getTime());
  const resolvedTimes = incidents.map((i) =>
    i.resolvedAt ? new Date(i.resolvedAt).getTime() : Date.now()
  );

  const windowStart = new Date(Math.min(...createdTimes) - 4 * 60 * 60 * 1000);
  const windowEnd = new Date(Math.max(...resolvedTimes) + 60 * 60 * 1000);
  const incSet = new Set(incidentIds);
  const svcSet = new Set(serviceIds);
  const startMs = windowStart.getTime();
  const endMs = windowEnd.getTime();

  const [rawIncidentEvents, rawNotificationDeliveries, rawNotifications, rawDeployments, rawAnomalies] =
    await Promise.all([
      db.incidentEvent
        ? db.incidentEvent.findMany({ where: { organizationId } })
        : [],
      db.notificationDelivery
        ? db.notificationDelivery.findMany({ where: { organizationId } })
        : [],
      db.notification
        ? db.notification.findMany({ where: { organizationId } })
        : [],
      serviceIds.length && db.deployment
        ? db.deployment.findMany({ where: { organizationId } })
        : [],
      serviceIds.length && db.anomalyEvent
        ? db.anomalyEvent.findMany({ where: { organizationId } })
        : [],
    ]);

  const incidentEvents = rawIncidentEvents.filter((e) => incSet.has(e.incidentId));
  const notificationDeliveries = rawNotificationDeliveries.filter((nd) => incSet.has(nd.incidentId));
  const notifications = rawNotifications.filter((n) => incSet.has(n.entityId || n.resourceId));
  const deployments = rawDeployments.filter((d) => {
    if (!svcSet.has(d.serviceId)) return false;
    const t = new Date(d.startedAt || d.deployedAt || d.createdAt).getTime();
    return t >= startMs && t <= endMs;
  });
  const anomalies = rawAnomalies.filter((a) => {
    if (!svcSet.has(a.serviceId)) return false;
    const t = new Date(a.detectedAt || a.createdAt).getTime();
    return t >= startMs && t <= endMs;
  });

  const entries = [];

  for (const ev of incidentEvents) {
    entries.push({
      id: `ie-${ev.id}`,
      timestamp: new Date(ev.createdAt).toISOString(),
      source: 'INCIDENT_EVENT',
      eventType: ev.eventType || 'EVENT',
      title: ev.title || ev.eventType || 'Incident Event',
      description: ev.description || '',
      refId: ev.id,
      metadata: { incidentId: ev.incidentId, ...(ev.metadata || {}) },
      edited: false,
    });
  }

  for (const nd of notificationDeliveries) {
    const ts = nd.sentAt || nd.createdAt;
    entries.push({
      id: `nd-${nd.id}`,
      timestamp: new Date(ts).toISOString(),
      source: 'NOTIFICATION',
      eventType: `NOTIFICATION_${nd.status || 'SENT'}`,
      title: `Alert notification ${String(nd.status || 'SENT').toLowerCase()}`,
      description: nd.errorMessage || `Notification delivery (${nd.status || 'DELIVERED'})`,
      refId: nd.id,
      metadata: { incidentId: nd.incidentId, channelId: nd.channelId },
      edited: false,
    });
  }

  for (const n of notifications) {
    entries.push({
      id: `notif-${n.id}`,
      timestamp: new Date(n.createdAt).toISOString(),
      source: 'NOTIFICATION',
      eventType: n.type || 'NOTIFICATION',
      title: n.title || 'Notification dispatched',
      description: n.message || '',
      refId: n.id,
      metadata: { userId: n.userId, resourceId: n.resourceId },
      edited: false,
    });
  }

  for (const dep of deployments) {
    const ts = dep.startedAt || dep.deployedAt || dep.createdAt;
    entries.push({
      id: `dep-${dep.id}`,
      timestamp: new Date(ts).toISOString(),
      source: 'DEPLOYMENT',
      eventType: `DEPLOYMENT_${dep.status || 'SUCCEEDED'}`,
      title: `Deployment ${dep.version || dep.id} (${dep.status || 'SUCCEEDED'})`,
      description: [
        dep.environment ? `env: ${dep.environment}` : null,
        dep.actor ? `actor: ${dep.actor}` : null,
        dep.commitSha ? `commit: ${dep.commitSha.slice(0, 8)}` : null,
      ]
        .filter(Boolean)
        .join(' • '),
      refId: dep.id,
      metadata: { serviceId: dep.serviceId, version: dep.version },
      edited: false,
    });
  }

  for (const anom of anomalies) {
    const ts = anom.detectedAt || anom.createdAt;
    entries.push({
      id: `anom-${anom.id}`,
      timestamp: new Date(ts).toISOString(),
      source: 'ANOMALY',
      eventType: anom.type || 'ANOMALY_DETECTED',
      title: `Anomaly detected: ${anom.metric || anom.type || 'latency/error spike'}`,
      description: anom.message || `Severity: ${anom.severity || 'HIGH'}`,
      refId: anom.id,
      metadata: { serviceId: anom.serviceId, score: anom.score },
      edited: false,
    });
  }

  entries.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  return entries;
}

/**
 * Generates an optional AI draft for a postmortem from D4 investigation service,
 * clearly marked as a draft with evidence references.
 */
export async function generateAiPostmortemDraft({
  db = prisma,
  organizationId,
  userId,
  incidentId,
}) {
  const res = await investigateIncidentWithAi({
    db,
    organizationId,
    userId,
    incidentId,
    mode: 'postmortem',
  });

  if (!res) {
    return null;
  }

  const evidenceRefs = (res.evidencePack?.items || []).slice(0, 12).map((item) => ({
    id: item.id,
    kind: item.kind,
    timestamp: item.timestamp,
    summary: item.summary || item.title || item.kind,
  }));

  const aiResult = res.result || {};
  const draftNotice =
    'AI-Generated Draft (D4 Copilot) — Clearly marked as a draft; verify all claims against evidence references before review.';

  return {
    aiDrafted: true,
    aiDraftNotice: draftNotice,
    aiEvidenceRefs: evidenceRefs,
    fallback: Boolean(res.fallback),
    fallbackMessage: res.fallbackMessage || null,
    summary:
      aiResult.summary ||
      aiResult.executiveSummary ||
      (res.fallback
        ? `[AI Draft Fallback] Incident ${res.evidencePack?.incident?.title || incidentId} — review evidence items below.`
        : ''),
    impact: aiResult.impact || '',
    rootCauseFiveWhys: Array.isArray(aiResult.fiveWhys)
      ? aiResult.fiveWhys
      : aiResult.rootCause
        ? [aiResult.rootCause]
        : [],
    contributingFactors: Array.isArray(aiResult.contributingFactors)
      ? aiResult.contributingFactors
      : [],
    detectionAnalysis: aiResult.detectionAnalysis || '',
    whatWentWell: Array.isArray(aiResult.whatWentWell) ? aiResult.whatWentWell : [],
    whatWentPoorly: Array.isArray(aiResult.whatWentPoorly) ? aiResult.whatWentPoorly : [],
    lessons: Array.isArray(aiResult.lessonsLearned || aiResult.lessons)
      ? aiResult.lessonsLearned || aiResult.lessons
      : [],
  };
}

export async function createPostmortem({
  db = prisma,
  organizationId,
  userId,
  input,
}) {
  const incidents = await db.incident.findMany({
    where: { organizationId, id: { in: input.incidentIds } },
  });

  if (!incidents.length) {
    throw new NotFoundError('No matching incidents found for postmortem');
  }

  const primary = incidents[0];
  const title =
    input.title || `Postmortem: ${primary.title} (${primary.severity || 'INCIDENT'})`;

  const timeline =
    input.autoAssembleTimeline !== false
      ? await assemblePostmortemTimeline({
          db,
          organizationId,
          incidentIds: incidents.map((i) => i.id),
        })
      : [];

  let draftFields = {
    summary: primary.description || `Incident affecting service ${primary.serviceId || 'unknown'}.`,
    impact: primary.severity ? `Severity ${primary.severity} incident.` : '',
    rootCauseFiveWhys: primary.rootCause ? [primary.rootCause] : ['', '', '', '', ''],
    contributingFactors: [],
    detectionAnalysis:
      primary.mttdSeconds != null
        ? `Detected in ${primary.mttdSeconds}s.`
        : '',
    whatWentWell: [],
    whatWentPoorly: [],
    lessons: [],
    aiDrafted: false,
    aiDraftNotice: null,
    aiEvidenceRefs: [],
  };

  if (input.generateAiDraft) {
    const aiDraft = await generateAiPostmortemDraft({
      db,
      organizationId,
      userId,
      incidentId: primary.id,
    });
    if (aiDraft) {
      draftFields = {
        ...draftFields,
        summary: aiDraft.summary || draftFields.summary,
        impact: aiDraft.impact || draftFields.impact,
        rootCauseFiveWhys:
          aiDraft.rootCauseFiveWhys?.length > 0
            ? aiDraft.rootCauseFiveWhys
            : draftFields.rootCauseFiveWhys,
        contributingFactors: aiDraft.contributingFactors,
        detectionAnalysis: aiDraft.detectionAnalysis || draftFields.detectionAnalysis,
        whatWentWell: aiDraft.whatWentWell,
        whatWentPoorly: aiDraft.whatWentPoorly,
        lessons: aiDraft.lessons,
        aiDrafted: true,
        aiDraftNotice: aiDraft.aiDraftNotice,
        aiEvidenceRefs: aiDraft.aiEvidenceRefs,
      };
    }
  }

  const created = await db.postmortem.create({
    data: {
      organizationId,
      serviceId: input.serviceId ?? primary.serviceId ?? null,
      title,
      status: 'DRAFT',
      severity: primary.severity || null,
      timeline,
      ...draftFields,
      createdBy: userId || null,
    },
  });

  for (let idx = 0; idx < incidents.length; idx++) {
    await db.postmortemIncident.create({
      data: {
        organizationId,
        postmortemId: created.id,
        incidentId: incidents[idx].id,
        isPrimary: idx === 0,
      },
    });
  }

  return getPostmortemById({ db, organizationId, postmortemId: created.id });
}

export async function getPostmortemById({ db = prisma, organizationId, postmortemId }) {
  const pm = await db.postmortem.findUnique({
    where: { id: postmortemId },
    include: {
      incidents: true,
      actionItems: true,
      reviewers: true,
      comments: true,
    },
  });

  if (!pm || pm.organizationId !== organizationId) {
    throw new NotFoundError('Postmortem not found');
  }

  const incidentIds = (pm.incidents || []).map((pi) => pi.incidentId);
  const linkedIncidents = incidentIds.length
    ? await db.incident.findMany({
        where: { organizationId, id: { in: incidentIds } },
      })
    : [];

  return {
    ...pm,
    linkedIncidents,
    blamelessWarnings: collectBlamelessWarnings(pm),
  };
}

export function collectBlamelessWarnings(pm) {
  const fields = [
    ['summary', pm.summary],
    ['impact', pm.impact],
    ['detectionAnalysis', pm.detectionAnalysis],
    ['rootCauseFiveWhys', Array.isArray(pm.rootCauseFiveWhys) ? pm.rootCauseFiveWhys.join(' ') : ''],
    ['contributingFactors', Array.isArray(pm.contributingFactors) ? pm.contributingFactors.join(' ') : ''],
    ['whatWentPoorly', Array.isArray(pm.whatWentPoorly) ? pm.whatWentPoorly.join(' ') : ''],
    ['lessons', Array.isArray(pm.lessons) ? pm.lessons.join(' ') : ''],
  ];

  const warnings = [];
  for (const [section, text] of fields) {
    const found = detectBlameLanguage(text);
    for (const f of found) {
      warnings.push({ section, ...f });
    }
  }
  return warnings;
}

export async function listPostmortems({
  db = prisma,
  organizationId,
  status,
  serviceId,
  incidentId,
}) {
  const where = { organizationId };
  if (status) where.status = status;
  if (serviceId) where.serviceId = serviceId;

  let items = await db.postmortem.findMany({
    where,
    include: {
      incidents: true,
      actionItems: true,
      reviewers: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (incidentId) {
    items = items.filter((pm) =>
      (pm.incidents || []).some((pi) => pi.incidentId === incidentId)
    );
  }

  return items;
}

export async function updatePostmortem({
  db = prisma,
  organizationId,
  postmortemId,
  data,
}) {
  const existing = await db.postmortem.findUnique({ where: { id: postmortemId } });
  if (!existing || existing.organizationId !== organizationId) {
    throw new NotFoundError('Postmortem not found');
  }

  const { incidentIds, ...fields } = data;

  if (Array.isArray(incidentIds)) {
    await db.postmortemIncident.deleteMany({ where: { postmortemId } });
    for (let idx = 0; idx < incidentIds.length; idx++) {
      await db.postmortemIncident.create({
        data: {
          organizationId,
          postmortemId,
          incidentId: incidentIds[idx],
          isPrimary: idx === 0,
        },
      });
    }
  }

  await db.postmortem.update({
    where: { id: postmortemId },
    data: fields,
  });

  return getPostmortemById({ db, organizationId, postmortemId });
}

export async function requestPostmortemReview({
  db = prisma,
  organizationId,
  postmortemId,
  reviewerIds,
  requesterName = 'A teammate',
}) {
  const existing = await db.postmortem.findUnique({ where: { id: postmortemId } });
  if (!existing || existing.organizationId !== organizationId) {
    throw new NotFoundError('Postmortem not found');
  }

  for (const rev of reviewerIds) {
    await db.postmortemReviewer.upsert({
      where: {
        postmortemId_userId: {
          postmortemId,
          userId: rev.userId,
        },
      },
      create: {
        organizationId,
        postmortemId,
        userId: rev.userId,
        userName: rev.userName || null,
        userEmail: rev.userEmail || null,
        status: 'PENDING',
        requestedAt: new Date(),
      },
      update: {
        status: 'PENDING',
        decisionNote: null,
        decidedAt: null,
        requestedAt: new Date(),
      },
    });

    if (db.notification) {
      await db.notification.create({
        data: {
          organizationId,
          userId: rev.userId,
          type: 'POSTMORTEM_REVIEW_REQUESTED',
          title: `Review requested: ${existing.title}`,
          message: `${requesterName} requested your review on postmortem "${existing.title}".`,
          entityType: 'postmortem',
          entityId: postmortemId,
        },
      });
    }
  }

  await db.postmortem.update({
    where: { id: postmortemId },
    data: { status: 'IN_REVIEW' },
  });

  return getPostmortemById({ db, organizationId, postmortemId });
}

export async function submitPostmortemReviewDecision({
  db = prisma,
  organizationId,
  postmortemId,
  userId,
  userName,
  status,
  decisionNote,
}) {
  const existing = await db.postmortem.findUnique({ where: { id: postmortemId } });
  if (!existing || existing.organizationId !== organizationId) {
    throw new NotFoundError('Postmortem not found');
  }

  await db.postmortemReviewer.upsert({
    where: {
      postmortemId_userId: {
        postmortemId,
        userId,
      },
    },
    create: {
      organizationId,
      postmortemId,
      userId,
      userName: userName || null,
      status,
      decisionNote: decisionNote || null,
      requestedAt: new Date(),
      decidedAt: new Date(),
    },
    update: {
      status,
      decisionNote: decisionNote || null,
      decidedAt: new Date(),
    },
  });

  return getPostmortemById({ db, organizationId, postmortemId });
}

export async function publishPostmortem({
  db = prisma,
  organizationId,
  postmortemId,
  userId,
}) {
  const existing = await db.postmortem.findUnique({
    where: { id: postmortemId },
    include: { reviewers: true },
  });
  if (!existing || existing.organizationId !== organizationId) {
    throw new NotFoundError('Postmortem not found');
  }

  if (existing.status === 'DRAFT') {
    throw new BadRequestError('Postmortem must be submitted for review before publishing.');
  }

  const reviewers = existing.reviewers || [];
  if (reviewers.length > 0 && !reviewers.some((r) => r.status === 'APPROVED')) {
    throw new BadRequestError('At least one reviewer must approve before publishing.');
  }

  await db.postmortem.update({
    where: { id: postmortemId },
    data: {
      status: 'PUBLISHED',
      publishedAt: new Date(),
      publishedBy: userId || null,
    },
  });

  return getPostmortemById({ db, organizationId, postmortemId });
}

export async function updatePublicPostmortem({
  db = prisma,
  organizationId,
  postmortemId,
  userId,
  data,
}) {
  const existing = await db.postmortem.findUnique({ where: { id: postmortemId } });
  if (!existing || existing.organizationId !== organizationId) {
    throw new NotFoundError('Postmortem not found');
  }

  if (data.publicApproved && existing.status !== 'PUBLISHED') {
    throw new BadRequestError(
      'Postmortem must be published internally before approving a public status page version.'
    );
  }

  await db.postmortem.update({
    where: { id: postmortemId },
    data: {
      statusPageId: data.statusPageId,
      publicEnabled: data.publicEnabled,
      publicApproved: data.publicApproved,
      publicApprovedBy: data.publicApproved ? userId || 'manual-approver' : null,
      publicApprovedAt: data.publicApproved ? new Date() : null,
      publicTitle: data.publicTitle,
      publicSummary: data.publicSummary,
      publicImpact: data.publicImpact || '',
      publicTimeline: data.publicTimeline || [],
      publicLessons: data.publicLessons || [],
    },
  });

  return getPostmortemById({ db, organizationId, postmortemId });
}

// ==========================================
// ACTION ITEMS
// ==========================================

export async function createActionItem({ db = prisma, organizationId, data }) {
  const now = new Date();
  const item = await db.postmortemActionItem.create({
    data: {
      organizationId,
      postmortemId: data.postmortemId || null,
      serviceId: data.serviceId || null,
      title: data.title,
      description: data.description || '',
      ownerId: data.ownerId || null,
      ownerName: data.ownerName || null,
      ownerEmail: data.ownerEmail || null,
      team: data.team || 'platform',
      dueDate: data.dueDate ? new Date(data.dueDate) : null,
      priority: data.priority || 'MEDIUM',
      status: data.status || 'OPEN',
      externalTicketLink: data.externalTicketLink || null,
      notifiedAt: data.ownerId ? now : null,
    },
  });

  if (data.ownerId && db.notification) {
    await db.notification.create({
      data: {
        organizationId,
        userId: data.ownerId,
        type: 'ACTION_ITEM_ASSIGNED',
        title: `Action item assigned: ${item.title}`,
        message: `You were assigned a ${item.priority} priority action item (${item.team}).`,
        entityType: 'action_item',
        entityId: item.id,
      },
    });
  }

  return item;
}

export async function updateActionItem({ db = prisma, organizationId, actionItemId, data }) {
  const existing = await db.postmortemActionItem.findUnique({ where: { id: actionItemId } });
  if (!existing || existing.organizationId !== organizationId) {
    throw new NotFoundError('Action item not found');
  }

  const updateData = { ...data };
  if (data.dueDate !== undefined) {
    updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null;
  }
  if (data.status === 'DONE' && existing.status !== 'DONE') {
    updateData.completedAt = new Date();
  } else if (data.status && data.status !== 'DONE') {
    updateData.completedAt = null;
  }

  const ownerChanged = data.ownerId && data.ownerId !== existing.ownerId;
  if (ownerChanged) {
    updateData.notifiedAt = new Date();
  }

  const updated = await db.postmortemActionItem.update({
    where: { id: actionItemId },
    data: updateData,
  });

  if (ownerChanged && db.notification) {
    await db.notification.create({
      data: {
        organizationId,
        userId: data.ownerId,
        type: 'ACTION_ITEM_ASSIGNED',
        title: `Action item assigned: ${updated.title}`,
        message: `You were assigned a ${updated.priority} priority action item (${updated.team}).`,
        entityType: 'action_item',
        entityId: updated.id,
      },
    });
  }

  return updated;
}

export async function listActionItems({
  db = prisma,
  organizationId,
  postmortemId,
  team,
  status,
  priority,
  onlyOverdue = false,
  limit = 100,
}) {
  const where = { organizationId };
  if (postmortemId) where.postmortemId = postmortemId;
  if (team) where.team = team;
  if (status) where.status = status;
  if (priority) where.priority = priority;

  let items = await db.postmortemActionItem.findMany({
    where,
    orderBy: { dueDate: 'asc' },
    take: limit,
  });

  const now = Date.now();
  items = items.map((item) => ({
    ...item,
    isOverdue:
      Boolean(item.dueDate) &&
      new Date(item.dueDate).getTime() < now &&
      item.status !== 'DONE' &&
      item.status !== 'WONT_DO',
  }));

  if (onlyOverdue) {
    items = items.filter((i) => i.isOverdue);
  }

  return items;
}

export async function getActionItemStats({ db = prisma, organizationId }) {
  const items = await db.postmortemActionItem.findMany({
    where: { organizationId },
  });

  const now = Date.now();
  const byTeamMap = new Map();

  let open = 0;
  let inProgress = 0;
  let done = 0;
  let wontDo = 0;
  let overdue = 0;

  for (const item of items) {
    const team = item.team || 'unassigned';
    if (!byTeamMap.has(team)) {
      byTeamMap.set(team, {
        team,
        total: 0,
        open: 0,
        inProgress: 0,
        done: 0,
        overdue: 0,
        completionRate: 0,
      });
    }
    const t = byTeamMap.get(team);
    t.total++;

    if (item.status === 'DONE') {
      done++;
      t.done++;
    } else if (item.status === 'IN_PROGRESS') {
      inProgress++;
      t.inProgress++;
    } else if (item.status === 'WONT_DO') {
      wontDo++;
    } else {
      open++;
      t.open++;
    }

    const isOverdue =
      Boolean(item.dueDate) &&
      new Date(item.dueDate).getTime() < now &&
      item.status !== 'DONE' &&
      item.status !== 'WONT_DO';
    if (isOverdue) {
      overdue++;
      t.overdue++;
    }
  }

  const byTeam = Array.from(byTeamMap.values()).map((t) => ({
    ...t,
    completionRate: t.total > 0 ? Math.round((t.done / t.total) * 1000) / 10 : 100,
  }));

  const actionableTotal = items.length - wontDo;
  const completionRate =
    actionableTotal > 0 ? Math.round((done / actionableTotal) * 1000) / 10 : 100;

  return {
    total: items.length,
    open,
    inProgress,
    done,
    wontDo,
    overdue,
    completionRate,
    byTeam,
  };
}

export async function processOverdueActionItemReminders({
  db = prisma,
  organizationId,
  now = new Date(),
}) {
  const where = {
    status: { in: ['OPEN', 'IN_PROGRESS'] },
    dueDate: { lt: now },
  };
  if (organizationId) where.organizationId = organizationId;

  const overdueItems = await db.postmortemActionItem.findMany({ where });
  const oneDayAgo = now.getTime() - 24 * 60 * 60 * 1000;
  const reminded = [];

  for (const item of overdueItems) {
    if (item.lastReminderAt && new Date(item.lastReminderAt).getTime() > oneDayAgo) {
      continue;
    }
    if (item.ownerId && db.notification) {
      await db.notification.create({
        data: {
          organizationId: item.organizationId,
          userId: item.ownerId,
          type: 'ACTION_ITEM_OVERDUE',
          title: `Overdue action item: ${item.title}`,
          message: `Action item "${item.title}" was due on ${new Date(item.dueDate).toISOString().slice(0, 10)}.`,
          entityType: 'action_item',
          entityId: item.id,
        },
      });
    }
    const updated = await db.postmortemActionItem.update({
      where: { id: item.id },
      data: { lastReminderAt: now },
    });
    reminded.push(updated);
  }

  return { remindedCount: reminded.length, items: reminded };
}

// ==========================================
// MARKDOWN & PDF EXPORT
// ==========================================

export function renderPostmortemMarkdown(postmortem) {
  const lines = [];
  lines.push(`# ${postmortem.title}`);
  lines.push('');
  lines.push(`- **Status:** ${postmortem.status}`);
  if (postmortem.severity) lines.push(`- **Severity:** ${postmortem.severity}`);
  if (postmortem.publishedAt) {
    lines.push(`- **Published At:** ${new Date(postmortem.publishedAt).toISOString()}`);
  }
  if (postmortem.aiDrafted) {
    lines.push(
      `- **Draft Notice:** ${postmortem.aiDraftNotice || 'AI-generated draft — requires human review'}`
    );
  }
  lines.push('');

  lines.push('## Summary');
  lines.push(postmortem.summary || '_No summary provided._');
  lines.push('');

  lines.push('## Impact');
  lines.push(postmortem.impact || '_No impact details provided._');
  lines.push('');

  lines.push('## Timeline');
  const timeline = Array.isArray(postmortem.timeline) ? postmortem.timeline : [];
  if (timeline.length === 0) {
    lines.push('_No timeline events recorded._');
  } else {
    for (const ev of timeline) {
      lines.push(
        `- **${ev.timestamp}** [${ev.source}] **${ev.title}**${ev.description ? ` — ${ev.description}` : ''}`
      );
    }
  }
  lines.push('');

  lines.push('## Root Cause (5 Whys)');
  const whys = Array.isArray(postmortem.rootCauseFiveWhys) ? postmortem.rootCauseFiveWhys : [];
  if (whys.length === 0) {
    lines.push('_No 5 Whys recorded._');
  } else {
    whys.forEach((w, idx) => {
      if (w) lines.push(`${idx + 1}. **Why ${idx + 1}:** ${w}`);
    });
  }
  lines.push('');

  lines.push('## Contributing Factors');
  const factors = Array.isArray(postmortem.contributingFactors) ? postmortem.contributingFactors : [];
  if (factors.length === 0) {
    lines.push('_None recorded._');
  } else {
    factors.forEach((f) => lines.push(`- ${f}`));
  }
  lines.push('');

  lines.push('## Detection Analysis');
  lines.push(postmortem.detectionAnalysis || '_No detection analysis provided._');
  lines.push('');

  lines.push('## What Went Well');
  const well = Array.isArray(postmortem.whatWentWell) ? postmortem.whatWentWell : [];
  if (well.length === 0) lines.push('_None recorded._');
  else well.forEach((w) => lines.push(`- ${w}`));
  lines.push('');

  lines.push('## What Went Poorly');
  const poorly = Array.isArray(postmortem.whatWentPoorly) ? postmortem.whatWentPoorly : [];
  if (poorly.length === 0) lines.push('_None recorded._');
  else poorly.forEach((w) => lines.push(`- ${w}`));
  lines.push('');

  lines.push('## Lessons Learned');
  const lessons = Array.isArray(postmortem.lessons) ? postmortem.lessons : [];
  if (lessons.length === 0) lines.push('_None recorded._');
  else lessons.forEach((l) => lines.push(`- ${l}`));
  lines.push('');

  lines.push('## Action Items');
  const items = Array.isArray(postmortem.actionItems) ? postmortem.actionItems : [];
  if (items.length === 0) {
    lines.push('_No action items._');
  } else {
    lines.push('| Title | Owner | Team | Priority | Status | Due Date | Ticket |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const item of items) {
      const due = item.dueDate ? new Date(item.dueDate).toISOString().slice(0, 10) : '-';
      lines.push(
        `| ${item.title} | ${item.ownerName || item.ownerId || 'Unassigned'} | ${item.team || '-'} | ${item.priority} | ${item.status} | ${due} | ${item.externalTicketLink || '-'} |`
      );
    }
  }
  lines.push('');

  return lines.join('\n');
}

function escapePdfText(str) {
  return String(str ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text, maxChars = 90) {
  const words = String(text ?? '').split(/\s+/);
  const out = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ` ${w}`;
    } else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}

/**
 * Generates a valid multi-page PDF 1.4 Buffer from a postmortem.
 * Pure JS, zero external dependencies.
 */
export function renderPostmortemPdf(postmortem) {
  const md = renderPostmortemMarkdown(postmortem);
  const rawLines = md.split('\n');
  const lines = [];
  for (const l of rawLines) {
    lines.push(...wrapLine(l, 88));
  }

  const linesPerPage = 48;
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['Empty Postmortem']);

  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  // 1: Catalog, 2: Pages, 3: Font
  addObj(''); // placeholder 1
  addObj(''); // placeholder 2
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const pageIds = [];
  for (const pageLines of pages) {
    const streamParts = ['BT', '/F1 10 Tf', '40 760 Td', '14 TL'];
    for (let idx = 0; idx < pageLines.length; idx++) {
      const escaped = escapePdfText(pageLines[idx]);
      if (idx === 0) streamParts.push(`(${escaped}) Tj`);
      else streamParts.push(`T* (${escaped}) Tj`);
    }
    streamParts.push('ET');
    const stream = streamParts.join('\n');
    const contentId = addObj(`<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
