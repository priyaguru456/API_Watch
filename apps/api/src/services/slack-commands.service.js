import { prisma } from '@apiwatch/db';
import { safeFetch } from '@apiwatch/ssrf-guard';
import { createAuditService } from './audit.service.js';
import { investigateIncidentWithAi } from './ai-investigation.service.js';
import { hasSlackPermission } from './slack-identity.service.js';
import { buildExplainBlocks, formatIncidentCode } from './slack-blocks.service.js';
import { syncIncidentStatusToSlack } from './slack-sync.service.js';

/**
 * Parses duration strings like "1h", "30m", "2d" into milliseconds.
 */
export function parseDurationMs(input) {
  if (!input) return null;
  const match = String(input)
    .trim()
    .match(/^(\d+)(m|h|d)$/i);
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = { m: 60_000, h: 3_600_000, d: 86_400_000 };
  return value * multipliers[unit];
}

/**
 * Resolves an incident by `INC-12` (incidentNumber: 12), `INC-<prefix>`, or UUID.
 */
export async function resolveIncidentRef({ db, organizationId, ref }) {
  if (!ref) return null;
  const clean = String(ref).trim();
  const numMatch = clean.match(/^INC-(\d+)$/i);
  if (numMatch) {
    const num = Number(numMatch[1]);
    const byNum = await db.incident.findFirst({
      where: { organizationId, incidentNumber: num },
    });
    if (byNum) return byNum;
  }

  const byId = await db.incident.findUnique({ where: { id: clean } }).catch(() => null);
  if (byId && byId.organizationId === organizationId) return byId;

  const prefix = clean.replace(/^INC-/i, '').toLowerCase();
  const all = await db.incident.findMany({ where: { organizationId } });
  return all.find((inc) => inc.id.toLowerCase().startsWith(prefix)) || null;
}

/**
 * Resolves a service by name (case-insensitive) or UUID.
 */
export async function resolveServiceRef({ db, organizationId, ref }) {
  if (!ref) return null;
  const clean = String(ref).trim();
  const byId = await db.service.findUnique({ where: { id: clean } }).catch(() => null);
  if (byId && byId.organizationId === organizationId) return byId;

  const services = await db.service.findMany({ where: { organizationId } });
  return services.find((s) => s.name.toLowerCase() === clean.toLowerCase()) || null;
}

/**
 * Resolves an @user mention (`<@U123|alice>`, `<@U123>`, `@alice@acme.com`, or userId) to an APIWatch User in the org.
 */
export async function resolveTargetUser({ db, organizationId, slackTeamId, targetToken }) {
  if (!targetToken) return null;
  const clean = String(targetToken).trim();

  // Slack mention format: <@U123|name> or <@U123>
  const slackMention = clean.match(/^<@([A-Z0-9_]+)(?:\|[^>]+)?>$/i);
  if (slackMention) {
    const slackUserId = slackMention[1];
    const mapping = await db.slackUserMapping.findUnique({
      where: { slackTeamId_slackUserId: { slackTeamId, slackUserId } },
    });
    if (mapping && mapping.organizationId === organizationId) {
      return db.user.findUnique({ where: { id: mapping.userId } });
    }
    return null;
  }

  const emailCandidate = clean.replace(/^@/, '').toLowerCase();
  if (emailCandidate.includes('@')) {
    const user = await db.user.findUnique({ where: { email: emailCandidate } });
    if (user) {
      const membership = await db.membership.findUnique({
        where: { organizationId_userId: { organizationId, userId: user.id } },
      });
      if (membership) return user;
    }
  }

  const byId = await db.user.findUnique({ where: { id: clean } }).catch(() => null);
  if (byId) {
    const membership = await db.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: byId.id } },
    });
    if (membership) return byId;
  }
  return null;
}

