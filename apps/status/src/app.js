import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { prisma } from '@apiwatch/db';
import {
  createServiceMetrics,
  getActiveMetrics,
  handleMetricsRequest,
  httpMetricsMiddleware,
  sampleDbPoolMetrics,
  sampleRedisLatency,
  setActiveMetrics,
  statusPageSubscribeSchema,
} from '@apiwatch/shared';
import { StatusPageCache } from './cache.js';
import {
  serializePublicStatusPage,
  serializeComponent,
  serializeAnnouncement,
} from './serializer.js';
import { renderRssFeed, renderAtomFeed } from './feeds.js';
import { renderStatusBadgeSvg, renderEmbedHtml, renderEmbedWidgetJs } from './badge.js';
import { renderStatusPageHtml, renderHistoryHtml, renderPasswordGateHtml } from './renderer.js';

export class StatusRateLimiter {
  constructor({ windowMs = 60_000, maxRequests = 120 } = {}) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.hits = new Map();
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
        getActiveMetrics()?.rateLimitHitsTotal.inc({
          limiter: 'status_page',
          route: req.path || '/status',
        });
        res.setHeader('Retry-After', String(Math.ceil(this.windowMs / 1000)));
        return res.status(429).json({
          success: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: 'Too many requests to status page. Please try again shortly.',
          },
        });
      }
      next();
    };
  }
}

function computeSystemStatus(components = []) {
  if (!components || components.length === 0) return 'OPERATIONAL';
  const statuses = components.map((c) => c.status);
  if (statuses.includes('MAJOR_OUTAGE')) return 'MAJOR_OUTAGE';
  if (statuses.includes('PARTIAL_OUTAGE')) return 'PARTIAL_OUTAGE';
  if (statuses.includes('DEGRADED_PERFORMANCE')) return 'DEGRADED_PERFORMANCE';
  if (statuses.includes('UNDER_MAINTENANCE')) return 'UNDER_MAINTENANCE';
  return 'OPERATIONAL';
}

async function compute90DayUptimeBars({
  db,
  serviceId = null,
  workflowId = null,
  serviceGroupId = null,
  organizationId = null,
  componentStatus = 'OPERATIONAL',
  atTime = new Date(),
}) {
  const days = [];
  const ninetyDaysAgo = new Date(atTime.getTime() - 90 * 24 * 60 * 60 * 1000);
  ninetyDaysAgo.setUTCHours(0, 0, 0, 0);
  const startDateKey = ninetyDaysAgo.toISOString().slice(0, 10);
  const endDateKey = atTime.toISOString().slice(0, 10);
  const dateMap = new Map();

  if (organizationId && (serviceId || workflowId || serviceGroupId)) {
    if (db.uptimeDaily?.findMany) {
      const dailyWhere = {
        organizationId,
        date: { gte: startDateKey, lte: endDateKey },
      };
      if (serviceId) dailyWhere.serviceId = serviceId;
      else if (workflowId) dailyWhere.workflowId = workflowId;
      else if (serviceGroupId) dailyWhere.serviceGroupId = serviceGroupId;

      const precomputed = await db.uptimeDaily.findMany({
        where: dailyWhere,
        orderBy: { date: 'asc' },
      });

      for (const row of precomputed) {
        dateMap.set(row.date, {
          totalChecks: row.totalChecks || 0,
          failedChecks: row.failedChecks || 0,
          successRate: row.uptimePercentage !== undefined ? row.uptimePercentage : 100.0,
        });
      }
    }

    if (serviceId && db.metricAggregate?.findMany) {
      const aggregates = await db.metricAggregate.findMany({
        where: {
          organizationId,
          serviceId,
          bucketResolution: '1d',
          bucketStart: { gte: ninetyDaysAgo, lte: atTime },
        },
        orderBy: { bucketStart: 'asc' },
      });

      for (const agg of aggregates) {
        const dateKey = new Date(agg.bucketStart).toISOString().slice(0, 10);
        if (!dateMap.has(dateKey)) {
          dateMap.set(dateKey, {
            totalChecks: agg.totalChecks || 0,
            failedChecks: agg.failedChecks || 0,
            successRate: agg.successRate !== undefined ? agg.successRate : 100.0,
          });
        }
      }
    }
  }

  let totalUptimeSum = 0;
  for (let i = 89; i >= 0; i--) {
    const dayDate = new Date(atTime.getTime() - i * 24 * 60 * 60 * 1000);
    const dateStr = dayDate.toISOString().slice(0, 10);
    const data = dateMap.get(dateStr);

    let uptime = 100.0;
    let status = 'OPERATIONAL';

    if (data && data.totalChecks > 0) {
      uptime = data.successRate;
      if (uptime < 50.0) status = 'MAJOR_OUTAGE';
      else if (uptime < 95.0) status = 'PARTIAL_OUTAGE';
      else if (uptime < 99.5) status = 'DEGRADED_PERFORMANCE';
    } else if (i === 0 && componentStatus !== 'OPERATIONAL') {
      if (componentStatus === 'MAJOR_OUTAGE') uptime = 0.0;
      else if (componentStatus === 'PARTIAL_OUTAGE') uptime = 60.0;
      else if (componentStatus === 'DEGRADED_PERFORMANCE') uptime = 90.0;
      else if (componentStatus === 'UNDER_MAINTENANCE') uptime = 100.0;
      status = componentStatus;
    }

    totalUptimeSum += uptime;
    days.push({
      date: dateStr,
      uptimePercentage: uptime,
      status,
      hasData: Boolean(data && data.totalChecks > 0),
    });
  }

  return {
    overallUptimePercentage: Math.round((totalUptimeSum / 90) * 100) / 100,
    days,
  };
}

