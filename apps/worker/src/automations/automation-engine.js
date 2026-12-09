import crypto from 'node:crypto';
import {
  ACTION_TYPES,
  DEFAULT_ORG_RATE_LIMIT_PER_MIN,
  MAX_CAUSE_DEPTH,
  evaluateConditionAst,
  hasDestructiveActions,
  matchesTrigger,
  redactSensitiveData,
} from '@apiwatch/shared';
import { executePrimitiveAction } from './action-runners.js';

/**
 * In-memory sliding window rate limiter per organizationId.
 */
class OrgRateLimiter {
  constructor() {
    this.windows = new Map();
  }

  allow(organizationId, maxPerMinute) {
    const now = Date.now();
    const cutoff = now - 60_000;
    const timestamps = (this.windows.get(organizationId) || []).filter((t) => t > cutoff);
    if (timestamps.length >= maxPerMinute) {
      this.windows.set(organizationId, timestamps);
      return false;
    }
    timestamps.push(now);
    this.windows.set(organizationId, timestamps);
    return true;
  }
}

function withTimeout(promise, timeoutMs, label) {
  if (!timeoutMs || timeoutMs <= 0) return promise;
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Action "${label}" timed out after ${timeoutMs}ms`);
      err.code = 'ACTION_TIMEOUT';
      reject(err);
    }, timeoutMs);
    if (timer.unref) timer.unref();
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

export class AutomationEngine {
  /**
   * @param {object} options
   * @param {any} options.db PrismaClient or MockPrisma
   * @param {number} [options.maxCauseDepth]
   * @param {number} [options.orgRateLimitPerMin]
   * @param {Function} [options.safeFetchFn]
   * @param {Function} [options.runWorkflowFn]
   */
  constructor({
    db,
    maxCauseDepth = MAX_CAUSE_DEPTH,
    orgRateLimitPerMin = DEFAULT_ORG_RATE_LIMIT_PER_MIN,
    safeFetchFn = null,
    runWorkflowFn = null,
  }) {
    this.db = db;
    this.maxCauseDepth = maxCauseDepth;
    this.orgRateLimitPerMin = orgRateLimitPerMin;
    this.safeFetchFn = safeFetchFn;
    this.runWorkflowFn = runWorkflowFn;
    this.rateLimiter = new OrgRateLimiter();
  }

  async isKillSwitchActive() {
    if (process.env.AUTOMATION_KILL_SWITCH === 'true') return true;
    if (this.db?.automationSetting?.findUnique) {
      const setting = await this.db.automationSetting.findUnique({ where: { key: 'global' } });
      if (setting?.value?.killSwitch === true) return true;
    }
    return false;
  }

  async getOrgRateLimit(organizationId) {
    if (this.db?.automationSetting?.findUnique) {
      const setting = await this.db.automationSetting.findUnique({
        where: { key: `org:${organizationId}` },
      });
      if (typeof setting?.value?.maxExecutionsPerMinute === 'number') {
        return setting.value.maxExecutionsPerMinute;
      }
    }
    return this.orgRateLimitPerMin;
  }

  /**
   * Processes a single domain event against all enabled automations in the org.
   */
  async processEvent(event) {
    const automations = await this.db.automation.findMany({
      where: { organizationId: event.organizationId, enabled: true },
    });

    const results = [];
    for (const automation of automations) {
      if (!matchesTrigger(automation.trigger, event)) continue;
      if (!evaluateConditionAst(automation.conditions, event.payload || {})) continue;
      const res = await this.runAutomation(automation, event);
      results.push(res);
    }
    return results;
  }

  /**
   * Executes (or dry-runs) a single automation for a given event.
   */
  async runAutomation(automation, event, options = {}) {
    const isDryRun = Boolean(options.isDryRun || automation.dryRun);
    const isRerun = Boolean(options.isRerun);
    const organizationId = automation.organizationId;
    const causeChainId = event.causeChainId || event.id || crypto.randomUUID();
    const causeDepth = Number.isInteger(event.causeDepth) ? event.causeDepth : 0;

    const executionEventId = isDryRun
      ? `dryrun:${event.id || crypto.randomUUID()}:${crypto.randomUUID().slice(0, 8)}`
      : isRerun
        ? `${event.id}:rerun:${Date.now()}:${crypto.randomUUID().slice(0, 6)}`
        : event.id;

    // 1. Global kill switch check (live runs)
    if (!isDryRun && (await this.isKillSwitchActive())) {
      const blocked = await this.db.automationExecution.create({
        data: {
          organizationId,
          automationId: automation.id,
          automationVersion: automation.version || 1,
          eventId: executionEventId,
          eventType: event.eventType,
          eventPayload: redactSensitiveData(event.payload || {}),
          status: 'BLOCKED_KILL_SWITCH',
          isDryRun: false,
          causeChainId,
          causeDepth,
          error: 'Global automation kill switch is active',
          finishedAt: new Date(),
        },
      });
      return { execution: blocked, blocked: 'KILL_SWITCH' };
    }

    // 2. Idempotency check per (automation, event)
    if (!isDryRun && !isRerun && this.db?.automationExecution?.findUnique) {
      const existing = await this.db.automationExecution.findUnique({
        where: {
          automationId_eventId: {
            automationId: automation.id,
            eventId: executionEventId,
          },
        },
      });
      if (existing) {
        return { skipped: true, reason: 'IDEMPOTENT_DUPLICATE', execution: existing };
      }
    }

    // 3. Loop protection: causeDepth & causeChainId cycle check
    if (!isDryRun) {
      if (causeDepth >= this.maxCauseDepth) {
        const blocked = await this.db.automationExecution.create({
          data: {
            organizationId,
            automationId: automation.id,
            automationVersion: automation.version || 1,
            eventId: executionEventId,
            eventType: event.eventType,
            eventPayload: redactSensitiveData(event.payload || {}),
            status: 'BLOCKED_LOOP',
            isDryRun: false,
            causeChainId,
            causeDepth,
            error: `Loop protection: causeDepth ${causeDepth} >= maxCauseDepth ${this.maxCauseDepth}`,
            finishedAt: new Date(),
          },
        });
        return { execution: blocked, blocked: 'LOOP_DEPTH' };
      }

      const priorInChain = await this.db.automationExecution.findMany({
        where: {
          automationId: automation.id,
          causeChainId,
          isDryRun: false,
        },
      });
      if (priorInChain.length > 0 && !isRerun) {
        const blocked = await this.db.automationExecution.create({
          data: {
            organizationId,
            automationId: automation.id,
            automationVersion: automation.version || 1,
            eventId: executionEventId,
            eventType: event.eventType,
            eventPayload: redactSensitiveData(event.payload || {}),
            status: 'BLOCKED_LOOP',
            isDryRun: false,
            causeChainId,
            causeDepth,
            error: `Loop protection: automation ${automation.id} already executed in cause chain ${causeChainId}`,
            finishedAt: new Date(),
          },
        });
        return { execution: blocked, blocked: 'LOOP_CYCLE' };
      }
    }

    // 4. Per-org execution rate limit
    if (!isDryRun) {
      const maxPerMin = await this.getOrgRateLimit(organizationId);
      if (!this.rateLimiter.allow(organizationId, maxPerMin)) {
        const blocked = await this.db.automationExecution.create({
          data: {
            organizationId,
            automationId: automation.id,
            automationVersion: automation.version || 1,
            eventId: executionEventId,
            eventType: event.eventType,
            eventPayload: redactSensitiveData(event.payload || {}),
            status: 'BLOCKED_RATE_LIMIT',
            isDryRun: false,
            causeChainId,
            causeDepth,
            error: `Organization execution rate limit exceeded (${maxPerMin}/min)`,
            finishedAt: new Date(),
          },
        });
        return { execution: blocked, blocked: 'RATE_LIMIT' };
      }
    }

    // Create execution record
    const execution = await this.db.automationExecution.create({
      data: {
        organizationId,
        automationId: automation.id,
        automationVersion: automation.version || 1,
        eventId: executionEventId,
        eventType: event.eventType,
        eventPayload: redactSensitiveData(event.payload || {}),
        status: isDryRun ? 'DRY_RUN' : 'RUNNING',
        isDryRun,
        causeChainId,
        causeDepth,
        parentExecutionId: options.parentExecutionId || null,
        startedAt: new Date(),
      },
    });

    // 5. Role limit check for destructive actions
    if (!isDryRun && hasDestructiveActions(automation.actions) && this.db?.membership?.findUnique) {
      const membership = await this.db.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: automation.ownerId,
          },
        },
      });
      if (membership && !['ADMIN', 'OWNER'].includes(membership.role)) {
        const failed = await this.db.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'FAILED',
            error: `Role limit: destructive actions require ADMIN or OWNER (owner role is ${membership.role})`,
            finishedAt: new Date(),
          },
        });
        return { execution: failed, error: failed.error };
      }
    }

    // 6. Execute actions pipeline
    const actions = Array.isArray(automation.actions) ? automation.actions : [];
    const logs = [];
    const ctx = {
      db: this.db,
      organizationId,
      event,
      isDryRun,
      causeChainId,
      nextCauseDepth: causeDepth + 1,
      safeFetchFn: this.safeFetchFn,
      runWorkflowFn: this.runWorkflowFn,
    };

    const pipelineResult = await this._runActionSequence(actions, execution, ctx, logs, 0);

    if (pipelineResult.pausedForApproval) {
      const updated = await this.db.automationExecution.update({
        where: { id: execution.id },
        data: { status: 'WAITING_APPROVAL' },
      });
      return { execution: updated, actionLogs: logs, approval: pipelineResult.approval };
    }

    const finalStatus = isDryRun ? 'DRY_RUN' : pipelineResult.failed ? 'FAILED' : 'SUCCEEDED';

    const updated = await this.db.automationExecution.update({
      where: { id: execution.id },
      data: {
        status: finalStatus,
        error: pipelineResult.error || null,
        finishedAt: new Date(),
      },
    });

    return { execution: updated, actionLogs: logs };
  }

  async _runActionSequence(actions, execution, ctx, logs, startIndex = 0) {
    let actionIndex = startIndex;

    for (let i = 0; i < actions.length; i += 1) {
      const action = actions[i];
      const actionId = action.id || `action-${actionIndex}`;

      // Branch (if/else)
      if (action.type === ACTION_TYPES.BRANCH) {
        const matched = evaluateConditionAst(action.config?.condition, ctx.event.payload || {});
        const branchLog = await this.db.actionLog.create({
          data: {
            organizationId: ctx.organizationId,
            executionId: execution.id,
            actionIndex: actionIndex++,
            actionId,
            actionType: action.type,
            status: ctx.isDryRun ? 'DRY_RUN' : 'SUCCEEDED',
            attempt: 1,
            input: redactSensitiveData(action.config || {}),
            output: { branchTaken: matched ? 'then' : 'else' },
            explanation: `${ctx.isDryRun ? '[DRY RUN] ' : ''}Branch condition evaluated to ${matched}; taking "${matched ? 'then' : 'else'}" path.`,
            startedAt: new Date(),
            finishedAt: new Date(),
          },
        });
        logs.push(branchLog);

        const subActions = matched
          ? action.config?.thenActions || []
          : action.config?.elseActions || [];
        const subResult = await this._runActionSequence(
          subActions,
          execution,
          ctx,
          logs,
          actionIndex
        );
        actionIndex = subResult.nextIndex;
        if (subResult.pausedForApproval || subResult.failed) {
          return subResult;
        }
        continue;
      }

      // Approval gate
      if (action.type === ACTION_TYPES.APPROVAL_GATE) {
        const timeoutMs = Number(action.config?.timeoutMs ?? 300_000);
        const prompt = action.config?.prompt || 'Approval required to continue automation';
        const fallbackAction = action.config?.fallbackAction || null;

        if (ctx.isDryRun) {
          const dryLog = await this.db.actionLog.create({
            data: {
              organizationId: ctx.organizationId,
              executionId: execution.id,
              actionIndex: actionIndex++,
              actionId,
              actionType: action.type,
              status: 'DRY_RUN',
              attempt: 1,
              input: redactSensitiveData(action.config || {}),
              output: { simulated: true, timeoutMs, hasFallback: Boolean(fallbackAction) },
              explanation: `[DRY RUN] Would pause for human approval ("${prompt}") with ${timeoutMs}ms timeout${fallbackAction ? ` and fallback action ${fallbackAction.type}` : ''}.`,
              startedAt: new Date(),
              finishedAt: new Date(),
            },
          });
          logs.push(dryLog);
          continue;
        }

        const logRow = await this.db.actionLog.create({
          data: {
            organizationId: ctx.organizationId,
            executionId: execution.id,
            actionIndex: actionIndex++,
            actionId,
            actionType: action.type,
            status: 'WAITING_APPROVAL',
            attempt: 1,
            input: redactSensitiveData({ prompt, timeoutMs, remainingActionsStartIndex: i + 1 }),
            output: null,
            explanation: `Waiting for human approval ("${prompt}") before ${new Date(Date.now() + timeoutMs).toISOString()}.`,
            startedAt: new Date(),
          },
        });
        logs.push(logRow);

        const approval = await this.db.automationApproval.create({
          data: {
            organizationId: ctx.organizationId,
            executionId: execution.id,
            actionLogId: logRow.id,
            actionId,
            status: 'PENDING',
            prompt,
            fallbackAction: fallbackAction
              ? { ...fallbackAction, remainingActionsIndex: i + 1 }
              : { remainingActionsIndex: i + 1 },
            expiresAt: new Date(Date.now() + timeoutMs),
          },
        });

        return { pausedForApproval: true, approval, nextIndex: actionIndex };
      }

      // Primitive action with retryPolicy, timeoutMs, and onFailure
      const maxAttempts = Math.max(1, Number(action.retryPolicy?.maxAttempts ?? 1));
      const backoffMs = Math.max(0, Number(action.retryPolicy?.backoffMs ?? 0));
      const timeoutMs = Number(action.timeoutMs ?? 10_000);

      let lastErr = null;
      let succeeded = false;
      let finalResult = null;
      let attemptUsed = 1;
      const startedAt = new Date();

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        attemptUsed = attempt;
        try {
          finalResult = await withTimeout(
            executePrimitiveAction(action, ctx),
            timeoutMs,
            action.type
          );
          succeeded = true;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < maxAttempts && backoffMs > 0) {
            await new Promise((r) => setTimeout(r, backoffMs * attempt));
          }
        }
      }

      if (succeeded) {
        const logRow = await this.db.actionLog.create({
          data: {
            organizationId: ctx.organizationId,
            executionId: execution.id,
            actionIndex: actionIndex++,
            actionId,
            actionType: action.type,
            status: ctx.isDryRun ? 'DRY_RUN' : 'SUCCEEDED',
            attempt: attemptUsed,
            input: redactSensitiveData(action.config || {}),
            output: redactSensitiveData(finalResult?.output || {}),
            explanation: finalResult?.explanation || `Executed ${action.type}.`,
            startedAt,
            finishedAt: new Date(),
          },
        });
        logs.push(logRow);
        continue;
      }

      // Action failed after retries
      const errMsg = lastErr instanceof Error ? lastErr.message : String(lastErr);
      const isTimeout = lastErr?.code === 'ACTION_TIMEOUT';
      const failedLog = await this.db.actionLog.create({
        data: {
          organizationId: ctx.organizationId,
          executionId: execution.id,
          actionIndex: actionIndex++,
          actionId,
          actionType: action.type,
          status: isTimeout ? 'TIMED_OUT' : 'FAILED',
          attempt: attemptUsed,
          input: redactSensitiveData(action.config || {}),
          output: null,
          error: errMsg,
          explanation: `Action ${action.type} failed after ${attemptUsed} attempt(s): ${errMsg}`,
          startedAt,
          finishedAt: new Date(),
        },
      });
      logs.push(failedLog);

      const onFailureMode = action.onFailure?.mode || 'abort';
      if (onFailureMode === 'fallback' && Array.isArray(action.onFailure?.fallbackActions)) {
        const fbRes = await this._runActionSequence(
          action.onFailure.fallbackActions,
          execution,
          ctx,
          logs,
          actionIndex
        );
        actionIndex = fbRes.nextIndex;
        if (fbRes.failed) return fbRes;
        continue;
      }
      if (onFailureMode === 'continue') {
        continue;
      }
      return { failed: true, error: errMsg, nextIndex: actionIndex };
    }

    return { failed: false, nextIndex: actionIndex };
  }

  /**
   * Resolves a pending approval gate (APPROVED or REJECTED) and resumes or runs fallback.
   */
  async resolveApproval(approvalId, { decision, decidedBy, note = null }) {
    const approval = await this.db.automationApproval.findUnique({ where: { id: approvalId } });
    if (!approval) throw new Error('Approval not found');
    if (approval.status !== 'PENDING') {
      throw new Error(`Approval is already ${approval.status}`);
    }

    const normalized = String(decision).toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(normalized)) {
      throw new Error('Decision must be APPROVED or REJECTED');
    }

    const updatedApproval = await this.db.automationApproval.update({
      where: { id: approvalId },
      data: {
        status: normalized,
        decidedBy,
        decidedAt: new Date(),
        decisionNote: note,
      },
    });

    const execution = await this.db.automationExecution.findUnique({
      where: { id: approval.executionId },
      include: { actionLogs: true, automation: true },
    });

    if (approval.actionLogId) {
      await this.db.actionLog.update({
        where: { id: approval.actionLogId },
        data: {
          status: normalized === 'APPROVED' ? 'SUCCEEDED' : 'FAILED',
          output: { decision: normalized, decidedBy, note },
          explanation: `Approval ${normalized.toLowerCase()} by ${decidedBy}.`,
          finishedAt: new Date(),
        },
      });
    }

    const ctx = {
      db: this.db,
      organizationId: execution.organizationId,
      event: {
        id: execution.eventId,
        eventType: execution.eventType,
        payload: execution.eventPayload || {},
      },
      isDryRun: false,
      causeChainId: execution.causeChainId,
      nextCauseDepth: (execution.causeDepth || 0) + 1,
      safeFetchFn: this.safeFetchFn,
      runWorkflowFn: this.runWorkflowFn,
    };

    const logs = [];
    const nextIdx = execution.actionLogs?.length || 0;

    if (normalized === 'APPROVED') {
      const startIndex = approval.fallbackAction?.remainingActionsIndex ?? 0;
      const remaining = (execution.automation?.actions || []).slice(startIndex);
      const res = await this._runActionSequence(remaining, execution, ctx, logs, nextIdx);
      const updatedExec = await this.db.automationExecution.update({
        where: { id: execution.id },
        data: {
          status: res.failed ? 'FAILED' : 'SUCCEEDED',
          error: res.error || null,
          finishedAt: new Date(),
        },
      });
      return { approval: updatedApproval, execution: updatedExec, actionLogs: logs };
    }

    // REJECTED -> run fallback if defined
    const fb = approval.fallbackAction?.type ? [approval.fallbackAction] : [];
    if (fb.length > 0) {
      const res = await this._runActionSequence(fb, execution, ctx, logs, nextIdx);
      const updatedExec = await this.db.automationExecution.update({
        where: { id: execution.id },
        data: {
          status: res.failed ? 'FAILED' : 'SUCCEEDED',
          error: res.error || null,
          finishedAt: new Date(),
        },
      });
      return { approval: updatedApproval, execution: updatedExec, actionLogs: logs };
    }

    const updatedExec = await this.db.automationExecution.update({
      where: { id: execution.id },
      data: {
        status: 'FAILED',
        error: `Approval rejected by ${decidedBy}`,
        finishedAt: new Date(),
      },
    });
    return { approval: updatedApproval, execution: updatedExec, actionLogs: logs };
  }

  /**
   * Checks for expired pending approvals and executes their defined fallback actions.
   */
  async processExpiredApprovals(now = new Date()) {
    const expired = await this.db.automationApproval.findMany({
      where: {
        status: 'PENDING',
        expiresAt: { lte: now },
      },
    });

    const results = [];
    for (const approval of expired) {
      const updatedApproval = await this.db.automationApproval.update({
        where: { id: approval.id },
        data: {
          status: 'TIMED_OUT',
          decidedAt: now,
          decisionNote: 'Approval timed out; executing fallback',
        },
      });

      if (approval.actionLogId) {
        await this.db.actionLog.update({
          where: { id: approval.actionLogId },
          data: {
            status: 'TIMED_OUT',
            explanation: 'Approval gate timed out; running fallback action.',
            finishedAt: now,
          },
        });
      }

      const execution = await this.db.automationExecution.findUnique({
        where: { id: approval.executionId },
        include: { actionLogs: true },
      });

      const logs = [];
      const fb = approval.fallbackAction?.type ? [approval.fallbackAction] : [];
      if (fb.length > 0 && execution) {
        const ctx = {
          db: this.db,
          organizationId: execution.organizationId,
          event: {
            id: execution.eventId,
            eventType: execution.eventType,
            payload: execution.eventPayload || {},
          },
          isDryRun: false,
          causeChainId: execution.causeChainId,
          nextCauseDepth: (execution.causeDepth || 0) + 1,
          safeFetchFn: this.safeFetchFn,
          runWorkflowFn: this.runWorkflowFn,
        };
        const res = await this._runActionSequence(
          fb,
          execution,
          ctx,
          logs,
          execution.actionLogs?.length || 0
        );
        const updatedExec = await this.db.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: res.failed ? 'FAILED' : 'SUCCEEDED',
            error: res.error || null,
            finishedAt: new Date(),
          },
        });
        results.push({ approval: updatedApproval, execution: updatedExec, actionLogs: logs });
      } else if (execution) {
        const updatedExec = await this.db.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'FAILED',
            error: 'Approval timed out with no fallback action',
            finishedAt: new Date(),
          },
        });
        results.push({ approval: updatedApproval, execution: updatedExec, actionLogs: logs });
      }
    }

    return results;
  }

  /**
   * Dry-runs an automation against the provided events (or last N outbox events)
   * without any side effects.
   */
  async dryRunAutomation(automation, events = null, limit = 5) {
    let targetEvents = events;
    if (!targetEvents) {
      targetEvents = await this.db.domainOutboxEvent.findMany({
        where: { organizationId: automation.organizationId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
    }

    const results = [];
    for (const evt of targetEvents) {
      const triggerMatched = matchesTrigger(automation.trigger, evt);
      const conditionMatched = triggerMatched
        ? evaluateConditionAst(automation.conditions, evt.payload || {})
        : false;
      if (!triggerMatched || !conditionMatched) {
        results.push({
          eventId: evt.id,
          eventType: evt.eventType,
          matched: false,
          reason: !triggerMatched ? 'Trigger did not match' : 'Conditions did not match',
        });
        continue;
      }
      const run = await this.runAutomation(automation, evt, { isDryRun: true });
      results.push({
        eventId: evt.id,
        eventType: evt.eventType,
        matched: true,
        execution: run.execution,
        actionLogs: run.actionLogs,
      });
    }
    return results;
  }

  /**
   * Re-runs a failed execution.
   */
  async rerunExecution(executionId) {
    const orig = await this.db.automationExecution.findUnique({
      where: { id: executionId },
      include: { automation: true },
    });
    if (!orig) throw new Error('Execution not found');
    if (!orig.automation) throw new Error('Automation not found for execution');

    return this.runAutomation(
      orig.automation,
      {
        id: orig.eventId,
        organizationId: orig.organizationId,
        eventType: orig.eventType,
        payload: orig.eventPayload || {},
        causeChainId: crypto.randomUUID(),
        causeDepth: 0,
      },
      { isRerun: true, parentExecutionId: orig.id }
    );
  }
}

export default AutomationEngine;
