import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createIncidentSchema,
  updateIncidentStatusSchema,
  assignIncidentSchema,
  mergeIncidentSchema,
  addIncidentCommentSchema,
  addIncidentLinkSchema,
  incidentQuerySchema,
  NotFoundError,
  BadRequestError,
  correlateIncidentWithDeployments,
  correlateTelemetryWithIncident,
} from '@apiwatch/shared';
import { createAuditService } from '../services/audit.service.js';
import { computeIncidentImpactAndOrigin } from '../services/dependency.service.js';
import {
  syncIncidentStatusToSlack,
  syncWebCommentToSlack,
} from '../services/slack-sync.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';

export function createIncidentRouter({
  db = prisma,
  auditService = createAuditService({ db }),
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  // ==========================================
  // METRICS (MTTD & MTTR, Counts by Severity)
  // ==========================================
  async function getMetricsHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const incidents = await db.incident.findMany({
        where: { organizationId },
      });

      const total = incidents.length;
      const openIncidents = incidents.filter((i) => i.status !== 'RESOLVED');
      const resolvedIncidents = incidents.filter((i) => i.status === 'RESOLVED');

      let totalMttd = 0;
      let mttdCount = 0;
      let totalMttr = 0;
      let mttrCount = 0;

      const bySeverity = { SEV1: 0, SEV2: 0, SEV3: 0, SEV4: 0 };
      const byStatus = {};

      for (const inc of incidents) {
        const sev = inc.severity || 'SEV3';
        bySeverity[sev] = (bySeverity[sev] || 0) + 1;
        byStatus[inc.status] = (byStatus[inc.status] || 0) + 1;

        if (inc.mttdSeconds !== null && inc.mttdSeconds !== undefined) {
          totalMttd += inc.mttdSeconds;
          mttdCount++;
        }
        if (inc.mttrSeconds !== null && inc.mttrSeconds !== undefined) {
          totalMttr += inc.mttrSeconds;
          mttrCount++;
        }
      }

      const meanMttdSeconds = mttdCount > 0 ? Math.round(totalMttd / mttdCount) : 0;
      const meanMttrSeconds = mttrCount > 0 ? Math.round(totalMttr / mttrCount) : 0;

      res.status(200).json({
        success: true,
        metrics: {
          total,
          openCount: openIncidents.length,
          resolvedCount: resolvedIncidents.length,
          meanMttdSeconds,
          meanMttrSeconds,
          bySeverity,
          byStatus,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // LIST INCIDENTS (Filtering & Pagination)
  // ==========================================
  async function listIncidentsHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const filters = incidentQuerySchema.parse(req.query);

      const page = filters.page || 1;
      const limit = filters.limit || 20;
      const skip = (page - 1) * limit;

      const where = { organizationId };

      if (filters.status) {
        if (Array.isArray(filters.status)) {
          where.status = { in: filters.status };
        } else {
          where.status = filters.status;
        }
      }
      if (filters.severity) where.severity = filters.severity;
      if (filters.serviceId) where.serviceId = filters.serviceId;
      if (filters.assignedTo) where.assignedTo = filters.assignedTo;

      const [total, incidents] = await Promise.all([
        db.incident.count({ where }),
        db.incident.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            service: {
              select: { id: true, name: true, environment: true, criticality: true },
            },
          },
        }),
      ]);

      res.status(200).json({
        success: true,
        incidents,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // CREATE INCIDENT (Manual)
  // ==========================================
  async function createIncidentHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const data = createIncidentSchema.parse(req.body);

      let impactData = {};
      if (data.serviceId) {
        impactData = await computeIncidentImpactAndOrigin({
          db,
          organizationId,
          serviceId: data.serviceId,
        });
      }

      const incident = await db.incident.create({
        data: {
          organizationId,
          serviceId: data.serviceId || null,
          title: data.title,
          summary: data.summary || null,
          severity: data.severity || 'SEV2',
          rootCause: data.rootCause || null,
          assignedTo: data.assignedTo || null,
          status: 'DETECTED',
          detectedAt: new Date(),
          startedAt: new Date(),
          metadata: data.metadata || undefined,
          impactedServices: impactData.impactedServices || undefined,
          impactCount: impactData.impactCount ?? 0,
          probableOriginId: impactData.probableOriginId || null,
          probableOriginReason: impactData.probableOriginReason || undefined,
        },
      });

      // Record initial event
      await db.incidentEvent.create({
        data: {
          organizationId,
          incidentId: incident.id,
          type: 'MANUAL_CREATE',
          toStatus: 'DETECTED',
          description: `Incident manually declared by ${req.user?.name || req.user?.email || 'operator'}`,
          actorId: req.user?.id || null,
        },
      });

      const suspectedLinks = await correlateIncidentWithDeployments({
        db,
        incident,
      }).catch(() => []);

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'incident.create',
        target: { type: 'incident', id: incident.id },
        details: { title: incident.title, severity: incident.severity },
      });

      res.status(201).json({
        success: true,
        incident: {
          ...incident,
          links: suspectedLinks,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // GET SINGLE INCIDENT (with Details & Relations)
  // ==========================================
  async function getIncidentHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const incident = await db.incident.findUnique({
        where: { id },
        include: {
          service: true,
          events: true,
          comments: true,
          links: true,
        },
      });

      if (!incident || incident.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      res.status(200).json({
        success: true,
        incident,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // UPDATE STATUS / LIFECYCLE TRANSITION
  // ==========================================
  async function updateStatusHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const data = updateIncidentStatusSchema.parse(req.body);

      const existing = await db.incident.findUnique({ where: { id } });
      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      const updateData = {
        status: data.status,
      };

      if (data.status === 'ACKNOWLEDGED' && !existing.acknowledgedAt) {
        updateData.acknowledgedAt = new Date();
      }

      if (data.status === 'RESOLVED' && !existing.resolvedAt) {
        const resolvedAt = new Date();
        updateData.resolvedAt = resolvedAt;
        const detectedAt = new Date(existing.detectedAt || existing.createdAt);
        updateData.mttrSeconds = Math.max(0, Math.round((resolvedAt - detectedAt) / 1000));
        if (data.rootCause) {
          updateData.rootCause = data.rootCause;
        }
      }

      const updated = await db.incident.update({
        where: { id },
        data: updateData,
      });

      // Timeline event
      await db.incidentEvent.create({
        data: {
          organizationId,
          incidentId: updated.id,
          type: 'STATUS_CHANGE',
          fromStatus: existing.status,
          toStatus: updated.status,
          description:
            data.comment || `Status changed from ${existing.status} to ${updated.status}`,
          actorId: req.user?.id || null,
        },
      });

      await auditService.record({
        organizationId,
        actor: req.user,
        action: 'incident.update_status',
        target: { type: 'incident', id: updated.id },
        details: { fromStatus: existing.status, toStatus: updated.status },
      });

      syncIncidentStatusToSlack({
        db,
        organizationId,
        incident: updated,
        previousStatus: existing.status,
        actorName: req.user?.name || req.user?.email || 'Web Responder',
      }).catch(() => {});

      res.status(200).json({
        success: true,
        incident: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // ASSIGN INCIDENT
  // ==========================================
  async function assignHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const { assignedTo } = assignIncidentSchema.parse(req.body);

      const existing = await db.incident.findUnique({ where: { id } });
      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      const updated = await db.incident.update({
        where: { id },
        data: { assignedTo },
      });

      await db.incidentEvent.create({
        data: {
          organizationId,
          incidentId: updated.id,
          type: 'ASSIGNED',
          description: `Assigned to ${assignedTo}`,
          actorId: req.user?.id || null,
        },
      });

      syncIncidentStatusToSlack({
        db,
        organizationId,
        incident: updated,
        actorName: req.user?.name || req.user?.email || 'Web Responder',
        summaryNote: `Assigned to ${assignedTo}`,
      }).catch(() => {});

      res.status(200).json({
        success: true,
        incident: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // MERGE INCIDENT
  // ==========================================
  async function mergeHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const { targetIncidentId } = mergeIncidentSchema.parse(req.body);

      const [source, target] = await Promise.all([
        db.incident.findUnique({ where: { id } }),
        db.incident.findUnique({ where: { id: targetIncidentId } }),
      ]);

      if (!source || source.organizationId !== organizationId) {
        throw new NotFoundError('Source incident not found');
      }
      if (!target || target.organizationId !== organizationId) {
        throw new NotFoundError('Target incident not found');
      }

      // Mark source as merged into target
      const updatedSource = await db.incident.update({
        where: { id },
        data: {
          status: 'RESOLVED',
          mergedIntoId: target.id,
          resolvedAt: new Date(),
          summary: `Merged into parent incident ${target.id}`,
        },
      });

      // Record event on both source and target
      await db.incidentEvent.create({
        data: {
          organizationId,
          incidentId: source.id,
          type: 'MERGED',
          description: `Incident merged into incident ${target.id}`,
          actorId: req.user?.id || null,
        },
      });

      await db.incidentEvent.create({
        data: {
          organizationId,
          incidentId: target.id,
          type: 'MERGED',
          description: `Incident ${source.id} merged into this incident`,
          actorId: req.user?.id || null,
        },
      });

      res.status(200).json({
        success: true,
        sourceIncident: updatedSource,
        targetIncidentId: target.id,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // ADD COMMENT
  // ==========================================
  async function addCommentHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const { content } = addIncidentCommentSchema.parse(req.body);

      const existing = await db.incident.findUnique({ where: { id } });
      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      const comment = await db.incidentComment.create({
        data: {
          organizationId,
          incidentId: existing.id,
          userId: req.user?.id || null,
          content,
          source: 'WEB',
        },
      });

      syncWebCommentToSlack({
        db,
        organizationId,
        incidentId: existing.id,
        comment,
        authorName: req.user?.name || req.user?.email || 'Web Responder',
      }).catch(() => {});

      res.status(201).json({
        success: true,
        comment,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // ADD LINK
  // ==========================================
  async function addLinkHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const linkData = addIncidentLinkSchema.parse(req.body);

      const existing = await db.incident.findUnique({ where: { id } });
      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      const link = await db.incidentLink.create({
        data: {
          organizationId,
          incidentId: existing.id,
          title: linkData.title,
          url: linkData.url || null,
          targetIncidentId: linkData.targetIncidentId || null,
          type: linkData.type,
        },
      });

      res.status(201).json({
        success: true,
        link,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // TIMELINE (Combined Events & Comments)
  // ==========================================
  async function getTimelineHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;

      const incident = await db.incident.findUnique({
        where: { id },
        include: {
          events: true,
          comments: {
            include: {
              user: {
                select: { id: true, name: true, email: true },
              },
            },
          },
        },
      });

      if (!incident || incident.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      // Combine and order chronologically
      const timeline = [
        ...(incident.events || []).map((e) => ({
          kind: 'event',
          id: e.id,
          type: e.type,
          description: e.description,
          fromStatus: e.fromStatus,
          toStatus: e.toStatus,
          timestamp: e.createdAt,
        })),
        ...(incident.comments || []).map((c) => ({
          kind: 'comment',
          id: c.id,
          content: c.content,
          author: c.user || { id: c.userId },
          timestamp: c.createdAt,
        })),
      ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      res.status(200).json({
        success: true,
        incidentId: incident.id,
        timeline,
      });
    } catch (err) {
      next(err);
    }
  }

  // Acknowledge-from-link handler (one-click acknowledge from email / Slack / webhook)
  async function acknowledgeFromLinkHandler(req, res, next) {
    try {
      const { token } = req.params;
      if (!token) {
        throw new BadRequestError('Acknowledgment token is required');
      }

      const incident = await db.incident.findUnique({
        where: { ackToken: token },
        include: { service: true },
      });

      if (!incident) {
        throw new NotFoundError('Incident not found or invalid acknowledgment token');
      }

      if (incident.status === 'RESOLVED') {
        return res.json({
          success: true,
          message: 'Incident is already resolved',
          incident,
        });
      }

      if (incident.status === 'ACKNOWLEDGED') {
        return res.json({
          success: true,
          message: 'Incident has already been acknowledged',
          incident,
        });
      }

      const updated = await db.incident.update({
        where: { id: incident.id },
        data: {
          status: 'ACKNOWLEDGED',
          acknowledgedAt: new Date(),
        },
      });

      await db.incidentEvent.create({
        data: {
          organizationId: incident.organizationId,
          incidentId: incident.id,
          type: 'STATUS_CHANGE',
          fromStatus: incident.status,
          toStatus: 'ACKNOWLEDGED',
          description: 'Incident acknowledged via one-click link',
        },
      });

      res.json({
        success: true,
        message: 'Incident successfully acknowledged',
        incident: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  async function getIncidentTelemetryHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const { id } = req.params;
      const incident = await db.incident.findUnique({
        where: { id },
        include: { service: true },
      });
      if (!incident || incident.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      const [logs, spans] = await Promise.all([
        db.logEntry?.findMany
          ? db.logEntry.findMany({ where: { organizationId }, orderBy: { ts: 'desc' }, take: 500 })
          : Promise.resolve([]),
        db.traceSpan?.findMany
          ? db.traceSpan.findMany({
              where: { organizationId },
              orderBy: { startTs: 'desc' },
              take: 500,
            })
          : Promise.resolve([]),
      ]);

      const correlation = correlateTelemetryWithIncident({
        incident,
        serviceName: incident.service?.name || null,
        logs,
        spans,
      });

      res.status(200).json({
        success: true,
        incidentId: id,
        ...correlation,
      });
    } catch (err) {
      next(err);
    }
  }

  // Route definitions
  router.get('/ack/:token', acknowledgeFromLinkHandler);
  router.post('/ack/:token', acknowledgeFromLinkHandler);
  router.get('/metrics', requireAuth, resolveOrg, getMetricsHandler);
  router.get('/', requireAuth, resolveOrg, listIncidentsHandler);
  router.post(
    '/',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:create', 'monitors:create'),
    createIncidentHandler
  );
  router.get('/:id', requireAuth, resolveOrg, getIncidentHandler);
  router.patch(
    '/:id/status',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:update', 'monitors:update'),
    updateStatusHandler
  );
  router.patch(
    '/:id',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:update', 'monitors:update'),
    updateStatusHandler
  );
  router.post(
    '/:id/assign',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:update', 'monitors:update'),
    assignHandler
  );
  router.post(
    '/:id/merge',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:update', 'monitors:update'),
    mergeHandler
  );
  router.post('/:id/comments', requireAuth, resolveOrg, addCommentHandler);
  router.post('/:id/links', requireAuth, resolveOrg, addLinkHandler);
  router.get('/:id/timeline', requireAuth, resolveOrg, getTimelineHandler);
  router.get('/:id/telemetry', requireAuth, resolveOrg, getIncidentTelemetryHandler);

  return router;
}