async function buildPayloadFromDb({ db, slug = null, customDomain = null }) {
  const where = slug ? { slug } : { customDomain };
  const statusPage = await db.statusPage.findFirst({
    where,
    include: {
      componentGroups: { include: { components: true } },
      components: true,
      announcements: { include: { updates: true } },
      subscribers: true,
    },
  });

  if (!statusPage) return null;

  const allComponents = statusPage.components || [];
  const componentUptimeMap = new Map();

  for (const comp of allComponents) {
    if (!comp.isManual) {
      if (comp.serviceId && db.service?.findUnique) {
        const serv = await db.service.findUnique({ where: { id: comp.serviceId } });
        if (serv) {
          comp.status =
            serv.status === 'DOWN'
              ? 'MAJOR_OUTAGE'
              : serv.status === 'DEGRADED'
                ? 'DEGRADED_PERFORMANCE'
                : 'OPERATIONAL';
        }
      } else if (comp.workflowId && db.workflow?.findUnique) {
        const wf = await db.workflow.findUnique({ where: { id: comp.workflowId } });
        if (wf) {
          comp.status =
            wf.lastStatus === 'FAILED' || wf.status === 'DOWN'
              ? 'MAJOR_OUTAGE'
              : wf.lastStatus === 'DEGRADED' || wf.status === 'DEGRADED'
                ? 'DEGRADED_PERFORMANCE'
                : 'OPERATIONAL';
        }
      } else if (comp.serviceGroupId && db.service?.findMany) {
        const groupServices = await db.service.findMany({
          where: { groupId: comp.serviceGroupId, organizationId: statusPage.organizationId },
        });
        if (groupServices.length > 0) {
          const allDown = groupServices.every((s) => s.status === 'DOWN');
          const hasDown = groupServices.some((s) => s.status === 'DOWN');
          const hasDegraded = groupServices.some((s) => s.status === 'DEGRADED');
          comp.status = allDown
            ? 'MAJOR_OUTAGE'
            : hasDown
              ? 'PARTIAL_OUTAGE'
              : hasDegraded
                ? 'DEGRADED_PERFORMANCE'
                : 'OPERATIONAL';
        }
      }
    }

    if (comp.showUptime !== false) {
      const uptimeBars = await compute90DayUptimeBars({
        db,
        serviceId: comp.serviceId,
        workflowId: comp.workflowId,
        serviceGroupId: comp.serviceGroupId,
        organizationId: statusPage.organizationId,
        componentStatus: comp.status,
      });
      componentUptimeMap.set(comp.id, uptimeBars);
    }
  }

  const systemStatus = computeSystemStatus(allComponents);
  const assignedCompIds = new Set();

  const componentGroups = (statusPage.componentGroups || [])
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((g) => {
      const comps = allComponents
        .filter((c) => c.groupId === g.id)
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map((c) => {
          assignedCompIds.add(c.id);
          return serializeComponent(c, componentUptimeMap.get(c.id));
        });
      return {
        id: g.id,
        name: g.name,
        order: g.order || 0,
        components: comps,
      };
    });

  const ungroupedComponents = allComponents
    .filter((c) => !assignedCompIds.has(c.id))
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((c) => serializeComponent(c, componentUptimeMap.get(c.id)));

  const activeAnnouncements = [];
  const resolvedAnnouncements = [];
  for (const ann of statusPage.announcements || []) {
    const isResolved = ann.status === 'RESOLVED' || ann.status === 'COMPLETED';
    const serialized = serializeAnnouncement(ann);
    if (isResolved) resolvedAnnouncements.push(serialized);
    else activeAnnouncements.push(serialized);
  }

  const systemUptimeBars = await compute90DayUptimeBars({
    db,
    organizationId: statusPage.organizationId,
    componentStatus: systemStatus,
  });

  const subscriberCount = (statusPage.subscribers || []).filter((s) => s.verified).length;

  return serializePublicStatusPage({
    statusPage,
    systemStatus,
    systemUptimeBars,
    componentGroups,
    ungroupedComponents,
    activeAnnouncements,
    resolvedAnnouncements,
    subscriberCount,
  });
}

