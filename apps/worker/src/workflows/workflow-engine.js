import { safeRequest } from '@apiwatch/ssrf-guard';
import {
  evaluateAllAssertions,
  resolveJsonPath,
  interpolateVariables,
  isDeploymentFrozen,
  setDeploymentFreeze,
  releaseDeploymentFreeze,
} from '@apiwatch/shared';

export { isDeploymentFrozen, setDeploymentFreeze, releaseDeploymentFreeze };
import { logger } from '../logger.js';
import { calculateIncidentSeverity } from '../incidents/incident-engine.js';

/**
 * Evaluates whether a conditional step should execute based on accumulated variables.
 *
 * @param {object} [conditional]
 * @param {Record<string, any>} [variables={}]
 * @returns {boolean}
 */
export function evaluateCondition(conditional, variables = {}) {
  if (!conditional || !conditional.variable) return true;

  const { variable, operator = 'equals', value } = conditional;
  const actual = resolveJsonPath(variables, variable) ?? variables[variable];

  switch (operator) {
    case 'exists':
      return actual !== undefined && actual !== null && actual !== '';
    case 'equals':
      return String(actual) === String(value);
    case 'notEquals':
      return String(actual) !== String(value);
    case 'greaterThan':
      return Number(actual) > Number(value);
    case 'lessThan':
      return Number(actual) < Number(value);
    case 'contains':
      return String(actual).includes(String(value));
    default:
      return Boolean(actual);
  }
}

/**
 * Extracts variables from response body, headers, or status according to rules.
 *
 * @param {Array<object>} extractRules
 * @param {object} response
 * @param {Record<string, any>} currentVariables
 * @returns {Record<string, any>} Extracted key-values
 */
export function extractVariablesFromResponse(
  extractRules = [],
  response = {},
  currentVariables = {}
) {
  const extracted = {};

  for (const rule of extractRules) {
    if (!rule.variableName) continue;

    let value = undefined;
    const source = rule.source || 'body';

    if (source === 'status') {
      value = response.statusCode;
    } else if (source === 'header') {
      const headerName = (rule.headerName || rule.path || '').toLowerCase();
      if (response.headers && headerName) {
        // Case-insensitive lookup
        for (const [hKey, hVal] of Object.entries(response.headers)) {
          if (hKey.toLowerCase() === headerName) {
            value = hVal;
            break;
          }
        }
      }
    } else {
      // Body source (JSONPath / dot-path)
      let bodyData = response.body;
      if (typeof bodyData === 'string') {
        try {
          bodyData = JSON.parse(bodyData);
        } catch {
          // keep as string
        }
      }

      if (rule.path) {
        value = resolveJsonPath(bodyData, rule.path);
      } else {
        value = bodyData;
      }
    }

    if (value !== undefined) {
      extracted[rule.variableName] = value;
    }
  }

  return extracted;
}

/**
 * Executes a full multi-step HTTP workflow run.
 *
 * @param {object} workflow - Workflow entity from DB
 * @param {object} options
 * @param {any} options.db - Prisma or MockPrisma client
 * @param {string} [options.region='us-east-1'] - Region executing the check
 * @param {any} [options.incidentEngine] - Optional IncidentEngine instance
 * @param {any} [options.alertQueue] - Optional BullMQ alert notifications queue
 * @returns {Promise<object>} Run summary
 */
