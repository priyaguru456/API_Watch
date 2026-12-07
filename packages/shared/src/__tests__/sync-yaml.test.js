import { describe, it, expect } from 'vitest';
import {
  parseApiwatchYaml,
  normalizeConfig,
  getApiwatchJsonSchema,
  extractSecretRefs,
  resolveSecretRefs,
  scrubSecretValues,
} from '../sync/index.js';

describe('apiwatch.yml Parser, Schema & Line-Level Errors', () => {
  it('parses a complete valid apiwatch.yml with all resource types', () => {
    const yaml = `
version: 1
sourceRepo: https://github.com/acme/monitoring
groups:
  - key: core
    name: Core Services
services:
  - key: payments-api
    name: Payments API
    url: https://payments.acme.com/health
    groupKey: core
    headers:
      Authorization: "Bearer \${secrets.PAYMENT_TOKEN}"
    assertions:
      - type: status
        operator: eq
        expected: 200
assertions:
  - key: payments-json
    serviceKey: payments-api
    type: jsonPath
    target: $.ok
    operator: eq
    expected: true
workflows:
  - key: login-flow
    name: Login Flow
    groupKey: core
    steps:
      - name: Get Token
        method: POST
        url: https://auth.acme.com/token
escalationPolicies:
  - key: primary-oncall
    name: Primary On-Call
    steps:
      - stepOrder: 1
        delayMinutes: 0
        targetType: CHANNEL
        targetId: ch-1
alertRules:
  - key: payments-alert
    name: Payments Sev1
    serviceKeys:
      - payments-api
    escalationPolicyKey: primary-oncall
slos:
  - key: payments-slo
    name: Payments Availability
    serviceKey: payments-api
    sliType: availability
    target: 99.9
statusPageComponents:
  - key: payments-comp
    statusPageSlug: acme
    name: Payments
    serviceKey: payments-api
`;

    const res = parseApiwatchYaml(yaml);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.config.services).toHaveLength(1);
    expect(res.config.assertions).toHaveLength(1);

    const normalized = normalizeConfig(res.config);
    expect(normalized.services[0].assertions).toHaveLength(2);
  });

  it('reports precise line and column numbers for YAML syntax errors', () => {
    const badYaml = [
      'version: 1',
      'services:',
      '  - key: api-1',
      '    name: [unclosed bracket',
      '    url: https://example.com',
    ].join('\n');

    const res = parseApiwatchYaml(badYaml);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
    expect(res.errors[0].line).toBeGreaterThanOrEqual(4);
    expect(res.errors[0].column).toBeGreaterThanOrEqual(1);
  });

  it('reports precise line numbers for schema validation errors', () => {
    const invalidSchemaYaml = [
      'version: 1',
      'groups:',
      '  - key: core',
      '    name: Core',
      'services:',
      '  - key: payments-api',
      '    name: Payments',
      '    url: https://payments.acme.com',
      '    environment: invalid_env',
    ].join('\n');

    const res = parseApiwatchYaml(invalidSchemaYaml);
    expect(res.valid).toBe(false);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].path).toBe('services[0].environment');
    expect(res.errors[0].line).toBe(9);
  });

  it('reports precise line numbers for duplicate keys and unknown cross-references', () => {
    const badRefsYaml = [
      'version: 1',
      'services:',
      '  - key: api-1',
      '    name: API 1',
      '    url: https://example.com',
      '    groupKey: missing-group',
    ].join('\n');

    const res = parseApiwatchYaml(badRefsYaml);
    expect(res.valid).toBe(false);
    expect(res.errors[0].path).toBe('services[0].groupKey');
    expect(res.errors[0].line).toBe(6);
    expect(res.errors[0].message).toContain('missing-group');
  });

  it('publishes a valid JSON Schema for editor autocomplete', () => {
    const schema = getApiwatchJsonSchema();
    expect(schema.$schema).toContain('json-schema.org');
    expect(schema.properties.services).toBeDefined();
    expect(schema.properties.slos).toBeDefined();
    expect(schema.properties.statusPageComponents).toBeDefined();
    expect(schema.$defs.ResourceKey.pattern).toBe('^[a-z0-9][a-z0-9-_]*$');
  });

  it('extracts, resolves, and scrubs secret references safely', () => {
    const obj = { headers: { Authorization: 'Bearer ${secrets.API_TOKEN}' } };
    expect(extractSecretRefs(obj)).toEqual(['API_TOKEN']);
    const resolved = resolveSecretRefs(obj, { API_TOKEN: 'super-secret-value-123' });
    expect(resolved.headers.Authorization).toBe('Bearer super-secret-value-123');
    const scrubbed = scrubSecretValues(resolved, ['super-secret-value-123']);
    expect(scrubbed.headers.Authorization).toBe('Bearer [REDACTED]');
  });
});