function resolveCurrentOnCallUserId(schedule, overrides = [], atTime = new Date()) {
  const targetMs = atTime.getTime();
  for (const ov of overrides) {
    if (
      targetMs >= new Date(ov.startTime).getTime() &&
      targetMs <= new Date(ov.endTime).getTime() &&
      ov.userId
    ) {
      return { userId: ov.userId, isOverride: true };
    }
  }
  const rotations = Array.isArray(schedule.rotations) ? schedule.rotations : [];
  if (rotations.length === 0) return { userId: null, isOverride: false };
  const rot = rotations[0];
  const userIds = Array.isArray(rot.userIds) ? rot.userIds : [];
  if (userIds.length === 0) return { userId: null, isOverride: false };
  const periodMs = (rot.type || 'WEEKLY').toUpperCase() === 'DAILY' ? 86_400_000 : 7 * 86_400_000;
  const startMs = rot.startDate
    ? new Date(rot.startDate).getTime()
    : new Date(schedule.createdAt || Date.now()).getTime();
  const idx = Math.floor(Math.max(0, targetMs - startMs) / periodMs) % userIds.length;
  return { userId: userIds[idx], isOverride: false };
}

/**
 * Transitions an incident's status and records IncidentEvent + AuditLog + Slack sync.
 */
export async function updateIncidentStatusFromSlack({
  db,
  vault = null,
  auditService,
  organizationId,
  incident,
  toStatus,
  actorUser,
  slackContext = {},
  integration = null,
  fetchFn = safeFetch,
}) {
  const now = new Date();
  const previousStatus = incident.status;
  const updateData = { status: toStatus };

  if (toStatus === 'ACKNOWLEDGED' && !incident.acknowledgedAt) {
    updateData.acknowledgedAt = now;
    const detectedAt = new Date(incident.detectedAt || incident.createdAt);
    updateData.mttdSeconds = Math.max(0, Math.round((now - detectedAt) / 1000));
  }
  if (toStatus === 'RESOLVED' && !incident.resolvedAt) {
    updateData.resolvedAt = now;
    const detectedAt = new Date(incident.detectedAt || incident.createdAt);
    updateData.mttrSeconds = Math.max(0, Math.round((now - detectedAt) / 1000));
  }

  const updated = await db.incident.update({
    where: { id: incident.id },
    data: updateData,
  });

  await db.incidentEvent.create({
    data: {
      organizationId,
      incidentId: updated.id,
      type: 'STATUS_CHANGE',
      fromStatus: previousStatus,
      toStatus,
      description: `Status changed from ${previousStatus} to ${toStatus} via Slack by ${actorUser.email}`,
      actorId: actorUser.id,
    },
  });

  await auditService.log({
    organizationId,
    actor: actorUser,
    action: `slack.incident.${toStatus.toLowerCase()}`,
    target: { type: 'incident', id: updated.id },
    details: { fromStatus: previousStatus, toStatus, ...slackContext },
  });

  await syncIncidentStatusToSlack({
    db,
    vault,
    organizationId,
    incident: updated,
    previousStatus,
    actorName: actorUser.name || actorUser.email,
    integration,
    fetchFn,
  }).catch(() => {});

  return updated;
}

/**
 * Executes a parsed `/apiwatch <subcommand> [args...]` command with RBAC & audit logging.
 */
