import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  extractSecretRefs,
  normalizeConfig,
  parseApiwatchYaml,
  resolveJsonPath,
  resolveSecretRefs,
} from '@apiwatch/shared';
import { loadCliConfig, saveCliConfig } from './config.js';
import { createColors, formatPlanDiff, formatValidationErrors } from './formatter.js';

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) {
        flags[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('-')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg.startsWith('-') && arg.length === 2) {
      const key = arg.slice(1);
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { command: positional[0] || 'help', args: positional.slice(1), flags };
}

async function defaultConfirm(promptText, stdin = process.stdin, stdout = process.stdout) {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  return new Promise((resolve) => {
    rl.question(promptText, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'yes');
    });
  });
}

function collectEnvSecrets(secretNames, env = process.env) {
  const secrets = {};
  for (const name of secretNames) {
    if (Object.prototype.hasOwnProperty.call(env, name) && env[name] !== undefined) {
      secrets[name] = env[name];
    }
  }
  return secrets;
}

function evaluateAssertion(assertion, { status, latencyMs, headers, bodyText, bodyJson }) {
  const op = assertion.operator || 'eq';
  const compare = (actual, expected) => {
    switch (op) {
      case 'eq':
        return actual === expected;
      case 'neq':
        return actual !== expected;
      case 'gt':
        return Number(actual) > Number(expected);
      case 'gte':
        return Number(actual) >= Number(expected);
      case 'lt':
        return Number(actual) < Number(expected);
      case 'lte':
        return Number(actual) <= Number(expected);
      case 'contains':
        return String(actual ?? '').includes(String(expected ?? ''));
      case 'matches':
        return new RegExp(String(expected ?? '')).test(String(actual ?? ''));
      case 'exists':
        return actual !== undefined && actual !== null;
      default:
        return false;
    }
  };

  switch (assertion.type) {
    case 'status':
      return compare(status, assertion.expected);
    case 'latency':
      return compare(latencyMs, assertion.expected);
    case 'header': {
      const target = String(assertion.target || '').toLowerCase();
      const actual = headers.get ? headers.get(target) : headers[target];
      return compare(actual, assertion.expected);
    }
    case 'bodyContains':
      return String(bodyText || '').includes(String(assertion.expected ?? ''));
    case 'jsonPath': {
      if (!bodyJson || typeof bodyJson !== 'object') return false;
      const actual = resolveJsonPath(bodyJson, assertion.target);
      return compare(actual, assertion.expected);
    }
    default:
      return true;
  }
}

