import crypto from 'node:crypto';
import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import { statusPageSubscribeSchema, NotFoundError, ForbiddenError } from '@apiwatch/shared';
import {
  getPublicStatusPagePayload,
  invalidateStatusPageCache,
} from '../services/status-page.service.js';
import { verifyPassword } from '../utils/password.js';
import { verifyAccessToken } from '../utils/tokens.js';

/**
 * Sliding window rate limiter for public status pages.
 * Enforces strict per-IP rate limits (default 120 requests per minute).
 */
export class PublicStatusRateLimiter {
  constructor(options = {}) {
    this.windowMs = options.windowMs || 60 * 1000; // 1 minute
    this.maxRequests = options.maxRequests || 120;
    this.hits = new Map(); // ip -> [timestamp, ...]
  }

  isRateLimited(ip) {
    const now = Date.now();
    const timestamps = this.hits.get(ip) || [];
    const valid = timestamps.filter((t) => now - t < this.windowMs);
    this.hits.set(ip, valid);

    if (valid.length >= this.maxRequests) {
      return true;
    }
    valid.push(now);
    return false;
  }

  reset() {
    this.hits.clear();
  }

  middleware() {
    return (req, res, next) => {
      const ip =
        (req.headers['x-forwarded-for']
          ? String(req.headers['x-forwarded-for']).split(',')[0].trim()
          : null) ||
        req.ip ||
        req.socket?.remoteAddress ||
        'unknown-client';
      if (this.isRateLimited(ip)) {
        res.setHeader('Retry-After', '60');
        return res.status(429).json({
          success: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: 'Rate limit exceeded for public status page. Please try again shortly.',
          },
          code: 'RATE_LIMIT_EXCEEDED',
          requestId: req.id,
          timestamp: new Date().toISOString(),
        });
      }
      next();
    };
  }
}

async function checkPageAccess(req, res, rawPage, db) {
  const isPasswordMode =
    rawPage.visibility === 'PASSWORD' ||
    (rawPage.visibility === 'PRIVATE' && Boolean(rawPage.passwordHash));

  if (isPasswordMode && rawPage.passwordHash) {
    const providedPassword = req.headers['x-status-page-password'] || req.query.password;

    if (!providedPassword) {
      res.status(401).json({
        success: false,
        isProtected: true,
        title: rawPage.title,
        slug: rawPage.slug,
        branding: rawPage.branding,
        error: {
          code: 'PASSWORD_REQUIRED',
          message: 'This status page is private. Password required.',
        },
        message: 'This status page is private. Password required.',
      });
      return false;
    }

    let isValid = false;
    try {
      isValid = await verifyPassword(rawPage.passwordHash, String(providedPassword));
    } catch {
      isValid = rawPage.passwordHash === String(providedPassword);
    }
    if (!isValid) {
      res.status(401).json({
        success: false,
        isProtected: true,
        title: rawPage.title,
        slug: rawPage.slug,
        branding: rawPage.branding,
        error: {
          code: 'INVALID_PASSWORD',
          message: 'Incorrect status page password',
        },
        message: 'Incorrect status page password',
      });
      return false;
    }
    return true;
  }

  if (rawPage.visibility === 'PRIVATE' && !rawPage.passwordHash) {
    // Restricted to organization members
    const authHeader = req.headers.authorization;
    const token =
      (authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null) ||
      req.cookies?.accessToken ||
      req.cookies?.token;

    if (!token) {
      res.status(401).json({
        success: false,
        isPrivate: true,
        error: {
          code: 'ORG_AUTH_REQUIRED',
          message: 'Organization membership required to view this private status page.',
        },
      });
      return false;
    }

    try {
      const decoded = verifyAccessToken(token);
      const userId = decoded?.sub || decoded?.id;
      const membership = await db.membership.findFirst({
        where: { organizationId: rawPage.organizationId, userId },
      });
      if (!membership) {
        res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You are not a member of this organization.',
          },
        });
        return false;
      }
      return true;
    } catch {
      res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_TOKEN',
          message: 'Invalid or expired authentication token.',
        },
      });
      return false;
    }
  }

  return true;
}

