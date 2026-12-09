import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import { verifyAccessToken } from '../utils/tokens.js';
import { createRequireAuthMiddleware, createResolveOrgMiddleware } from '../middleware/auth.js';
import { eventBus } from '../services/event-bus.service.js';

export function createEventsRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  /**
   * Middleware for SSE requests that accepts token from Query Param, Cookie, or Header.
   * Browsers' native EventSource cannot send custom Authorization headers.
   */
  async function sseAuthMiddleware(req, res, next) {
    try {
      let token = req.query?.token;
      if (!token && req.headers.authorization?.startsWith('Bearer ')) {
        token = req.headers.authorization.slice(7);
      }
      if (!token && req.cookies?.refreshToken) {
        // Fallback to cookie if present
      }

      if (token) {
        try {
          const payload = verifyAccessToken(token);
          const user = await db.user.findUnique({
            where: { id: payload.sub },
            include: { memberships: { include: { organization: true } } },
          });
          if (user) {
            req.user = user;
            req.userId = user.id;
          }
        } catch (_err) {
          // Token verification failed
        }
      }

      // If user not yet resolved, try standard auth
      if (!req.user) {
        return requireAuth(req, res, next);
      }
      next();
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /events
   * Server-Sent Events (SSE) stream scoped by organization.
   */
  async function sseStreamHandler(req, res) {
    const organizationId =
      req.params.organizationId ||
      req.organizationId ||
      req.query.organizationId ||
      req.user?.memberships?.[0]?.organizationId;

    if (!organizationId) {
      return res.status(400).json({ error: 'Organization ID is required for event stream' });
    }

    // Set SSE headers
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Send initial connection event
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        connected: true,
        organizationId,
        time: new Date().toISOString(),
      })}\n\n`
    );

    // Keep-alive heartbeat interval (15s)
    const heartbeatInterval = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch (_e) {
        clearInterval(heartbeatInterval);
      }
    }, 15000);

    // Subscribe to organization events
    const unsubscribe = eventBus.subscribeOrg(organizationId, (event) => {
      try {
        res.write(`id: ${event.id || Date.now()}\n`);
        res.write(`event: ${event.type}\n`);
        res.write(`data: ${JSON.stringify(event.data || event)}\n\n`);
      } catch (_err) {
        // Write error handled by connection close
      }
    });

    // Cleanup on client close
    req.on('close', () => {
      clearInterval(heartbeatInterval);
      unsubscribe();
    });
  }

  // SSE stream endpoint mounted with and without org prefix
  router.get('/', sseAuthMiddleware, resolveOrg, sseStreamHandler);
  router.get('/stream', sseAuthMiddleware, resolveOrg, sseStreamHandler);

  /**
   * POST /broadcast
   * Test/trigger endpoint to broadcast an event for the active organization.
   */
  router.post('/broadcast', requireAuth, resolveOrg, async (req, res, next) => {
    try {
      const { organizationId } = req;
      const { type = 'system:alert', data = {} } = req.body;

      const event = await eventBus.broadcastEvent(organizationId, type, data);
      res.status(200).json({ success: true, event });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export const eventsRouter = createEventsRouter();
export default eventsRouter;
