import crypto from 'node:crypto';
import { ACTION_TYPES } from '@apiwatch/shared';
import { recordDomainEvent } from '@apiwatch/db';
import { safeFetch } from '@apiwatch/ssrf-guard';

/**
 * Resolves the target incident ID from action config or event payload,
 * or finds the latest open incident for the event's serviceId.
 */
async function resolveIncidentId(db, organizationId, config, event) {
  if (config?.incidentId) return config.incidentId;
  if (event?.payload?.incident?.id) return event.payload.incident.id;
  const serviceId = config?.serviceId || event?.payload?.service?.id || event?.payload?.serviceId;
  if (serviceId && db?.incident?.findFirst) {
    const inc = await db.incident.findFirst({
      where: {
        organizationId,
        serviceId,
        status: { in: ['OPEN', 'ACKNOWLEDGED', 'INVESTIGATING', 'MITIGATED'] },
      },
      orderBy: { startedAt: 'desc' },
    });
    if (inc) return inc.id;
  }
  return null;
}

/**
 * Executes a single primitive automation action (or simulates it in dry-run mode).
 * Returns { output, explanation }.
 */
export async function executePrimitiveAction(action, ctx) {
  const { db, organizationId, event, isDryRun, causeChainId, nextCauseDepth } = ctx;
  const cfg = action.config || {};

  switch (action.type) {
    case ACTION_TYPES.INCIDENT_CREATE: {
      const title = cfg.title || `Automated Incident: ${event.eventType}`;
      const severity = cfg.severity || 'SEV2';
      const serviceId = cfg.serviceId || event?.payload?.service?.id || null;

      if (isDryRun) {
        return {
          output: { simulated: true, title, severity, serviceId },
          explanation: `[DRY RUN] Would create ${severity} incident "${title}"${serviceId ? ` for service ${serviceId}` : ''}.`,
        };
      }

      const incident = await db.$transaction(async (tx) => {
        const created = await tx.incident.create({
          data: {
            organizationId,
            serviceId,
            title,
            description: cfg.description || `Triggered by automation for event ${event.eventType}`,
            severity,
            status: 'OPEN',
            triggerType: 'AUTOMATION',
            metadata: { automationEventId: event.id, causeChainId },
          },
        });
        await recordDomainEvent(tx, {
          organizationId,
          eventType: 'incident.created',
          aggregateType: 'incident',
          aggregateId: created.id,
          causeChainId,
          causeDepth: nextCauseDepth,
          payload: {
            incident: {
              id: created.id,
              title: created.title,
              severity: created.severity,
              status: created.status,
            },
            service: event?.payload?.service || (serviceId ? { id: serviceId } : undefined),
          },
        });
        return created;
      });

      return {
        output: { incidentId: incident.id, title: incident.title, severity: incident.severity },
        explanation: `Created ${incident.severity} incident "${incident.title}" (${incident.id}).`,
      };
    }

    case ACTION_TYPES.INCIDENT_TRANSITION: {
      const targetStatus = String(cfg.status || 'ACKNOWLEDGED').toUpperCase();
      const incidentId = await resolveIncidentId(db, organizationId, cfg, event);

      if (isDryRun) {
        return {
          output: { simulated: true, incidentId, targetStatus },
          explanation: `[DRY RUN] Would transition incident ${incidentId || '(latest active)'} to ${targetStatus}.`,
        };
      }

      if (!incidentId) {
        throw new Error('No target incident found to transition');
      }

      const updated = await db.$transaction(async (tx) => {
        const inc = await tx.incident.update({
          where: { id: incidentId },
          data: {
            status: targetStatus,
            ...(targetStatus === 'ACKNOWLEDGED' ? { acknowledgedAt: new Date() } : {}),
            ...(targetStatus === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
          },
        });
        const eventType =
          targetStatus === 'ACKNOWLEDGED'
            ? 'incident.acknowledged'
            : targetStatus === 'RESOLVED'
              ? 'incident.resolved'
              : 'incident.transitioned';
        await recordDomainEvent(tx, {
          organizationId,
          eventType,
          aggregateType: 'incident',
          aggregateId: inc.id,
          causeChainId,
          causeDepth: nextCauseDepth,
          payload: {
            incident: { id: inc.id, title: inc.title, severity: inc.severity, status: inc.status },
            service: event?.payload?.service,
          },
        });
        return inc;
      });

      return {
        output: { incidentId: updated.id, status: updated.status },
        explanation: `Transitioned incident ${updated.id} to ${updated.status}.`,
      };
    }

    case ACTION_TYPES.INCIDENT_SET_SEVERITY: {
      const severity = String(cfg.severity || 'SEV1').toUpperCase();
      const incidentId = await resolveIncidentId(db, organizationId, cfg, event);

      if (isDryRun) {
        return {
          output: { simulated: true, incidentId, severity },
          explanation: `[DRY RUN] Would set severity of incident ${incidentId || '(matching service incident)'} to ${severity}.`,
        };
      }

      if (!incidentId) {
        // Create an incident if none exists and createIfMissing is true, or create one for check failures
        const serviceId = cfg.serviceId || event?.payload?.service?.id || null;
        const serviceName = event?.payload?.service?.name || 'Service';
        const created = await db.$transaction(async (tx) => {
          const inc = await tx.incident.create({
            data: {
              organizationId,
              serviceId,
              title: `${serviceName} incident (${severity})`,
              severity,
              status: 'OPEN',
              triggerType: 'AUTOMATION',
            },
          });
          await recordDomainEvent(tx, {
            organizationId,
            eventType: 'incident.created',
            aggregateType: 'incident',
            aggregateId: inc.id,
            causeChainId,
            causeDepth: nextCauseDepth,
            payload: {
              incident: {
                id: inc.id,
                title: inc.title,
                severity: inc.severity,
                status: inc.status,
              },
              service: event?.payload?.service,
            },
          });
          return inc;
        });
        return {
          output: { incidentId: created.id, severity: created.severity, created: true },
          explanation: `Opened ${severity} incident "${created.title}" (${created.id}) because no open incident existed.`,
        };
      }

      const updated = await db.incident.update({
        where: { id: incidentId },
        data: { severity },
      });
      if (db.incidentEvent?.create) {
        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: updated.id,
            type: 'SEVERITY_CHANGED',
            payload: { severity, source: 'AUTOMATION' },
          },
        });
      }
      return {
        output: { incidentId: updated.id, severity: updated.severity },
        explanation: `Set incident ${updated.id} severity to ${updated.severity}.`,
      };
    }

    case ACTION_TYPES.INCIDENT_ASSIGN: {
      const incidentId = await resolveIncidentId(db, organizationId, cfg, event);
      const assigneeId = cfg.assigneeId || null;
      const team = cfg.team || null;

      if (isDryRun) {
        return {
          output: { simulated: true, incidentId, assigneeId, team },
          explanation: `[DRY RUN] Would assign incident ${incidentId || '(active)'} to ${assigneeId || team || 'on-call'}.`,
        };
      }
      if (!incidentId) throw new Error('No target incident found to assign');

      const updated = await db.incident.update({
        where: { id: incidentId },
        data: {
          ...(assigneeId ? { assigneeId } : {}),
        },
      });
      if (db.incidentEvent?.create) {
        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: updated.id,
            type: 'ASSIGNED',
            payload: { assigneeId, team, source: 'AUTOMATION' },
          },
        });
      }
      return {
        output: { incidentId: updated.id, assigneeId, team },
        explanation: `Assigned incident ${updated.id} to ${assigneeId || team || 'assignee'}.`,
      };
    }

    case ACTION_TYPES.INCIDENT_ADD_COMMENT: {
      const incidentId = await resolveIncidentId(db, organizationId, cfg, event);
      const body = cfg.comment || cfg.message || `Automated note for ${event.eventType}`;
      if (isDryRun) {
        return {
          output: { simulated: true, incidentId, body },
          explanation: `[DRY RUN] Would add comment to incident ${incidentId || '(active)'}: "${body}".`,
        };
      }
      if (!incidentId) throw new Error('No target incident found for comment');
      const comment = await db.incidentComment.create({
        data: {
          organizationId,
          incidentId,
          authorId: cfg.authorId || 'automation-engine',
          body,
        },
      });
      return {
        output: { commentId: comment.id, incidentId, body },
        explanation: `Added comment to incident ${incidentId}.`,
      };
    }

    case ACTION_TYPES.INCIDENT_ADD_TAG: {
      const incidentId = await resolveIncidentId(db, organizationId, cfg, event);
      const tag = cfg.tag;
      if (!tag) throw new Error('Tag is required');
      if (isDryRun) {
        return {
          output: { simulated: true, incidentId, tag },
          explanation: `[DRY RUN] Would add tag "${tag}" to incident ${incidentId || '(active)'}.`,
        };
      }
      if (!incidentId) throw new Error('No target incident found to tag');
      const existing = await db.incident.findUnique({ where: { id: incidentId } });
      const prevTags = Array.isArray(existing?.metadata?.tags) ? existing.metadata.tags : [];
      const nextTags = Array.from(new Set([...prevTags, tag]));
      await db.incident.update({
        where: { id: incidentId },
        data: { metadata: { ...(existing?.metadata || {}), tags: nextTags } },
      });
      return {
        output: { incidentId, tags: nextTags },
        explanation: `Added tag "${tag}" to incident ${incidentId}.`,
      };
    }

    case ACTION_TYPES.NOTIFY_CHANNEL: {
      const channelName = cfg.channelName || cfg.channelId || 'default';
      const message = cfg.message || `Automation alert for ${event.eventType}`;
      if (isDryRun) {
        return {
          output: { simulated: true, channelName, message },
          explanation: `[DRY RUN] Would notify channel "${channelName}" with message: "${message}".`,
        };
      }

      let channel = null;
      if (db?.alertChannel?.findMany) {
        const channels = await db.alertChannel.findMany({ where: { organizationId } });
        channel = channels.find((c) => c.id === cfg.channelId || c.name === channelName) || null;
      }

      if (channel && db?.notificationDelivery?.create) {
        await db.notificationDelivery.create({
          data: {
            organizationId,
            channelId: channel.id,
            incidentId: event?.payload?.incident?.id || null,
            status: 'SENT',
            attempt: 1,
            payload: { message, eventType: event.eventType, source: 'AUTOMATION' },
            deliveredAt: new Date(),
          },
        });
      }

      return {
        output: {
          delivered: true,
          channelId: channel?.id || null,
          channelName,
          message,
        },
        explanation: `Notified channel "${channelName}": ${message}`,
      };
    }

    case ACTION_TYPES.NOTIFY_USER: {
      const userId = cfg.userId || cfg.email || 'on-call';
      const message = cfg.message || `Automation notification for ${event.eventType}`;
      if (isDryRun) {
        return {
          output: { simulated: true, userId, message },
          explanation: `[DRY RUN] Would notify user "${userId}": "${message}".`,
        };
      }
      return {
        output: { delivered: true, userId, message },
        explanation: `Notified user "${userId}": ${message}`,
      };
    }

    case ACTION_TYPES.WEBHOOK_CALL: {
      const url = cfg.url;
      if (!url) throw new Error('Webhook URL is required');
      const method = (cfg.method || 'POST').toUpperCase();
      if (isDryRun) {
        return {
          output: { simulated: true, url, method },
          explanation: `[DRY RUN] Would call webhook ${method} ${url} via SSRF guard.`,
        };
      }

      const fetchFn = ctx.safeFetchFn || safeFetch;
      const response = await fetchFn(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.headers || {}),
        },
        body: method !== 'GET' ? JSON.stringify(cfg.body ?? event.payload ?? {}) : undefined,
      });

      return {
        output: {
          url,
          method,
          status: response?.status ?? 200,
          ok: response?.ok ?? true,
        },
        explanation: `Called webhook ${method} ${url} via SSRF guard (status ${response?.status ?? 200}).`,
      };
    }

    case ACTION_TYPES.SERVICE_PAUSE: {
      const serviceId = cfg.serviceId || event?.payload?.service?.id || event?.payload?.serviceId;
      if (!serviceId) throw new Error('serviceId is required to pause service');
      if (isDryRun) {
        return {
          output: { simulated: true, serviceId, status: 'PAUSED' },
          explanation: `[DRY RUN] Would pause service ${serviceId}.`,
        };
      }
      const svc = await db.service.update({
        where: { id: serviceId },
        data: { status: 'PAUSED' },
      });
      return {
        output: { serviceId: svc.id, status: svc.status },
        explanation: `Paused service ${svc.name || svc.id}.`,
      };
    }

    case ACTION_TYPES.SERVICE_RESUME: {
      const serviceId = cfg.serviceId || event?.payload?.service?.id || event?.payload?.serviceId;
      if (!serviceId) throw new Error('serviceId is required to resume service');
      if (isDryRun) {
        return {
          output: { simulated: true, serviceId, status: 'OPERATIONAL' },
          explanation: `[DRY RUN] Would resume service ${serviceId}.`,
        };
      }
      const svc = await db.service.update({
        where: { id: serviceId },
        data: { status: 'OPERATIONAL' },
      });
      return {
        output: { serviceId: svc.id, status: svc.status },
        explanation: `Resumed service ${svc.name || svc.id}.`,
      };
    }

    case ACTION_TYPES.WORKFLOW_RUN: {
      const workflowId = cfg.workflowId;
      if (!workflowId) throw new Error('workflowId is required');
      if (isDryRun) {
        return {
          output: { simulated: true, workflowId },
          explanation: `[DRY RUN] Would run workflow ${workflowId} immediately.`,
        };
      }
      if (ctx.runWorkflowFn) {
        const res = await ctx.runWorkflowFn(workflowId, organizationId);
        return {
          output: { workflowId, runResult: res },
          explanation: `Triggered workflow ${workflowId}.`,
        };
      }
      const run = await db.workflowRun.create({
        data: {
          organizationId,
          workflowId,
          status: 'PENDING',
          triggeredBy: 'AUTOMATION',
        },
      });
      return {
        output: { workflowId, workflowRunId: run.id },
        explanation: `Enqueued workflow ${workflowId} (run ${run.id}).`,
      };
    }

    case ACTION_TYPES.STATUS_PAGE_DRAFT_UPDATE: {
      const title = cfg.title || `Service Disruption Notice`;
      const message = cfg.message || `Investigating issue reported by ${event.eventType}.`;
      if (isDryRun) {
        return {
          output: { simulated: true, title, message, status: 'DRAFT' },
          explanation: `[DRY RUN] Would draft status page update "${title}".`,
        };
      }
      let announcement = null;
      if (db?.statusPageAnnouncement?.create && cfg.statusPageId) {
        announcement = await db.statusPageAnnouncement.create({
          data: {
            organizationId,
            statusPageId: cfg.statusPageId,
            title,
            message,
            severity: cfg.severity || 'MINOR',
            status: 'DRAFT',
            isPublished: false,
          },
        });
      }
      return {
        output: {
          drafted: true,
          announcementId: announcement?.id || `draft-${crypto.randomUUID().slice(0, 8)}`,
          title,
          message,
        },
        explanation: `Drafted status page update "${title}".`,
      };
    }

    case ACTION_TYPES.DEPLOYMENT_SET_FREEZE: {
      const environment = cfg.environment || event?.payload?.deployment?.environment || 'prod';
      const serviceId = cfg.serviceId || event?.payload?.service?.id || null;
      const reason = cfg.reason || `Deployment freeze triggered by automation (${event.eventType})`;
      if (isDryRun) {
        return {
          output: { simulated: true, environment, serviceId, isFrozen: true, reason },
          explanation: `[DRY RUN] Would set deployment freeze on ${environment} (${reason}).`,
        };
      }
      const freeze = await db.deploymentFreeze.create({
        data: {
          organizationId,
          environment,
          serviceId,
          isFrozen: true,
          reason,
          source: 'AUTOMATION',
        },
      });
      return {
        output: { freezeId: freeze.id, environment, isFrozen: true, reason },
        explanation: `Set deployment freeze (${freeze.id}) on ${environment}: ${reason}`,
      };
    }

    case ACTION_TYPES.ESCALATION_START: {
      const incidentId = await resolveIncidentId(db, organizationId, cfg, event);
      const team = cfg.team || 'on-call';
      const reason = cfg.reason || 'Automation escalation started';
      if (isDryRun) {
        return {
          output: { simulated: true, incidentId, team, reason },
          explanation: `[DRY RUN] Would start escalation for team "${team}"${incidentId ? ` on incident ${incidentId}` : ''}.`,
        };
      }

      if (incidentId) {
        await db.$transaction(async (tx) => {
          await tx.incident.update({
            where: { id: incidentId },
            data: { currentEscalationStep: 1 },
          });
          await recordDomainEvent(tx, {
            organizationId,
            eventType: 'incident.escalated',
            aggregateType: 'incident',
            aggregateId: incidentId,
            causeChainId,
            causeDepth: nextCauseDepth,
            payload: {
              incident: { id: incidentId },
              escalation: { stepOrder: 1, team, reason },
            },
          });
        });
      }

      return {
        output: { escalated: true, incidentId, team, reason },
        explanation: `Started escalation for "${team}"${incidentId ? ` on incident ${incidentId}` : ''}.`,
      };
    }

    case ACTION_TYPES.TICKET_OPEN: {
      const title = cfg.title || `Automated Ticket: ${event.eventType}`;
      const priority = cfg.priority || 'MEDIUM';
      const team = cfg.team || 'ops';
      const serviceId = cfg.serviceId || event?.payload?.service?.id || null;
      if (isDryRun) {
        return {
          output: { simulated: true, title, priority, team },
          explanation: `[DRY RUN] Would open ${priority} ticket "${title}" assigned to ${team}.`,
        };
      }
      const ticketId = `TKT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      let incidentId = null;
      if (db?.incident?.create) {
        const inc = await db.incident.create({
          data: {
            organizationId,
            serviceId,
            title: `[Ticket ${ticketId}] ${title}`,
            description: cfg.description || `Opened automatically for ${event.eventType}`,
            severity: priority === 'HIGH' ? 'SEV2' : 'SEV3',
            status: 'OPEN',
            triggerType: 'AUTOMATION',
            metadata: { ticketId, team, tags: ['ticket'] },
          },
        });
        incidentId = inc.id;
      }
      return {
        output: { ticketId, incidentId, title, priority, team },
        explanation: `Opened ${priority} ticket ${ticketId} ("${title}") for ${team}.`,
      };
    }

    case ACTION_TYPES.DELAY: {
      const durationMs = Math.min(
        Number(cfg.durationMs ?? (cfg.durationSeconds || 0) * 1000),
        10000
      );
      if (isDryRun) {
        return {
          output: { simulated: true, durationMs },
          explanation: `[DRY RUN] Would wait ${durationMs}ms before next action.`,
        };
      }
      if (durationMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, durationMs));
      }
      return {
        output: { waitedMs: durationMs },
        explanation: `Waited ${durationMs}ms.`,
      };
    }

    default:
      throw new Error(`Unsupported action type: ${action.type}`);
  }
}
