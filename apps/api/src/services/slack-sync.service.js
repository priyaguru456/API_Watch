import { prisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import { safeFetch } from '@apiwatch/ssrf-guard';
import { callSlackApi } from './slack-client.service.js';
import { buildIncidentSlackBlocks, formatIncidentCode } from './slack-blocks.service.js';
import { resolveSlackUserIdentity } from './slack-identity.service.js';
import { matchRunbooksForIncident } from './runbook.service.js';

async function getActiveSlackIntegration({ db, organizationId, integrationId = null }) {
  if (integrationId) {
    const found = await db.integration.findUnique({ where: { id: integrationId } });
    if (
      found &&
      found.organizationId === organizationId &&
      found.provider === 'SLACK' &&
      found.status === 'CONNECTED'
    ) {
      return found;
    }
  }
  return db.integration.findFirst({
    where: {
      organizationId,
      provider: 'SLACK',
      status: 'CONNECTED',
    },
  });
}

async function decryptBotToken({ db, vault, organizationId, integration }) {
  if (!integration?.encryptedTokens) return null;
  const vaultSvc = vault || createVaultService({ db });
  const parsed = JSON.parse(await vaultSvc.decrypt(organizationId, integration.encryptedTokens));
  return parsed?.accessToken || null;
}

async function recordSlackDeliveryFailure({
  db,
  organizationId,
  incidentId,
  channelId,
  error,
  dedupeKey,
}) {
  try {
    if (!db?.notificationDelivery?.create) return;
    await db.notificationDelivery.create({
      data: {
        organizationId,
        incidentId,
        channelType: 'SLACK',
        recipient: channelId || 'slack',
        status: 'RETRYING',
        reason: 'SLACK_UNAVAILABLE',
        dedupeKey: dedupeKey || `slack:${incidentId}:${Date.now()}`,
        attemptCount: 1,
        errorDetails: error?.message || 'Slack API unreachable',
      },
    });
  } catch {
    // Never fail web app operations if delivery logging fails
  }
}

/**
 * Posts a new interactive incident alert to Slack (creating a 1:1 thread mapping)
 * or updates the existing interactive alert message in place via chat.update.
 */
export async function postOrUpdateIncidentAlert({
  db = prisma,
  vault = null,
  organizationId,
  incident,
  service = null,
  integration = null,
  channelId = null,
  appBaseUrl = process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173',
  fetchFn = safeFetch,
}) {
  const activeIntegration =
    integration || (await getActiveSlackIntegration({ db, organizationId }));
  if (!activeIntegration) return { synced: false, reason: 'NO_SLACK_INTEGRATION' };

  const token = await decryptBotToken({
    db,
    vault,
    organizationId,
    integration: activeIntegration,
  });
  if (!token) return { synced: false, reason: 'NO_BOT_TOKEN' };

  let assigneeName = null;
  if (incident.assignedTo) {
    const assignee = await db.user
      .findUnique({ where: { id: incident.assignedTo } })
      .catch(() => null);
    assigneeName = assignee?.name || assignee?.email || incident.assignedTo;
  }

  const resolvedService =
    service ||
    (incident.serviceId
      ? await db.service.findUnique({ where: { id: incident.serviceId } }).catch(() => null)
      : null);

  const matchedRunbooks = db.runbook?.findMany
    ? await matchRunbooksForIncident({
        db,
        organizationId,
        incident,
        service: resolvedService,
        limit: 3,
      }).catch(() => [])
    : [];

  const payload = buildIncidentSlackBlocks({
    incident,
    service: resolvedService,
    assigneeName,
    matchedRunbooks,
    appBaseUrl,
  });

  const existingThread = await db.incidentSlackThread.findUnique({
    where: { incidentId: incident.id },
  });

  const targetChannel =
    existingThread?.channelId || channelId || activeIntegration.config?.channelId;
  if (!targetChannel) return { synced: false, reason: 'NO_CHANNEL_ID' };

  try {
    if (existingThread) {
      await callSlackApi({
        method: 'chat.update',
        token,
        body: {
          channel: existingThread.channelId,
          ts: existingThread.messageTs,
          text: payload.text,
          blocks: payload.blocks,
        },
        fetchFn,
      });
      await db.incidentSlackThread.update({
        where: { id: existingThread.id },
        data: { lastSyncedAt: new Date() },
      });
      return { synced: true, action: 'updated', thread: existingThread };
    }

    const res = await callSlackApi({
      method: 'chat.postMessage',
      token,
      body: {
        channel: targetChannel,
        text: payload.text,
        blocks: payload.blocks,
      },
      fetchFn,
    });

    const ts = res.ts || `${Math.floor(Date.now() / 1000)}.000100`;
    const thread = await db.incidentSlackThread.create({
      data: {
        organizationId,
        incidentId: incident.id,
        integrationId: activeIntegration.id,
        channelId: targetChannel,
        messageTs: ts,
        threadTs: ts,
      },
    });
    return { synced: true, action: 'created', thread };
  } catch (err) {
    await recordSlackDeliveryFailure({
      db,
      organizationId,
      incidentId: incident.id,
      channelId: targetChannel,
      error: err,
      dedupeKey: `slack-alert:${incident.id}:${incident.status}`,
    });
    return { synced: false, error: err.message, retryScheduled: true };
  }
}

/**
 * Syncs an incident status or assignment change to Slack:
 * - Updates the root interactive alert message in place
 * - Posts a status update in the incident thread
 * - Posts a recovery notice & archives war-room channel if RESOLVED
 */
export async function syncIncidentStatusToSlack({
  db = prisma,
  vault = null,
  organizationId,
  incident,
  previousStatus = null,
  actorName = 'APIWatch',
  summaryNote = null,
  integration = null,
  appBaseUrl = process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173',
  fetchFn = safeFetch,
}) {
  const alertRes = await postOrUpdateIncidentAlert({
    db,
    vault,
    organizationId,
    incident,
    integration,
    appBaseUrl,
    fetchFn,
  });

  const thread =
    alertRes.thread ||
    (await db.incidentSlackThread.findUnique({ where: { incidentId: incident.id } }));

  if (!thread) return alertRes;

  const activeIntegration =
    integration ||
    (await getActiveSlackIntegration({ db, organizationId, integrationId: thread.integrationId }));
  if (!activeIntegration) return alertRes;

  const token = await decryptBotToken({
    db,
    vault,
    organizationId,
    integration: activeIntegration,
  });
  if (!token) return alertRes;

  const code = formatIncidentCode(incident);
  const isResolved = incident.status === 'RESOLVED';

  const statusText = isResolved
    ? `✅ *Recovery Notice* (${code}): Incident resolved by *${actorName}*${incident.mttrSeconds != null ? ` (MTTR: ${incident.mttrSeconds}s)` : ''}.${summaryNote ? `\n${summaryNote}` : ''}`
    : `🔄 *Status Update* (${code}): ${previousStatus ? `${previousStatus} → ` : ''}*${incident.status}* by *${actorName}*${summaryNote ? ` — ${summaryNote}` : ''}`;

  try {
    await callSlackApi({
      method: 'chat.postMessage',
      token,
      body: {
        channel: thread.channelId,
        thread_ts: thread.threadTs,
        text: statusText,
      },
      fetchFn,
    });

    if (isResolved && thread.warRoomChannelId && !thread.warRoomArchived) {
      await callSlackApi({
        method: 'chat.postMessage',
        token,
        body: {
          channel: thread.warRoomChannelId,
          text: statusText,
        },
        fetchFn,
      });
      await callSlackApi({
        method: 'conversations.archive',
        token,
        body: { channel: thread.warRoomChannelId },
        fetchFn,
      });
      await db.incidentSlackThread.update({
        where: { id: thread.id },
        data: { warRoomArchived: true, lastSyncedAt: new Date() },
      });
    }
  } catch (err) {
    await recordSlackDeliveryFailure({
      db,
      organizationId,
      incidentId: incident.id,
      channelId: thread.channelId,
      error: err,
      dedupeKey: `slack-status:${incident.id}:${incident.status}`,
    });
  }

  return alertRes;
}

/**
 * Syncs a web app comment to the incident's Slack thread (and war-room if active).
 * Skips comments whose source is already 'SLACK' to prevent duplicate loops.
 */
export async function syncWebCommentToSlack({
  db = prisma,
  vault = null,
  organizationId,
  incidentId,
  comment,
  authorName = 'Responder',
  fetchFn = safeFetch,
}) {
  if (!comment || comment.source === 'SLACK') {
    return { synced: false, reason: 'LOOP_PREVENTED' };
  }

  const thread = await db.incidentSlackThread.findUnique({ where: { incidentId } });
  if (!thread) return { synced: false, reason: 'NO_THREAD' };

  const integration = await getActiveSlackIntegration({
    db,
    organizationId,
    integrationId: thread.integrationId,
  });
  if (!integration) return { synced: false, reason: 'NO_SLACK_INTEGRATION' };

  const token = await decryptBotToken({ db, vault, organizationId, integration });
  if (!token) return { synced: false, reason: 'NO_BOT_TOKEN' };

  const text = `💬 *${authorName}*: ${comment.content}`;
  try {
    const res = await callSlackApi({
      method: 'chat.postMessage',
      token,
      body: {
        channel: thread.channelId,
        thread_ts: thread.threadTs,
        text,
      },
      fetchFn,
    });
    return { synced: true, ts: res.ts };
  } catch (err) {
    await recordSlackDeliveryFailure({
      db,
      organizationId,
      incidentId,
      channelId: thread.channelId,
      error: err,
      dedupeKey: `slack-comment:${comment.id}`,
    });
    return { synced: false, error: err.message, retryScheduled: true };
  }
}

/**
 * Syncs a Slack thread reply into APIWatch IncidentComment.
 * Deduplicates by externalId (`${channelId}:${messageTs}`) and ignores bot messages to prevent loops.
 */
export async function syncSlackThreadReplyToWeb({
  db = prisma,
  vault = null,
  organizationId,
  channelId,
  threadTs,
  messageTs,
  slackTeamId,
  slackUserId,
  botId = null,
  subtype = null,
  text,
  integration = null,
  fetchFn = safeFetch,
}) {
  if (botId || subtype === 'bot_message' || !slackUserId || !text) {
    return { synced: false, reason: 'IGNORED_BOT_OR_EMPTY' };
  }

  let thread = await db.incidentSlackThread.findFirst({
    where: { organizationId, channelId, threadTs },
  });
  if (!thread) {
    thread = await db.incidentSlackThread.findFirst({
      where: { organizationId, warRoomChannelId: channelId },
    });
  }
  if (!thread) {
    return { synced: false, reason: 'THREAD_NOT_FOUND' };
  }

  const externalId = `${channelId}:${messageTs}`;
  const existing = await db.incidentComment.findFirst({
    where: { organizationId, externalId },
  });
  if (existing) {
    return { synced: false, reason: 'DUPLICATE' };
  }

  const identity = await resolveSlackUserIdentity({
    db,
    vault,
    organizationId,
    slackTeamId,
    slackUserId,
    integration,
    fetchFn,
  });

  const comment = await db.incidentComment.create({
    data: {
      organizationId,
      incidentId: thread.incidentId,
      userId: identity.mapped ? identity.user.id : null,
      content: text,
      source: 'SLACK',
      externalId,
    },
  });

  return { synced: true, comment };
}

/**
 * War-Room Mode: creates a dedicated Slack channel for SEV1 incidents,
 * invites on-call + team members, and pins links to incident, dashboard, and runbook.
 */
export async function createWarRoomForIncident({
  db = prisma,
  vault = null,
  organizationId,
  incident,
  service = null,
  integration = null,
  inviteSlackUserIds = [],
  appBaseUrl = process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173',
  fetchFn = safeFetch,
}) {
  const activeIntegration =
    integration || (await getActiveSlackIntegration({ db, organizationId }));
  if (!activeIntegration) return { created: false, reason: 'NO_SLACK_INTEGRATION' };

  const token = await decryptBotToken({
    db,
    vault,
    organizationId,
    integration: activeIntegration,
  });
  if (!token) return { created: false, reason: 'NO_BOT_TOKEN' };

  const code = formatIncidentCode(incident)
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '');
  const channelName = `war-${code}-${Date.now().toString(36).slice(-4)}`.slice(0, 80);

  const created = await callSlackApi({
    method: 'conversations.create',
    token,
    body: { name: channelName, is_private: false },
    fetchFn,
  });

  const warRoomChannelId = created?.channel?.id;
  if (!warRoomChannelId) return { created: false, reason: 'CHANNEL_CREATE_FAILED' };

  // Collect Slack user IDs to invite (provided + mapped org engineers/on-call)
  const uniqueInvitees = Array.from(new Set(inviteSlackUserIds.filter(Boolean)));
  if (uniqueInvitees.length > 0) {
    await callSlackApi({
      method: 'conversations.invite',
      token,
      body: { channel: warRoomChannelId, users: uniqueInvitees.join(',') },
      fetchFn,
    }).catch(() => {});
  }

  const baseUrl = String(appBaseUrl).replace(/\/+$/, '');
  const incidentUrl = `${baseUrl}/incidents/${incident.id}`;
  const dashboardUrl = `${baseUrl}/dashboard`;
  const runbookLinks = await db.incidentLink
    .findMany({ where: { organizationId, incidentId: incident.id, type: 'RUNBOOK' } })
    .catch(() => []);
  const runbookUrl = runbookLinks[0]?.url || `${baseUrl}/services/${incident.serviceId || ''}`;

  const pinText = [
    `🔥 *SEV1 War Room — ${formatIncidentCode(incident)}*: ${incident.title}`,
    `• *Service:* ${service?.name || incident.serviceId || 'N/A'}`,
    `• *Incident:* ${incidentUrl}`,
    `• *Dashboard:* ${dashboardUrl}`,
    `• *Runbook:* ${runbookUrl}`,
  ].join('\n');

  const msg = await callSlackApi({
    method: 'chat.postMessage',
    token,
    body: { channel: warRoomChannelId, text: pinText },
    fetchFn,
  });

  if (msg?.ts) {
    await callSlackApi({
      method: 'pins.add',
      token,
      body: { channel: warRoomChannelId, timestamp: msg.ts },
      fetchFn,
    }).catch(() => {});
  }

  const existingThread = await db.incidentSlackThread.findUnique({
    where: { incidentId: incident.id },
  });

  if (existingThread) {
    await db.incidentSlackThread.update({
      where: { id: existingThread.id },
      data: { warRoomChannelId, warRoomArchived: false },
    });
  } else {
    await db.incidentSlackThread.create({
      data: {
        organizationId,
        incidentId: incident.id,
        integrationId: activeIntegration.id,
        channelId: warRoomChannelId,
        messageTs: msg?.ts || `${Math.floor(Date.now() / 1000)}.000100`,
        threadTs: msg?.ts || `${Math.floor(Date.now() / 1000)}.000100`,
        warRoomChannelId,
        warRoomArchived: false,
      },
    });
  }

  return {
    created: true,
    warRoomChannelId,
    channelName,
    invitedUsers: uniqueInvitees,
    pinnedTs: msg?.ts || null,
  };
}
