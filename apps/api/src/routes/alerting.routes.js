import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  createAlertChannelSchema,
  updateAlertChannelSchema,
  createAlertRuleSchema,
  updateAlertRuleSchema,
  createEscalationPolicySchema,
  updateEscalationPolicySchema,
  createOnCallScheduleSchema,
  updateOnCallScheduleSchema,
  createOnCallOverrideSchema,
  createMaintenanceWindowSchema,
  updateMaintenanceWindowSchema,
  NotFoundError,
  BadRequestError,
} from '@apiwatch/shared';
import { createVaultService } from '@apiwatch/vault';
import { createAuditService } from '../services/audit.service.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { deliverChannelNotification } from '../../../../apps/worker/src/alerting/delivery.js';

export function createAlertingRouter({
  db = prisma,
  vault = createVaultService({ db }),
  auditService = createAuditService({ db }),
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  // Require auth and organization resolution for all alerting routes
  router.use(requireAuth);
  router.use(resolveOrg);

  // ==========================================
  // ALERT CHANNELS
  // ==========================================

  // GET /channels - List alert channels
  router.get('/channels', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const channels = await db.alertChannel.findMany({
        where: { organizationId: req.organizationId },
        orderBy: { createdAt: 'desc' },
      });

      // Never leak encryptedSecret
      const safeChannels = channels.map(({ encryptedSecret, ...rest }) => rest);
      res.json({ success: true, channels: safeChannels });
    } catch (err) {
      next(err);
    }
  });

  // POST /channels - Create alert channel
  router.post('/channels', requirePermission('monitors:create'), async (req, res, next) => {
    try {
      const parsed = createAlertChannelSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const { name, type, config, secret, isEnabled } = parsed.data;

      let encryptedSecret = null;
      if (secret) {
        encryptedSecret = await vault.encrypt(req.organizationId, secret);
      }

      const channel = await db.alertChannel.create({
        data: {
          organizationId: req.organizationId,
          name,
          type,
          config,
          encryptedSecret,
          isEnabled,
        },
      });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'alert_channel.create',
        entityType: 'AlertChannel',
        entityId: channel.id,
        after: { name, type, isEnabled },
        req,
      });

      const { encryptedSecret: _, ...safeChannel } = channel;
      res.status(201).json({ success: true, channel: safeChannel });
    } catch (err) {
      next(err);
    }
  });

  // GET /channels/:id - Get single alert channel
  router.get('/channels/:id', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const channel = await db.alertChannel.findUnique({
        where: { id: req.params.id },
      });

      if (!channel || channel.organizationId !== req.organizationId) {
        throw new NotFoundError(`Alert channel ${req.params.id} not found`);
      }

      const { encryptedSecret: _, ...safeChannel } = channel;
      res.json({ success: true, channel: safeChannel });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /channels/:id - Update alert channel
  router.patch('/channels/:id', requirePermission('monitors:update'), async (req, res, next) => {
    try {
      const parsed = updateAlertChannelSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const existing = await db.alertChannel.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError(`Alert channel ${req.params.id} not found`);
      }

      const updateData = { ...parsed.data };
      if (parsed.data.secret !== undefined) {
        if (parsed.data.secret) {
          updateData.encryptedSecret = await vault.encrypt(req.organizationId, parsed.data.secret);
        } else {
          updateData.encryptedSecret = null;
        }
        delete updateData.secret;
      }

      const updated = await db.alertChannel.update({
        where: { id: req.params.id },
        data: updateData,
      });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'alert_channel.update',
        entityType: 'AlertChannel',
        entityId: updated.id,
        before: { name: existing.name, isEnabled: existing.isEnabled },
        after: { name: updated.name, isEnabled: updated.isEnabled },
        req,
      });

      const { encryptedSecret: _, ...safeChannel } = updated;
      res.json({ success: true, channel: safeChannel });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /channels/:id - Delete alert channel
  router.delete('/channels/:id', requirePermission('monitors:delete'), async (req, res, next) => {
    try {
      const channel = await db.alertChannel.findUnique({
        where: { id: req.params.id },
      });

      if (!channel || channel.organizationId !== req.organizationId) {
        throw new NotFoundError(`Alert channel ${req.params.id} not found`);
      }

      await db.alertChannel.delete({ where: { id: channel.id } });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'alert_channel.delete',
        entityType: 'AlertChannel',
        entityId: channel.id,
        req,
      });

      res.json({ success: true, message: 'Alert channel deleted successfully' });
    } catch (err) {
      next(err);
    }
  });

  // POST /channels/:id/test - Test notification button endpoint
  router.post('/channels/:id/test', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const channel = await db.alertChannel.findUnique({
        where: { id: req.params.id },
      });

      if (!channel || channel.organizationId !== req.organizationId) {
        throw new NotFoundError(`Alert channel ${req.params.id} not found`);
      }

      let secret = null;
      if (channel.encryptedSecret) {
        try {
          secret = await vault.decrypt(req.organizationId, channel.encryptedSecret);
        } catch (vaultErr) {
          // ignore or propagate
        }
      }

      const testIncident = {
        id: 'test-incident-uuid',
        title: 'APIWatch Test Notification',
        summary: `This is a test notification from APIWatch to verify connectivity to "${channel.name}".`,
        severity: 'SEV4',
        status: 'DETECTED',
        startedAt: new Date(),
        detectedAt: new Date(),
      };

      const outcome = await deliverChannelNotification({
        channel,
        secret,
        eventType: 'notification.test',
        incident: testIncident,
        customMessage: req.body?.message || `Test alert delivered from APIWatch console.`,
      });

      await db.notificationDelivery.create({
        data: {
          organizationId: req.organizationId,
          incidentId: '00000000-0000-0000-0000-000000000000',
          channelId: channel.id,
          channelType: channel.type,
          recipient: outcome.recipient || 'unknown',
          status: outcome.success ? 'DELIVERED' : 'FAILED',
          dedupeKey: `test:${channel.id}:${Date.now()}`,
          errorDetails: outcome.error || null,
          deliveredAt: outcome.success ? new Date() : null,
          sentAt: new Date(),
        },
      });

      res.json({
        success: outcome.success,
        recipient: outcome.recipient,
        error: outcome.error || null,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // ALERT RULES
  // ==========================================

  // GET /rules - List alert rules
  router.get('/rules', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const rules = await db.alertRule.findMany({
        where: { organizationId: req.organizationId },
        include: { escalationPolicy: true },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ success: true, rules });
    } catch (err) {
      next(err);
    }
  });

  // POST /rules - Create alert rule
  router.post('/rules', requirePermission('monitors:create'), async (req, res, next) => {
    try {
      const parsed = createAlertRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const rule = await db.alertRule.create({
        data: {
          organizationId: req.organizationId,
          ...parsed.data,
        },
        include: { escalationPolicy: true },
      });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'alert_rule.create',
        entityType: 'AlertRule',
        entityId: rule.id,
        after: { name: rule.name, isEnabled: rule.isEnabled },
        req,
      });

      res.status(201).json({ success: true, rule });
    } catch (err) {
      next(err);
    }
  });

  // GET /rules/:id - Get single alert rule
  router.get('/rules/:id', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const rule = await db.alertRule.findUnique({
        where: { id: req.params.id },
        include: { escalationPolicy: true },
      });

      if (!rule || rule.organizationId !== req.organizationId) {
        throw new NotFoundError(`Alert rule ${req.params.id} not found`);
      }

      res.json({ success: true, rule });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /rules/:id - Update alert rule
  router.patch('/rules/:id', requirePermission('monitors:update'), async (req, res, next) => {
    try {
      const parsed = updateAlertRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const existing = await db.alertRule.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError(`Alert rule ${req.params.id} not found`);
      }

      const updated = await db.alertRule.update({
        where: { id: req.params.id },
        data: parsed.data,
        include: { escalationPolicy: true },
      });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'alert_rule.update',
        entityType: 'AlertRule',
        entityId: updated.id,
        req,
      });

      res.json({ success: true, rule: updated });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /rules/:id - Delete alert rule
  router.delete('/rules/:id', requirePermission('monitors:delete'), async (req, res, next) => {
    try {
      const rule = await db.alertRule.findUnique({
        where: { id: req.params.id },
      });

      if (!rule || rule.organizationId !== req.organizationId) {
        throw new NotFoundError(`Alert rule ${req.params.id} not found`);
      }

      await db.alertRule.delete({ where: { id: rule.id } });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'alert_rule.delete',
        entityType: 'AlertRule',
        entityId: rule.id,
        req,
      });

      res.json({ success: true, message: 'Alert rule deleted successfully' });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // ESCALATION POLICIES
  // ==========================================

  // GET /escalation-policies - List escalation policies
  router.get('/escalation-policies', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const policies = await db.escalationPolicy.findMany({
        where: { organizationId: req.organizationId },
        include: { steps: true },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ success: true, policies });
    } catch (err) {
      next(err);
    }
  });

  // POST /escalation-policies - Create escalation policy
  router.post(
    '/escalation-policies',
    requirePermission('monitors:create'),
    async (req, res, next) => {
      try {
        const parsed = createEscalationPolicySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Validation failed', parsed.error.format());
        }

        const { name, description, repeatCount, steps } = parsed.data;

        const policy = await db.escalationPolicy.create({
          data: {
            organizationId: req.organizationId,
            name,
            description,
            repeatCount,
            steps: {
              create: steps.map((s, idx) => ({
                stepOrder: s.stepOrder || idx + 1,
                delayMinutes: s.delayMinutes || 0,
                targetType: s.targetType || 'CHANNEL',
                targetId: s.targetId,
              })),
            },
          },
          include: { steps: true },
        });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user.id,
          action: 'escalation_policy.create',
          entityType: 'EscalationPolicy',
          entityId: policy.id,
          after: { name: policy.name },
          req,
        });

        res.status(201).json({ success: true, policy });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /escalation-policies/:id - Get single escalation policy
  router.get(
    '/escalation-policies/:id',
    requirePermission('monitors:read'),
    async (req, res, next) => {
      try {
        const policy = await db.escalationPolicy.findUnique({
          where: { id: req.params.id },
          include: { steps: true },
        });

        if (!policy || policy.organizationId !== req.organizationId) {
          throw new NotFoundError(`Escalation policy ${req.params.id} not found`);
        }

        res.json({ success: true, policy });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /escalation-policies/:id - Update escalation policy
  router.patch(
    '/escalation-policies/:id',
    requirePermission('monitors:update'),
    async (req, res, next) => {
      try {
        const parsed = updateEscalationPolicySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Validation failed', parsed.error.format());
        }

        const existing = await db.escalationPolicy.findUnique({
          where: { id: req.params.id },
        });

        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError(`Escalation policy ${req.params.id} not found`);
        }

        const { steps, ...policyData } = parsed.data;

        const updated = await db.escalationPolicy.update({
          where: { id: req.params.id },
          data: policyData,
          include: { steps: true },
        });

        // Update steps if provided
        if (Array.isArray(steps)) {
          await db.escalationStep.deleteMany({
            where: { escalationPolicyId: req.params.id },
          });

          for (let i = 0; i < steps.length; i++) {
            await db.escalationStep.create({
              data: {
                escalationPolicyId: req.params.id,
                stepOrder: steps[i].stepOrder || i + 1,
                delayMinutes: steps[i].delayMinutes || 0,
                targetType: steps[i].targetType || 'CHANNEL',
                targetId: steps[i].targetId,
              },
            });
          }
        }

        const finalPolicy = await db.escalationPolicy.findUnique({
          where: { id: req.params.id },
          include: { steps: true },
        });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user.id,
          action: 'escalation_policy.update',
          entityType: 'EscalationPolicy',
          entityId: updated.id,
          req,
        });

        res.json({ success: true, policy: finalPolicy });
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /escalation-policies/:id - Delete escalation policy
  router.delete(
    '/escalation-policies/:id',
    requirePermission('monitors:delete'),
    async (req, res, next) => {
      try {
        const policy = await db.escalationPolicy.findUnique({
          where: { id: req.params.id },
        });

        if (!policy || policy.organizationId !== req.organizationId) {
          throw new NotFoundError(`Escalation policy ${req.params.id} not found`);
        }

        await db.escalationPolicy.delete({ where: { id: policy.id } });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user.id,
          action: 'escalation_policy.delete',
          entityType: 'EscalationPolicy',
          entityId: policy.id,
          req,
        });

        res.json({ success: true, message: 'Escalation policy deleted successfully' });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // ON-CALL SCHEDULES & OVERRIDES
  // ==========================================

  // GET /schedules - List on-call schedules
  router.get('/schedules', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const schedules = await db.onCallSchedule.findMany({
        where: { organizationId: req.organizationId },
        include: { overrides: true },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ success: true, schedules });
    } catch (err) {
      next(err);
    }
  });

  // POST /schedules - Create on-call schedule
  router.post('/schedules', requirePermission('monitors:create'), async (req, res, next) => {
    try {
      const parsed = createOnCallScheduleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const schedule = await db.onCallSchedule.create({
        data: {
          organizationId: req.organizationId,
          ...parsed.data,
        },
        include: { overrides: true },
      });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'on_call_schedule.create',
        entityType: 'OnCallSchedule',
        entityId: schedule.id,
        after: { name: schedule.name },
        req,
      });

      res.status(201).json({ success: true, schedule });
    } catch (err) {
      next(err);
    }
  });

  // GET /schedules/:id - Get single on-call schedule
  router.get('/schedules/:id', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const schedule = await db.onCallSchedule.findUnique({
        where: { id: req.params.id },
        include: { overrides: true },
      });

      if (!schedule || schedule.organizationId !== req.organizationId) {
        throw new NotFoundError(`On-call schedule ${req.params.id} not found`);
      }

      res.json({ success: true, schedule });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /schedules/:id - Update on-call schedule
  router.patch('/schedules/:id', requirePermission('monitors:update'), async (req, res, next) => {
    try {
      const parsed = updateOnCallScheduleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Validation failed', parsed.error.format());
      }

      const existing = await db.onCallSchedule.findUnique({
        where: { id: req.params.id },
      });

      if (!existing || existing.organizationId !== req.organizationId) {
        throw new NotFoundError(`On-call schedule ${req.params.id} not found`);
      }

      const updated = await db.onCallSchedule.update({
        where: { id: req.params.id },
        data: parsed.data,
        include: { overrides: true },
      });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'on_call_schedule.update',
        entityType: 'OnCallSchedule',
        entityId: updated.id,
        req,
      });

      res.json({ success: true, schedule: updated });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /schedules/:id - Delete on-call schedule
  router.delete('/schedules/:id', requirePermission('monitors:delete'), async (req, res, next) => {
    try {
      const schedule = await db.onCallSchedule.findUnique({
        where: { id: req.params.id },
      });

      if (!schedule || schedule.organizationId !== req.organizationId) {
        throw new NotFoundError(`On-call schedule ${req.params.id} not found`);
      }

      await db.onCallSchedule.delete({ where: { id: schedule.id } });

      await auditService.log({
        organizationId: req.organizationId,
        userId: req.user.id,
        action: 'on_call_schedule.delete',
        entityType: 'OnCallSchedule',
        entityId: schedule.id,
        req,
      });

      res.json({ success: true, message: 'On-call schedule deleted successfully' });
    } catch (err) {
      next(err);
    }
  });

  // POST /schedules/:id/overrides - Add temporary schedule override
  router.post(
    '/schedules/:id/overrides',
    requirePermission('monitors:update'),
    async (req, res, next) => {
      try {
        const parsed = createOnCallOverrideSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Validation failed', parsed.error.format());
        }

        const schedule = await db.onCallSchedule.findUnique({
          where: { id: req.params.id },
        });

        if (!schedule || schedule.organizationId !== req.organizationId) {
          throw new NotFoundError(`On-call schedule ${req.params.id} not found`);
        }

        const override = await db.onCallOverride.create({
          data: {
            scheduleId: schedule.id,
            userId: parsed.data.userId,
            startTime: new Date(parsed.data.startTime),
            endTime: new Date(parsed.data.endTime),
          },
        });

        res.status(201).json({ success: true, override });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // MAINTENANCE WINDOWS
  // ==========================================

  // GET /maintenance-windows - List maintenance windows
  router.get('/maintenance-windows', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const windows = await db.maintenanceWindow.findMany({
        where: { organizationId: req.organizationId },
        orderBy: { startTime: 'desc' },
      });
      res.json({ success: true, maintenanceWindows: windows });
    } catch (err) {
      next(err);
    }
  });

  // POST /maintenance-windows - Create maintenance window
  router.post(
    '/maintenance-windows',
    requirePermission('monitors:create'),
    async (req, res, next) => {
      try {
        const parsed = createMaintenanceWindowSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Validation failed', parsed.error.format());
        }

        const window = await db.maintenanceWindow.create({
          data: {
            organizationId: req.organizationId,
            ...parsed.data,
          },
        });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user.id,
          action: 'maintenance_window.create',
          entityType: 'MaintenanceWindow',
          entityId: window.id,
          after: { name: window.name, startTime: window.startTime, endTime: window.endTime },
          req,
        });

        res.status(201).json({ success: true, maintenanceWindow: window });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /maintenance-windows/:id - Update maintenance window
  router.patch(
    '/maintenance-windows/:id',
    requirePermission('monitors:update'),
    async (req, res, next) => {
      try {
        const parsed = updateMaintenanceWindowSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Validation failed', parsed.error.format());
        }

        const existing = await db.maintenanceWindow.findUnique({
          where: { id: req.params.id },
        });

        if (!existing || existing.organizationId !== req.organizationId) {
          throw new NotFoundError(`Maintenance window ${req.params.id} not found`);
        }

        const updated = await db.maintenanceWindow.update({
          where: { id: req.params.id },
          data: parsed.data,
        });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user.id,
          action: 'maintenance_window.update',
          entityType: 'MaintenanceWindow',
          entityId: updated.id,
          req,
        });

        res.json({ success: true, maintenanceWindow: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /maintenance-windows/:id - Delete maintenance window
  router.delete(
    '/maintenance-windows/:id',
    requirePermission('monitors:delete'),
    async (req, res, next) => {
      try {
        const window = await db.maintenanceWindow.findUnique({
          where: { id: req.params.id },
        });

        if (!window || window.organizationId !== req.organizationId) {
          throw new NotFoundError(`Maintenance window ${req.params.id} not found`);
        }

        await db.maintenanceWindow.delete({ where: { id: window.id } });

        await auditService.log({
          organizationId: req.organizationId,
          userId: req.user.id,
          action: 'maintenance_window.delete',
          entityType: 'MaintenanceWindow',
          entityId: window.id,
          req,
        });

        res.json({ success: true, message: 'Maintenance window deleted successfully' });
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // NOTIFICATION DELIVERIES
  // ==========================================

  // GET /deliveries - List delivery logs
  router.get('/deliveries', requirePermission('monitors:read'), async (req, res, next) => {
    try {
      const where = { organizationId: req.organizationId };
      if (req.query.incidentId) where.incidentId = req.query.incidentId;
      if (req.query.channelId) where.channelId = req.query.channelId;
      if (req.query.status) where.status = req.query.status;

      const deliveries = await db.notificationDelivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: parseInt(req.query.limit, 10) || 50,
      });

      res.json({ success: true, deliveries });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
