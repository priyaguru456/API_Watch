import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import { safeFetch } from '@apiwatch/ssrf-guard';
import { BadRequestError, UnauthorizedError } from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import { createRequireAuthMiddleware } from '../middleware/auth.js';
import {
  verifySlackSignature,
  createSlackRateLimiter,
  verifySafeLinkToken,
} from '../services/slack-security.service.js';
import {
  resolveSlackUserIdentity,
  linkSlackUserAccount,
} from '../services/slack-identity.service.js';
import {
  executeSlackCommand,
  executeSlackInteraction,
} from '../services/slack-commands.service.js';
import { postSlackResponseUrl } from '../services/slack-client.service.js';
import { syncSlackThreadReplyToWeb } from '../services/slack-sync.service.js';

export function createSlackRouter({
  db = prisma,
  vault = null,
  auditService = createAuditService({ db }),
  signingSecret = process.env.SLACK_SIGNING_SECRET,
  rateLimiter = createSlackRateLimiter(),
  fetchFn = safeFetch,
  aiFetchImpl = globalThis.fetch,
  aiApiKey = process.env.ANTHROPIC_API_KEY,
  pendingTasks = null,
} = {}) {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware({ db });

  function trackAsync(promise) {
    if (pendingTasks && typeof pendingTasks.add === 'function') {
      pendingTasks.add(promise);
      // Attach a no-op catch to the derived finally() chain so Node does not emit an
      // UnhandledPromiseRejection when callers handle the returned promise directly.
      promise.finally(() => pendingTasks.delete(promise)).catch(() => {});
    }
    return promise;
  }

  async function findSlackIntegrationByTeam(teamId) {
    if (!teamId) return null;
    const integrations = await db.integration.findMany({
      where: { provider: 'SLACK', status: 'CONNECTED' },
    });
    return integrations.find((i) => i.config?.teamId === teamId) || integrations[0] || null;
  }

  async function verifyIncomingSlackRequest(req) {
    const secret = signingSecret || process.env.SLACK_SIGNING_SECRET;
    const rawBody =
      req.rawBody ?? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
    return verifySlackSignature({
      rawBody,
      timestampHeader: req.headers['x-slack-request-timestamp'],
      signatureHeader: req.headers['x-slack-signature'],
      signingSecret: secret,
    });
  }

  // ==========================================
  // 1. SLASH COMMANDS: POST /commands
  // ==========================================
  router.post('/commands', async (req, res, next) => {
    try {
      const sigCheck = await verifyIncomingSlackRequest(req);
      if (!sigCheck.valid) {
        return res.status(401).json({
          success: false,
          error: sigCheck.reason,
          code: sigCheck.code,
        });
      }

      const teamId = req.body?.team_id;
      const slackUserId = req.body?.user_id;
      const text = req.body?.text || '';
      const responseUrl = req.body?.response_url;

      const rl = rateLimiter.check({ teamId, userId: slackUserId });
      if (!rl.allowed) {
        return res.status(429).json({
          response_type: 'ephemeral',
          text: `⏳ Rate limit exceeded (${rl.scope}). Please wait a moment before running another command.`,
        });
      }

      const integration = await findSlackIntegrationByTeam(teamId);
      if (!integration) {
        return res.status(200).json({
          response_type: 'ephemeral',
          text: '⚠️ This Slack workspace is not connected to an APIWatch organization.',
        });
      }

      const organizationId = integration.organizationId;
      const identity = await resolveSlackUserIdentity({
        db,
        vault,
        organizationId,
        slackTeamId: teamId,
        slackUserId,
        integration,
        fetchFn,
      });

      if (!identity.mapped) {
        return res.status(200).json({
          response_type: 'ephemeral',
          text: `🔗 Your Slack account is not linked to a verified APIWatch user. Link your account safely here: ${identity.linkUrl}`,
        });
      }

      // Deferred follow-up flow: ack within <3s, post full result to response_url
      if (responseUrl) {
        res.status(200).json({
          response_type: 'ephemeral',
          text: `⏳ Running \`/apiwatch ${text.trim() || 'help'}\`...`,
        });

        trackAsync(
          (async () => {
            try {
              const result = await executeSlackCommand({
                db,
                vault,
                auditService,
                organizationId,
                identity,
                slackTeamId: teamId,
                slackUserId,
                text,
                integration,
                fetchFn,
                aiFetchImpl,
                aiApiKey,
              });
              await postSlackResponseUrl({ responseUrl, payload: result, fetchFn });
            } catch (err) {
              await postSlackResponseUrl({
                responseUrl,
                payload: { response_type: 'ephemeral', text: `❌ Command failed: ${err.message}` },
                fetchFn,
              }).catch(() => {});
            }
          })()
        );
        return;
      }

      // Direct response when no response_url is provided
      const result = await executeSlackCommand({
        db,
        vault,
        auditService,
        organizationId,
        identity,
        slackTeamId: teamId,
        slackUserId,
        text,
        integration,
        fetchFn,
        aiFetchImpl,
        aiApiKey,
      });
      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 2. INTERACTIVE ACTIONS: POST /interactions
  // ==========================================
  router.post('/interactions', async (req, res, next) => {
    try {
      const sigCheck = await verifyIncomingSlackRequest(req);
      if (!sigCheck.valid) {
        return res.status(401).json({
          success: false,
          error: sigCheck.reason,
          code: sigCheck.code,
        });
      }

      let payload = req.body?.payload;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch {
          throw new BadRequestError('Invalid Slack interaction payload JSON');
        }
      }
      if (!payload || typeof payload !== 'object') {
        throw new BadRequestError('Missing Slack interaction payload');
      }

      const teamId = payload.team?.id;
      const slackUserId = payload.user?.id;
      const responseUrl = payload.response_url;

      const rl = rateLimiter.check({ teamId, userId: slackUserId });
      if (!rl.allowed) {
        return res.status(429).json({
          response_type: 'ephemeral',
          text: '⏳ Rate limit exceeded. Please try again shortly.',
        });
      }

      const integration = await findSlackIntegrationByTeam(teamId);
      if (!integration) {
        return res.status(200).json({
          response_type: 'ephemeral',
          text: '⚠️ Slack workspace is not connected to APIWatch.',
        });
      }

      const organizationId = integration.organizationId;
      const identity = await resolveSlackUserIdentity({
        db,
        vault,
        organizationId,
        slackTeamId: teamId,
        slackUserId,
        integration,
        fetchFn,
      });

      if (!identity.mapped) {
        return res.status(200).json({
          response_type: 'ephemeral',
          text: `🔗 Please link your verified APIWatch account first: ${identity.linkUrl}`,
        });
      }

      // Immediate <3s ack
      res.status(200).json({ ok: true });

      const actions = Array.isArray(payload.actions) ? payload.actions : [];
      if (actions.length > 0) {
        trackAsync(
          (async () => {
            for (const action of actions) {
              const out = await executeSlackInteraction({
                db,
                vault,
                auditService,
                organizationId,
                identity,
                slackTeamId: teamId,
                slackUserId,
                action,
                integration,
                fetchFn,
              });
              if (!out.ok && out.ephemeralText && responseUrl) {
                await postSlackResponseUrl({
                  responseUrl,
                  payload: {
                    response_type: 'ephemeral',
                    replace_original: false,
                    text: out.ephemeralText,
                  },
                  fetchFn,
                }).catch(() => {});
              }
            }
          })()
        );
      }
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 3. EVENTS API (Two-way thread sync): POST /events
  // ==========================================
  router.post('/events', async (req, res, next) => {
    try {
      const sigCheck = await verifyIncomingSlackRequest(req);
      if (!sigCheck.valid) {
        return res.status(401).json({
          success: false,
          error: sigCheck.reason,
          code: sigCheck.code,
        });
      }

      if (req.body?.type === 'url_verification') {
        return res.status(200).json({ challenge: req.body.challenge });
      }

      // Ack immediately within <3s
      res.status(200).json({ ok: true });

      const event = req.body?.event;
      const teamId = req.body?.team_id;
      if (req.body?.type === 'event_callback' && event?.type === 'message' && event.thread_ts) {
        trackAsync(
          (async () => {
            const integration = await findSlackIntegrationByTeam(teamId);
            if (!integration) return;
            await syncSlackThreadReplyToWeb({
              db,
              vault,
              organizationId: integration.organizationId,
              channelId: event.channel,
              threadTs: event.thread_ts,
              messageTs: event.ts,
              slackTeamId: teamId,
              slackUserId: event.user,
              botId: event.bot_id,
              subtype: event.subtype,
              text: event.text,
              integration,
              fetchFn,
            });
          })()
        );
      }
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 4. SAFE LINK FLOW: POST /link
  // ==========================================
  router.post('/link', requireAuth, async (req, res, next) => {
    try {
      const token = req.body?.token;
      const payload = verifySafeLinkToken(token);
      if (!payload) {
        throw new UnauthorizedError('Invalid or expired Slack link token');
      }

      const result = await linkSlackUserAccount({
        db,
        organizationId: payload.organizationId,
        slackTeamId: payload.slackTeamId,
        slackUserId: payload.slackUserId,
        userId: req.user.id,
      });

      if (!result.linked) {
        throw new BadRequestError(`Unable to link Slack account: ${result.reason}`);
      }

      await auditService.log({
        organizationId: payload.organizationId,
        actor: req.user,
        action: 'slack.user.linked',
        target: { type: 'slack_user', id: payload.slackUserId },
        details: { slackTeamId: payload.slackTeamId, email: result.user.email },
      });

      res.status(200).json({
        success: true,
        mapping: result.mapping,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
