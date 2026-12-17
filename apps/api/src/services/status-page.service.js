import crypto from 'node:crypto';
import { safeDnsResolve, safeRequest } from '@apiwatch/ssrf-guard';
import { logger } from '../config/logger.js';

// In-memory cache for public status page payloads with TTL
const publicCache = new Map(); // key -> { data, expiresAt }
const DEFAULT_CACHE_TTL_MS = 30 * 1000; // 30 seconds

/**
 * Incident & Maintenance update templates for status page composers.
 */
export const STATUS_UPDATE_TEMPLATES = [
  {
    id: 'investigating',
    label: 'Investigating Issue',
    type: 'INCIDENT',
    status: 'INVESTIGATING',
    message:
      'We are currently investigating reports of elevated error rates and degraded performance affecting this component. Our engineering team is actively looking into the root cause.',
  },
  {
    id: 'identified',
    label: 'Root Cause Identified',
    type: 'INCIDENT',
    status: 'IDENTIFIED',
    message:
      'The root cause of the issue has been identified and our team is implementing a fix. We will provide another update shortly.',
  },
  {
    id: 'monitoring',
    label: 'Fix Deployed - Monitoring',
    type: 'INCIDENT',
    status: 'MONITORING',
    message:
      'A fix has been implemented and we are monitoring system metrics to ensure full stability before resolving this incident.',
  },
  {
    id: 'resolved',
    label: 'Incident Resolved',
    type: 'INCIDENT',
    status: 'RESOLVED',
    message:
      'This incident has been fully resolved and all affected systems are operating normally. Thank you for your patience.',
  },
  {
    id: 'maintenance_scheduled',
    label: 'Scheduled Maintenance',
    type: 'MAINTENANCE',
    status: 'SCHEDULED',
    message:
      'We will be performing scheduled infrastructure maintenance during this window. Brief service interruptions may occur.',
  },
  {
    id: 'maintenance_in_progress',
    label: 'Maintenance In Progress',
    type: 'MAINTENANCE',
    status: 'IN_PROGRESS',
    message:
      'Scheduled maintenance is currently in progress. We are working to complete the upgrade as quickly as possible.',
  },
  {
    id: 'maintenance_completed',
    label: 'Maintenance Completed',
    type: 'MAINTENANCE',
    status: 'COMPLETED',
    message:
      'Scheduled maintenance has been completed and all systems are back to normal operation.',
  },
];

/**
 * Verifies a custom domain's DNS TXT record against the expected verification token.
 * Checks `_apiwatch-verify.<domain>` and `<domain>`.
 *
 * @param {object} params
 * @param {string} params.domain
 * @param {string} params.expectedToken
 * @param {Function} [params.resolveTxt] Optional injectable DNS TXT resolver for testing
 * @returns {Promise<{ verified: boolean, matchedRecord?: string, reason?: string }>}
 */
export async function verifyCustomDomainTxt({
  domain,
  expectedToken,
  resolveTxt = (host) => safeDnsResolve(host, 'TXT'),
}) {
  if (!domain || !expectedToken) {
    return { verified: false, reason: 'Missing domain or verification token' };
  }

  const hosts = [`_apiwatch-verify.${domain}`, domain];
  for (const host of hosts) {
    try {
      const records = await resolveTxt(host);
      const flat = records.map((chunks) =>
        Array.isArray(chunks) ? chunks.join('') : String(chunks)
      );
      const match = flat.find((txt) => txt.includes(expectedToken));
      if (match) {
        return { verified: true, matchedRecord: `${host}: ${match}` };
      }
    } catch {
      // Continue trying next host
    }
  }

  return { verified: false, reason: 'Verification TXT record not found' };
}

/**
 * Computes 90-day daily uptime bars for a service or manual component.
 *
 * @param {object} params
 * @param {any} params.db Database client
 * @param {string} [params.serviceId]
 * @param {string} [params.organizationId]
 * @param {string} params.componentStatus Current status
 * @param {Date} [params.atTime=new Date()]
 * @returns {Promise<{ overallUptimePercentage: number, days: Array<object> }>}
 */
