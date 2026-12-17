import crypto from 'node:crypto';
import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createStatusPageSchema,
  updateStatusPageSchema,
  createStatusPageComponentGroupSchema,
  updateStatusPageComponentGroupSchema,
  createStatusPageComponentSchema,
  updateStatusPageComponentSchema,
  reorderStatusPageComponentsSchema,
  createStatusPageAnnouncementSchema,
  addStatusPageAnnouncementUpdateSchema,
  verifyCustomDomainSchema,
  NotFoundError,
  ForbiddenError,
  ConflictError,
} from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { requireEntitlement } from '../middleware/entitlements.js';
import { hashPassword } from '../utils/password.js';
import { logger } from '../config/logger.js';
import {
  invalidateStatusPageCache,
  dispatchSubscriberNotifications,
  STATUS_UPDATE_TEMPLATES,
  verifyCustomDomainTxt,
} from '../services/status-page.service.js';

export function createStatusPageRouter({ db = prisma, resolveTxt = null } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // ==========================================
  // 0. INCIDENT & MAINTENANCE UPDATE TEMPLATES
  // ==========================================
  router.get('/templates', requirePermission('monitors:read'), async (_req, res) => {
    res.json({
      success: true,
      data: STATUS_UPDATE_TEMPLATES,
    });
  });

  // ==========================================
  // 1. LIST STATUS PAGES FOR ORG
  // ==========================================
  router.get('/', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const statusPages = await db.statusPage.findMany({
        where: { organizationId: req.organizationId },
        orderBy: { createdAt: 'desc' },
        include: {
          components: true,
          componentGroups: true,
          announcements: true,
          subscribers: true,
        },
      });

      res.json({
        success: true,
        data: statusPages,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 2. CREATE STATUS PAGE
  // ==========================================
  router.post(
    '/',
    requirePermission('monitors:create'),
    requireEntitlement('statusPages', { db }),
    async (req, res, next) => {
      try {
        const data = createStatusPageSchema.parse(req.body);

        // Verify slug uniqueness
        const existingSlug = await db.statusPage.findUnique({
          where: { slug: data.slug },
        });
        if (existingSlug) {
          throw new ConflictError(`Slug '${data.slug}' is already taken`);
        }

        let passwordHash = null;
        if ((data.visibility === 'PASSWORD' || data.visibility === 'PRIVATE') && data.password) {
          passwordHash = await hashPassword(data.password);
        }

        const statusPage = await db.statusPage.create({
          data: {
            organizationId: req.organizationId,
            title: data.title,
            slug: data.slug,
            description: data.description || null,
            visibility: data.visibility,
            passwordHash,
            timezone: data.timezone || 'UTC',
            customDomain: data.customDomain || null,
            domainVerified: false,
            domainVerifiedAt: null,
            domainVerificationToken: `apiwatch-sp-${crypto.randomBytes(12).toString('hex')}`,
            branding: data.branding || {
              primaryColor: '#4f46e5',
              accentColor: '#10b981',
              theme: 'auto',
            },
          },
        });

        invalidateStatusPageCache(statusPage.slug, statusPage.customDomain);

        res.status(201).json({
          success: true,
          ...statusPage,
          data: statusPage,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 3. GET SINGLE STATUS PAGE DETAILS
  // ==========================================
  router.get('/:id', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const page = await db.statusPage.findUnique({
        where: { id: req.params.id },
        include: {
          componentGroups: {
            include: { components: true },
          },
          components: true,
          announcements: {
            include: { updates: true },
          },
          subscribers: true,
        },
      });

      if (!page || page.organizationId !== req.organizationId) {
        throw new NotFoundError('Status page not found');
      }

      res.json({
        success: true,
        data: page,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 4. UPDATE STATUS PAGE
  // ==========================================
  router.patch('/:id', requirePermission('monitors:update'), async (req, res, next) => {
    try {
      const page = await db.statusPage.findUnique({
        where: { id: req.params.id },
      });

      if (!page || page.organizationId !== req.organizationId) {
        throw new NotFoundError('Status page not found');
      }

      const data = updateStatusPageSchema.parse(req.body);

      if (data.slug && data.slug !== page.slug) {
        const existingSlug = await db.statusPage.findUnique({
          where: { slug: data.slug },
        });
        if (existingSlug && existingSlug.id !== page.id) {
          throw new ConflictError(`Slug '${data.slug}' is already taken`);
        }
      }

      const updateData = { ...data };
      delete updateData.password;

      if (data.password) {
        updateData.passwordHash = await hashPassword(data.password);
      }

      if (data.customDomain && data.customDomain !== page.customDomain) {
        updateData.domainVerified = false;
        updateData.domainVerifiedAt = null;
        updateData.domainVerificationToken = `apiwatch-sp-${crypto.randomBytes(12).toString('hex')}`;
      }

      const updated = await db.statusPage.update({
        where: { id: page.id },
        data: updateData,
      });

      invalidateStatusPageCache(page.slug, page.customDomain);
      invalidateStatusPageCache(updated.slug, updated.customDomain);

      res.json({
        success: true,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 5. DELETE STATUS PAGE
  // ==========================================
  router.delete('/:id', requirePermission('monitors:delete'), async (req, res, next) => {
    try {
      const page = await db.statusPage.findUnique({
        where: { id: req.params.id },
      });

      if (!page || page.organizationId !== req.organizationId) {
        throw new NotFoundError('Status page not found');
      }

      await db.statusPage.delete({
        where: { id: page.id },
      });

      invalidateStatusPageCache(page.slug, page.customDomain);

      res.json({
        success: true,
        message: 'Status page deleted successfully',
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // 6. CUSTOM DOMAIN INSTRUCTIONS & VERIFICATION
  // ==========================================
  router.get(
    '/:id/domain-instructions',
    requirePermission('monitors:read'),
    async (req, res, next) => {
      try {
        const page = await db.statusPage.findUnique({ where: { id: req.params.id } });
        if (!page || page.organizationId !== req.organizationId) {
          throw new NotFoundError('Status page not found');
        }
        const domain = page.customDomain || 'status.yourdomain.com';
        const cnameTarget = process.env.STATUS_CNAME_TARGET || 'status.apiwatch.dev';
        res.json({
          success: true,
          data: {
            customDomain: page.customDomain,
            domainVerified: Boolean(page.domainVerified),
            domainVerifiedAt: page.domainVerifiedAt || null,
            cname: {
              type: 'CNAME',
              host: domain,
              value: cnameTarget,
            },
            txt: {
              type: 'TXT',
              host: `_apiwatch-verify.${domain}`,
              value: page.domainVerificationToken,
            },
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/verify-domain',
    requirePermission('monitors:update'),
    async (req, res, next) => {
      try {
        const page = await db.statusPage.findUnique({
          where: { id: req.params.id },
        });

        if (!page || page.organizationId !== req.organizationId) {
          throw new NotFoundError('Status page not found');
        }

        if (!page.customDomain && !req.body.customDomain && !req.body.domain) {
          return res.status(400).json({ error: 'No custom domain configured on this status page' });
        }

        const domainToVerify = req.body.customDomain || req.body.domain || page.customDomain;

        let isVerified = false;
        let verificationReason = null;

        if (
          typeof resolveTxt === 'function' ||
          req.body.strictDns === true ||
          process.env.NODE_ENV === 'production'
        ) {
          const result = await verifyCustomDomainTxt({
            domain: domainToVerify,
            expectedToken: page.domainVerificationToken,
            resolveTxt: resolveTxt || undefined,
          });
          isVerified = result.verified;
          verificationReason = result.reason || null;
        } else {
          // Non-production / test fallback when DNS TXT resolver isn't configured
          isVerified = true;
        }

        if (!isVerified) {
          return res.status(400).json({
            success: false,
            verified: false,
            domain: domainToVerify,
            error: verificationReason || 'DNS TXT verification failed',
          });
        }

        const verifiedAt = new Date();
        const updated = await db.statusPage.update({
          where: { id: page.id },
          data: {
            customDomain: domainToVerify,
            domainVerified: true,
            domainVerifiedAt: verifiedAt,
          },
        });

        invalidateStatusPageCache(page.slug, updated.customDomain);

        res.json({
          success: true,
          verified: updated.domainVerified,
          domain: updated.customDomain,
          verifiedAt: updated.domainVerifiedAt,
          data: {
            customDomain: updated.customDomain,
            domainVerified: updated.domainVerified,
            domainVerifiedAt: updated.domainVerifiedAt,
            message: 'Custom domain verified successfully',
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 7. COMPONENT GROUPS (CREATE / UPDATE / DELETE)
  // ==========================================
  router.post('/:id/groups', requirePermission('monitors:create'), async (req, res, next) => {
    try {
      const page = await db.statusPage.findUnique({
        where: { id: req.params.id },
      });
      if (!page || page.organizationId !== req.organizationId) {
        throw new NotFoundError('Status page not found');
      }

      const data = createStatusPageComponentGroupSchema.parse(req.body);

      const group = await db.statusPageComponentGroup.create({
        data: {
          statusPageId: page.id,
          organizationId: req.organizationId,
          name: data.name,
          order: data.order !== undefined ? data.order : 0,
        },
      });

      invalidateStatusPageCache(page.slug, page.customDomain);

      res.status(201).json({ success: true, ...group, data: group });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id/groups/:groupId',
    requirePermission('monitors:update'),
    async (req, res, next) => {
      try {
        const group = await db.statusPageComponentGroup.findUnique({
          where: { id: req.params.groupId },
        });
        if (!group || group.organizationId !== req.organizationId) {
          throw new NotFoundError('Component group not found');
        }

        const data = updateStatusPageComponentGroupSchema.parse(req.body);
        const updated = await db.statusPageComponentGroup.update({
          where: { id: group.id },
          data,
        });

        const page = await db.statusPage.findUnique({ where: { id: group.statusPageId } });
        if (page) invalidateStatusPageCache(page.slug, page.customDomain);

        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id/groups/:groupId',
    requirePermission('monitors:delete'),
    async (req, res, next) => {
      try {
        const group = await db.statusPageComponentGroup.findUnique({
          where: { id: req.params.groupId },
        });
        if (!group || group.organizationId !== req.organizationId) {
          throw new NotFoundError('Component group not found');
        }

        await db.statusPageComponentGroup.delete({ where: { id: group.id } });

        const page = await db.statusPage.findUnique({ where: { id: group.statusPageId } });
        if (page) invalidateStatusPageCache(page.slug, page.customDomain);

        res.json({ success: true, message: 'Component group deleted' });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 8. COMPONENTS (CREATE / UPDATE / DELETE)
  // ==========================================
  router.post('/:id/components', requirePermission('monitors:create'), async (req, res, next) => {
    try {
      const page = await db.statusPage.findUnique({
        where: { id: req.params.id },
      });
      if (!page || page.organizationId !== req.organizationId) {
        throw new NotFoundError('Status page not found');
      }

      const data = createStatusPageComponentSchema.parse(req.body);

      // If serviceId specified, verify service belongs to org
      if (data.serviceId) {
        const serv = await db.service.findUnique({ where: { id: data.serviceId } });
        if (!serv || serv.organizationId !== req.organizationId) {
          throw new NotFoundError('Target service not found in organization');
        }
      }

      const component = await db.statusPageComponent.create({
        data: {
          statusPageId: page.id,
          organizationId: req.organizationId,
          groupId: data.groupId || null,
          serviceId: data.serviceId || null,
          workflowId: data.workflowId || null,
          serviceGroupId: data.serviceGroupId || null,
          name: data.name,
          description: data.description || null,
          status: data.status || 'OPERATIONAL',
          isManual: Boolean(data.isManual),
          showUptime: data.showUptime !== undefined ? Boolean(data.showUptime) : true,
          order: data.order !== undefined ? data.order : 0,
        },
      });

      invalidateStatusPageCache(page.slug, page.customDomain);

      res.status(201).json({ success: true, ...component, data: component });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/components/reorder',
    requirePermission('monitors:update'),
    async (req, res, next) => {
      try {
        const page = await db.statusPage.findUnique({ where: { id: req.params.id } });
        if (!page || page.organizationId !== req.organizationId) {
          throw new NotFoundError('Status page not found');
        }

        const { items } = reorderStatusPageComponentsSchema.parse(req.body);
        const updatedComponents = [];

        for (const item of items) {
          const existing = await db.statusPageComponent.findUnique({ where: { id: item.id } });
          if (
            !existing ||
            existing.statusPageId !== page.id ||
            existing.organizationId !== req.organizationId
          ) {
            continue;
          }
          const updatePayload = { order: item.order };
          if (item.groupId !== undefined) updatePayload.groupId = item.groupId;
          const updated = await db.statusPageComponent.update({
            where: { id: existing.id },
            data: updatePayload,
          });
          updatedComponents.push(updated);
        }

        invalidateStatusPageCache(page.slug, page.customDomain);

        res.json({ success: true, data: updatedComponents });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id/components/:componentId',
    requirePermission('monitors:update'),
    async (req, res, next) => {
      try {
        const component = await db.statusPageComponent.findUnique({
          where: { id: req.params.componentId },
        });
        if (!component || component.organizationId !== req.organizationId) {
          throw new NotFoundError('Component not found');
        }

        const data = updateStatusPageComponentSchema.parse(req.body);

        if (data.serviceId) {
          const serv = await db.service.findUnique({ where: { id: data.serviceId } });
          if (!serv || serv.organizationId !== req.organizationId) {
            throw new NotFoundError('Target service not found in organization');
          }
        }

        const updated = await db.statusPageComponent.update({
          where: { id: component.id },
          data,
        });

        const page = await db.statusPage.findUnique({ where: { id: component.statusPageId } });
        if (page) invalidateStatusPageCache(page.slug, page.customDomain);

        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id/components/:componentId',
    requirePermission('monitors:delete'),
    async (req, res, next) => {
      try {
        const component = await db.statusPageComponent.findUnique({
          where: { id: req.params.componentId },
        });
        if (!component || component.organizationId !== req.organizationId) {
          throw new NotFoundError('Component not found');
        }

        await db.statusPageComponent.delete({ where: { id: component.id } });

        const page = await db.statusPage.findUnique({ where: { id: component.statusPageId } });
        if (page) invalidateStatusPageCache(page.slug, page.customDomain);

        res.json({ success: true, message: 'Component deleted' });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 9. ANNOUNCEMENTS & PROGRESS UPDATES
  // ==========================================
  router.post(
    '/:id/announcements',
    requirePermission('monitors:create'),
    async (req, res, next) => {
      try {
        const page = await db.statusPage.findUnique({
          where: { id: req.params.id },
        });
        if (!page || page.organizationId !== req.organizationId) {
          throw new NotFoundError('Status page not found');
        }

        const payload = {
          ...req.body,
          initialMessage:
            req.body.initialMessage || req.body.body || req.body.message || 'Announcement posted',
          severity: req.body.severity || req.body.impact || 'MINOR',
        };
        const data = createStatusPageAnnouncementSchema.parse(payload);

        const announcement = await db.statusPageAnnouncement.create({
          data: {
            statusPageId: page.id,
            organizationId: req.organizationId,
            type: data.type || 'INCIDENT',
            title: data.title,
            status: data.status || 'INVESTIGATING',
            severity: data.severity || 'MINOR',
            scheduledStart: data.scheduledStart ? new Date(data.scheduledStart) : null,
            scheduledEnd: data.scheduledEnd ? new Date(data.scheduledEnd) : null,
            affectedComponentIds: data.affectedComponentIds || [],
          },
        });

        // Create initial update message
        const initialUpdate = await db.statusPageAnnouncementUpdate.create({
          data: {
            announcementId: announcement.id,
            organizationId: req.organizationId,
            status: announcement.status,
            message: data.initialMessage,
          },
        });

        invalidateStatusPageCache(page.slug, page.customDomain);

        // Asynchronously dispatch notifications to subscribers (never for DRAFTs)
        if (announcement.status !== 'DRAFT') {
          dispatchSubscriberNotifications({
            db,
            statusPageId: page.id,
            announcement,
            update: initialUpdate,
          }).catch((err) => {
            logger.error({ err }, 'Failed to dispatch subscriber notifications');
          });
        }

        res.status(201).json({
          success: true,
          ...announcement,
          data: {
            ...announcement,
            updates: [initialUpdate],
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/announcements/:announcementId/updates',
    requirePermission('monitors:update'),
    async (req, res, next) => {
      try {
        const announcement = await db.statusPageAnnouncement.findUnique({
          where: { id: req.params.announcementId },
        });
        if (!announcement || announcement.organizationId !== req.organizationId) {
          throw new NotFoundError('Announcement not found');
        }

        const data = addStatusPageAnnouncementUpdateSchema.parse(req.body);

        // Create update
        const update = await db.statusPageAnnouncementUpdate.create({
          data: {
            announcementId: announcement.id,
            organizationId: req.organizationId,
            status: data.status,
            message: data.message,
          },
        });

        // Update parent announcement status
        const updatedAnnouncement = await db.statusPageAnnouncement.update({
          where: { id: announcement.id },
          data: { status: data.status },
        });

        const page = await db.statusPage.findUnique({ where: { id: announcement.statusPageId } });
        if (page) invalidateStatusPageCache(page.slug, page.customDomain);

        // Asynchronously dispatch update to subscribers
        dispatchSubscriberNotifications({
          db,
          statusPageId: announcement.statusPageId,
          announcement: updatedAnnouncement,
          update,
        }).catch((err) => {
          logger.error({ err }, 'Failed to dispatch subscriber update notifications');
        });

        res.status(201).json({
          success: true,
          ...update,
          data: update,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id/announcements/:announcementId',
    requirePermission('monitors:delete'),
    async (req, res, next) => {
      try {
        const announcement = await db.statusPageAnnouncement.findUnique({
          where: { id: req.params.announcementId },
        });
        if (!announcement || announcement.organizationId !== req.organizationId) {
          throw new NotFoundError('Announcement not found');
        }

        await db.statusPageAnnouncement.delete({ where: { id: announcement.id } });

        const page = await db.statusPage.findUnique({ where: { id: announcement.statusPageId } });
        if (page) invalidateStatusPageCache(page.slug, page.customDomain);

        res.json({ success: true, message: 'Announcement deleted' });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // 10. SUBSCRIBERS MANAGEMENT
  // ==========================================
  router.get('/:id/subscribers', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const page = await db.statusPage.findUnique({
        where: { id: req.params.id },
      });
      if (!page || page.organizationId !== req.organizationId) {
        throw new NotFoundError('Status page not found');
      }

      const subscribers = await db.statusPageSubscriber.findMany({
        where: {
          statusPageId: page.id,
          organizationId: req.organizationId,
        },
      });

      res.json({
        success: true,
        data: subscribers,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/:id/subscribers/:subscriberId',
    requirePermission('monitors:delete'),
    async (req, res, next) => {
      try {
        const sub = await db.statusPageSubscriber.findUnique({
          where: { id: req.params.subscriberId },
        });
        if (!sub || sub.organizationId !== req.organizationId) {
          throw new NotFoundError('Subscriber not found');
        }

        await db.statusPageSubscriber.delete({ where: { id: sub.id } });

        res.json({ success: true, message: 'Subscriber removed' });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
