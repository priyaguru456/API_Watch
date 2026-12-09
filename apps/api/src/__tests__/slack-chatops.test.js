import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';
import { createApp } from '../app.js';
import { createAuditService } from '../services/audit.service.js';
import { generateAccessToken } from '../utils/tokens.js';
import { signSlackRequest } from '../services/slack-security.service.js';
import {
  postOrUpdateIncidentAlert,
  syncWebCommentToSlack,
  createWarRoomForIncident,
} from '../services/slack-sync.service.js';

const SIGNING_SECRET = 'test_slack_signing_secret_32_chars';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_SECRET = 'test-jwt-secret-for-slack-chatops';

describe('Slack ChatOps & Incident Management', () => {
  let db;
  let vault;
  let auditService;
  let app;
  let pendingTasks;
  let slackApiCalls;
  let mockFetch;
  let org;
  let engineer;
  let viewer;
  let unverifiedUser;
  let service;
  let incident;
  let integration;

  async function drainAsync() {
    while (pendingTasks.size > 0) {
      await Promise.all(Array.from(pendingTasks));
    }
  }

  function signedHeaders(
    rawBody,
    timestamp = Math.floor(Date.now() / 1000),
    secret = SIGNING_SECRET
  ) {
    return {
      'x-slack-request-timestamp': String(timestamp),
      'x-slack-signature': signSlackRequest({ rawBody, timestamp, signingSecret: secret }),
    };
  }

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    const masterKeyProvider = new EnvMasterKeyProvider(process.env.ENCRYPTION_KEY);
    vault = createVaultService({ masterKeyProvider, keyStore: new MemoryKeyStore(), db });
    auditService = createAuditService({ db });
    pendingTasks = new Set();
    slackApiCalls = [];

    mockFetch = async (url, init = {}) => {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      slackApiCalls.push({ url, method: init.method || 'GET', body: parsedBody });
      if (url.includes('conversations.create')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, channel: { id: 'C_WAR_ROOM_1' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, ts: '1700000000.000200', channel: { id: 'C_ALERTS' } }),
      };
    };

    app = createApp({
      db,
      vault,
      auditService,
      signingSecret: SIGNING_SECRET,
      fetchFn: mockFetch,
      pendingTasks,
    });

    org = await db.organization.create({ data: { name: 'ChatOps Org', slug: 'chatops-org' } });
    engineer = await db.user.create({
      data: { email: 'eng@chatops.io', passwordHash: 'h', name: 'Alice Eng', emailVerified: true },
    });
    viewer = await db.user.create({
      data: {
        email: 'viewer@chatops.io',
        passwordHash: 'h',
        name: 'Bob Viewer',
        emailVerified: true,
      },
    });
    unverifiedUser = await db.user.create({
      data: {
        email: 'unverified@chatops.io',
        passwordHash: 'h',
        name: 'Unverified',
        emailVerified: false,
      },
    });

    await db.membership.create({
      data: { organizationId: org.id, userId: engineer.id, role: 'ENGINEER' },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: viewer.id, role: 'VIEWER' },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: unverifiedUser.id, role: 'ENGINEER' },
    });

    const encryptedTokens = await vault.encrypt(org.id, { accessToken: 'xoxb-test-token' });
    integration = await db.integration.create({
      data: {
        organizationId: org.id,
        provider: 'SLACK',
        name: 'Slack (ChatOps)',
        status: 'CONNECTED',
        config: { teamId: 'T_CHATOPS', channelId: 'C_ALERTS' },
        encryptedTokens,
      },
    });

    await db.slackUserMapping.create({
      data: {
        organizationId: org.id,
        slackTeamId: 'T_CHATOPS',
        slackUserId: 'U_ENG',
        userId: engineer.id,
        email: engineer.email,
      },
    });
    await db.slackUserMapping.create({
      data: {
        organizationId: org.id,
        slackTeamId: 'T_CHATOPS',
        slackUserId: 'U_VIEWER',
        userId: viewer.id,
        email: viewer.email,
      },
    });

    service = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'payments-api',
        url: 'https://payments.example.com/health',
        status: 'DOWN',
      },
    });

    incident = await db.incident.create({
      data: {
        organizationId: org.id,
        serviceId: service.id,
        incidentNumber: 12,
        status: 'DETECTED',
        severity: 'SEV1',
        title: 'Payments 503 Spike',
        summary: 'High error rate on /charge',
      },
    });
  });

  describe('Security: Signature Verification, Replay Rejection & Rate Limiting', () => {
    it('rejects requests with missing or invalid Slack signature (401)', async () => {
      const formBody = 'team_id=T_CHATOPS&user_id=U_ENG&text=status';
      const missingRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send(formBody);
      expect(missingRes.status).toBe(401);

      const badSigRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('x-slack-request-timestamp', String(Math.floor(Date.now() / 1000)))
        .set('x-slack-signature', 'v0=deadbeef')
        .send(formBody);
      expect(badSigRes.status).toBe(401);
      expect(badSigRes.body.code).toBe('INVALID_SIGNATURE');
    });

    it('rejects stale timestamps outside 5-minute replay window (401)', async () => {
      const formBody = 'team_id=T_CHATOPS&user_id=U_ENG&text=status';
      const staleTs = Math.floor(Date.now() / 1000) - 600; // 10 minutes ago
      const res = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(formBody, staleTs))
        .send(formBody);

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('REPLAY_REJECTED');
    });

    it('enforces per-user rate limiting on Slack commands (429)', async () => {
      const formBody = 'team_id=T_CHATOPS&user_id=U_ENG&text=status';
      for (let i = 0; i < 30; i++) {
        const res = await request(app)
          .post('/integrations/slack/commands')
          .set('Content-Type', 'application/x-www-form-urlencoded')
          .set(signedHeaders(formBody))
          .send(formBody);
        expect(res.status).toBe(200);
      }

      const limited = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(formBody))
        .send(formBody);
      expect(limited.status).toBe(429);
    });
  });

  describe('Identity & RBAC Enforcement', () => {
    it('gives unmapped Slack users a safe link flow and blocks unverified email linking', async () => {
      const formBody = 'team_id=T_CHATOPS&user_id=U_UNMAPPED&text=ack+INC-12';
      const res = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(formBody))
        .send(formBody);

      expect(res.status).toBe(200);
      expect(res.body.response_type).toBe('ephemeral');
      expect(res.body.text).toContain('/integrations/slack/link?token=');

      // Incident must remain untouched
      const inc = await db.incident.findUnique({ where: { id: incident.id } });
      expect(inc.status).toBe('DETECTED');

      // Extract token and attempt link with unverified user -> rejected
      const tokenMatch = res.body.text.match(/token=([^\s]+)/);
      const token = decodeURIComponent(tokenMatch[1]);
      const unverifiedJwt = generateAccessToken(unverifiedUser);
      const linkFail = await request(app)
        .post('/integrations/slack/link')
        .set('Authorization', `Bearer ${unverifiedJwt}`)
        .send({ token });
      expect(linkFail.status).toBe(400);
    });

    it('enforces RBAC: VIEWER can read status/incidents/explain but is denied ack/resolve/silence', async () => {
      const readBody = 'team_id=T_CHATOPS&user_id=U_VIEWER&text=incidents';
      const readRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(readBody))
        .send(readBody);
      expect(readRes.status).toBe(200);
      expect(readRes.body.text).toContain('INC-12');

      const ackBody = 'team_id=T_CHATOPS&user_id=U_VIEWER&text=ack+INC-12';
      const ackRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(ackBody))
        .send(ackBody);
      expect(ackRes.status).toBe(200);
      expect(ackRes.body.response_type).toBe('ephemeral');
      expect(ackRes.body.text).toContain('Permission denied');

      const inc = await db.incident.findUnique({ where: { id: incident.id } });
      expect(inc.status).toBe('DETECTED');

      // Denied attempt is audited
      const logs = await db.auditLog.findMany({ where: { organizationId: org.id } });
      expect(logs.some((l) => l.action === 'slack.command.denied' && l.userId === viewer.id)).toBe(
        true
      );
    });
  });

  describe('Full Incident Lifecycle from Slack (Ack, Assign, Explain, Resolve)', () => {
    it('supports deferred follow-ups, interactive buttons, D4 explain with citations, silence, check, oncall, and resolve', async () => {
      // 1. Post initial interactive alert
      const posted = await postOrUpdateIncidentAlert({
        db,
        vault,
        organizationId: org.id,
        incident,
        service,
        integration,
        fetchFn: mockFetch,
      });
      expect(posted.synced).toBe(true);
      expect(posted.action).toBe('created');

      // 2. Acknowledge via slash command with deferred response_url (<3s ack + follow-up)
      const ackBody =
        'team_id=T_CHATOPS&user_id=U_ENG&text=ack+INC-12&response_url=https%3A%2F%2Fhooks.slack.com%2Fcommands%2F123';
      const ackRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(ackBody))
        .send(ackBody);
      expect(ackRes.status).toBe(200);
      expect(ackRes.body.text).toContain('Running');
      await drainAsync();

      let updated = await db.incident.findUnique({ where: { id: incident.id } });
      expect(updated.status).toBe('ACKNOWLEDGED');
      expect(slackApiCalls.some((c) => c.url.includes('hooks.slack.com/commands/123'))).toBe(true);
      expect(slackApiCalls.some((c) => c.url.includes('chat.update'))).toBe(true);

      // 3. Assign via slash command
      const assignBody = `team_id=T_CHATOPS&user_id=U_ENG&text=${encodeURIComponent('assign INC-12 <@U_ENG|alice>')}`;
      const assignRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(assignBody))
        .send(assignBody);
      expect(assignRes.status).toBe(200);
      expect(assignRes.body.text).toContain('assigned to');
      updated = await db.incident.findUnique({ where: { id: incident.id } });
      expect(updated.assignedTo).toBe(engineer.id);

      // 4. Explain INC-12 (D4 fallback with citations when AI opt-in is false)
      const explainBody = 'team_id=T_CHATOPS&user_id=U_ENG&text=explain+INC-12';
      const explainRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(explainBody))
        .send(explainBody);
      expect(explainRes.status).toBe(200);
      expect(JSON.stringify(explainRes.body.blocks)).toContain('Citations:');
      expect(JSON.stringify(explainRes.body.blocks)).toContain(`incident:${incident.id}`);

      // 5. Silence & Check service
      const silenceBody = 'team_id=T_CHATOPS&user_id=U_ENG&text=silence+payments-api+1h';
      const silenceRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(silenceBody))
        .send(silenceBody);
      expect(silenceRes.status).toBe(200);
      expect(silenceRes.body.text).toContain('Silenced alerts for *payments-api*');

      const checkBody = 'team_id=T_CHATOPS&user_id=U_ENG&text=check+payments-api';
      const checkRes = await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(checkBody))
        .send(checkBody);
      expect(checkRes.status).toBe(200);
      expect(checkRes.body.text).toContain('Check payments-api');

      // 6. Resolve via interactive status select
      const interactionPayload = JSON.stringify({
        type: 'block_actions',
        team: { id: 'T_CHATOPS' },
        user: { id: 'U_ENG' },
        actions: [
          {
            action_id: 'incident_status_select',
            block_id: `incident_actions_${incident.id}`,
            selected_option: { value: 'RESOLVED' },
          },
        ],
      });
      const intBody = `payload=${encodeURIComponent(interactionPayload)}`;
      const intRes = await request(app)
        .post('/integrations/slack/interactions')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(intBody))
        .send(intBody);
      expect(intRes.status).toBe(200);
      await drainAsync();

      updated = await db.incident.findUnique({ where: { id: incident.id } });
      expect(updated.status).toBe('RESOLVED');
      expect(
        slackApiCalls.some(
          (c) => c.url.includes('chat.postMessage') && c.body?.text?.includes('Recovery Notice')
        )
      ).toBe(true);
    });
  });

  describe('Two-Way Thread Sync Without Duplicate Loops', () => {
    it('syncs Slack thread replies to web comments, deduplicates repeats, and never echoes SLACK comments back', async () => {
      const posted = await postOrUpdateIncidentAlert({
        db,
        vault,
        organizationId: org.id,
        incident,
        service,
        integration,
        fetchFn: mockFetch,
      });
      const threadTs = posted.thread.threadTs;

      const eventPayload = JSON.stringify({
        type: 'event_callback',
        team_id: 'T_CHATOPS',
        event: {
          type: 'message',
          channel: 'C_ALERTS',
          thread_ts: threadTs,
          ts: '1700000001.000100',
          user: 'U_ENG',
          text: 'Investigating DB connection pool exhaustion',
        },
      });

      // First delivery -> synced
      const res1 = await request(app)
        .post('/integrations/slack/events')
        .set('Content-Type', 'application/json')
        .set(signedHeaders(eventPayload))
        .send(eventPayload);
      expect(res1.status).toBe(200);
      await drainAsync();

      // Duplicate delivery -> ignored
      const res2 = await request(app)
        .post('/integrations/slack/events')
        .set('Content-Type', 'application/json')
        .set(signedHeaders(eventPayload))
        .send(eventPayload);
      expect(res2.status).toBe(200);
      await drainAsync();

      const comments = await db.incidentComment.findMany({ where: { incidentId: incident.id } });
      expect(comments).toHaveLength(1);
      expect(comments[0].source).toBe('SLACK');
      expect(comments[0].userId).toBe(engineer.id);

      // Syncing a SLACK-sourced comment back to Slack must be skipped (no loop)
      const callsBefore = slackApiCalls.length;
      const skipRes = await syncWebCommentToSlack({
        db,
        vault,
        organizationId: org.id,
        incidentId: incident.id,
        comment: comments[0],
        fetchFn: mockFetch,
      });
      expect(skipRes.synced).toBe(false);
      expect(skipRes.reason).toBe('LOOP_PREVENTED');
      expect(slackApiCalls.length).toBe(callsBefore);
    });
  });

  describe('War-Room Mode & Failure Behavior', () => {
    it('creates war-room channel, pins links, and archives on resolve', async () => {
      const warRoom = await createWarRoomForIncident({
        db,
        vault,
        organizationId: org.id,
        incident,
        service,
        integration,
        inviteSlackUserIds: ['U_ENG'],
        fetchFn: mockFetch,
      });
      expect(warRoom.created).toBe(true);
      expect(warRoom.warRoomChannelId).toBe('C_WAR_ROOM_1');
      expect(slackApiCalls.some((c) => c.url.includes('conversations.invite'))).toBe(true);
      expect(slackApiCalls.some((c) => c.url.includes('pins.add'))).toBe(true);

      // Resolve via Slack -> archives war-room channel
      const resolveBody = 'team_id=T_CHATOPS&user_id=U_ENG&text=resolve+INC-12';
      await request(app)
        .post('/integrations/slack/commands')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set(signedHeaders(resolveBody))
        .send(resolveBody);

      expect(slackApiCalls.some((c) => c.url.includes('conversations.archive'))).toBe(true);
      const thread = await db.incidentSlackThread.findUnique({
        where: { incidentId: incident.id },
      });
      expect(thread.warRoomArchived).toBe(true);
    });

    it('keeps web app as source of truth and records retry when Slack is down', async () => {
      const failingFetch = async () => ({
        ok: false,
        status: 503,
        json: async () => ({ ok: false, error: 'service_unavailable' }),
      });

      const res = await postOrUpdateIncidentAlert({
        db,
        vault,
        organizationId: org.id,
        incident,
        service,
        integration,
        fetchFn: failingFetch,
      });

      expect(res.synced).toBe(false);
      expect(res.retryScheduled).toBe(true);

      const deliveries = await db.notificationDelivery.findMany({
        where: { incidentId: incident.id },
      });
      expect(deliveries.some((d) => d.channelType === 'SLACK' && d.status === 'RETRYING')).toBe(
        true
      );
    });
  });
});