async function apiRequest(fetchFn, cliConfig, endpoint, { method = 'GET', body, accept } = {}) {
  if (!cliConfig.apiKey) {
    throw new Error(
      'Not authenticated. Run `apiwatch login --api-key <key>` or set APIWATCH_API_KEY.'
    );
  }
  const url = `${cliConfig.apiUrl}${endpoint}`;
  const headers = {
    'X-API-Key': cliConfig.apiKey,
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(accept ? { Accept: accept } : {}),
  };
  const res = await fetchFn(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const contentType = res.headers?.get?.('content-type') || '';
  const payload =
    contentType.includes('application/json') || contentType.includes('application/problem+json')
      ? await res.json()
      : await res.text();

  if (!res.ok) {
    const msg =
      typeof payload === 'object'
        ? payload.detail || payload.title || payload.message || `HTTP ${res.status}`
        : String(payload || `HTTP ${res.status}`);
    const err = new Error(msg);
    err.status = res.status;
    err.payload = payload;
    throw err;
  }
  return payload;
}

/**
 * Runs the `apiwatch` CLI with injectable I/O and fetch for testability.
 * @returns {Promise<number>} exit code
 */
export async function runCli(argv, io = {}) {
  const fetchFn = io.fetchFn || globalThis.fetch;
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const env = io.env || process.env;
  const cwd = io.cwd || process.cwd();
  const confirmFn =
    io.confirmFn || ((msg) => defaultConfirm(msg, io.stdin || process.stdin, stdout));

  const { command, args, flags } = parseArgs(argv);
  const jsonMode = Boolean(flags.json);
  const useColor = !flags['no-color'] && !env.NO_COLOR && !jsonMode;
  const c = createColors(useColor);

  const writeOut = (text) => stdout.write(`${text}\n`);
  const writeErr = (text) => stderr.write(`${text}\n`);

  const readYamlFile = (fileArg) => {
    const filePath = path.resolve(cwd, fileArg || flags.file || flags.f || 'apiwatch.yml');
    if (!fs.existsSync(filePath)) {
      throw new Error(`Config file not found: ${filePath}`);
    }
    return { filePath, yamlText: fs.readFileSync(filePath, 'utf8') };
  };

  try {
    if (command === 'help' || flags.help || flags.h) {
      writeOut(
        [
          'Usage: apiwatch <command> [options]',
          '',
          'Commands:',
          '  login --api-key <key> [--url <url>]     Save API key & endpoint',
          '  validate [file]                         Validate apiwatch.yml locally',
          '  plan [file] [--prune]                   Show dry-run plan diff',
          '  apply [file] [--prune] [--yes]          Apply configuration to APIWatch',
          '  export [-o file]                        Export live config as YAML',
          '  run-once [file]                         Execute service checks locally',
          '  deploy-marker --service <k> --version <v>  Record a deployment event',
          '  gate <service> [--env prod]             Check deploy gate (0=ALLOW, 10=WARN, 20=BLOCK)',
          '',
          'Global Options:',
          '  --json          Output structured JSON',
          '  --no-color      Disable ANSI colors',
        ].join('\n')
      );
      return 0;
    }

    if (command === 'login') {
      const apiKey = flags['api-key'] || flags.k;
      const apiUrl = flags.url || flags.u;
      if (!apiKey || typeof apiKey !== 'string') {
        writeErr('Missing --api-key <key>');
        return 1;
      }
      const savedPath = saveCliConfig({ apiKey, apiUrl }, env);
      if (jsonMode) {
        writeOut(JSON.stringify({ authenticated: true, configPath: savedPath }));
      } else {
        writeOut(c.green(`Authenticated. Credentials saved to ${savedPath}`));
      }
      return 0;
    }

    if (command === 'validate') {
      const { filePath, yamlText } = readYamlFile(args[0]);
      const result = parseApiwatchYaml(yamlText);
      if (!result.valid) {
        if (jsonMode) {
          writeOut(JSON.stringify({ valid: false, errors: result.errors }, null, 2));
        } else {
          writeErr(
            formatValidationErrors(path.basename(filePath), result.errors, { color: useColor })
          );
        }
        return 1;
      }
      if (jsonMode) {
        writeOut(JSON.stringify({ valid: true, errors: [] }));
      } else {
        writeOut(c.green(`Valid configuration: ${path.basename(filePath)}`));
      }
      return 0;
    }

    if (command === 'plan') {
      const { filePath, yamlText } = readYamlFile(args[0]);
      const parsed = parseApiwatchYaml(yamlText);
      if (!parsed.valid) {
        if (jsonMode) {
          writeOut(JSON.stringify({ valid: false, errors: parsed.errors }, null, 2));
        } else {
          writeErr(
            formatValidationErrors(path.basename(filePath), parsed.errors, { color: useColor })
          );
        }
        return 1;
      }

      const cliConfig = loadCliConfig(env);
      const secretNames = extractSecretRefs(parsed.config);
      const secrets = collectEnvSecrets(secretNames, env);
      const res = await apiRequest(fetchFn, cliConfig, '/sync/plan', {
        method: 'POST',
        body: { yaml: yamlText, prune: Boolean(flags.prune), secrets },
      });

      const plan = res.data;
      if (jsonMode) {
        writeOut(JSON.stringify(plan, null, 2));
      } else {
        writeOut(formatPlanDiff(plan, { color: useColor }));
      }
      if (flags['detailed-exitcode'] && plan.hasChanges) {
        return 2;
      }
      return 0;
    }

    if (command === 'apply') {
      const { filePath, yamlText } = readYamlFile(args[0]);
      const parsed = parseApiwatchYaml(yamlText);
      if (!parsed.valid) {
        if (jsonMode) {
          writeOut(JSON.stringify({ valid: false, errors: parsed.errors }, null, 2));
        } else {
          writeErr(
            formatValidationErrors(path.basename(filePath), parsed.errors, { color: useColor })
          );
        }
        return 1;
      }

      const prune = Boolean(flags.prune);
      const autoApprove = Boolean(flags.yes || flags.y || flags['auto-approve']);
      if (prune && !autoApprove) {
        const confirmed = await confirmFn(
          'WARNING: --prune will delete code-managed resources not present in YAML. Type "yes" to confirm: '
        );
        if (!confirmed) {
          if (jsonMode) {
            writeOut(JSON.stringify({ applied: false, aborted: true }));
          } else {
            writeErr(c.yellow('Apply aborted by user.'));
          }
          return 1;
        }
      }

      const cliConfig = loadCliConfig(env);
      const secretNames = extractSecretRefs(parsed.config);
      const secrets = collectEnvSecrets(secretNames, env);
      const res = await apiRequest(fetchFn, cliConfig, '/sync/apply', {
        method: 'POST',
        body: {
          yaml: yamlText,
          prune,
          sourceRepo: flags['source-repo'] || parsed.config.sourceRepo || undefined,
          secrets,
        },
      });

      if (jsonMode) {
        writeOut(JSON.stringify(res.data, null, 2));
      } else {
        writeOut(formatPlanDiff(res.data, { color: useColor }));
        writeOut(c.green('Apply completed successfully.'));
      }
      return 0;
    }

    if (command === 'export') {
      const cliConfig = loadCliConfig(env);
      if (jsonMode) {
        const res = await apiRequest(fetchFn, cliConfig, '/sync/export?format=json', {
          accept: 'application/json',
        });
        writeOut(JSON.stringify(res.data, null, 2));
      } else {
        const yamlText = await apiRequest(fetchFn, cliConfig, '/sync/export', {
          accept: 'text/yaml',
        });
        const outFile = flags.o || flags.out;
        if (outFile && typeof outFile === 'string') {
          fs.writeFileSync(path.resolve(cwd, outFile), yamlText, 'utf8');
          writeOut(c.green(`Exported configuration to ${outFile}`));
        } else {
          stdout.write(yamlText);
        }
      }
      return 0;
    }

    if (command === 'run-once') {
      const { filePath, yamlText } = readYamlFile(args[0]);
      const parsed = parseApiwatchYaml(yamlText);
      if (!parsed.valid) {
        if (jsonMode) {
          writeOut(JSON.stringify({ valid: false, errors: parsed.errors }, null, 2));
        } else {
          writeErr(
            formatValidationErrors(path.basename(filePath), parsed.errors, { color: useColor })
          );
        }
        return 1;
      }

      const normalized = normalizeConfig(parsed.config);
      const secretNames = extractSecretRefs(normalized);
      const envSecrets = collectEnvSecrets(secretNames, env);

      const results = [];
      let allPassed = true;

      for (const svc of normalized.services) {
        const resolvedUrl = resolveSecretRefs(svc.url, envSecrets, { strict: false });
        const resolvedHeaders = svc.headers
          ? resolveSecretRefs(svc.headers, envSecrets, { strict: false })
          : {};
        const start = Date.now();
        let status = 0;
        let passed = false;
        let error = null;
        const assertionResults = [];

        try {
          const response = await fetchFn(resolvedUrl, {
            method: svc.method || 'GET',
            headers: resolvedHeaders,
          });
          const latencyMs = Date.now() - start;
          status = response.status;
          const bodyText = typeof response.text === 'function' ? await response.text() : '';
          let bodyJson = null;
          try {
            bodyJson = JSON.parse(bodyText);
          } catch {
            bodyJson = null;
          }

          passed = status === (svc.expectedStatus ?? 200);
          for (const a of svc.assertions || []) {
            const ok = evaluateAssertion(a, {
              status,
              latencyMs,
              headers: response.headers || {},
              bodyText,
              bodyJson,
            });
            assertionResults.push({ type: a.type, passed: ok });
            if (!ok) passed = false;
          }

          if (!passed) allPassed = false;
          results.push({
            key: svc.key,
            name: svc.name,
            status,
            latencyMs,
            passed,
            assertionResults,
          });
        } catch (err) {
          allPassed = false;
          error = err.message;
          results.push({
            key: svc.key,
            name: svc.name,
            status: 0,
            latencyMs: Date.now() - start,
            passed: false,
            error,
          });
        }
      }

      if (jsonMode) {
        writeOut(JSON.stringify({ passed: allPassed, results }, null, 2));
      } else {
        for (const r of results) {
          const tag = r.passed ? c.green('PASS') : c.red('FAIL');
          const detail = r.error ? r.error : `HTTP ${r.status} (${r.latencyMs}ms)`;
          writeOut(`${tag} ${r.key} (${r.name}) — ${detail}`);
        }
      }
      return allPassed ? 0 : 1;
    }

    if (command === 'deploy-marker') {
      const service = flags.service || flags.s;
      const version = flags.version || flags.v;
      const environment = flags.env || flags.e || 'prod';
      const commitSha = flags.commit || flags.c || undefined;
      const status = flags.status || 'SUCCEEDED';

      if (!version || typeof version !== 'string') {
        writeErr('Missing --version <version>');
        return 1;
      }

      const cliConfig = loadCliConfig(env);
      const isUuid = typeof service === 'string' && /^[0-9a-f-]{36}$/i.test(service);
      let serviceId = isUuid ? service : undefined;

      if (service && !isUuid) {
        const servicesRes = await apiRequest(fetchFn, cliConfig, '/services?limit=100');
        const match = (servicesRes.data || []).find(
          (s) => s.syncKey === service || s.name === service || s.id === service
        );
        if (match) serviceId = match.id;
      }

      const res = await apiRequest(fetchFn, cliConfig, '/deployments', {
        method: 'POST',
        body: {
          serviceId: serviceId || null,
          environment,
          version,
          commitSha,
          status,
        },
      });

      if (jsonMode) {
        writeOut(JSON.stringify(res.data, null, 2));
      } else {
        writeOut(c.green(`Deployment marker recorded: ${version} (${environment})`));
      }
      return 0;
    }

    if (command === 'gate') {
      const service = args[0] || flags.service || flags.s;
      const environment = flags.env || flags.e || flags.environment || 'prod';

      if (!service || typeof service !== 'string') {
        writeErr('Missing <service> argument (e.g. `apiwatch gate payments-api --env prod`)');
        return 1;
      }

      const cliConfig = loadCliConfig(env);
      const query = `service=${encodeURIComponent(service)}&environment=${encodeURIComponent(environment)}`;
      const res = await apiRequest(fetchFn, cliConfig, `/deploy-gate?${query}`);
      const verdict = res.data || res;
      const decision = String(verdict.decision || 'BLOCK').toUpperCase();

      if (jsonMode) {
        writeOut(JSON.stringify(verdict, null, 2));
      } else {
        const badge =
          decision === 'ALLOW'
            ? c.green('ALLOW')
            : decision === 'WARN'
              ? c.yellow('WARN')
              : c.red('BLOCK');
        const flagsNote = [
          verdict.dryRun ? 'dry-run' : null,
          verdict.overridden ? 'overridden' : null,
        ]
          .filter(Boolean)
          .join(', ');
        writeOut(
          `Deploy Gate [${badge}] for ${verdict.service?.name || service} (${verdict.environment || environment})${flagsNote ? ` (${flagsNote})` : ''}`
        );
        if (Array.isArray(verdict.reasons) && verdict.reasons.length > 0) {
          for (const r of verdict.reasons) {
            writeOut(`  - [${r.action}] ${r.code}: ${r.message}`);
          }
        } else {
          writeOut('  - All reliability checks passed.');
        }
        if (verdict.proof?.signature) {
          writeOut(
            `  Proof: ${verdict.proof.signature.slice(0, 16)}... (expires ${verdict.proof.expiresAt})`
          );
        }
      }

      if (decision === 'ALLOW') return 0;
      if (decision === 'WARN') return 10;
      return 20;
    }

    writeErr(`Unknown command: ${command}`);
    return 1;
  } catch (err) {
    if (jsonMode) {
      writeOut(
        JSON.stringify({ error: err.message, details: err.payload?.details || undefined }, null, 2)
      );
    } else {
      writeErr(c.red(`Error: ${err.message}`));
    }
    return 1;
  }
}