export async function executeSlackCommand({
  db = prisma,
  vault = null,
  auditService = createAuditService({ db }),
  organizationId,
  identity,
  slackTeamId,
  slackUserId,
  text = '',
  integration = null,
  fetchFn = safeFetch,
  aiFetchImpl = globalThis.fetch,
  aiApiKey = process.env.ANTHROPIC_API_KEY,
}) {
  const tokens = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const subcommand = (tokens[0] || 'help').toLowerCase();
  const args = tokens.slice(1);
  const actorUser = identity.user;
  const permissions = identity.permissions || [];

  const deny = async (requiredPerm) => {
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.command.denied',
      target: { type: 'slack_command', id: subcommand },
      details: { requiredPermission: requiredPerm, slackUserId, slackTeamId, text },
    });
    return {
      response_type: 'ephemeral',
      text: `⛔ Permission denied: your role lacks \`${requiredPerm}\` required for \`/apiwatch ${subcommand}\`.`,
    };
  };

  if (subcommand === 'status') {
    if (!hasSlackPermission(permissions, 'services:read')) return deny('services:read');
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.command.status',
      target: { type: 'organization', id: organizationId },
      details: { service: args[0] || null, slackUserId },
    });

    if (args[0]) {
      const service = await resolveServiceRef({ db, organizationId, ref: args[0] });
      if (!service) {
        return { response_type: 'ephemeral', text: `Service \`${args[0]}\` not found.` };
      }
      const openInc = await db.incident.findFirst({
        where: { organizationId, serviceId: service.id, status: { notIn: ['RESOLVED'] } },
      });
      return {
        response_type: 'in_channel',
        text: `📡 *${service.name}* (${service.environment || 'PROD'}): *${service.status}*${openInc ? ` — Active incident: ${formatIncidentCode(openInc)} (${openInc.severity})` : ' — No active incidents'}`,
      };
    }

    const services = await db.service.findMany({ where: { organizationId } });
    const openIncidents = await db.incident.findMany({
      where: { organizationId, status: { notIn: ['RESOLVED'] } },
    });
    const down = services.filter((s) => s.status === 'DOWN').length;
    const degraded = services.filter((s) => s.status === 'DEGRADED').length;
    const op = services.filter((s) => s.status === 'OPERATIONAL').length;

    return {
      response_type: 'in_channel',
      text: `📊 *APIWatch Status*: ${op} operational, ${degraded} degraded, ${down} down | *${openIncidents.length}* open incident(s).`,
    };
  }

  if (subcommand === 'incidents') {
    if (!hasSlackPermission(permissions, 'incidents:read')) return deny('incidents:read');
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.command.incidents',
      target: { type: 'organization', id: organizationId },
      details: { slackUserId },
    });

    const open = await db.incident.findMany({
      where: { organizationId, status: { notIn: ['RESOLVED'] } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    if (open.length === 0) {
      return { response_type: 'in_channel', text: '✅ No open incidents.' };
    }
    const lines = open.map(
      (inc) => `• *${formatIncidentCode(inc)}* [${inc.severity}] *${inc.status}* — ${inc.title}`
    );
    return {
      response_type: 'in_channel',
      text: `🚨 *Open Incidents (${open.length}):*\n${lines.join('\n')}`,
    };
  }

  if (subcommand === 'ack') {
    if (!hasSlackPermission(permissions, 'incidents:update')) return deny('incidents:update');
    const incident = await resolveIncidentRef({ db, organizationId, ref: args[0] });
    if (!incident)
      return { response_type: 'ephemeral', text: `Incident \`${args[0] || ''}\` not found.` };

    const updated = await updateIncidentStatusFromSlack({
      db,
      vault,
      auditService,
      organizationId,
      incident,
      toStatus: 'ACKNOWLEDGED',
      actorUser,
      slackContext: { slackUserId, slackTeamId, command: 'ack' },
      integration,
      fetchFn,
    });
    return {
      response_type: 'in_channel',
      text: `✅ *${formatIncidentCode(updated)}* acknowledged by *${actorUser.name || actorUser.email}*.`,
    };
  }

  if (subcommand === 'resolve') {
    if (!hasSlackPermission(permissions, 'incidents:update')) return deny('incidents:update');
    const incident = await resolveIncidentRef({ db, organizationId, ref: args[0] });
    if (!incident)
      return { response_type: 'ephemeral', text: `Incident \`${args[0] || ''}\` not found.` };

    const updated = await updateIncidentStatusFromSlack({
      db,
      vault,
      auditService,
      organizationId,
      incident,
      toStatus: 'RESOLVED',
      actorUser,
      slackContext: { slackUserId, slackTeamId, command: 'resolve' },
      integration,
      fetchFn,
    });
    return {
      response_type: 'in_channel',
      text: `✅ *${formatIncidentCode(updated)}* resolved by *${actorUser.name || actorUser.email}* (MTTR: ${updated.mttrSeconds ?? 0}s).`,
    };
  }

  if (subcommand === 'assign') {
    if (!hasSlackPermission(permissions, 'incidents:update')) return deny('incidents:update');
    const incident = await resolveIncidentRef({ db, organizationId, ref: args[0] });
    if (!incident)
      return { response_type: 'ephemeral', text: `Incident \`${args[0] || ''}\` not found.` };
    const targetUser = await resolveTargetUser({
      db,
      organizationId,
      slackTeamId,
      targetToken: args[1],
    });
    if (!targetUser) {
      return {
        response_type: 'ephemeral',
        text: `Could not resolve user \`${args[1] || ''}\` in this organization.`,
      };
    }

    const updated = await db.incident.update({
      where: { id: incident.id },
      data: { assignedTo: targetUser.id },
    });
    await db.incidentEvent.create({
      data: {
        organizationId,
        incidentId: updated.id,
        type: 'ASSIGNED',
        description: `Assigned to ${targetUser.email} via Slack by ${actorUser.email}`,
        actorId: actorUser.id,
      },
    });
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.command.assign',
      target: { type: 'incident', id: updated.id },
      details: { assignedTo: targetUser.id, slackUserId },
    });
    await syncIncidentStatusToSlack({
      db,
      vault,
      organizationId,
      incident: updated,
      actorName: actorUser.name || actorUser.email,
      summaryNote: `Assigned to ${targetUser.name || targetUser.email}`,
      integration,
      fetchFn,
    }).catch(() => {});

    return {
      response_type: 'in_channel',
      text: `👤 *${formatIncidentCode(updated)}* assigned to *${targetUser.name || targetUser.email}*.`,
    };
  }

  if (subcommand === 'oncall') {
    if (!hasSlackPermission(permissions, 'incidents:read')) return deny('incidents:read');
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.command.oncall',
      target: { type: 'organization', id: organizationId },
      details: { slackUserId },
    });

    const schedules = await db.onCallSchedule.findMany({
      where: { organizationId },
      include: { overrides: true },
    });
    if (schedules.length === 0) {
      return { response_type: 'in_channel', text: '📅 No on-call schedules configured.' };
    }
    const lines = [];
    for (const sched of schedules) {
      const resolved = resolveCurrentOnCallUserId(sched, sched.overrides || [], new Date());
      let userLabel = 'Unassigned';
      if (resolved.userId) {
        const u = await db.user.findUnique({ where: { id: resolved.userId } });
        userLabel = u
          ? `${u.name || u.email}${resolved.isOverride ? ' (Override)' : ''}`
          : resolved.userId;
      }
      lines.push(`• *${sched.name}*: ${userLabel}`);
    }
    return { response_type: 'in_channel', text: `📟 *Current On-Call:*\n${lines.join('\n')}` };
  }

  if (subcommand === 'silence') {
    if (!hasSlackPermission(permissions, 'monitors:update')) return deny('monitors:update');
    const service = await resolveServiceRef({ db, organizationId, ref: args[0] });
    if (!service)
      return { response_type: 'ephemeral', text: `Service \`${args[0] || ''}\` not found.` };
    const durationMs = parseDurationMs(args[1] || '1h');
    if (!durationMs) {
      return {
        response_type: 'ephemeral',
        text: 'Invalid duration. Use e.g. `30m`, `1h`, or `1d`.',
      };
    }

    const startTime = new Date();
    const endTime = new Date(startTime.getTime() + durationMs);
    const mw = await db.maintenanceWindow.create({
      data: {
        organizationId,
        name: `Slack silence: ${service.name} (${args[1] || '1h'})`,
        serviceIds: [service.id],
        startTime,
        endTime,
        suppressAlerts: true,
      },
    });
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.command.silence',
      target: { type: 'service', id: service.id },
      details: { maintenanceWindowId: mw.id, duration: args[1] || '1h', slackUserId },
    });

    return {
      response_type: 'in_channel',
      text: `🔕 Silenced alerts for *${service.name}* until \`${endTime.toISOString()}\`.`,
    };
  }

  if (subcommand === 'check') {
    if (!hasSlackPermission(permissions, 'monitors:update')) return deny('monitors:update');
    const service = await resolveServiceRef({ db, organizationId, ref: args[0] });
    if (!service)
      return { response_type: 'ephemeral', text: `Service \`${args[0] || ''}\` not found.` };

    const start = Date.now();
    let statusCode = 200;
    let isSuccess = true;
    let errorMessage = null;

    if (process.env.NODE_ENV !== 'test' || fetchFn !== safeFetch) {
      try {
        const res = await fetchFn(service.url, {
          method: service.method || 'GET',
          timeoutMs: 5000,
        });
        statusCode = res.status ?? res.statusCode ?? 200;
        isSuccess = statusCode >= 200 && statusCode < 400;
        if (!isSuccess) errorMessage = `HTTP ${statusCode}`;
      } catch (err) {
        statusCode = 0;
        isSuccess = false;
        errorMessage = err.message;
      }
    }

    const responseTimeMs = Math.max(1, Date.now() - start);
    await db.checkResult.create({
      data: {
        organizationId,
        serviceId: service.id,
        statusCode,
        responseTimeMs,
        isSuccess,
        errorMessage,
        region: (service.regions && service.regions[0]) || 'us-east-1',
        checkedAt: new Date(),
      },
    });
    await db.service.update({
      where: { id: service.id },
      data: { lastCheckedAt: new Date(), status: isSuccess ? 'OPERATIONAL' : 'DOWN' },
    });
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.command.check',
      target: { type: 'service', id: service.id },
      details: { statusCode, isSuccess, responseTimeMs, slackUserId },
    });

    return {
      response_type: 'in_channel',
      text: `${isSuccess ? '✅' : '❌'} *Check ${service.name}*: ${isSuccess ? 'PASS' : 'FAIL'} (HTTP ${statusCode}, ${responseTimeMs}ms)${errorMessage ? ` — ${errorMessage}` : ''}`,
    };
  }

  if (subcommand === 'explain') {
    if (!hasSlackPermission(permissions, 'incidents:read')) return deny('incidents:read');
    const incident = await resolveIncidentRef({ db, organizationId, ref: args[0] });
    if (!incident)
      return { response_type: 'ephemeral', text: `Incident \`${args[0] || ''}\` not found.` };

    const investigation = await investigateIncidentWithAi({
      db,
      organizationId,
      userId: actorUser.id,
      incidentId: incident.id,
      mode: 'explain',
      fetchImpl: aiFetchImpl,
      apiKey: aiApiKey,
    });

    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.command.explain',
      target: { type: 'incident', id: incident.id },
      details: { fallback: Boolean(investigation?.fallback), slackUserId },
    });

    const formatted = buildExplainBlocks({ incident, investigation });
    return {
      response_type: 'in_channel',
      ...formatted,
    };
  }

  return {
    response_type: 'ephemeral',
    text: [
      '*APIWatch Slack Commands:*',
      '• `/apiwatch status [service]`',
      '• `/apiwatch incidents`',
      '• `/apiwatch ack <INC-id>`',
      '• `/apiwatch resolve <INC-id>`',
      '• `/apiwatch assign <INC-id> @user`',
      '• `/apiwatch oncall`',
      '• `/apiwatch silence <service> 1h`',
      '• `/apiwatch check <service>`',
      '• `/apiwatch explain <INC-id>`',
    ].join('\n'),
  };
}

