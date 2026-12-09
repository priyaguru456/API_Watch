import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import {
  evaluateAllAssertions,
  evaluateAssertion,
  resolveJsonPath,
  validateJsonSchema,
  runSandboxedJsAssertion,
} from '@apiwatch/shared';
import { IncidentEngine, calculateIncidentSeverity } from '../incidents/incident-engine.js';
import { processServiceCheck } from '../service-processor.js';
import * as ssrfGuard from '@apiwatch/ssrf-guard';

describe('Per-Service Assertions Engine & Sandboxed Execution', () => {
  it('resolves complex JSONPaths including nested objects and arrays', () => {
    const data = {
      status: 'error',
      code: 400,
      data: {
        users: [
          { id: 101, name: 'Alice', active: true },
          { id: 102, name: 'Bob', active: false },
        ],
      },
    };

    expect(resolveJsonPath(data, '$.status')).toBe('error');
    expect(resolveJsonPath(data, 'status')).toBe('error');
    expect(resolveJsonPath(data, '$.data.users[0].name')).toBe('Alice');
    expect(resolveJsonPath(data, 'data.users[1].active')).toBe(false);
    expect(resolveJsonPath(data, '$.nonExistent')).toBeUndefined();
  });

  it('validates payloads against JSON Schema specifications', () => {
    const schema = {
      type: 'object',
      required: ['id', 'status', 'score'],
      properties: {
        id: { type: 'string' },
        status: { type: 'string' },
        score: { type: 'number' },
      },
    };

    const validData = { id: 'item-1', status: 'ready', score: 98.5 };
    const invalidData = { id: 'item-2', status: 'ready', score: 'not-a-number' };

    expect(validateJsonSchema(validData, schema).valid).toBe(true);
    const invalidRes = validateJsonSchema(invalidData, schema);
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.errors[0]).toContain('expected number');
  });

  it('executes custom JS assertions in a hardened sandbox with time limits', () => {
    // 1. Passing script
    const scriptPass = 'return response.statusCode === 200 && json.success === true;';
    const resPass = runSandboxedJsAssertion(scriptPass, {
      response: { statusCode: 200 },
      statusCode: 200,
      json: { success: true },
    });
    expect(resPass.passed).toBe(true);

    // 2. Falsy script
    const scriptFail = 'return json.count > 10;';
    const resFail = runSandboxedJsAssertion(scriptFail, {
      json: { count: 5 },
    });
    expect(resFail.passed).toBe(false);

    // 3. Script attempting to exceed execution timeout (infinite loop)
    const scriptTimeout = 'while (true) {}';
    const resTimeout = runSandboxedJsAssertion(scriptTimeout, {}, { timeoutMs: 30 });
    expect(resTimeout.passed).toBe(false);
    expect(resTimeout.message).toMatch(/timed out|execution error/i);
  });

  it('CRITICAL ACCEPTANCE: detects an HTTP 200 body with status=error as a failure', () => {
    const assertions = [
      {
        type: 'statusCode',
        operator: 'equals',
        expected: 200,
      },
      {
        type: 'jsonPath',
        target: '$.status',
        operator: 'equals',
        expected: 'ok', // We expect 'ok', but server returned 'error'
      },
    ];

    const response = {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        status: 'error',
        message: 'Internal downstream dependency failed',
      }),
      responseTimeMs: 85,
    };

    const evalResult = evaluateAllAssertions(assertions, response);

    expect(evalResult.isSuccess).toBe(false);
    expect(evalResult.failedCount).toBe(1);
    expect(evalResult.passedCount).toBe(1);

    // Verify per-assertion results show exactly which assertion failed and why
    const statusAssertion = evalResult.results.find((r) => r.type === 'statusCode');
    expect(statusAssertion.passed).toBe(true);
    expect(statusAssertion.actual).toBe(200);

    const jsonPathAssertion = evalResult.results.find((r) => r.type === 'jsonPath');
    expect(jsonPathAssertion.passed).toBe(false);
    expect(jsonPathAssertion.expected).toBe('ok');
    expect(jsonPathAssertion.actual).toBe('error');
    expect(jsonPathAssertion.message).toContain('expected "ok", received "error"');
  });

  it('evaluates all assertion types: statusCode, responseTime, body regex, header equals, jsonSchema, responseSize', () => {
    const assertions = [
      { type: 'statusCode', operator: 'equals', expected: 200 },
      { type: 'responseTime', expected: 200 },
      { type: 'body', operator: 'regex', expected: 'order-\\d{4}' },
      {
        type: 'header',
        target: 'Content-Type',
        operator: 'contains',
        expected: 'application/json',
      },
      { type: 'jsonPath', target: '$.orderId', operator: 'exists' },
      {
        type: 'jsonSchema',
        expected: {
          type: 'object',
          required: ['orderId', 'amount'],
        },
      },
      { type: 'responseSize', operator: 'lessThan', expected: 1000 },
    ];

    const passingResponse = {
      statusCode: 200,
      responseTimeMs: 95,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ orderId: 'order-1234', amount: 50.0 }),
    };

    const result = evaluateAllAssertions(assertions, passingResponse);
    expect(result.isSuccess).toBe(true);
    expect(result.results).toHaveLength(7);
    expect(result.results.every((r) => r.passed)).toBe(true);
  });
});