export function createPublicStatusRouter({
  db = prisma,
  rateLimiter = null,
  captchaVerifier = null,
} = {}) {
  const router = Router();
  const limiter = rateLimiter || new PublicStatusRateLimiter();

  // Attach rate limiter to all public status endpoints
  router.use(limiter.middleware());

  // ==========================================
  // 1. GET PUBLIC STATUS PAGE BY SLUG
  // ==========================================
  router.get('/:slug', async (req, res, next) => {
    try {
      const { slug } = req.params;
      const rawPage = await db.statusPage.findFirst({
        where: { slug },
      });

      if (!rawPage) {
        throw new NotFoundError(`Status page '${slug}' not found`);
      }

      const allowed = await checkPageAccess(req, res, rawPage, db);
      if (!allowed) return;

      // Serve from cached aggregates
      const payload = await getPublicStatusPagePayload({ db, slug });
      if (!payload) {
        throw new NotFoundError(`Status page '${slug}' not found`);
      }

      // Set caching headers
      if (rawPage.visibility === 'PUBLIC') {
        res.setHeader(
          'Cache-Control',
          'public, max-age=15, s-maxage=60, stale-while-revalidate=300'
        );
      } else {
        res.setHeader('Cache-Control', 'private, no-store');
      }

      res.json({
        success: true,
        ...payload,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 2. GET PUBLIC STATUS PAGE BY CUSTOM DOMAIN
  // ==========================================
  router.get('/domain/:domain', async (req, res, next) => {
    try {
      const { domain } = req.params;
      const rawPage = await db.statusPage.findFirst({
        where: { customDomain: domain },
      });

      if (!rawPage) {
        throw new NotFoundError(`Status page for domain '${domain}' not found`);
      }

      // Private check
      if (rawPage.visibility === 'PRIVATE' && rawPage.passwordHash) {
        const providedPassword = req.headers['x-status-page-password'] || req.query.password;

        if (!providedPassword) {
          return res.status(401).json({
            success: false,
            isProtected: true,
            title: rawPage.title,
            message: 'Password required',
          });
        }

        const isValid = await verifyPassword(rawPage.passwordHash, String(providedPassword));
        if (!isValid) {
          return res.status(401).json({
            success: false,
            isProtected: true,
            message: 'Incorrect password',
          });
        }
      }

      const payload = await getPublicStatusPagePayload({ db, customDomain: domain });
      if (!payload) {
        throw new NotFoundError(`Status page for domain '${domain}' not found`);
      }

      res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');

      res.json({
        success: true,
        ...payload,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 3. VERIFY PASSWORD FOR PRIVATE STATUS PAGE
  // ==========================================
  router.post('/:slug/verify-password', async (req, res, next) => {
    try {
      const { slug } = req.params;
      const { password } = req.body;

      const page = await db.statusPage.findFirst({
        where: { slug },
      });

      if (!page) {
        throw new NotFoundError(`Status page '${slug}' not found`);
      }

      if (page.visibility !== 'PRIVATE' || !page.passwordHash) {
        return res.json({ success: true, verified: true, message: 'Status page is public' });
      }

      if (!password) {
        return res.status(400).json({ success: false, error: 'Password is required' });
      }

      const isValid = await verifyPassword(page.passwordHash, String(password));
      if (!isValid) {
        return res.status(401).json({ success: false, error: 'Invalid password' });
      }

      res.json({
        success: true,
        verified: true,
        message: 'Password verified successfully',
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 4. SUBSCRIBE (EMAIL OR WEBHOOK)
  // ==========================================
  router.post('/:slug/subscribe', async (req, res, next) => {
    try {
      const { slug } = req.params;
      const page = await db.statusPage.findFirst({
        where: { slug },
      });

      if (!page) {
        throw new NotFoundError(`Status page '${slug}' not found`);
      }

      const input = statusPageSubscribeSchema.parse(req.body);

      if (typeof captchaVerifier === 'function') {
        const captchaOk = await captchaVerifier({
          token: input.captchaToken,
          ip: req.ip,
          slug,
        });
        if (!captchaOk) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'CAPTCHA_FAILED',
              message: 'Captcha verification failed.',
            },
          });
        }
      }

      // Check if already subscribed
      const existing = await db.statusPageSubscriber.findFirst({
        where: {
          statusPageId: page.id,
          destination: input.destination,
        },
      });

      if (existing) {
        return res.json({
          success: true,
          message: 'Already subscribed to updates for this status page',
          verified: existing.verified,
        });
      }

      const token = `sub_${crypto.randomBytes(24).toString('hex')}`;
      const unsubToken = `unsub_${crypto.randomBytes(24).toString('hex')}`;
      const secret = input.type === 'WEBHOOK' ? crypto.randomBytes(24).toString('hex') : null;

      const subscriber = await db.statusPageSubscriber.create({
        data: {
          statusPageId: page.id,
          organizationId: page.organizationId,
          type: input.type,
          destination: input.destination,
          verified: input.type === 'WEBHOOK', // Webhooks verified immediately
          verificationToken: token,
          unsubscribeToken: unsubToken,
          webhookSecret: secret,
          componentIds: input.componentIds || null,
        },
      });

      invalidateStatusPageCache(page.slug, page.customDomain);

      // Return strictly safe client response (no internal orgId, no other subscriber emails)
      res.status(201).json({
        success: true,
        type: subscriber.type,
        verified: subscriber.verified,
        verificationToken: input.type === 'EMAIL' ? subscriber.verificationToken : undefined,
        unsubscribeToken: subscriber.unsubscribeToken,
        webhookSecret: secret || undefined,
        message:
          input.type === 'EMAIL'
            ? 'Verification link sent. Please verify your email to receive updates.'
            : 'Webhook subscribed successfully.',
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 5. VERIFY EMAIL SUBSCRIBER
  // ==========================================
  router.get('/:slug/subscribers/verify/:token', async (req, res, next) => {
    try {
      const { token } = req.params;
      const sub = await db.statusPageSubscriber.findUnique({
        where: { verificationToken: token },
      });

      if (!sub) {
        throw new NotFoundError('Invalid or expired verification token');
      }

      await db.statusPageSubscriber.update({
        where: { id: sub.id },
        data: { verified: true },
      });

      res.json({
        success: true,
        message: 'Subscription confirmed successfully. You will now receive status updates.',
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 6. UNSUBSCRIBE
  // ==========================================
  const handleUnsubscribe = async (req, res, next) => {
    try {
      const token = req.body?.token || req.query.token;
      if (!token) {
        return res.status(400).json({ error: 'Unsubscribe token is required' });
      }

      const sub =
        (await db.statusPageSubscriber.findUnique({ where: { unsubscribeToken: token } })) ||
        (await db.statusPageSubscriber.findUnique({ where: { verificationToken: token } }));

      if (!sub) {
        throw new NotFoundError('Subscription not found');
      }

      await db.statusPageSubscriber.delete({
        where: { id: sub.id },
      });

      res.json({
        success: true,
        message: 'You have been successfully unsubscribed.',
      });
    } catch (err) {
      next(err);
    }
  };

  router.post('/:slug/subscribers/unsubscribe', handleUnsubscribe);
  router.get('/:slug/subscribers/unsubscribe', handleUnsubscribe);

  // ==========================================
  // 7. PUBLIC SANITIZED POSTMORTEMS
  // ==========================================
  router.get('/:slug/postmortems', limiter.middleware(), async (req, res, next) => {
    try {
      const rawPage = await db.statusPage.findUnique({ where: { slug: req.params.slug } });
      if (!rawPage) {
        throw new NotFoundError('Status page not found');
      }

      const canAccess = await checkPageAccess(req, res, rawPage, db);
      if (!canAccess) return;

      const postmortems = db.postmortem
        ? await db.postmortem.findMany({
            where: {
              organizationId: rawPage.organizationId,
              statusPageId: rawPage.id,
              status: 'PUBLISHED',
              publicEnabled: true,
              publicApproved: true,
            },
            orderBy: { publishedAt: 'desc' },
          })
        : [];

      res.json({
        success: true,
        postmortems: postmortems.map((pm) => ({
          id: pm.id,
          title: pm.publicTitle || pm.title,
          summary: pm.publicSummary || '',
          impact: pm.publicImpact || '',
          timeline: pm.publicTimeline || [],
          lessons: pm.publicLessons || [],
          publishedAt: pm.publishedAt,
          publicApprovedAt: pm.publicApprovedAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
