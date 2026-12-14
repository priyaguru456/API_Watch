import { prisma } from '@apiwatch/db';
import { safeFetch } from '@apiwatch/ssrf-guard';
import { NotFoundError, BadRequestError, ForbiddenError } from '@apiwatch/shared';
import { eventBus } from './event-bus.service.js';

function publishSessionEvent(organizationId, type, session) {
  try {
    eventBus.publish(organizationId, {
      type,
      data: {
        sessionId: session.id,
        incidentId: session.incidentId,
        runbookId: session.runbookId,
        status: session.status,
        outcome: session.outcome,
        stepStates: session.stepStates,
        updatedAt: session.updatedAt,
      },
    });
  } catch {
    // Best-effort live SSE broadcast
  }
}

async function recordIncidentTimelineEvent({
  db,
  organizationId,
  incidentId,
  type,
  description,
  actorId,
  metadata = {},
}) {
  if (!db.incidentEvent?.create) return null;
  return db.incidentEvent.create({
    data: {
      organizationId,
      incidentId,
      type,
      description,
      actorId: actorId || null,
      metadata,
    },
  });
}

export async function startRunbookSession({
  db = prisma,
  organizationId,
  userId,
  incidentId,
  runbookId,
  notes = null,
}) {
  const incident = await db.incident.findUnique({ where: { id: incidentId } });
  if (!incident || incident.organizationId !== organizationId) {
    throw new NotFoundError('Incident not found');
  }

  const runbook = await db.runbook.findUnique({
    where: { id: runbookId },
    include: { steps: true },
  });
  if (!runbook || runbook.organizationId !== organizationId) {
    throw new NotFoundError('Runbook not found');
  }

  const steps = Array.isArray(runbook.steps)
    ? [...runbook.steps].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
    : [];

  const initialStepStates = steps.map((step) => ({
    stepId: step.id,
    stepKey: step.stepKey,
    orderIndex: step.orderIndex,
    title: step.title,
    type: step.type,
    required: step.required,
    config: step.config || {},
    status: 'PENDING',
    startedAt: null,
    completedAt: null,
    completedBy: null,
    durationSeconds: null,
    notes: null,
    evidence: null,
    queryResult: null,
    decisionChosen: null,
    branchTargetStepKey: null,
    approvalId: null,
  }));

  const now = new Date();
  const session = await db.runbookSession.create({
    data: {
      organizationId,
      runbookId: runbook.id,
      runbookVersion: runbook.version || 1,
      incidentId: incident.id,
      responderId: userId || null,
      status: 'IN_PROGRESS',
      stepStates: initialStepStates,
      notes: notes || null,
      startedAt: now,
    },
    include: { runbook: { include: { steps: true } }, actionApprovals: true },
  });

  await db.runbook.update({
    where: { id: runbook.id },
    data: {
      usageCount: { increment: 1 },
      lastUsedAt: now,
    },
  });

  await recordIncidentTimelineEvent({
    db,
    organizationId,
    incidentId: incident.id,
    type: 'RUNBOOK_STARTED',
    description: `Started runbook "${runbook.title}" (v${runbook.version || 1})`,
    actorId: userId,
    metadata: { runbookId: runbook.id, sessionId: session.id },
  });

  publishSessionEvent(organizationId, 'runbook.session_started', session);
  return session;
}

export async function getRunbookSession({ db = prisma, organizationId, sessionId }) {
  const session = await db.runbookSession.findUnique({
    where: { id: sessionId },
    include: { runbook: { include: { steps: true } }, actionApprovals: true },
  });
  if (!session || session.organizationId !== organizationId) {
    throw new NotFoundError('Runbook session not found');
  }
  return session;
}

export async function listIncidentRunbookSessions({ db = prisma, organizationId, incidentId }) {
  const incident = await db.incident.findUnique({ where: { id: incidentId } });
  if (!incident || incident.organizationId !== organizationId) {
    throw new NotFoundError('Incident not found');
  }
  return db.runbookSession.findMany({
    where: { organizationId, incidentId },
    include: { runbook: { include: { steps: true } }, actionApprovals: true },
    orderBy: { startedAt: 'desc' },
  });
}

