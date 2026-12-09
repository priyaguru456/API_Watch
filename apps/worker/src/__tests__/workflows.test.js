import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import { createMockPrisma } from '@apiwatch/db';
import { interpolateVariables } from '@apiwatch/shared';
import * as ssrfGuard from '@apiwatch/ssrf-guard';
import {
  evaluateCondition,
  extractVariablesFromResponse,
  executeWorkflow,
} from '../workflows/workflow-engine.js';

describe('Multi-Step HTTP Workflows & Quorum Execution', () => {
  let db;
  let org;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: true });
    org = await db.organization.create({
      data: {
        name: 'Workflow Testing Org',
        slug: `workflow-org-${Date.now()}`,
      },
    });
    db.setTenantOrgId(org.id);
  });

  // =========================================================================
  // 1. Variable Interpolation & Extraction Utilities
  // =========================================================================
  describe('Variable Interpolation & JSONPath Extraction', () => {
    it('interpolates single and nested {{variables}} in strings, objects, and arrays', () => {
      const vars = {
        baseUrl: 'https://api.shop.com',
        user: { id: 'usr-999', token: 'jwt-xyz-123' },
        qty: 3,
      };

      const template = {
        url: '{{baseUrl}}/users/{{user.id}}/orders',
        headers: {
          Authorization: 'Bearer {{user.token}}',
          'X-Quantity': 'Qty: {{qty}}',
        },
        payload: {
          quantity: '{{qty}}', // Typed replacement
        },
      };

      const interpolated = interpolateVariables(template, vars);
      expect(interpolated.url).toBe('https://api.shop.com/users/usr-999/orders');
      expect(interpolated.headers.Authorization).toBe('Bearer jwt-xyz-123');
      expect(interpolated.headers['X-Quantity']).toBe('Qty: 3');
      expect(interpolated.payload.quantity).toBe(3);
    });

    it('extracts variables from response body (JSONPath), headers, and status code', () => {
      const response = {
        statusCode: 201,
        headers: {
          'x-request-id': 'req-abc-456',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          data: {
            auth: { token: 'auth-token-777' },
            cart: { id: 'cart-888', items: ['item-1', 'item-2'] },
          },
        }),
      };

      const rules = [
        { variableName: 'token', source: 'body', path: 'data.auth.token' },
        { variableName: 'cartId', source: 'body', path: 'data.cart.id' },
        { variableName: 'firstItem', source: 'body', path: 'data.cart.items[0]' },
        { variableName: 'requestId', source: 'header', headerName: 'X-Request-Id' },
        { variableName: 'status', source: 'status' },
      ];

      const extracted = extractVariablesFromResponse(rules, response);
      expect(extracted.token).toBe('auth-token-777');
      expect(extracted.cartId).toBe('cart-888');
      expect(extracted.firstItem).toBe('item-1');
      expect(extracted.requestId).toBe('req-abc-456');
      expect(extracted.status).toBe(201);
    });

    it('evaluates conditional execution rules correctly', () => {
      const vars = { status: 'SUCCESS', count: 5, flag: true };

      expect(
        evaluateCondition({ variable: 'status', operator: 'equals', value: 'SUCCESS' }, vars)
      ).toBe(true);
      expect(
        evaluateCondition({ variable: 'status', operator: 'equals', value: 'FAILED' }, vars)
      ).toBe(false);
      expect(
        evaluateCondition({ variable: 'count', operator: 'greaterThan', value: 3 }, vars)
      ).toBe(true);
      expect(evaluateCondition({ variable: 'count', operator: 'lessThan', value: 2 }, vars)).toBe(
        false
      );
      expect(evaluateCondition({ variable: 'flag', operator: 'exists' }, vars)).toBe(true);
      expect(evaluateCondition({ variable: 'missingVar', operator: 'exists' }, vars)).toBe(false);
    });
  });

  // =========================================================================
  // 2. Multi-Step Workflow Engine Execution
  // =========================================================================
  describe('Workflow Execution: Auth Reuse, Retries, and Step Timings', () => {
    it('executes ordered steps, reuses auth token from Step 1, and records step timings', async () => {
      // Mock requestFn to simulate Step 1 returning token, Step 2 using it
      const mockRequestFn = async (url, options) => {
        if (url.includes('/login')) {
          return {
            statusCode: 200,
            statusText: 'OK',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ token: 'extracted-session-token-99' }),
          };
        }
        if (url.includes('/profile')) {
          const authHeader =
            options.headers?.['authorization'] || options.headers?.['Authorization'];
          if (authHeader !== 'Bearer extracted-session-token-99') {
            return {
              statusCode: 401,
              statusText: 'Unauthorized',
              headers: {},
              body: 'Unauthorized',
            };
          }
          return {
            statusCode: 200,
            statusText: 'OK',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ user: { id: 'usr-1', name: 'Alice' } }),
          };
        }
        return { statusCode: 200, body: 'ok' };
      };

      const workflow = await db.workflow.create({
        data: {
          organizationId: org.id,
          name: 'Login and Fetch Profile Flow',
          interval: 300,
          variables: { baseUrl: 'https://api.test.com' },
          steps: [
            {
              name: '1. User Login',
              method: 'POST',
              url: '{{baseUrl}}/login',
              assertions: [{ type: 'status_code', expected: 200 }],
              extractVariables: [{ variableName: 'token', source: 'body', path: 'token' }],
            },
            {
              name: '2. Fetch User Profile',
              method: 'GET',
              url: '{{baseUrl}}/profile',
              headers: { Authorization: 'Bearer {{token}}' },
              assertions: [
                { type: 'status_code', expected: 200 },
                { type: 'json_path', target: 'user.name', expected: 'Alice', operator: 'equals' },
              ],
            },
          ],
        },
      });

      const outcome = await executeWorkflow(workflow, {
        db,
        region: 'us-east-1',
        requestFn: mockRequestFn,
      });

      expect(outcome.isSuccess).toBe(true);
      expect(outcome.run.status).toBe('SUCCESS');
      expect(outcome.failingStep).toBeNull();
      expect(outcome.variables.token).toBe('extracted-session-token-99');

      // Verify StepResult records in DB
      const stepResults = await db.stepResult.findMany({
        where: { runId: outcome.run.id },
      });
      expect(stepResults).toHaveLength(2);
      expect(stepResults[0].stepIndex).toBe(1);
      expect(stepResults[0].isSuccess).toBe(true);
      expect(stepResults[0].durationMs).toBeGreaterThanOrEqual(0);
      expect(stepResults[1].stepIndex).toBe(2);
      expect(stepResults[1].isSuccess).toBe(true);
    });

    it('retries failed step when step.retries > 0 and succeeds on subsequent attempt', async () => {
      let callCount = 0;
      const mockRetryFn = async () => {
        callCount++;
        if (callCount === 1) {
          // First attempt transient 503
          return { statusCode: 503, body: 'Service Unavailable' };
        }
        // Second attempt succeeds
        return { statusCode: 200, body: JSON.stringify({ status: 'ok' }) };
      };

      const workflow = await db.workflow.create({
        data: {
          organizationId: org.id,
          name: 'Retryable Step Flow',
          steps: [
            {
              name: 'Flaky Step with Retries',
              method: 'GET',
              url: 'https://api.test.com/flaky',
              assertions: [{ type: 'status_code', expected: 200 }],
              retries: 2,
            },
          ],
        },
      });

      const outcome = await executeWorkflow(workflow, { db, requestFn: mockRetryFn });
      expect(outcome.isSuccess).toBe(true);
      expect(callCount).toBe(2);

      const stepResults = await db.stepResult.findMany({
        where: { runId: outcome.run.id },
      });
      expect(stepResults[0].attemptCount).toBe(2);
      expect(stepResults[0].isSuccess).toBe(true);
    });

    it('skips step with condition when condition evaluates to false', async () => {
      const mockReq = async () => ({
        statusCode: 200,
        body: JSON.stringify({ success: true }),
      });

      const workflow = await db.workflow.create({
        data: {
          organizationId: org.id,
          name: 'Conditional Workflow',
          variables: { shouldRunSpecialStep: 'false' },
          steps: [
            {
              name: 'Step 1: Normal',
              method: 'GET',
              url: 'https://api.test.com/step1',
            },
            {
              name: 'Step 2: Conditional',
              method: 'POST',
              url: 'https://api.test.com/step2',
              conditional: {
                variable: 'shouldRunSpecialStep',
                operator: 'equals',
                value: 'true',
              },
            },
          ],
        },
      });

      const outcome = await executeWorkflow(workflow, { db, requestFn: mockReq });
      expect(outcome.isSuccess).toBe(true);

      const stepResults = await db.stepResult.findMany({
        where: { runId: outcome.run.id },
      });
      expect(stepResults).toHaveLength(2);
      expect(stepResults[0].skipped).toBe(false);
      expect(stepResults[1].skipped).toBe(true);
      expect(stepResults[1].errorMessage).toContain('skipped due to condition');
    });
  });

  // =========================================================================
  // 3. DONE WHEN REQUIREMENT 1: 6-Step Checkout Flow Fails at Step 5 & Incident Names Step 5
  // =========================================================================
  describe('Done When Requirement 1: 6-Step Checkout Flow Failing at Step 5', () => {
    it('executes a 6-step checkout flow, fails at step 5, halts step 6, and opens an incident that specifically names step 5', async () => {
      // Setup mock to succeed for steps 1-4, fail at step 5
      const mockCheckoutFn = async (url) => {
        if (url.includes('/auth/login')) {
          // Step 1: Login
          return {
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ token: 'tok_checkout_session_12345' }),
          };
        }
        if (url.includes('/products')) {
          // Step 2: Catalog
          return {
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ products: [{ id: 'prod-item-999', name: 'Widget Pro' }] }),
          };
        }
        if (url.includes('/cart') && !url.includes('/items')) {
          // Step 3: Create Cart
          return {
            statusCode: 201,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ cart: { id: 'cart-uuid-444' } }),
          };
        }
        if (url.includes('/items')) {
          // Step 4: Add Item
          return {
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ success: true, itemCount: 1 }),
          };
        }
        if (url.includes('/payment')) {
          // Step 5: Process Payment FAILS with gateway 502 / assertion failure
          return {
            statusCode: 502,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ error: 'Payment gateway timeout', code: 'GATEWAY_ERROR' }),
          };
        }
        if (url.includes('/confirm')) {
          // Step 6: Should NEVER be reached!
          return {
            statusCode: 200,
            body: JSON.stringify({ orderConfirmed: true }),
          };
        }
        return { statusCode: 200, body: 'ok' };
      };

      // Define the 6-step checkout workflow
      const checkoutWorkflow = await db.workflow.create({
        data: {
          organizationId: org.id,
          name: 'End-to-End E-Commerce Checkout Flow',
          criticality: 'CRITICAL',
          failureThreshold: 1, // Open incident on first failure for instant detection
          variables: { baseUrl: 'https://shop.example.com' },
          steps: [
            {
              name: 'Step 1: Authenticate User',
              method: 'POST',
              url: '{{baseUrl}}/auth/login',
              assertions: [{ type: 'status_code', expected: 200 }],
              extractVariables: [{ variableName: 'token', source: 'body', path: 'token' }],
            },
            {
              name: 'Step 2: Browse Catalog',
              method: 'GET',
              url: '{{baseUrl}}/products',
              headers: { Authorization: 'Bearer {{token}}' },
              assertions: [{ type: 'status_code', expected: 200 }],
              extractVariables: [
                { variableName: 'productId', source: 'body', path: 'products[0].id' },
              ],
            },
            {
              name: 'Step 3: Initialize Cart',
              method: 'POST',
              url: '{{baseUrl}}/cart',
              headers: { Authorization: 'Bearer {{token}}' },
              assertions: [{ type: 'status_code', expected: 201 }],
              extractVariables: [{ variableName: 'cartId', source: 'body', path: 'cart.id' }],
            },
            {
              name: 'Step 4: Add Product to Cart',
              method: 'POST',
              url: '{{baseUrl}}/cart/{{cartId}}/items',
              headers: { Authorization: 'Bearer {{token}}' },
              body: { productId: '{{productId}}', qty: 1 },
              assertions: [{ type: 'status_code', expected: 200 }],
            },
            {
              name: 'Step 5: Process Payment',
              method: 'POST',
              url: '{{baseUrl}}/payment',
              headers: { Authorization: 'Bearer {{token}}' },
              body: { cartId: '{{cartId}}', amount: 129.99 },
              assertions: [{ type: 'status_code', expected: 200 }],
              extractVariables: [{ variableName: 'paymentId', source: 'body', path: 'payment.id' }],
            },
            {
              name: 'Step 6: Order Confirmation',
              method: 'POST',
              url: '{{baseUrl}}/confirm',
              headers: { Authorization: 'Bearer {{token}}' },
              body: { cartId: '{{cartId}}', paymentId: '{{paymentId}}' },
              assertions: [{ type: 'status_code', expected: 200 }],
            },
          ],
        },
      });

      // Execute Workflow
      const outcome = await executeWorkflow(checkoutWorkflow, {
        db,
        region: 'us-east-1',
        requestFn: mockCheckoutFn,
      });

      // 1. Verify execution halted at Step 5
      expect(outcome.isSuccess).toBe(false);
      expect(outcome.failingStep).toBe(5);
      expect(outcome.failingStepName).toBe('Step 5: Process Payment');
      expect(outcome.run.status).toBe('FAILED');
      expect(outcome.run.failingStep).toBe(5);
      expect(outcome.run.failingStepName).toBe('Step 5: Process Payment');

      // 2. Verify StepResult records: Steps 1-5 executed, Step 6 never attempted
      const stepResults = await db.stepResult.findMany({
        where: { runId: outcome.run.id },
      });
      expect(stepResults).toHaveLength(5);
      expect(stepResults[0].stepIndex).toBe(1);
      expect(stepResults[0].isSuccess).toBe(true);
      expect(stepResults[1].stepIndex).toBe(2);
      expect(stepResults[1].isSuccess).toBe(true);
      expect(stepResults[2].stepIndex).toBe(3);
      expect(stepResults[2].isSuccess).toBe(true);
      expect(stepResults[3].stepIndex).toBe(4);
      expect(stepResults[3].isSuccess).toBe(true);
      expect(stepResults[4].stepIndex).toBe(5);
      expect(stepResults[4].isSuccess).toBe(false);
      expect(stepResults[4].statusCode).toBe(502);

      // 3. DONE WHEN VERIFICATION: An Incident is created and explicitly names step 5!
      const incident = await db.incident.findFirst({
        where: {
          workflowId: checkoutWorkflow.id,
          organizationId: org.id,
        },
      });

      expect(incident).toBeDefined();
      expect(incident.status).toBe('DETECTED');
      // The incident title and summary explicitly name step 5!
      expect(incident.title).toMatch(/step 5/i);
      expect(incident.summary).toMatch(/step 5/i);
      expect(incident.metadata.failingStep).toBe(5);
      expect(incident.metadata.failingStepName).toBe('Step 5: Process Payment');
    });
  });
});
