import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCli } from '../cli.js';

function createMemoryStreams() {
  let out = '';
  let err = '';
  return {
    stdout: { write: (s) => (out += s) },
    stderr: { write: (s) => (err += s) },
    getOut: () => out,
    getErr: () => err,
  };
}

describe('packages/cli (apiwatch)', () => {
  it('login saves API key and URL to config file', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apiwatch-cli-'));
    const configPath = path.join(tmpDir, 'config.json');
    const io = createMemoryStreams();

    const code = await runCli(
      ['login', '--api-key', 'aw_test_12345', '--url', 'https://api.test.local/v1', '--json'],
      { ...io, env: { APIWATCH_CONFIG_PATH: configPath } }
    );

    expect(code).toBe(0);
    const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    expect(saved.apiKey).toBe('aw_test_12345');
    expect(saved.apiUrl).toBe('https://api.test.local/v1');
  });

  it('validate returns 0 on valid YAML and 1 with line numbers on invalid YAML', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apiwatch-val-'));
    const validFile = path.join(tmpDir, 'valid.yml');
    const invalidFile = path.join(tmpDir, 'invalid.yml');

    fs.writeFileSync(
      validFile,
      'version: 1\nservices:\n  - key: svc-1\n    name: Svc 1\n    url: https://example.com\n'
    );
    fs.writeFileSync(
      invalidFile,
      'version: 1\nservices:\n  - key: svc-1\n    name: Svc 1\n    url: https://example.com\n    environment: bogus\n'
    );

    const io1 = createMemoryStreams();
    const code1 = await runCli(['validate', validFile, '--no-color'], { ...io1, cwd: tmpDir });
    expect(code1).toBe(0);
    expect(io1.getOut()).toContain('Valid configuration');

    const io2 = createMemoryStreams();
    const code2 = await runCli(['validate', invalidFile, '--no-color'], { ...io2, cwd: tmpDir });
    expect(code2).toBe(1);
    expect(io2.getErr()).toContain(':6:');
    expect(io2.getErr()).toContain('services[0].environment');
  });

  it('apply --prune requires explicit confirmation unless --auto-approve is passed', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apiwatch-prune-'));
    const cfgFile = path.join(tmpDir, 'apiwatch.yml');
    fs.writeFileSync(cfgFile, 'version: 1\nservices: []\n');

    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        data: {
          applied: true,
          summary: { create: 0, update: 0, delete: 1, unchanged: 0 },
          changes: {},
        },
      }),
    });

    // Declined confirmation -> aborts with exit code 1 and never calls API
    const ioDecline = createMemoryStreams();
    const codeDecline = await runCli(['apply', cfgFile, '--prune', '--no-color'], {
      ...ioDecline,
      cwd: tmpDir,
      env: { APIWATCH_API_KEY: 'aw_test', APIWATCH_URL: 'http://localhost:3001/v1' },
      confirmFn: async () => false,
      fetchFn,
    });
    expect(codeDecline).toBe(1);
    expect(fetchFn).not.toHaveBeenCalled();

    // Confirmed -> calls API
    const ioConfirm = createMemoryStreams();
    const codeConfirm = await runCli(['apply', cfgFile, '--prune', '--no-color'], {
      ...ioConfirm,
      cwd: tmpDir,
      env: { APIWATCH_API_KEY: 'aw_test', APIWATCH_URL: 'http://localhost:3001/v1' },
      confirmFn: async () => true,
      fetchFn,
    });
    expect(codeConfirm).toBe(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('run-once executes checks locally, resolves env secrets, and exits non-zero on failure', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apiwatch-run-'));
    const cfgFile = path.join(tmpDir, 'apiwatch.yml');
    fs.writeFileSync(
      cfgFile,
      [
        'version: 1',
        'services:',
        '  - key: health',
        '    name: Health Check',
        '    url: https://api.example.com/health',
        '    headers:',
        '      Authorization: "Bearer ${secrets.MY_TOKEN}"',
        '    expectedStatus: 200',
        '    assertions:',
        '      - type: jsonPath',
        '        target: $.status',
        '        operator: eq',
        '        expected: ok',
      ].join('\n')
    );

    const fetchPass = vi.fn().mockResolvedValue({
      status: 200,
      headers: new Map(),
      text: async () => JSON.stringify({ status: 'ok' }),
    });

    const ioPass = createMemoryStreams();
    const codePass = await runCli(['run-once', cfgFile, '--json'], {
      ...ioPass,
      cwd: tmpDir,
      env: { MY_TOKEN: 'secret-abc' },
      fetchFn: fetchPass,
    });
    expect(codePass).toBe(0);
    expect(fetchPass).toHaveBeenCalledWith(
      'https://api.example.com/health',
      expect.objectContaining({
        headers: { Authorization: 'Bearer secret-abc' },
      })
    );

    const fetchFail = vi.fn().mockResolvedValue({
      status: 503,
      headers: new Map(),
      text: async () => JSON.stringify({ status: 'down' }),
    });
    const ioFail = createMemoryStreams();
    const codeFail = await runCli(['run-once', cfgFile, '--no-color'], {
      ...ioFail,
      cwd: tmpDir,
      env: { MY_TOKEN: 'secret-abc' },
      fetchFn: fetchFail,
    });
    expect(codeFail).toBe(1);
    expect(ioFail.getOut()).toContain('FAIL');
  });

  it('plan --detailed-exitcode exits 2 when changes exist, and deploy-marker posts deployment', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apiwatch-plan-'));
    const cfgFile = path.join(tmpDir, 'apiwatch.yml');
    fs.writeFileSync(cfgFile, 'version: 1\nservices: []\n');

    const fetchFn = vi.fn(async (url) => {
      if (url.endsWith('/sync/plan')) {
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => ({
            data: {
              hasChanges: true,
              summary: { create: 1, update: 0, delete: 0, unchanged: 0 },
              changes: {
                services: [{ action: 'create', key: 'svc-1', name: 'Svc 1', diffs: [] }],
              },
            },
          }),
        };
      }
      if (url.includes('/services')) {
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => ({ data: [{ id: 'svc-uuid-1', syncKey: 'svc-1', name: 'Svc 1' }] }),
        };
      }
      if (url.endsWith('/deployments')) {
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => ({ data: { id: 'dep-1', version: 'v1.2.3' } }),
        };
      }
      return {
        ok: false,
        status: 404,
        headers: { get: () => 'application/json' },
        json: async () => ({}),
      };
    });

    const ioPlan = createMemoryStreams();
    const planCode = await runCli(['plan', cfgFile, '--detailed-exitcode', '--no-color'], {
      ...ioPlan,
      cwd: tmpDir,
      env: { APIWATCH_API_KEY: 'aw_test', APIWATCH_URL: 'http://localhost:3001/v1' },
      fetchFn,
    });
    expect(planCode).toBe(2);
    expect(ioPlan.getOut()).toContain('1 to create');

    const ioDep = createMemoryStreams();
    const depCode = await runCli(
      ['deploy-marker', '--service', 'svc-1', '--version', 'v1.2.3', '--env', 'prod', '--json'],
      {
        ...ioDep,
        cwd: tmpDir,
        env: { APIWATCH_API_KEY: 'aw_test', APIWATCH_URL: 'http://localhost:3001/v1' },
        fetchFn,
      }
    );
    expect(depCode).toBe(0);
    expect(JSON.parse(ioDep.getOut()).version).toBe('v1.2.3');
  });

  it('gate exits 0 for ALLOW, 10 for WARN, 20 for BLOCK, and supports --json', async () => {
    const mockGate = (decision, reasons = []) =>
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          data: {
            service: { id: 'svc-1', name: 'payments-api' },
            environment: 'prod',
            decision,
            reasons,
            proof: { signature: 'abc123', expiresAt: '2026-12-15T00:00:00.000Z' },
          },
        }),
      }));

    const baseEnv = { APIWATCH_API_KEY: 'aw_test', APIWATCH_URL: 'http://localhost:3001/v1' };

    const ioAllow = createMemoryStreams();
    const allowCode = await runCli(['gate', 'payments-api', '--env', 'prod', '--no-color'], {
      ...ioAllow,
      env: baseEnv,
      fetchFn: mockGate('ALLOW'),
    });
    expect(allowCode).toBe(0);
    expect(ioAllow.getOut()).toContain('ALLOW');

    const ioWarn = createMemoryStreams();
    const warnCode = await runCli(['gate', 'payments-api', '--env', 'prod', '--no-color'], {
      ...ioWarn,
      env: baseEnv,
      fetchFn: mockGate('WARN', [
        { code: 'MAINTENANCE_WINDOW', action: 'WARN', message: 'Planned maintenance' },
      ]),
    });
    expect(warnCode).toBe(10);
    expect(ioWarn.getOut()).toContain('MAINTENANCE_WINDOW');

    const ioBlock = createMemoryStreams();
    const blockCode = await runCli(['gate', 'payments-api', '--env', 'prod', '--json'], {
      ...ioBlock,
      env: baseEnv,
      fetchFn: mockGate('BLOCK', [
        { code: 'LOW_ERROR_BUDGET', action: 'BLOCK', message: 'Budget exhausted' },
      ]),
    });
    expect(blockCode).toBe(20);
    expect(JSON.parse(ioBlock.getOut()).decision).toBe('BLOCK');
  });
});