export async function updateRunbookStepState({
  db = prisma,
  organizationId,
  userId,
  sessionId,
  stepId,
  input,
}) {
  const session = await getRunbookSession({ db, organizationId, sessionId });
  if (session.status !== 'IN_PROGRESS') {
    throw new BadRequestError('Cannot update steps on a completed or abandoned runbook session');
  }

  const states = Array.isArray(session.stepStates) ? [...session.stepStates] : [];
  const idx = states.findIndex((s) => s.stepId === stepId || s.stepKey === stepId);
  if (idx === -1) {
    throw new NotFoundError('Runbook step not found in session');
  }

  const current = { ...states[idx] };
  const now = new Date();
  const nextStatus = input.status || current.status;

  if (current.type === 'ACTION' && nextStatus === 'COMPLETED' && !current.approvalId) {
    throw new BadRequestError(
      'ACTION steps must be executed through the human approval gate before completing'
    );
  }

  if (!current.startedAt && nextStatus !== 'PENDING') {
    current.startedAt = now.toISOString();
  }
  if (nextStatus === 'COMPLETED' || nextStatus === 'SKIPPED' || nextStatus === 'FAILED') {
    current.completedAt = now.toISOString();
    current.completedBy = userId || null;
    const startMs = current.startedAt
      ? new Date(current.startedAt).getTime()
      : new Date(session.startedAt).getTime();
    current.durationSeconds = Math.max(0, Math.round((now.getTime() - startMs) / 1000));
  }

  current.status = nextStatus;
  if (input.notes !== undefined) current.notes = input.notes;
  if (input.evidence !== undefined) current.evidence = input.evidence;

  if (input.decisionChosen !== undefined) {
    current.decisionChosen = input.decisionChosen;
    const branches = Array.isArray(current.config?.branches) ? current.config.branches : [];
    const matchedBranch = branches.find(
      (b) => String(b.label).toLowerCase() === String(input.decisionChosen).toLowerCase()
    );
    current.branchTargetStepKey = matchedBranch?.nextStepKey || matchedBranch?.nextStepId || null;
  }

  states[idx] = current;

  const updated = await db.runbookSession.update({
    where: { id: session.id },
    data: { stepStates: states },
    include: { runbook: { include: { steps: true } }, actionApprovals: true },
  });

  await recordIncidentTimelineEvent({
    db,
    organizationId,
    incidentId: session.incidentId,
    type: 'RUNBOOK_STEP_UPDATED',
    description: `Runbook step "${current.title}" -> ${current.status}${current.decisionChosen ? ` (Decision: ${current.decisionChosen})` : ''}`,
    actorId: userId,
    metadata: {
      sessionId: session.id,
      runbookId: session.runbookId,
      stepId: current.stepId,
      stepKey: current.stepKey,
      status: current.status,
      decisionChosen: current.decisionChosen,
      branchTargetStepKey: current.branchTargetStepKey,
    },
  });

  publishSessionEvent(organizationId, 'runbook.session_updated', updated);
  return updated;
}

/**
 * Executes a read-only QUERY step prefilled for the incident time window.
 */