export async function executeWorkflow(
  workflow,
  {
    db,
    region = 'us-east-1',
    incidentEngine = null,
    alertQueue = null,
    requestFn = safeRequest,
  } = {}
) {
  const runStart = Date.now();
  const organizationId = workflow.organizationId;
  const workflowId = workflow.id;

  // Initialize runtime variables with workflow-level initial variables
  const variables = { ...(workflow.variables || {}) };
  const authConfig = workflow.authConfig || null;
  const steps = Array.isArray(workflow.steps) ? workflow.steps : [];

  // Create active WorkflowRun in DB
  const run = await db.workflowRun.create({
    data: {
      organizationId,
      workflowId,
      region,
      status: 'RUNNING',
      startedAt: new Date(runStart),
    },
  });

  let failingStep = null;
  let failingStepName = null;
  let runErrorMessage = null;
  let runSuccess = true;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const stepIndex = i + 1; // 1-based index
    const stepName = step.name || `Step ${stepIndex}`;

    // 1. Conditional check: Should this step execute?
    if (step.conditional && !evaluateCondition(step.conditional, variables)) {
      await db.stepResult.create({
        data: {
          organizationId,
          runId: run.id,
          stepIndex,
          stepName,
          httpMethod: step.method || 'GET',
          url: step.url || '',
          statusCode: null,
          durationMs: 0,
          isSuccess: true,
          skipped: true,
          attemptCount: 0,
          assertionResults: [],
          extractedVariables: {},
          errorMessage: 'Step skipped due to condition',
        },
      });
      continue;
    }

    // 2. Variable interpolation for URL, headers, query, and body
    const interpolatedUrl = String(interpolateVariables(step.url, variables));
    const interpolatedHeaders = { ...(interpolateVariables(step.headers, variables) || {}) };
    const interpolatedQuery = interpolateVariables(step.query, variables) || {};
    let interpolatedBody = interpolateVariables(step.body, variables);

    // 3. Auth reuse: Apply step auth or inherit from workflow authConfig
    const effectiveAuth =
      step.auth && step.auth.inherit === false ? step.auth : step.auth || authConfig;
    if (effectiveAuth) {
      if (effectiveAuth.authType === 'bearer' || effectiveAuth.type === 'bearer') {
        const token = interpolateVariables(
          effectiveAuth.token || effectiveAuth.bearerToken,
          variables
        );
        if (token) {
          interpolatedHeaders['authorization'] = `Bearer ${token}`;
        }
      } else if (effectiveAuth.authType === 'apiKey' || effectiveAuth.type === 'apiKey') {
        const key = interpolateVariables(effectiveAuth.key || effectiveAuth.apiKey, variables);
        const headerName = (effectiveAuth.headerName || 'x-api-key').toLowerCase();
        if (key) {
          interpolatedHeaders[headerName] = key;
        }
      } else if (effectiveAuth.authType === 'basic' || effectiveAuth.type === 'basic') {
        const user = interpolateVariables(effectiveAuth.username, variables);
        const pass = interpolateVariables(effectiveAuth.password, variables);
        if (user || pass) {
          interpolatedHeaders['authorization'] =
            `Basic ${Buffer.from(`${user || ''}:${pass || ''}`).toString('base64')}`;
        }
      }
    }

    if (
      interpolatedBody &&
      typeof interpolatedBody === 'object' &&
      !interpolatedHeaders['content-type']
    ) {
      interpolatedHeaders['content-type'] = 'application/json';
    }

    // 4. Per-step retries execution loop
    const maxAttempts = Math.max(1, (step.retries || 0) + 1);
    let stepOutcome = null;
    let stepError = null;
    let attemptCount = 0;
    let stepDurationMs = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      attemptCount = attempt;
      const stepStart = Date.now();

      try {
        const response = await requestFn(interpolatedUrl, {
          method: step.method || 'GET',
          headers: interpolatedHeaders,
          query: interpolatedQuery,
          body:
            typeof interpolatedBody === 'object'
              ? JSON.stringify(interpolatedBody)
              : interpolatedBody,
          timeout: step.timeoutMs || 10000,
          maxResponseBytes: 2 * 1024 * 1024,
        });

        stepDurationMs = Date.now() - stepStart;

        // Parse JSON body if applicable for assertions
        let parsedBody = response.body;
        if (typeof parsedBody === 'string') {
          try {
            parsedBody = JSON.parse(parsedBody);
          } catch {
            // Keep raw string
          }
        }

        // Evaluate step assertions
        const assertions = Array.isArray(step.assertions) ? step.assertions : [];
        let allPassed = true;
        let assertionResults = [];

        if (assertions.length > 0) {
          const evalResult = evaluateAllAssertions(assertions, {
            statusCode: response.statusCode,
            responseTime: stepDurationMs,
            responseTimeMs: stepDurationMs,
            headers: response.headers,
            body: parsedBody,
          });
          allPassed = Boolean(evalResult.isSuccess);
          assertionResults = evalResult.results;
        } else {
          // Default assertion: status code 2xx / 3xx
          if (response.statusCode >= 400) {
            allPassed = false;
            assertionResults = [
              {
                type: 'status_code',
                expected: 200,
                actual: response.statusCode,
                passed: false,
                message: `Expected status < 400, received ${response.statusCode}`,
              },
            ];
          }
        }

        if (allPassed) {
          stepOutcome = {
            statusCode: response.statusCode,
            durationMs: stepDurationMs,
            headers: response.headers,
            body: response.body,
            parsedBody,
            assertionResults,
            isSuccess: true,
          };
          stepError = null;
          break; // Succeeded!
        } else {
          const failedMsg = assertionResults.find((r) => !r.passed)?.message || 'Assertions failed';
          stepError = new Error(failedMsg);
          stepOutcome = {
            statusCode: response.statusCode,
            durationMs: stepDurationMs,
            headers: response.headers,
            body: response.body,
            parsedBody,
            assertionResults,
            isSuccess: false,
          };
        }
      } catch (err) {
        stepDurationMs = Date.now() - stepStart;
        stepError = err;
        stepOutcome = {
          statusCode: err.statusCode || 0,
          durationMs: stepDurationMs,
          headers: {},
          body: null,
          assertionResults: [
            {
              type: 'network',
              expected: 'success',
              actual: err.code || err.name,
              passed: false,
              message: err.message,
            },
          ],
          isSuccess: false,
        };
      }

      // If failed and more retries available, short backoff
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
      }
    }

    // 5. Process step outcome
    const isSuccess = Boolean(stepOutcome?.isSuccess);
    let stepExtracted = {};

    if (isSuccess && step.extractVariables && step.extractVariables.length > 0) {
      stepExtracted = extractVariablesFromResponse(step.extractVariables, stepOutcome, variables);
      // Accumulate into execution context
      Object.assign(variables, stepExtracted);
    }

    // 6. Record StepResult in DB
    await db.stepResult.create({
      data: {
        organizationId,
        runId: run.id,
        stepIndex,
        stepName,
        httpMethod: step.method || 'GET',
        url: interpolatedUrl,
        statusCode: stepOutcome?.statusCode || null,
        durationMs: stepDurationMs,
        isSuccess,
        skipped: false,
        attemptCount,
        assertionResults: stepOutcome?.assertionResults || [],
        extractedVariables: stepExtracted,
        errorMessage: stepError ? stepError.message : null,
        requestHeaders: interpolatedHeaders,
        responseHeaders: stepOutcome?.headers || {},
        responseBody:
          typeof stepOutcome?.body === 'string' ? stepOutcome.body.slice(0, 5000) : null,
      },
    });

    // 7. If step failed, halt workflow and record exact failing step
    if (!isSuccess) {
      failingStep = stepIndex;
      failingStepName = stepName;
      runErrorMessage = stepError?.message || `Step ${stepIndex} (${stepName}) failed`;
      runSuccess = false;
      break;
    }
  }

  // Finalize WorkflowRun
  const totalDurationMs = Date.now() - runStart;
  const runStatus = runSuccess ? 'SUCCESS' : 'FAILED';

  const updatedRun = await db.workflowRun.update({
    where: { id: run.id },
    data: {
      status: runStatus,
      failingStep,
      failingStepName,
      errorMessage: runErrorMessage,
      totalDurationMs,
      extractedVariables: variables,
      completedAt: new Date(),
    },
  });

  // Health state and incident handling
  let incident = null;
  let consecutiveFailures = workflow.consecutiveFailures || 0;
  let consecutiveSuccesses = workflow.consecutiveSuccesses || 0;

  if (!runSuccess) {
    consecutiveFailures += 1;
    consecutiveSuccesses = 0;

    // Open an incident if consecutive failures >= failureThreshold
    if (consecutiveFailures >= (workflow.failureThreshold || 3)) {
      // Deduplication check: Is there already an active incident for this workflow?
      const existingIncident = await db.incident.findFirst({
        where: {
          workflowId: workflow.id,
          status: { notIn: ['RESOLVED'] },
        },
      });

      if (existingIncident) {
        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: existingIncident.id,
            type: 'CHECK_FAILED',
            description: `Workflow "${workflow.name}" failure repeated at Step ${failingStep} (${failingStepName}): ${runErrorMessage}`,
            metadata: {
              runId: run.id,
              failingStep,
              failingStepName,
              region,
            },
          },
        });
        incident = existingIncident;
      } else {
        // Create new Incident specifically naming the failing step!
        // Done when requirement: "a 6-step checkout flow fails at step 5 and the incident names step 5."
        const severity = calculateIncidentSeverity(workflow.criticality || 'HIGH');
        const title = `Workflow Outage: ${workflow.name} failed at step ${failingStep} (${failingStepName})`;
        const summary = `Workflow "${workflow.name}" failed at step ${failingStep} ("${failingStepName}"). Error: ${runErrorMessage}`;

        incident = await db.incident.create({
          data: {
            organizationId,
            workflowId: workflow.id,
            status: 'DETECTED',
            severity,
            title,
            summary,
            detectedAt: new Date(),
            startedAt: new Date(),
            metadata: {
              workflowId: workflow.id,
              runId: run.id,
              failingStep,
              failingStepName,
              failureReason: runErrorMessage,
              region,
            },
          },
        });

        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: incident.id,
            type: 'STATUS_CHANGE',
            toStatus: 'DETECTED',
            description: `Incident opened: Workflow failed at step ${failingStep} (${failingStepName})`,
          },
        });
      }
    }
  } else {
    consecutiveSuccesses += 1;
    consecutiveFailures = 0;

    // Hysteresis: resolve active incident if consecutiveSuccesses >= successThreshold
    if (consecutiveSuccesses >= (workflow.successThreshold || 2)) {
      const activeIncident = await db.incident.findFirst({
        where: {
          workflowId: workflow.id,
          status: { notIn: ['RESOLVED'] },
        },
      });

      if (activeIncident) {
        incident = await db.incident.update({
          where: { id: activeIncident.id },
          data: {
            status: 'RESOLVED',
            resolvedAt: new Date(),
          },
        });

        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: activeIncident.id,
            type: 'STATUS_CHANGE',
            fromStatus: activeIncident.status,
            toStatus: 'RESOLVED',
            description: `Workflow "${workflow.name}" successfully recovered after ${consecutiveSuccesses} consecutive successful runs.`,
          },
        });
      }
    }
  }

  // Update workflow health counters in DB if it's a persistent workflow
  if (workflow.id && !workflow.isEphemeral) {
    try {
      await db.workflow.update({
        where: { id: workflow.id },
        data: {
          consecutiveFailures,
          consecutiveSuccesses,
          lastRunAt: new Date(),
          status: consecutiveFailures >= (workflow.failureThreshold || 3) ? 'DOWN' : 'ACTIVE',
        },
      });
    } catch {
      // Ignored if workflow doesn't exist in DB (e.g. ad-hoc or deleted)
    }
  }

  return {
    run: updatedRun,
    isSuccess: runSuccess,
    failingStep,
    failingStepName,
    errorMessage: runErrorMessage,
    variables,
    incident,
  };
}
