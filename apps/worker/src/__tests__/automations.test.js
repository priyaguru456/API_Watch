import { describe, it, expect, beforeEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import {
  ACTION_TYPES,
  AUTOMATION_RECIPES,
  TRIGGER_TYPES,
  evaluateConditionAst,
} from '@apiwatch/shared';
import { IncidentEngine } from '../incidents/incident-engine.js';
import { OutboxRelay } from '../automations/outbox-relay.js';
import { AutomationEngine } from '../automations/automation-engine.js';

describe('Automation Engine, Outbox Relay & Safety Guarantees', () => {
  let db;
  let org;
  let owner;
  let engine;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    org = await db.organization.create({
      data: { name: 'Acme Corp', slug: 'acme-corp' },
    });
    owner = await db.user.create({
      data: { email: 'admin@acme.com', passwordHash: 'hash', name: 'Admin' },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: owner.id, role: 'ADMIN' },
    });
    engine = new AutomationEngine({ db, maxCauseDepth: 3, orgRateLimitPerMin: 20 });
  });

  it('runs the payment-failure recipe end-to-end from IncidentEngine -> Outbox -> Relay -> AutomationEngine', async () => {
    const paymentService = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'payment-gateway-api',
        url: 'https://api.acme.com/pay',
        criticality: 'CRITICAL',
        environment: 'prod',
        failureThreshold: 3,
        successThreshold: 2,
      },
    });

    await db.alertChannel.create({
      data: {
        organizationId: org.id,
        name: 'backend-team',
        type: 'SLACK',
        config: { webhookUrl: 'https://hooks.slack.com/services/T000/B000/XXXX' },
      },
    });

    const recipe = AUTOMATION_RECIPES.find((r) => r.id === 'payment-failure-sev1');
    const automation = await db.automation.create({
      data: {
        organizationId: org.id,
        name: recipe.name,
        trigger: recipe.trigger,
        conditions: recipe.conditions,
        actions: recipe.actions,
        enabled: true,
        ownerId: owner.id,
        recipeId: recipe.id,
      },
    });

    const incidentEngine = new IncidentEngine({ db });

    // Simulate 3 consecutive check failures
    for (let i = 1; i <= 3; i += 1) {
      const svc = await db.service.findUnique({ where: { id: paymentService.id } });
      await incidentEngine.processCheckResult(svc, {
        id: `chk-${i}`,
        isSuccess: false,
        statusCode: 502,
        errorMessage: 'Bad Gateway',
        region: 'us-east-1',
      });
    }

    // Relay outbox events through OutboxRelay into AutomationEngine
    const published = [];
    const relay = new OutboxRelay({
      db,
      onPublish: async (evt) => {
        published.push(evt);
        await engine.processEvent(evt);
      },
    });
    const relayRes = await relay.relayOnce();
    expect(relayRes.published).toBeGreaterThanOrEqual(3);

    // Verify execution succeeded for the 3rd failure event
    const executions = await db.automationExecution.findMany({
      where: { automationId: automation.id },
      include: { actionLogs: true },
    });
    expect(executions.length).toBe(1);
    expect(executions[0].status).toBe('SUCCEEDED');
    expect(executions[0].actionLogs.length).toBe(3);

    // Every step has an explanation
    for (const log of executions[0].actionLogs) {
      expect(log.status).toBe('SUCCEEDED');
      expect(typeof log.explanation).toBe('string');
      expect(log.explanation.length).toBeGreaterThan(5);
    }

    // Incident severity was set to SEV1 and escalated
    const incidents = await db.incident.findMany({ where: { organizationId: org.id } });
    expect(incidents.length).toBe(1);
    expect(incidents[0].severity).toBe('SEV1');
    expect(incidents[0].currentEscalationStep).toBe(1);
  });

  it('blocks a rule that triggers itself via loop protection', async () => {
    // Self-triggering rule: incident.created -> incident.create
    const selfLoopAuto = await db.automation.create({
      data: {
        organizationId: org.id,
        name: 'Self-Loop Rule',
        trigger: { type: TRIGGER_TYPES.INCIDENT_CREATED, config: {} },
        conditions: null,
        actions: [
          {
            id: 'create-another',
            type: ACTION_TYPES.INCIDENT_CREATE,
            config: { title: 'Looping Incident', severity: 'SEV2' },
          },
        ],
        enabled: true,
        ownerId: owner.id,
      },
    });

    // Seed initial event in outbox
    const initialEvent = await db.domainOutboxEvent.create({
      data: {
        organizationId: org.id,
        eventType: TRIGGER_TYPES.INCIDENT_CREATED,
        aggregateType: 'incident',
        aggregateId: 'inc-initial',
        payload: { incident: { id: 'inc-initial', severity: 'SEV2' } },
        causeChainId: 'chain-loop-1',
        causeDepth: 0,
      },
    });

    // Relay round 1 -> executes once and emits a new incident.created with same causeChainId & causeDepth=1
    const relay = new OutboxRelay({
      db,
      onPublish: async (evt) => {
        await engine.processEvent(evt);
      },
    });

    await relay.relayOnce();
    // Relay round 2 -> picks up the incident.created emitted by the action -> must be BLOCKED_LOOP
    await relay.relayOnce();

    const execs = await db.automationExecution.findMany({
      where: { automationId: selfLoopAuto.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(execs.length).toBe(2);
    expect(execs.some((e) => e.status === 'SUCCEEDED')).toBe(true);
    expect(execs.some((e) => e.status === 'BLOCKED_LOOP')).toBe(true);
  });

  it('enforces idempotency on duplicate events', async () => {
    const auto = await db.automation.create({
      data: {
        organizationId: org.id,
        name: 'Idempotent Notifier',
        trigger: { type: TRIGGER_TYPES.DEPLOYMENT_FAILED, config: {} },
        conditions: null,
        actions: [
          {
            id: 'notify-1',
            type: ACTION_TYPES.NOTIFY_CHANNEL,
            config: { channelName: 'releases', message: 'Deploy failed' },
          },
        ],
        enabled: true,
        ownerId: owner.id,
      },
    });

    const dupEvent = {
      id: 'evt-dup-123',
      organizationId: org.id,
      eventType: TRIGGER_TYPES.DEPLOYMENT_FAILED,
      payload: { deployment: { id: 'dep-1', environment: 'prod' } },
      causeChainId: 'chain-dup',
      causeDepth: 0,
    };

    const first = await engine.runAutomation(auto, dupEvent);
    const second = await engine.runAutomation(auto, dupEvent);

    expect(first.execution.status).toBe('SUCCEEDED');
    expect(second.skipped).toBe(true);
    expect(second.reason).toBe('IDEMPOTENT_DUPLICATE');

    const allExecs = await db.automationExecution.findMany({ where: { automationId: auto.id } });
    expect(allExecs.length).toBe(1);
  });

  it('executes fallback action when approval gate times out', async () => {
    const auto = await db.automation.create({
      data: {
        organizationId: org.id,
        name: 'Approval Gate Rule',
        trigger: { type: TRIGGER_TYPES.SLO_BURN_ALERT, config: { burnRateThreshold: 2 } },
        conditions: null,
        actions: [
          {
            id: 'gate-1',
            type: ACTION_TYPES.APPROVAL_GATE,
            config: {
              prompt: 'Approve production freeze?',
              timeoutMs: 1000,
              fallbackAction: {
                id: 'fb-notify',
                type: ACTION_TYPES.NOTIFY_CHANNEL,
                config: { channelName: 'oncall', message: 'Approval timed out; fallback executed' },
              },
            },
          },
        ],
        enabled: true,
        ownerId: owner.id,
      },
    });

    const event = {
      id: 'evt-slo-1',
      organizationId: org.id,
      eventType: TRIGGER_TYPES.SLO_BURN_ALERT,
      payload: { slo: { id: 'slo-1', burnRate: 5 } },
      causeChainId: 'chain-slo',
      causeDepth: 0,
    };

    const run = await engine.runAutomation(auto, event);
    expect(run.execution.status).toBe('WAITING_APPROVAL');
    expect(run.approval.status).toBe('PENDING');

    // Fast-forward past expiresAt
    const future = new Date(Date.now() + 5000);
    const expiredResults = await engine.processExpiredApprovals(future);
    expect(expiredResults.length).toBe(1);
    expect(expiredResults[0].approval.status).toBe('TIMED_OUT');
    expect(expiredResults[0].execution.status).toBe('SUCCEEDED');
    expect(expiredResults[0].actionLogs[0].actionType).toBe(ACTION_TYPES.NOTIFY_CHANNEL);
  });

  it('runs dry-run mode without any side effects', async () => {
    const svc = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'checkout-api',
        url: 'https://api.acme.com/checkout',
        status: 'OPERATIONAL',
      },
    });

    const auto = await db.automation.create({
      data: {
        organizationId: org.id,
        name: 'Pause Service Dry Run',
        trigger: { type: TRIGGER_TYPES.INCIDENT_CREATED, config: {} },
        conditions: null,
        actions: [
          {
            id: 'pause-1',
            type: ACTION_TYPES.SERVICE_PAUSE,
            config: { serviceId: svc.id },
          },
        ],
        enabled: true,
        dryRun: true,
        ownerId: owner.id,
      },
    });

    const results = await engine.dryRunAutomation(auto, [
      {
        id: 'evt-dry-1',
        organizationId: org.id,
        eventType: TRIGGER_TYPES.INCIDENT_CREATED,
        payload: {
          service: { id: svc.id, name: 'checkout-api' },
          incident: { id: 'inc-9', severity: 'SEV1' },
        },
      },
    ]);

    expect(results.length).toBe(1);
    expect(results[0].matched).toBe(true);
    expect(results[0].execution.status).toBe('DRY_RUN');
    expect(results[0].actionLogs[0].status).toBe('DRY_RUN');
    expect(results[0].actionLogs[0].explanation).toContain('[DRY RUN]');

    // Side effect did NOT happen: service is still operational
    const unchanged = await db.service.findUnique({ where: { id: svc.id } });
    expect(unchanged.status).toBe('OPERATIONAL');
  });

  it('safely evaluates Condition AST without eval and redacts secrets in ActionLogs', async () => {
    const ast = {
      op: 'and',
      rules: [
        { field: 'service.name', operator: 'contains', value: 'payment' },
        { field: 'check.consecutiveFailures', operator: 'gte', value: 3 },
        { field: '__proto__.polluted', operator: 'exists' },
      ],
    };
    expect(
      evaluateConditionAst(ast, {
        service: { name: 'payment-api' },
        check: { consecutiveFailures: 3 },
      })
    ).toBe(false); // __proto__ is blocked

    const validAst = {
      op: 'and',
      rules: [
        { field: 'service.name', operator: 'contains', value: 'payment' },
        { field: 'check.consecutiveFailures', operator: 'gte', value: 3 },
      ],
    };
    expect(
      evaluateConditionAst(validAst, {
        service: { name: 'payment-api' },
        check: { consecutiveFailures: 3 },
      })
    ).toBe(true);

    // Redaction check in ActionLog
    const auto = await db.automation.create({
      data: {
        organizationId: org.id,
        name: 'Secret Redact Rule',
        trigger: { type: TRIGGER_TYPES.INCIDENT_CREATED, config: {} },
        actions: [
          {
            id: 'notify-secret',
            type: ACTION_TYPES.NOTIFY_CHANNEL,
            config: { channelName: 'ops', apiKey: 'super-secret-key-123', message: 'Alert!' },
          },
        ],
        enabled: true,
        ownerId: owner.id,
      },
    });
    const res = await engine.runAutomation(auto, {
      id: 'evt-redact-1',
      organizationId: org.id,
      eventType: TRIGGER_TYPES.INCIDENT_CREATED,
      payload: { incident: { id: 'i1' } },
    });
    expect(res.actionLogs[0].input.apiKey).toBe('[REDACTED]');
  });
});