export async function executeRunbookQueryStep({
  db = prisma,
  organizationId,
  userId,
  sessionId,
  stepId,
}) {
  const session = await getRunbookSession({ db, organizationId, sessionId });
  const incident = await db.incident.findUnique({ where: { id: session.incidentId } });
  if (!incident || incident.organizationId !== organizationId) {
    throw new NotFoundError('Incident not found');
  }

  const states = Array.isArray(session.stepStates) ? [...session.stepStates] : [];
  const idx = states.findIndex((s) => s.stepId === stepId || s.stepKey === stepId);
  if (idx === -1) {
    throw new NotFoundError('Runbook step not found in session');
  }

  const current = { ...states[idx] };
  if (current.type !== 'QUERY') {
    throw new BadRequestError('Only QUERY steps can be executed as read-only queries');
  }

  const windowMinutes = Number(current.config?.timeWindowMinutes || 60);
  const incidentEnd = incident.resolvedAt ? new Date(incident.resolvedAt) : new Date();
  const incidentStart = new Date(
    new Date(incident.startedAt || incident.createdAt).getTime() - windowMinutes * 60 * 1000
  );
  const source = String(current.config?.source || 'METRICS').toUpperCase();
  const queryText = String(current.config?.query || '').trim();
  const targetServiceId = current.config?.serviceId || incident.serviceId || null;

  let rows = [];
  let summary = '';

  if (source === 'LOGS') {
    const allLogs = db.logEntry?.findMany
      ? await db.logEntry.findMany({ where: { organizationId }, take: 200 })
      : [];
    const qLower = queryText.replace(/^level:/i, '').toLowerCase();
    rows = allLogs
      .filter((l) => {
        const ts = new Date(l.ts || l.createdAt).getTime();
        if (ts < incidentStart.getTime() || ts > incidentEnd.getTime()) return false;
        if (targetServiceId && l.serviceId && l.serviceId !== targetServiceId) return false;
        if (qLower) {
          const msg = `${l.level || ''} ${l.message || ''}`.toLowerCase();
          return msg.includes(qLower);
        }
        return true;
      })
      .slice(0, 25);
    summary = `Found ${rows.length} log entries in incident window (${windowMinutes}m pre-incident to now).`;
  } else if (source === 'TRACES') {
    const allSpans = db.traceSpan?.findMany
      ? await db.traceSpan.findMany({ where: { organizationId }, take: 200 })
      : [];
    rows = allSpans
      .filter((sp) => {
        const ts = new Date(sp.startTime || sp.createdAt).getTime();
        if (ts < incidentStart.getTime() || ts > incidentEnd.getTime()) return false;
        if (targetServiceId && sp.serviceId && sp.serviceId !== targetServiceId) return false;
        return true;
      })
      .slice(0, 25);
    summary = `Found ${rows.length} trace spans in incident window.`;
  } else {
    // METRICS
    const aggregates = db.metricAggregate?.findMany
      ? await db.metricAggregate.findMany({
          where: {
            organizationId,
            ...(targetServiceId ? { serviceId: targetServiceId } : {}),
          },
          take: 50,
        })
      : [];
    rows = aggregates.filter((a) => {
      const ts = new Date(a.bucketStart || a.createdAt || Date.now()).getTime();
      return ts >= incidentStart.getTime() && ts <= incidentEnd.getTime();
    });
    summary = `Retrieved ${rows.length} metric buckets for incident window.`;
  }

  const now = new Date();
  current.startedAt = current.startedAt || now.toISOString();
  current.completedAt = now.toISOString();
  current.completedBy = userId || null;
  current.status = 'COMPLETED';
  current.queryResult = {
    source,
    query: queryText,
    serviceId: targetServiceId,
    windowStart: incidentStart.toISOString(),
    windowEnd: incidentEnd.toISOString(),
    summary,
    count: rows.length,
    rows: rows.slice(0, 20),
    executedAt: now.toISOString(),
  };

  states[idx] = current;

  const updated = await db.runbookSession.update({
    where: { id: session.id },
    data: { stepStates: states },
    include: { runbook: { include: { steps: true } }, actionApprovals: true },
  });

  await recordIncidentTimelineEvent({
    db,
    organizationId,
    incidentId: session.incidentId,
    type: 'RUNBOOK_QUERY_EXECUTED',
    description: `Executed ${source} query for "${current.title}": ${summary}`,
    actorId: userId,
    metadata: { sessionId: session.id, stepId: current.stepId, source, count: rows.length },
  });

  publishSessionEvent(organizationId, 'runbook.session_updated', updated);
  return updated;
}