describe('Incident Engine, Multi-Region Quorum & Hysteresis State Machine', () => {
  let db;
  let incidentEngine;
  let org;
  let service;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    incidentEngine = new IncidentEngine({ db });

    org = await db.organization.create({
      data: { name: 'Acme Reliability Org', slug: 'acme-reliability' },
    });

    service = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Checkout API',
        url: 'https://example.com/checkout',
        criticality: 'CRITICAL',
        environment: 'prod',
        interval: 60,
        regions: ['us-east-1', 'eu-west-1', 'ap-southeast-1'],
        failureThreshold: 3, // N = 3 failures to open incident
        successThreshold: 2, // M = 2 successes to resolve incident
        quorumCount: 2, // 2 distinct regions must fail for quorum
        status: 'OPERATIONAL',
      },
    });
  });

  it('computes incident severity correctly from criticality and regional scope', () => {
    expect(calculateIncidentSeverity('CRITICAL', { regionsFailing: 2, totalRegions: 3 })).toBe(
      'SEV1'
    );
    expect(calculateIncidentSeverity('CRITICAL', { regionsFailing: 1, totalRegions: 3 })).toBe(
      'SEV2'
    );
    expect(calculateIncidentSeverity('HIGH', { regionsFailing: 1, totalRegions: 3 })).toBe('SEV3');
    expect(calculateIncidentSeverity('MEDIUM')).toBe('SEV3');
    expect(calculateIncidentSeverity('LOW')).toBe('SEV4');
  });

  it('enforces multi-region quorum: single region failure degrades service but delays DOWN until quorum met', async () => {
    // Check 1: Region us-east-1 fails (1 region < quorumCount of 2)
    const check1 = {
      id: 'chk-1',
      serviceId: service.id,
      organizationId: org.id,
      isSuccess: false,
      region: 'us-east-1',
      statusCode: 500,
      errorMessage: 'Internal Server Error',
    };
    await db.checkResult.create({ data: check1 });

    const outcome1 = await incidentEngine.processCheckResult(service, check1);
    expect(outcome1.serviceStatus).toBe('DEGRADED');
    expect(outcome1.action).toBe('none'); // No incident opened yet

    // Fetch updated service state
    let currentService = await db.service.findUnique({ where: { id: service.id } });
    expect(currentService.status).toBe('DEGRADED');
    expect(currentService.consecutiveFailures).toBe(1);

    // Check 2: Same region fails again (still only 1 distinct region failing)
    const check2 = {
      id: 'chk-2',
      serviceId: service.id,
      organizationId: org.id,
      isSuccess: false,
      region: 'us-east-1',
      statusCode: 500,
    };
    await db.checkResult.create({ data: check2 });
    const outcome2 = await incidentEngine.processCheckResult(currentService, check2);
    expect(outcome2.serviceStatus).toBe('DEGRADED');

    // Check 3: Second region (eu-west-1) also fails -> Meets quorum of 2 failing regions!
    currentService = await db.service.findUnique({ where: { id: service.id } });
    const check3 = {
      id: 'chk-3',
      serviceId: service.id,
      organizationId: org.id,
      isSuccess: false,
      region: 'eu-west-1',
      statusCode: 503,
      errorMessage: 'Service Unavailable',
    };
    await db.checkResult.create({ data: check3 });
    const outcome3 = await incidentEngine.processCheckResult(currentService, check3);

    // Now failure threshold (3) AND quorum (2 regions) are met -> DOWN & Incident Opened!
    expect(outcome3.serviceStatus).toBe('DOWN');
    expect(outcome3.action).toBe('opened');
    expect(outcome3.incident).not.toBeNull();
    expect(outcome3.incident.status).toBe('DETECTED');
    expect(outcome3.incident.severity).toBe('SEV1'); // CRITICAL + Multi-region = SEV1
  });

  it('CRITICAL ACCEPTANCE: a flapping-service test produces EXACTLY ONE incident', async () => {
    // Configure single-region service with failureThreshold = 2, successThreshold = 2
    const flappingService = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Flapping Microservice',
        url: 'https://example.com/flap',
        criticality: 'HIGH',
        environment: 'prod',
        regions: ['us-east-1'],
        failureThreshold: 2, // Opens after 2 consecutive failures
        successThreshold: 2, // Resolves only after 2 consecutive successes
        quorumCount: 1,
        status: 'OPERATIONAL',
      },
    });

    let current = flappingService;

    // Failure 1: DEGRADED (1 failure < threshold 2)
    const res1 = await incidentEngine.processCheckResult(current, {
      isSuccess: false,
      region: 'us-east-1',
      errorMessage: 'Fail 1',
    });
    expect(res1.serviceStatus).toBe('DEGRADED');
    expect(res1.action).toBe('none');

    // Failure 2: Reaches threshold 2 -> Incident Opened!
    current = await db.service.findUnique({ where: { id: flappingService.id } });
    const res2 = await incidentEngine.processCheckResult(current, {
      isSuccess: false,
      region: 'us-east-1',
      errorMessage: 'Fail 2',
    });
    expect(res2.serviceStatus).toBe('DOWN');
    expect(res2.action).toBe('opened');
    const firstIncidentId = res2.incident.id;

    // FLAP 1: Flaps to 1 success (Hysteresis requires 2 successes to resolve, so incident remains OPEN!)
    current = await db.service.findUnique({ where: { id: flappingService.id } });
    const resFlapSuccess1 = await incidentEngine.processCheckResult(current, {
      isSuccess: true,
      region: 'us-east-1',
    });
    expect(resFlapSuccess1.serviceStatus).toBe('DEGRADED'); // Not OPERATIONAL yet!
    expect(resFlapSuccess1.action).toBe('none'); // Incident NOT resolved!

    // FLAP 2: Flaps back to failure
    current = await db.service.findUnique({ where: { id: flappingService.id } });
    const resFlapFail = await incidentEngine.processCheckResult(current, {
      isSuccess: false,
      region: 'us-east-1',
      errorMessage: 'Fail again',
    });
    expect(resFlapFail.serviceStatus).toBe('DEGRADED');

    // FLAP 3: Another failure (consecutiveFailures = 2 again while incident is ongoing)
    current = await db.service.findUnique({ where: { id: flappingService.id } });
    const resFlapFail2 = await incidentEngine.processCheckResult(current, {
      isSuccess: false,
      region: 'us-east-1',
      errorMessage: 'Fail again 2',
    });
    // DEDUPLICATION: Must NOT create a new incident; must deduplicate into existing incident!
    expect(resFlapFail2.action).toBe('deduplicated');
    expect(resFlapFail2.incident.id).toBe(firstIncidentId);

    // FLAP 4: Consecutive Success 1
    current = await db.service.findUnique({ where: { id: flappingService.id } });
    await incidentEngine.processCheckResult(current, { isSuccess: true, region: 'us-east-1' });

    // FLAP 5: Consecutive Success 2 (Meets successThreshold = 2 -> Finally auto-resolves!)
    current = await db.service.findUnique({ where: { id: flappingService.id } });
    const resResolve = await incidentEngine.processCheckResult(current, {
      isSuccess: true,
      region: 'us-east-1',
    });
    expect(resResolve.serviceStatus).toBe('OPERATIONAL');
    expect(resResolve.action).toBe('resolved');
    expect(resResolve.incident.status).toBe('RESOLVED');
    expect(resResolve.incident.mttrSeconds).toBeDefined();

    // PROOF: Total incidents created in database for this entire flapping sequence is EXACTLY ONE!
    const allIncidents = await db.incident.findMany({
      where: { serviceId: flappingService.id },
    });
    expect(allIncidents).toHaveLength(1);
    expect(allIncidents[0].id).toBe(firstIncidentId);
    expect(allIncidents[0].status).toBe('RESOLVED');
  });
});