/**
 * Handles Slack interactive Block Kit actions (Acknowledge, Escalate, Assign to me, Status select).
 */
export async function executeSlackInteraction({
  db = prisma,
  vault = null,
  auditService = createAuditService({ db }),
  organizationId,
  identity,
  slackTeamId,
  slackUserId,
  action,
  integration = null,
  fetchFn = safeFetch,
}) {
  const actorUser = identity.user;
  const permissions = identity.permissions || [];
  if (!hasSlackPermission(permissions, 'incidents:update')) {
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.action.denied',
      target: { type: 'slack_action', id: action?.action_id || 'unknown' },
      details: { requiredPermission: 'incidents:update', slackUserId, slackTeamId },
    });
    return {
      ok: false,
      ephemeralText: '⛔ Permission denied: `incidents:update` is required.',
    };
  }

  const actionId = action?.action_id;
  // Extract incidentId from button value or block_id (`incident_actions_<id>`)
  let incidentId = action?.value;
  if (!incidentId && action?.block_id?.startsWith('incident_actions_')) {
    incidentId = action.block_id.replace('incident_actions_', '');
  }
  if (actionId === 'incident_status_select' && action?.block_id?.startsWith('incident_actions_')) {
    incidentId = action.block_id.replace('incident_actions_', '');
  }

  const incident = await db.incident.findUnique({ where: { id: incidentId } });
  if (!incident || incident.organizationId !== organizationId) {
    return { ok: false, ephemeralText: 'Incident not found.' };
  }

  if (actionId === 'incident_ack') {
    const updated = await updateIncidentStatusFromSlack({
      db,
      vault,
      auditService,
      organizationId,
      incident,
      toStatus: 'ACKNOWLEDGED',
      actorUser,
      slackContext: { slackUserId, slackTeamId, actionId },
      integration,
      fetchFn,
    });
    return { ok: true, incident: updated };
  }

  if (actionId === 'incident_status_select') {
    const selectedStatus = action?.selected_option?.value;
    if (!selectedStatus) return { ok: false, ephemeralText: 'Invalid status selection.' };
    const updated = await updateIncidentStatusFromSlack({
      db,
      vault,
      auditService,
      organizationId,
      incident,
      toStatus: selectedStatus,
      actorUser,
      slackContext: { slackUserId, slackTeamId, actionId },
      integration,
      fetchFn,
    });
    return { ok: true, incident: updated };
  }

  if (actionId === 'incident_assign_me') {
    const updated = await db.incident.update({
      where: { id: incident.id },
      data: { assignedTo: actorUser.id },
    });
    await db.incidentEvent.create({
      data: {
        organizationId,
        incidentId: updated.id,
        type: 'ASSIGNED',
        description: `Assigned to ${actorUser.email} via Slack button`,
        actorId: actorUser.id,
      },
    });
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.action.assign_me',
      target: { type: 'incident', id: updated.id },
      details: { assignedTo: actorUser.id, slackUserId },
    });
    await syncIncidentStatusToSlack({
      db,
      vault,
      organizationId,
      incident: updated,
      actorName: actorUser.name || actorUser.email,
      summaryNote: `Assigned to ${actorUser.name || actorUser.email}`,
      integration,
      fetchFn,
    }).catch(() => {});
    return { ok: true, incident: updated };
  }

  if (actionId === 'incident_escalate') {
    const nextStep = (incident.currentEscalationStep || 0) + 1;
    const nextSev =
      incident.severity === 'SEV3'
        ? 'SEV2'
        : incident.severity === 'SEV2'
          ? 'SEV1'
          : incident.severity;
    const updated = await db.incident.update({
      where: { id: incident.id },
      data: {
        currentEscalationStep: nextStep,
        lastEscalatedAt: new Date(),
        severity: nextSev,
      },
    });
    await db.incidentEvent.create({
      data: {
        organizationId,
        incidentId: updated.id,
        type: 'ESCALATED',
        description: `Escalated to step ${nextStep} (${nextSev}) via Slack by ${actorUser.email}`,
        actorId: actorUser.id,
      },
    });
    await auditService.log({
      organizationId,
      actor: actorUser,
      action: 'slack.action.escalate',
      target: { type: 'incident', id: updated.id },
      details: { currentEscalationStep: nextStep, severity: nextSev, slackUserId },
    });
    await syncIncidentStatusToSlack({
      db,
      vault,
      organizationId,
      incident: updated,
      actorName: actorUser.name || actorUser.email,
      summaryNote: `Escalated to step ${nextStep} (${nextSev})`,
      integration,
      fetchFn,
    }).catch(() => {});
    return { ok: true, incident: updated };
  }

  return { ok: false, ephemeralText: `Unsupported action: ${actionId}` };
}