async function checkPassword(hash, candidate) {
  if (typeof hash === 'string' && hash.startsWith('$scrypt$')) {
    return new Promise((resolve) => {
      const parts = hash.split('$');
      if (parts.length < 5) return resolve(false);
      const salt = parts[3];
      const originalKey = parts[4];
      crypto.scrypt(candidate, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
        if (err) return resolve(false);
        const origBuf = Buffer.from(originalKey, 'hex');
        if (origBuf.length !== derivedKey.length) return resolve(false);
        resolve(crypto.timingSafeEqual(origBuf, derivedKey));
      });
    });
  }
  return hash === candidate;
}

/**
 * Creates the standalone read-only Status Page Express app.
 *
 * @param {object} [options]
 * @param {any} [options.db]
 * @param {any} [options.redis]
 * @param {StatusPageCache} [options.cache]
 * @param {StatusRateLimiter} [options.rateLimiter]
 * @param {StatusRateLimiter} [options.subscribeRateLimiter]
 * @param {Function} [options.captchaVerifier]
 * @param {Function} [options.verifyOrgMember]
 */
export function createStatusApp({
  db = prisma,
  redis = null,
  cache = null,
  rateLimiter = null,
  subscribeRateLimiter = null,
  captchaVerifier = null,
  verifyOrgMember = null,
  metrics = null,
} = {}) {
  const app = express();
  const statusMetrics = metrics || createServiceMetrics('apiwatch-status');
  setActiveMetrics(statusMetrics);
  app.metrics = statusMetrics;
  app.use(httpMetricsMiddleware(statusMetrics));
  const statusCache = cache || new StatusPageCache({ redis, ttlSeconds: 30 });
  const limiter = rateLimiter || new StatusRateLimiter({ windowMs: 60_000, maxRequests: 300 });
  const subLimiter =
    subscribeRateLimiter || new StatusRateLimiter({ windowMs: 60_000, maxRequests: 20 });

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'status' });
  });

  app.get('/metrics', async (req, res) => {
    await handleMetricsRequest(statusMetrics, req, res, {
      onBeforeScrape: async () => {
        await Promise.all([
          sampleDbPoolMetrics(db, statusMetrics),
          sampleRedisLatency(redis, statusMetrics),
        ]);
      },
    });
  });

  // Caddy on-demand TLS ask endpoint: ONLY approves verified custom domains
  app.get('/internal/caddy/ask', async (req, res) => {
    const domain = String(req.query.domain || '')
      .trim()
      .toLowerCase();
    if (!domain) {
      return res.status(400).send('Missing domain');
    }
    try {
      const page = await db.statusPage.findFirst({
        where: { customDomain: domain },
      });
      if (page && (page.domainVerified || page.domainVerifiedAt)) {
        return res.status(200).send('OK');
      }
      return res.status(403).send('Domain not verified');
    } catch {
      return res.status(503).send('Service unavailable');
    }
  });

  // Apply public rate limiter to all status routes below
  app.use(limiter.middleware());

  async function resolveAndServe({ req, res, slug = null, customDomain = null, mode = 'auto' }) {
    const key = slug ? `slug:${slug.toLowerCase()}` : `domain:${customDomain.toLowerCase()}`;

    // 1. Check fast cache first (keeps working even if main API / DB is stopped!)
    const cached = await statusCache.get(key);
    if (cached && cached.data.visibility === 'PUBLIC') {
      res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=60, stale-while-revalidate=300');
      res.setHeader('X-Cache', cached.source === 'redis' ? 'HIT-REDIS' : 'HIT');
      return sendFormatted({ req, res, payload: cached.data, mode });
    }

    // 2. Fetch from DB with stale fallback if DB is down/slow
    let rawPage = null;
    try {
      rawPage = await db.statusPage.findFirst({
        where: slug ? { slug } : { customDomain },
      });
    } catch {
      const stale = await statusCache.getStale(key);
      if (stale && stale.data.visibility === 'PUBLIC') {
        res.setHeader(
          'Cache-Control',
          'public, max-age=15, s-maxage=60, stale-while-revalidate=300'
        );
        res.setHeader('X-Cache', 'STALE');
        return sendFormatted({ req, res, payload: stale.data, mode });
      }
      return res
        .status(503)
        .json({ success: false, error: 'Status backend temporarily unavailable' });
    }

    if (!rawPage) {
      return res.status(404).json({ success: false, error: 'Status page not found' });
    }

    // 3. Enforce Private / Password access rules
    const isPasswordMode =
      rawPage.visibility === 'PASSWORD' ||
      (rawPage.visibility === 'PRIVATE' && Boolean(rawPage.passwordHash));

    if (isPasswordMode && rawPage.passwordHash) {
      const provided =
        req.headers['x-status-page-password'] ||
        req.query.password ||
        req.cookies?.[`sp_auth_${rawPage.slug}`];

      const valid = provided ? await checkPassword(rawPage.passwordHash, String(provided)) : false;
      if (!valid) {
        res.setHeader('Cache-Control', 'private, no-store');
        if (
          mode === 'html' ||
          (mode === 'auto' && req.accepts('html') && req.query.format !== 'json')
        ) {
          return res.status(401).type('html').send(renderPasswordGateHtml(rawPage));
        }
        return res.status(401).json({
          success: false,
          isProtected: true,
          error: { code: 'PASSWORD_REQUIRED', message: 'Password required' },
        });
      }
    } else if (rawPage.visibility === 'PRIVATE' && !rawPage.passwordHash) {
      let allowed = false;
      if (typeof verifyOrgMember === 'function') {
        allowed = await verifyOrgMember(req, rawPage);
      }
      if (!allowed) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(401).json({
          success: false,
          isPrivate: true,
          error: {
            code: 'ORG_AUTH_REQUIRED',
            message: 'Organization membership required',
          },
        });
      }
    }

    // 4. Build strict allowlist payload & cache it
    let payload;
    try {
      payload = await buildPayloadFromDb({ db, slug, customDomain });
    } catch {
      const stale = await statusCache.getStale(key);
      if (stale && stale.data.visibility === 'PUBLIC') {
        res.setHeader(
          'Cache-Control',
          'public, max-age=15, s-maxage=60, stale-while-revalidate=300'
        );
        res.setHeader('X-Cache', 'STALE');
        return sendFormatted({ req, res, payload: stale.data, mode });
      }
      return res
        .status(503)
        .json({ success: false, error: 'Status backend temporarily unavailable' });
    }

    if (!payload) {
      return res.status(404).json({ success: false, error: 'Status page not found' });
    }

    if (rawPage.visibility === 'PUBLIC') {
      await statusCache.set(key, payload);
      res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=60, stale-while-revalidate=300');
    } else {
      res.setHeader('Cache-Control', 'private, no-store');
    }
    res.setHeader('X-Cache', 'MISS');

    return sendFormatted({ req, res, payload, mode });
  }

  function sendFormatted({ req, res, payload, mode }) {
    const theme =
      req.query.theme === 'dark' || req.query.theme === 'light' ? req.query.theme : null;
    const baseUrl = `${req.protocol}://${req.get('host') || 'status.apiwatch.dev'}`;

    if (mode === 'json' || req.query.format === 'json') {
      return res.json({ success: true, ...payload });
    }
    if (mode === 'history') {
      return res.type('html').send(renderHistoryHtml(payload, { theme }));
    }
    if (mode === 'rss') {
      return res.type('application/rss+xml').send(renderRssFeed(payload, baseUrl));
    }
    if (mode === 'atom') {
      return res.type('application/atom+xml').send(renderAtomFeed(payload, baseUrl));
    }
    if (mode === 'badge') {
      return res.type('image/svg+xml').send(renderStatusBadgeSvg(payload));
    }
    if (mode === 'embed') {
      return res.type('html').send(renderEmbedHtml(payload, { theme: theme || 'light' }));
    }
    if (mode === 'auto') {
      const accept = String(req.headers.accept || '');
      if (accept.includes('application/json') && !accept.includes('text/html')) {
        return res.json({ success: true, ...payload });
      }
    }
    return res.type('html').send(renderStatusPageHtml(payload, { theme }));
  }

  // Custom domain root handler
  app.get('/', async (req, res) => {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(':')[0]
      .trim()
      .toLowerCase();
    if (!host || host === 'localhost' || host === '127.0.0.1') {
      return res
        .status(404)
        .json({ success: false, error: 'Specify a status page slug or custom domain' });
    }
    return resolveAndServe({ req, res, customDomain: host, mode: 'auto' });
  });

  app.get('/api/:slug', (req, res) =>
    resolveAndServe({ req, res, slug: req.params.slug, mode: 'json' })
  );
  app.get('/:slug/status.json', (req, res) =>
    resolveAndServe({ req, res, slug: req.params.slug, mode: 'json' })
  );
  app.get('/:slug/history', (req, res) =>
    resolveAndServe({ req, res, slug: req.params.slug, mode: 'history' })
  );
  app.get('/:slug/rss.xml', (req, res) =>
    resolveAndServe({ req, res, slug: req.params.slug, mode: 'rss' })
  );
  app.get('/:slug/atom.xml', (req, res) =>
    resolveAndServe({ req, res, slug: req.params.slug, mode: 'atom' })
  );
  app.get('/:slug/badge.svg', (req, res) =>
    resolveAndServe({ req, res, slug: req.params.slug, mode: 'badge' })
  );
  app.get('/:slug/embed', (req, res) =>
    resolveAndServe({ req, res, slug: req.params.slug, mode: 'embed' })
  );
  app.get('/:slug/widget.js', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host') || ''}`;
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    res.type('application/javascript').send(renderEmbedWidgetJs(req.params.slug, baseUrl));
  });

  app.post('/:slug/verify-password', subLimiter.middleware(), async (req, res) => {
    const page = await db.statusPage.findFirst({ where: { slug: req.params.slug } });
    if (!page) return res.status(404).json({ success: false, error: 'Status page not found' });
    const password = req.body?.password;
    if (!password) return res.status(400).json({ success: false, error: 'Password is required' });

    const valid = await checkPassword(page.passwordHash, String(password));
    if (!valid) {
      if (req.accepts('html') && !req.is('application/json')) {
        return res
          .status(401)
          .type('html')
          .send(renderPasswordGateHtml(page, { error: 'Incorrect password' }));
      }
      return res.status(401).json({ success: false, error: 'Invalid password' });
    }

    res.cookie(`sp_auth_${page.slug}`, String(password), {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 3600_000,
    });

    if (req.accepts('html') && !req.is('application/json')) {
      return res.redirect(`/${encodeURIComponent(page.slug)}`);
    }
    return res.json({ success: true, verified: true });
  });

  // Subscribe (Double Opt-In + Abuse Protection)
  app.post('/:slug/subscribe', subLimiter.middleware(), async (req, res) => {
    try {
      const page = await db.statusPage.findFirst({ where: { slug: req.params.slug } });
      if (!page) return res.status(404).json({ success: false, error: 'Status page not found' });

      const input = statusPageSubscribeSchema.parse(req.body);

      if (typeof captchaVerifier === 'function') {
        const ok = await captchaVerifier({
          token: input.captchaToken,
          ip: req.ip,
          slug: page.slug,
        });
        if (!ok) {
          return res.status(400).json({
            success: false,
            error: { code: 'CAPTCHA_FAILED', message: 'Captcha verification failed' },
          });
        }
      }

      const existing = await db.statusPageSubscriber.findFirst({
        where: { statusPageId: page.id, destination: input.destination },
      });
      if (existing) {
        return res.json({
          success: true,
          message: 'Already subscribed',
          verified: existing.verified,
        });
      }

      const verificationToken = `sub_${crypto.randomBytes(24).toString('hex')}`;
      const unsubscribeToken = `unsub_${crypto.randomBytes(24).toString('hex')}`;
      const webhookSecret =
        input.type === 'WEBHOOK' ? crypto.randomBytes(24).toString('hex') : null;

      const sub = await db.statusPageSubscriber.create({
        data: {
          statusPageId: page.id,
          organizationId: page.organizationId,
          type: input.type,
          destination: input.destination,
          verified: input.type === 'WEBHOOK',
          verificationToken,
          unsubscribeToken,
          webhookSecret,
          componentIds: input.componentIds || null,
        },
      });

      await statusCache.invalidate(page.slug, page.customDomain);

      return res.status(201).json({
        success: true,
        type: sub.type,
        verified: sub.verified,
        verificationToken: input.type === 'EMAIL' ? sub.verificationToken : undefined,
        unsubscribeToken: sub.unsubscribeToken,
        webhookSecret: webhookSecret || undefined,
        message:
          input.type === 'EMAIL'
            ? 'Verification email sent. Please confirm your subscription.'
            : 'Webhook subscribed successfully.',
      });
    } catch (err) {
      return res
        .status(400)
        .json({ success: false, error: err.message || 'Invalid subscription request' });
    }
  });

  app.get('/:slug/subscribers/verify/:token', async (req, res) => {
    const sub = await db.statusPageSubscriber.findUnique({
      where: { verificationToken: req.params.token },
    });
    if (!sub) return res.status(404).json({ success: false, error: 'Invalid verification token' });

    await db.statusPageSubscriber.update({
      where: { id: sub.id },
      data: { verified: true },
    });
    const page = await db.statusPage.findUnique({ where: { id: sub.statusPageId } });
    if (page) await statusCache.invalidate(page.slug, page.customDomain);

    return res.json({ success: true, message: 'Subscription confirmed.' });
  });

  const handleUnsubscribe = async (req, res) => {
    const token = req.body?.token || req.query.token;
    if (!token)
      return res.status(400).json({ success: false, error: 'Unsubscribe token is required' });

    const sub =
      (await db.statusPageSubscriber.findUnique({ where: { unsubscribeToken: token } })) ||
      (await db.statusPageSubscriber.findUnique({ where: { verificationToken: token } }));
    if (!sub) return res.status(404).json({ success: false, error: 'Subscription not found' });

    await db.statusPageSubscriber.delete({ where: { id: sub.id } });
    const page = await db.statusPage.findUnique({ where: { id: sub.statusPageId } });
    if (page) await statusCache.invalidate(page.slug, page.customDomain);

    return res.json({ success: true, message: 'Unsubscribed successfully.' });
  };

  app.post('/:slug/subscribers/unsubscribe', handleUnsubscribe);
  app.get('/:slug/subscribers/unsubscribe', handleUnsubscribe);

  app.get('/:slug', (req, res) =>
    resolveAndServe({ req, res, slug: req.params.slug, mode: 'auto' })
  );

  return app;
}
