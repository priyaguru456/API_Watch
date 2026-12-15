import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import {
  createIncidentSchema,
  updateIncidentStatusSchema,
  assignIncidentSchema,
  mergeIncidentSchema,
  addIncidentCommentSchema,
  addIncidentLinkSchema,
  incidentQuerySchema,
  incidentReplayRequestSchema,
  NotFoundError,
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  verifyPushActionToken,
  correlateIncidentWithDeployments,
  correlateTelemetryWithIncident,
  computeCustomerImpact,
  formatIncidentShortCode,
  DEFAULT_TOP_TIER_CUSTOMERS,
  CORRELATION_MODES,
} from '@apiwatch/shared';

const SEVERITY_ORDER = ['SEV4', 'SEV3', 'SEV2', 'SEV1'];

function escalateSeverity(sev) {
  const idx = SEVERITY_ORDER.indexOf(sev);
  if (idx >= 0 && idx < SEVERITY_ORDER.length - 1) {
    return SEVERITY_ORDER[idx + 1];
  }
  return sev;
}

const correlationSettingsSchema = z.object({
  correlationMode: z.enum(CORRELATION_MODES).optional(),
  correlationWindowMinutes: z.number().int().min(0).max(1440).optional(),
  allowSuppressCriticalSev1: z.boolean().optional(),
  downstreamEscalationMinutes: z.number().int().min(1).max(1440).optional(),
  raiseSeverityForTopTierCustomers: z.boolean().optional(),
  topTierCustomerTiers: z.array(z.string().min(1).max(40)).optional(),
});
import { replayIncidentWindow } from '../services/backtest-simulator.service.js';
import { createAuditService } from '../services/audit.service.js';
import { computeIncidentImpactAndOrigin } from '../services/dependency.service.js';
import {
  syncIncidentStatusToSlack,
  syncWebCommentToSlack,
} from '../services/slack-sync.service.js';
import { matchRunbooksForIncident } from '../services/runbook.service.js';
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
      const alertsAvoided = incidents.reduce((sum, i) => sum + (i.suppressedAlertCount || 0), 0);

      res.status(200).json({
        success: true,
        metrics: {
          total,
          openCount: openIncidents.length,
          resolvedCount: resolvedIncidents.length,
          meanMttdSeconds,
          meanMttrSeconds,
          alertsAvoided,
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
      let customerImpact = {
        impactScore: 0,
        affectedCustomers: [],
        affectedCustomerCount: 0,
        topTierAffected: false,
      };
      const org = db.organization?.findUnique
        ? await db.organization.findUnique({ where: { id: organizationId } })
        : null;

      if (data.serviceId) {
        impactData = await computeIncidentImpactAndOrigin({
          db,
          organizationId,
          serviceId: data.serviceId,
        });
        const [orgServices, orgDependencies, customerServices] = await Promise.all([
          db.service.findMany({ where: { organizationId } }),
          db.serviceDependency
            ? db.serviceDependency.findMany({ where: { organizationId } })
            : Promise.resolve([]),
          db.customerService
            ? db.customerService.findMany({
                where: { organizationId },
                include: { customer: true, service: true },
              })
            : Promise.resolve([]),
        ]);
        customerImpact = computeCustomerImpact({
          rootServiceId: data.serviceId,
          services: orgServices,
          dependencies: orgDependencies,
          customerServices,
          topTierCustomerTiers: org?.topTierCustomerTiers || DEFAULT_TOP_TIER_CUSTOMERS,
        });
      }

      let resolvedSeverity = data.severity || 'SEV2';
      if (org?.raiseSeverityForTopTierCustomers && customerImpact.topTierAffected) {
        resolvedSeverity = escalateSeverity(resolvedSeverity);
      }

      const incident = await db.incident.create({
        data: {
          organizationId,
          serviceId: data.serviceId || null,
          title: data.title,
          summary: data.summary || null,
          severity: resolvedSeverity,
          rootCause: data.rootCause || null,
          assignedTo: data.assignedTo || null,
          status: 'DETECTED',
          detectedAt: new Date(),
          startedAt: new Date(),
          metadata: data.metadata || undefined,
          impactedServices:
            customerImpact.impactedServices || impactData.impactedServices || undefined,
          impactCount: customerImpact.impactCount ?? impactData.impactCount ?? 0,
          impactScore: customerImpact.impactScore ?? 0,
          affectedCustomers: customerImpact.affectedCustomers || [],
          affectedCustomerCount: customerImpact.affectedCustomerCount ?? 0,
          probableOriginId: impactData.probableOriginId || null,
          probableOriginReason: impactData.probableOriginReason || undefined,
        },
      });

      if (db.incidentCustomerImpact && customerImpact.affectedCustomers.length > 0) {
        for (const cust of customerImpact.affectedCustomers) {
          await db.incidentCustomerImpact.upsert({
            where: {
              incidentId_customerId: {
                incidentId: incident.id,
                customerId: cust.customerId,
              },
            },
            create: {
              organizationId,
              incidentId: incident.id,
              customerId: cust.customerId,
              customerName: cust.name,
              customerTier: cust.tier || 'STANDARD',
              impactScore: cust.score || 0,
              matchedServices: cust.matchedServices || [],
              startedAt: incident.startedAt,
            },
            update: {
              impactScore: cust.score || 0,
              matchedServices: cust.matchedServices || [],
            },
          });
        }
      }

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

      let suggestedRunbooks = [];
      if (db.runbook?.findMany) {
        suggestedRunbooks = await matchRunbooksForIncident({
          db,
          organizationId,
          incident,
          service: incident.service || null,
          limit: 5,
        }).catch(() => []);
      }

      res.status(200).json({
        success: true,
        incident,
        suggestedRunbooks,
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

  // Acknowledge-from-push handler (short-lived HMAC-signed token from Web Push notification)
  async function pushAckHandler(req, res, next) {
    try {
      const token = req.body?.token || req.query?.token;
      if (!token) {
        throw new BadRequestError('Push acknowledgment token is required');
      }

      let payload;
      try {
        payload = verifyPushActionToken(token, { expectedAction: 'acknowledge' });
      } catch (err) {
        throw new UnauthorizedError(err.message || 'Invalid or expired push action token');
      }

      const incident = await db.incident.findUnique({
        where: { id: payload.incidentId },
        include: { service: true },
      });

      if (!incident || incident.organizationId !== payload.organizationId) {
        throw new NotFoundError('Incident not found');
      }

      if (payload.userId) {
        const membership = await db.membership.findUnique({
          where: {
            organizationId_userId: {
              organizationId: payload.organizationId,
              userId: payload.userId,
            },
          },
          include: { customRole: true },
        });

        if (!membership) {
          throw new ForbiddenError('User is not a member of this organization');
        }

        const role = membership.role;
        const customPerms = Array.isArray(membership.customRole?.permissions)
          ? membership.customRole.permissions
          : [];
        const canWrite =
          role === 'OWNER' ||
          role === 'ADMIN' ||
          role === 'ENGINEER' ||
          customPerms.includes('incidents:update') ||
          customPerms.includes('incidents:write') ||
          customPerms.includes('*');

        if (!canWrite) {
          throw new ForbiddenError('Insufficient permissions to acknowledge incident');
        }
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
          description: 'Incident acknowledged via push notification',
          metadata: payload.userId ? { userId: payload.userId } : undefined,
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

  async function replayIncidentHandler(req, res, next) {
    try {
      const parsed = incidentReplayRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const replay = await replayIncidentWindow({
        db,
        organizationId: req.organizationId,
        incidentId: req.params.id,
        paddingMinutes: parsed.data.paddingMinutes,
        proposed: parsed.data.proposed,
      });

      if (!replay) {
        throw new NotFoundError(`Incident ${req.params.id} not found`);
      }

      res.status(200).json({
        success: true,
        ...replay,
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // CORRELATION SETTINGS
  // ==========================================
  async function getCorrelationSettingsHandler(req, res, next) {
    try {
      const org = await db.organization.findUnique({ where: { id: req.organizationId } });
      if (!org) throw new NotFoundError('Organization not found');
      res.status(200).json({
        success: true,
        settings: {
          correlationMode: org.correlationMode || 'SUPPRESS',
          correlationWindowMinutes: org.correlationWindowMinutes ?? 30,
          allowSuppressCriticalSev1: Boolean(org.allowSuppressCriticalSev1),
          downstreamEscalationMinutes: org.downstreamEscalationMinutes ?? 15,
          raiseSeverityForTopTierCustomers: Boolean(org.raiseSeverityForTopTierCustomers),
          topTierCustomerTiers: org.topTierCustomerTiers || DEFAULT_TOP_TIER_CUSTOMERS,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async function updateCorrelationSettingsHandler(req, res, next) {
    try {
      const data = correlationSettingsSchema.parse(req.body || {});
      const updated = await db.organization.update({
        where: { id: req.organizationId },
        data,
      });
      await auditService.log({
        organizationId: req.organizationId,
        actorId: req.user?.id || null,
        action: 'CORRELATION_SETTINGS_UPDATED',
        resourceType: 'organization',
        resourceId: req.organizationId,
        metadata: data,
      });
      res.status(200).json({
        success: true,
        settings: {
          correlationMode: updated.correlationMode || 'SUPPRESS',
          correlationWindowMinutes: updated.correlationWindowMinutes ?? 30,
          allowSuppressCriticalSev1: Boolean(updated.allowSuppressCriticalSev1),
          downstreamEscalationMinutes: updated.downstreamEscalationMinutes ?? 15,
          raiseSeverityForTopTierCustomers: Boolean(updated.raiseSeverityForTopTierCustomers),
          topTierCustomerTiers: updated.topTierCustomerTiers || DEFAULT_TOP_TIER_CUSTOMERS,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // EXPLAINABILITY ENDPOINT
  // ==========================================
  async function explainIncidentHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const incident = await db.incident.findUnique({ where: { id: req.params.id } });
      if (!incident || incident.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      const events = await db.incidentEvent.findMany({
        where: { incidentId: incident.id },
        orderBy: { createdAt: 'asc' },
      });

      const correlationEvents = events.filter(
        (e) => e.type === 'CORRELATION_SUPPRESSED' || e.type === 'CORRELATION_ESCALATED'
      );

      const decisions = Array.isArray(incident.correlationDecisions)
        ? incident.correlationDecisions
        : [];

      res.status(200).json({
        success: true,
        explain: {
          incidentId: incident.id,
          incidentCode: formatIncidentShortCode(incident),
          severity: incident.severity,
          status: incident.status,
          probableOriginId: incident.probableOriginId || null,
          probableOriginReason: incident.probableOriginReason || null,
          suppressedAlertCount: incident.suppressedAlertCount ?? 0,
          suppressedServices: Array.isArray(incident.suppressedServices)
            ? incident.suppressedServices
            : [],
          decisions,
          correlationEvents,
          impactScore: incident.impactScore ?? 0,
          impactCount: incident.impactCount ?? 0,
          impactedServices: Array.isArray(incident.impactedServices)
            ? incident.impactedServices
            : [],
          affectedCustomerCount: incident.affectedCustomerCount ?? 0,
          affectedCustomers: Array.isArray(incident.affectedCustomers)
            ? incident.affectedCustomers
            : [],
        },
      });
    } catch (err) {
      next(err);
    }
  }

  // ==========================================
  // STATUS PAGE DRAFT PRE-FILL (NEVER AUTO-PUBLISHES)
  // ==========================================
  async function createStatusPageDraftHandler(req, res, next) {
    try {
      const { organizationId } = req;
      const incident = await db.incident.findUnique({ where: { id: req.params.id } });
      if (!incident || incident.organizationId !== organizationId) {
        throw new NotFoundError('Incident not found');
      }

      const impactedIds = new Set(
        [
          incident.serviceId,
          ...(Array.isArray(incident.impactedServices)
            ? incident.impactedServices.map((s) => s.serviceId)
            : []),
        ].filter(Boolean)
      );

      const [pages, components] = await Promise.all([
        db.statusPage.findMany({ where: { organizationId } }),
        db.statusPageComponent.findMany({ where: { organizationId } }),
      ]);

      const drafts = [];
      const spSeverity =
        incident.severity === 'SEV1'
          ? 'CRITICAL'
          : incident.severity === 'SEV2'
            ? 'MAJOR'
            : 'MINOR';

      for (const page of pages) {
        const matchingComponentIds = components
          .filter((c) => c.statusPageId === page.id && c.serviceId && impactedIds.has(c.serviceId))
          .map((c) => c.id);

        if (matchingComponentIds.length === 0 && req.body?.statusPageId !== page.id) {
          continue;
        }

        const existing = await db.statusPageAnnouncement.findFirst({
          where: { organizationId, statusPageId: page.id, incidentId: incident.id },
        });
        if (existing) {
          drafts.push(existing);
          continue;
        }

        const draft = await db.statusPageAnnouncement.create({
          data: {
            statusPageId: page.id,
            organizationId,
            incidentId: incident.id,
            type: 'INCIDENT',
            title: incident.title,
            status: 'DRAFT',
            severity: spSeverity,
            affectedComponentIds: matchingComponentIds,
          },
        });
        await db.statusPageAnnouncementUpdate.create({
          data: {
            announcementId: draft.id,
            organizationId,
            status: 'DRAFT',
            message:
              incident.summary ||
              `Draft status update pre-filled for ${formatIncidentShortCode(incident)}.`,
          },
        });
        drafts.push(draft);
      }

      res.status(200).json({
        success: true,
        published: false,
        drafts,
      });
    } catch (err) {
      next(err);
    }
  }

  // Route definitions
  router.post('/push-ack', pushAckHandler);
  router.get('/ack/:token', acknowledgeFromLinkHandler);
  router.post('/ack/:token', acknowledgeFromLinkHandler);
  router.get('/metrics', requireAuth, resolveOrg, getMetricsHandler);
  router.get('/correlation-settings', requireAuth, resolveOrg, getCorrelationSettingsHandler);
  router.patch(
    '/correlation-settings',
    requireAuth,
    resolveOrg,
    requirePermission('settings:update', 'incidents:update'),
    updateCorrelationSettingsHandler
  );
  router.get('/', requireAuth, resolveOrg, listIncidentsHandler);
  router.post(
    '/',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:create', 'monitors:create'),
    createIncidentHandler
  );
  router.get('/:id', requireAuth, resolveOrg, getIncidentHandler);
  router.get('/:id/explain', requireAuth, resolveOrg, explainIncidentHandler);
  router.post(
    '/:id/status-page-draft',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:update', 'monitors:update'),
    createStatusPageDraftHandler
  );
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
  router.post(
    '/:id/replay',
    requireAuth,
    resolveOrg,
    requirePermission('incidents:read', 'monitors:read'),
    replayIncidentHandler
  );

  return router;
}