export async function requestRunbookActionApproval({
  db = prisma,
  organizationId,
  userId,
  sessionId,
  stepId,
  reason = null,
}) {
  const org = await db.organization.findUnique({ where: { id: organizationId } });
  if (!org) throw new NotFoundError('Organization not found');
  if (!org.runbookActionsEnabled) {
    throw new ForbiddenError(
      'Runbook ACTION steps are disabled by default for this organization. An ADMIN must enable them first.'
    );
  }

  const session = await getRunbookSession({ db, organizationId, sessionId });
  const states = Array.isArray(session.stepStates) ? [...session.stepStates] : [];
  const idx = states.findIndex((s) => s.stepId === stepId || s.stepKey === stepId);
  if (idx === -1) throw new NotFoundError('Runbook step not found in session');

  const current = { ...states[idx] };
  if (current.type !== 'ACTION') {
    throw new BadRequestError('Approval gate is only required for ACTION steps');
  }

  const actionType = String(current.config?.actionType || 'WEBHOOK').toUpperCase();
  const target =
    actionType === 'AUTOMATION'
      ? String(current.config?.automationId || '')
      : String(current.config?.webhookUrl || '');

  if (!target) {
    throw new BadRequestError(`ACTION step is missing target for ${actionType}`);
  }

  const approval = await db.runbookActionApproval.create({
    data: {
      organizationId,
      sessionId: session.id,
      runbookId: session.runbookId,
      stepId: current.stepId,
      incidentId: session.incidentId,
      actionType,
      target,
      payload: {
        method: current.config?.method || 'POST',
        headers: current.config?.headers || {},
        body: current.config?.body || {
          incidentId: session.incidentId,
          sessionId: session.id,
          runbookId: session.runbookId,
        },
      },
      status: 'PENDING',
      requestedBy: userId || null,
      requestReason: reason || null,
    },
  });

  current.status = 'WAITING_APPROVAL';
  current.startedAt = current.startedAt || new Date().toISOString();
  current.approvalId = approval.id;
  states[idx] = current;

  const updated = await db.runbookSession.update({
    where: { id: session.id },
    data: { stepStates: states },
    include: { runbook: { include: { steps: true } }, actionApprovals: true },
  });

  await recordIncidentTimelineEvent({
    db,
    organizationId,
    incidentId: session.incidentId,
    type: 'RUNBOOK_ACTION_APPROVAL_REQUESTED',
    description: `Requested approval for ACTION step "${current.title}" (${actionType})`,
    actorId: userId,
    metadata: { sessionId: session.id, approvalId: approval.id, actionType, target },
  });

  publishSessionEvent(organizationId, 'runbook.session_updated', updated);
  return { session: updated, approval };
}