export async function compute90DayUptimeBars({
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

  // Map of date string YYYY-MM-DD -> aggregate metrics
  const dateMap = new Map();

  if (organizationId && (serviceId || workflowId || serviceGroupId)) {
    // 0. Prefer precomputed UptimeDaily rows when available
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

    // 1. Fall back to daily metric aggregates if UptimeDaily is missing for a day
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

    // 2. Also check recent check_results for today if no daily aggregate exists yet
    const todayKey = atTime.toISOString().slice(0, 10);
    if (serviceId && !dateMap.has(todayKey) && db.checkResult?.findMany) {
      const todayStart = new Date(atTime);
      todayStart.setUTCHours(0, 0, 0, 0);
      const todayChecks = await db.checkResult.findMany({
        where: {
          organizationId,
          serviceId,
          checkedAt: { gte: todayStart },
        },
        take: 2000,
      });

      if (todayChecks.length > 0) {
        const total = todayChecks.length;
        const failed = todayChecks.filter((c) => !c.isSuccess).length;
        const rate = Math.round(((total - failed) / total) * 10000) / 100;
        dateMap.set(todayKey, { totalChecks: total, failedChecks: failed, successRate: rate });
      }
    }
  }

  let totalUptimeSum = 0;
  let daysWithData = 0;

  // Build sequential array for 90 days from (atTime - 89 days) up to today
  for (let i = 89; i >= 0; i--) {
    const dayDate = new Date(atTime.getTime() - i * 24 * 60 * 60 * 1000);
    const dateStr = dayDate.toISOString().slice(0, 10);

    const data = dateMap.get(dateStr);
    let uptime = 100.0;
    let status = 'OPERATIONAL';

    if (data && data.totalChecks > 0) {
      uptime = data.successRate;
      daysWithData++;
      if (uptime < 50.0) status = 'MAJOR_OUTAGE';
      else if (uptime < 95.0) status = 'PARTIAL_OUTAGE';
      else if (uptime < 99.5) status = 'DEGRADED_PERFORMANCE';
    } else if (i === 0 && componentStatus !== 'OPERATIONAL') {
      // Current day reflects manual or degraded status if present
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

  const overallUptimePercentage = Math.round((totalUptimeSum / 90) * 100) / 100;

  return {
    overallUptimePercentage,
    days,
  };
}

/**
 * Computes overall system status from an array of component statuses.
 *
 * @param {Array<{ status: string }>} components
 * @returns {'OPERATIONAL'|'DEGRADED_PERFORMANCE'|'PARTIAL_OUTAGE'|'MAJOR_OUTAGE'|'UNDER_MAINTENANCE'}
 */
export function computeSystemStatus(components = []) {
  if (!components || components.length === 0) return 'OPERATIONAL';

  const statuses = components.map((c) => c.status);
  if (statuses.includes('MAJOR_OUTAGE')) return 'MAJOR_OUTAGE';
  if (statuses.includes('PARTIAL_OUTAGE')) return 'PARTIAL_OUTAGE';
  if (statuses.includes('DEGRADED_PERFORMANCE')) return 'DEGRADED_PERFORMANCE';
  if (statuses.includes('UNDER_MAINTENANCE')) return 'UNDER_MAINTENANCE';
  return 'OPERATIONAL';
}

/**
 * Builds the sanitized, cached public payload for a status page.
 * Guarantees zero leakage of internal database fields, secrets, emails, or internal URLs.
 *
 * @param {object} params
 * @param {any} params.db
 * @param {string} [params.slug]
 * @param {string} [params.customDomain]
 * @param {boolean} [params.bypassCache=false]
 * @returns {Promise<object|null>}
 */
export async function getPublicStatusPagePayload({
  db,
  slug = null,
  customDomain = null,
  bypassCache = false,
}) {
  const cacheKey = slug ? `slug:${slug.toLowerCase()}` : `domain:${customDomain.toLowerCase()}`;

  if (!bypassCache) {
    const cached = publicCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const where = slug ? { slug } : { customDomain };
  const statusPage = await db.statusPage.findFirst({
    where,
    include: {
      componentGroups: {
        include: {
          components: true,
        },
      },
      components: true,
      announcements: {
        include: {
          updates: true,
        },
      },
      subscribers: true,
    },
  });

  if (!statusPage) return null;

  // Derive component statuses: sync with service / workflow / serviceGroup health if linked and not manual
  const allComponents = statusPage.components || [];
  const componentUptimeMap = new Map();

  for (const comp of allComponents) {
    if (!comp.isManual) {
      if (comp.serviceId && db.service?.findUnique) {
        const serv = await db.service.findUnique({ where: { id: comp.serviceId } });
        if (serv) {
          let derived = 'OPERATIONAL';
          if (serv.status === 'DOWN') derived = 'MAJOR_OUTAGE';
          else if (serv.status === 'DEGRADED') derived = 'DEGRADED_PERFORMANCE';
          comp.status = derived;
        }
      } else if (comp.workflowId && db.workflow?.findUnique) {
        const wf = await db.workflow.findUnique({ where: { id: comp.workflowId } });
        if (wf) {
          let derived = 'OPERATIONAL';
          if (wf.lastStatus === 'FAILED' || wf.status === 'DOWN') derived = 'MAJOR_OUTAGE';
          else if (wf.lastStatus === 'DEGRADED' || wf.status === 'DEGRADED')
            derived = 'DEGRADED_PERFORMANCE';
          comp.status = derived;
        }
      } else if (comp.serviceGroupId && db.service?.findMany) {
        const groupServices = await db.service.findMany({
          where: { groupId: comp.serviceGroupId, organizationId: statusPage.organizationId },
        });
        if (groupServices.length > 0) {
          const hasDown = groupServices.some((s) => s.status === 'DOWN');
          const hasDegraded = groupServices.some((s) => s.status === 'DEGRADED');
          const allDown = groupServices.every((s) => s.status === 'DOWN');
          if (allDown) comp.status = 'MAJOR_OUTAGE';
          else if (hasDown) comp.status = 'PARTIAL_OUTAGE';
          else if (hasDegraded) comp.status = 'DEGRADED_PERFORMANCE';
          else comp.status = 'OPERATIONAL';
        }
      }
    }

    if (comp.showUptime !== false) {
      // Compute 90-day uptime bars
      const uptimeBars = await compute90DayUptimeBars({
        db,
        serviceId: comp.serviceId,
        workflowId: comp.workflowId,
        serviceGroupId: comp.serviceGroupId,
        organizationId: statusPage.organizationId,
        componentStatus: comp.status,
      });
      componentUptimeMap.set(comp.id, uptimeBars);
    } else {
      componentUptimeMap.set(comp.id, null);
    }
  }

  const systemStatus = computeSystemStatus(allComponents);

  // Organize components by group
  const rawGroups = statusPage.componentGroups || [];
  const assignedCompIds = new Set();

  const componentGroups = rawGroups
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((g) => {
      const groupComponents = allComponents
        .filter((c) => c.groupId === g.id)
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map((c) => {
          assignedCompIds.add(c.id);
          return {
            id: c.id,
            name: c.name,
            description: c.description || null,
            status: c.status,
            order: c.order,
            showUptime: c.showUptime !== false,
            uptime: componentUptimeMap.get(c.id),
          };
        });

      return {
        id: g.id,
        name: g.name,
        order: g.order,
        components: groupComponents,
      };
    });

  // Ungrouped components
  const ungroupedComponents = allComponents
    .filter((c) => !assignedCompIds.has(c.id))
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description || null,
      status: c.status,
      order: c.order,
      showUptime: c.showUptime !== false,
      uptime: componentUptimeMap.get(c.id),
    }));

  // Announcements formatting
  const rawAnnouncements = statusPage.announcements || [];
  const activeAnnouncements = [];
  const resolvedAnnouncements = [];

  for (const ann of rawAnnouncements) {
    if (ann.status === 'DRAFT') continue;
    const isResolved = ann.status === 'RESOLVED' || ann.status === 'COMPLETED';

    const formattedUpdates = (ann.updates || [])
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((u) => ({
        id: u.id,
        status: u.status,
        message: u.message,
        createdAt: u.createdAt,
      }));

    const formatted = {
      id: ann.id,
      type: ann.type,
      title: ann.title,
      status: ann.status,
      severity: ann.severity,
      scheduledStart: ann.scheduledStart,
      scheduledEnd: ann.scheduledEnd,
      affectedComponentIds: ann.affectedComponentIds || [],
      createdAt: ann.createdAt,
      updatedAt: ann.updatedAt,
      updates: formattedUpdates,
    };

    if (isResolved) {
      resolvedAnnouncements.push(formatted);
    } else {
      activeAnnouncements.push(formatted);
    }
  }

  // System-wide 90-day uptime bars
  const systemUptimeBars = await compute90DayUptimeBars({
    db,
    organizationId: statusPage.organizationId,
    componentStatus: systemStatus,
  });

  // Sanitized Public DTO (Zero Internal Leakage)
  const publicData = {
    id: statusPage.id,
    title: statusPage.title,
    slug: statusPage.slug,
    description: statusPage.description || null,
    visibility: statusPage.visibility,
    branding: statusPage.branding,
    statusPage: {
      id: statusPage.id,
      title: statusPage.title,
      slug: statusPage.slug,
      description: statusPage.description || null,
      visibility: statusPage.visibility,
      timezone: statusPage.timezone || 'UTC',
      isPasswordProtected: Boolean(
        (statusPage.visibility === 'PASSWORD' || statusPage.visibility === 'PRIVATE') &&
        statusPage.passwordHash
      ),
      customDomain: statusPage.customDomain || null,
      domainVerified: Boolean(statusPage.domainVerified),
      domainVerifiedAt: statusPage.domainVerifiedAt || null,
      branding: statusPage.branding || {
        primaryColor: '#4f46e5',
        accentColor: '#10b981',
        theme: 'auto',
      },
    },
    systemStatus,
    uptimeBars: systemUptimeBars.days,
    overallUptimePercentage: systemUptimeBars.overallUptimePercentage,
    componentGroups,
    ungroupedComponents,
    activeAnnouncements,
    resolvedAnnouncements: resolvedAnnouncements.slice(0, 10), // past 10
    subscriberCount: (statusPage.subscribers || []).filter((s) => s.verified).length,
    cachedAt: new Date().toISOString(),
  };

  // Cache in memory
  publicCache.set(cacheKey, {
    data: publicData,
    expiresAt: Date.now() + DEFAULT_CACHE_TTL_MS,
  });

  return publicData;
}

/**
 * Invalidates cached public status page payload.
 *
 * @param {string} [slug]
 * @param {string} [customDomain]
 */
export function invalidateStatusPageCache(slug = null, customDomain = null) {
  if (slug) publicCache.delete(`slug:${slug.toLowerCase()}`);
  if (customDomain) publicCache.delete(`domain:${customDomain.toLowerCase()}`);
}

/**
 * Dispatches notification updates to verified subscribers for a status page announcement.
 *
 * @param {object} params
 * @param {any} params.db
 * @param {string} params.statusPageId
 * @param {object} params.announcement
 * @param {object} [params.update]
 * @returns {Promise<{ dispatchedCount: number }>}
 */
// Batching buffer for subscriber notifications (coalesces rapid updates per statusPageId)
const subscriberNotificationBatches = new Map(); // statusPageId -> { items: [], timer }

/**
 * Enqueues a status page announcement/update for batched delivery to subscribers.
 *
 * @param {object} params
 * @param {any} params.db
 * @param {string} params.statusPageId
 * @param {object} params.announcement
 * @param {object} [params.update]
 * @param {Function} [params.notifier] Optional notifier callback (e.g. BullMQ / email mailer)
 * @param {number} [params.batchWindowMs=2000]
 */
export function queueSubscriberNotification({
  db,
  statusPageId,
  announcement,
  update = null,
  notifier = null,
  batchWindowMs = 2000,
}) {
  let batch = subscriberNotificationBatches.get(statusPageId);
  if (!batch) {
    batch = { items: [], timer: null, db, notifier };
    subscriberNotificationBatches.set(statusPageId, batch);
  }
  batch.items.push({ announcement, update, queuedAt: new Date().toISOString() });

  if (!batch.timer && batchWindowMs > 0) {
    batch.timer = setTimeout(() => {
      flushSubscriberNotificationBatch(statusPageId).catch((err) => {
        logger.error({ err, statusPageId }, 'Failed to flush batched subscriber notifications');
      });
    }, batchWindowMs);
    if (batch.timer.unref) batch.timer.unref();
  }
}

/**
 * Flushes all queued subscriber notifications for a status page in a single batch.
 *
 * @param {string} statusPageId
 * @returns {Promise<{ dispatchedCount: number, batchedItems: number }>}
 */
export async function flushSubscriberNotificationBatch(statusPageId) {
  const batch = subscriberNotificationBatches.get(statusPageId);
  if (!batch) return { dispatchedCount: 0, batchedItems: 0 };

  if (batch.timer) clearTimeout(batch.timer);
  subscriberNotificationBatches.delete(statusPageId);

  const items = batch.items;
  if (items.length === 0) return { dispatchedCount: 0, batchedItems: 0 };

  // Coalesce to latest update per announcement in the batch
  const latestByAnnouncement = new Map();
  for (const item of items) {
    latestByAnnouncement.set(item.announcement.id, item);
  }

  let totalDispatched = 0;
  for (const item of latestByAnnouncement.values()) {
    const res = await dispatchSubscriberNotifications({
      db: batch.db,
      statusPageId,
      announcement: item.announcement,
      update: item.update,
      notifier: batch.notifier,
    });
    totalDispatched += res.dispatchedCount;
  }

  return { dispatchedCount: totalDispatched, batchedItems: items.length };
}

/**
 * Dispatches notification updates to verified subscribers for a status page announcement.
 *
 * @param {object} params
 * @param {any} params.db
 * @param {string} params.statusPageId
 * @param {object} params.announcement
 * @param {object} [params.update]
 * @param {Function} [params.notifier] Optional notifier callback for email/queue delivery
 * @param {string} [params.publicBaseUrl]
 * @returns {Promise<{ dispatchedCount: number }>}
 */
export async function dispatchSubscriberNotifications({
  db,
  statusPageId,
  announcement,
  update = null,
  notifier = null,
  publicBaseUrl = 'http://localhost:3002',
}) {
  const subscribers = await db.statusPageSubscriber.findMany({
    where: {
      statusPageId,
      verified: true,
    },
  });

  const page = db.statusPage?.findUnique
    ? await db.statusPage.findUnique({ where: { id: statusPageId } })
    : null;
  const slug = page?.slug || statusPageId;

  let dispatchedCount = 0;

  for (const sub of subscribers) {
    // Check component filter if configured
    const filterIds = Array.isArray(sub.componentIds) ? sub.componentIds : [];
    const affected = Array.isArray(announcement.affectedComponentIds)
      ? announcement.affectedComponentIds
      : [];

    if (
      filterIds.length > 0 &&
      affected.length > 0 &&
      !filterIds.some((id) => affected.includes(id))
    ) {
      continue; // Component filtered out
    }

    const unsubToken = sub.unsubscribeToken || sub.verificationToken;
    const unsubscribeUrl = `${publicBaseUrl.replace(/\/+$/, '')}/${encodeURIComponent(slug)}/subscribers/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

    if (sub.type === 'WEBHOOK') {
      try {
        const payload = {
          event: update ? 'status_page.announcement.updated' : 'status_page.announcement.created',
          announcementId: announcement.id,
          title: announcement.title,
          type: announcement.type,
          status: update?.status || announcement.status,
          severity: announcement.severity,
          message: update?.message || 'New status announcement posted',
          unsubscribeUrl,
          timestamp: new Date().toISOString(),
        };

        const signature = crypto
          .createHmac('sha256', sub.webhookSecret || 'apiwatch-status-secret')
          .update(JSON.stringify(payload))
          .digest('hex');

        await safeRequest(sub.destination, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-APIWatch-Signature': signature,
            'User-Agent': 'APIWatch-StatusSubscriber/1.0',
          },
          body: JSON.stringify(payload),
          timeoutMs: 5000,
        }).catch((err) => {
          logger.warn({ err, subId: sub.id }, 'Webhook dispatch to status page subscriber failed');
        });

        dispatchedCount++;
      } catch (err) {
        logger.error({ err, subId: sub.id }, 'Error delivering webhook notification');
      }
    } else if (sub.type === 'EMAIL') {
      if (typeof notifier === 'function') {
        await notifier({
          channel: 'EMAIL',
          to: sub.destination,
          subject: `[${page?.title || 'Status'}] ${announcement.title} (${update?.status || announcement.status})`,
          message: update?.message || 'New status announcement posted',
          unsubscribeUrl,
          announcement,
          update,
        });
      }
      dispatchedCount++;
    }
  }

  logger.info(
    { statusPageId, dispatchedCount },
    'Dispatched status page notifications to subscribers'
  );
  return { dispatchedCount };
}