export async function decideRunbookActionApproval({
  db = prisma,
  organizationId,
  userId,
  approvalId,
  decision,
  reason,
  auditService = null,
  fetchFn = safeFetch,
}) {
  const org = await db.organization.findUnique({ where: { id: organizationId } });
  if (!org) throw new NotFoundError('Organization not found');
  if (!org.runbookActionsEnabled) {
    throw new ForbiddenError(
      'Runbook ACTION steps are disabled for this organization. An ADMIN must enable them first.'
    );
  }

  const approval = await db.runbookActionApproval.findUnique({ where: { id: approvalId } });
  if (!approval || approval.organizationId !== organizationId) {
    throw new NotFoundError('Runbook action approval not found');
  }
  if (approval.status !== 'PENDING') {
    throw new BadRequestError(`Approval has already been ${approval.status}`);
  }

  const now = new Date();
  const session = await getRunbookSession({ db, organizationId, sessionId: approval.sessionId });
  const states = Array.isArray(session.stepStates) ? [...session.stepStates] : [];
  const idx = states.findIndex((s) => s.stepId === approval.stepId);

  if (decision === 'REJECTED') {
    const rejected = await db.runbookActionApproval.update({
      where: { id: approval.id },
      data: {
        status: 'REJECTED',
        approvedBy: userId,
        approvedAt: now,
        decisionReason: reason,
        result: { rejected: true },
      },
    });

    if (idx !== -1) {
      states[idx] = {
        ...states[idx],
        status: 'SKIPPED',
        completedAt: now.toISOString(),
        completedBy: userId,
        notes: `Action rejected: ${reason}`,
      };
      await db.runbookSession.update({
        where: { id: session.id },
        data: { stepStates: states },
      });
    }

    if (auditService?.log) {
      await auditService.log({
        organizationId,
        actorId: userId,
        action: 'RUNBOOK_ACTION_REJECTED',
        resourceType: 'runbook_action_approval',
        resourceId: approval.id,
        metadata: { reason, actionType: approval.actionType, target: approval.target },
      });
    }

    await recordIncidentTimelineEvent({
      db,
      organizationId,
      incidentId: approval.incidentId,
      type: 'RUNBOOK_ACTION_REJECTED',
      description: `Rejected runbook action (${approval.actionType}): ${reason}`,
      actorId: userId,
      metadata: { approvalId: approval.id, reason },
    });

    const refreshed = await getRunbookSession({ db, organizationId, sessionId: session.id });
    publishSessionEvent(organizationId, 'runbook.session_updated', refreshed);
    return { approval: rejected, session: refreshed };
  }

  // APPROVED -> execute action
  let execResult = {};
  let execStatus = 'EXECUTED';

  try {
    if (approval.actionType === 'WEBHOOK') {
      const payload = approval.payload || {};
      const res = await fetchFn(approval.target, {
        method: payload.method || 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(payload.headers || {}),
        },
        body: JSON.stringify(payload.body || {}),
        timeoutMs: 8000,
      });
      execResult = {
        ok: res.ok,
        statusCode: res.status,
      };
      if (!res.ok) {
        execStatus = 'FAILED';
      }
    } else if (approval.actionType === 'AUTOMATION') {
      const automation = await db.automation.findUnique({ where: { id: approval.target } });
      if (!automation || automation.organizationId !== organizationId) {
        throw new NotFoundError('Target automation not found');
      }
      const execution = await db.automationExecution.create({
        data: {
          organizationId,
          automationId: automation.id,
          automationVersion: automation.version || 1,
          eventId: `runbook-approval:${approval.id}`,
          eventType: 'runbook.action',
          eventPayload: {
            incidentId: approval.incidentId,
            runbookId: approval.runbookId,
            sessionId: approval.sessionId,
            stepId: approval.stepId,
            approvedBy: userId,
          },
          status: 'PENDING',
        },
      });
      execResult = {
        automationId: automation.id,
        executionId: execution.id,
        status: execution.status,
      };
    } else {
      throw new BadRequestError(`Unsupported action type: ${approval.actionType}`);
    }
  } catch (err) {
    execStatus = 'FAILED';
    execResult = { error: err?.message || 'Action execution failed' };
  }

  const updatedApproval = await db.runbookActionApproval.update({
    where: { id: approval.id },
    data: {
      status: execStatus,
      approvedBy: userId,
      approvedAt: now,
      decisionReason: reason,
      result: execResult,
      executedAt: new Date(),
    },
  });

  if (idx !== -1) {
    states[idx] = {
      ...states[idx],
      status: execStatus === 'EXECUTED' ? 'COMPLETED' : 'FAILED',
      completedAt: new Date().toISOString(),
      completedBy: userId,
      evidence: execResult,
    };
    await db.runbookSession.update({
      where: { id: session.id },
      data: { stepStates: states },
    });
  }

  if (auditService?.log) {
    await auditService.log({
      organizationId,
      actorId: userId,
      action: 'RUNBOOK_ACTION_EXECUTED',
      resourceType: 'runbook_action_approval',
      resourceId: approval.id,
      metadata: {
        approver: userId,
        reason,
        actionType: approval.actionType,
        target: approval.target,
        status: execStatus,
        result: execResult,
      },
    });
  }

  await recordIncidentTimelineEvent({
    db,
    organizationId,
    incidentId: approval.incidentId,
    type: 'RUNBOOK_ACTION_EXECUTED',
    description: `Approved & executed runbook action (${approval.actionType}): ${execStatus} — Reason: ${reason}`,
    actorId: userId,
    metadata: {
      approvalId: approval.id,
      approver: userId,
      reason,
      status: execStatus,
      result: execResult,
    },
  });

  const refreshed = await getRunbookSession({ db, organizationId, sessionId: session.id });
  publishSessionEvent(organizationId, 'runbook.session_updated', refreshed);
  return { approval: updatedApproval, session: refreshed };
}

export async function completeRunbookSession({
  db = prisma,
  organizationId,
  userId,
  sessionId,
  outcome = 'MITIGATED',
  notes = null,
}) {
  const session = await getRunbookSession({ db, organizationId, sessionId });
  const now = new Date();
  const durationSeconds = Math.max(
    0,
    Math.round((now.getTime() - new Date(session.startedAt).getTime()) / 1000)
  );
  const status = outcome === 'ABANDONED' ? 'ABANDONED' : 'COMPLETED';

  const updated = await db.runbookSession.update({
    where: { id: session.id },
    data: {
      status,
      outcome,
      notes: notes ?? session.notes,
      completedAt: now,
      durationSeconds,
    },
    include: { runbook: { include: { steps: true } }, actionApprovals: true },
  });

  await recordIncidentTimelineEvent({
    db,
    organizationId,
    incidentId: session.incidentId,
    type: 'RUNBOOK_COMPLETED',
    description: `Completed runbook "${session.runbook?.title || session.runbookId}" with outcome ${outcome} in ${durationSeconds}s`,
    actorId: userId,
    metadata: {
      sessionId: session.id,
      runbookId: session.runbookId,
      outcome,
      durationSeconds,
    },
  });

  publishSessionEvent(organizationId, 'runbook.session_completed', updated);
  return updated;
}
