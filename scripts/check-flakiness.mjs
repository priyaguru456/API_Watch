import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = { runs: 3, config: 'vitest.unit.config.js' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--runs' && argv[i + 1]) {
      args.runs = Math.max(2, Number.parseInt(argv[i + 1], 10) || 3);
      i++;
    } else if (argv[i] === '--config' && argv[i + 1]) {
      args.config = argv[i + 1];
      i++;
    }
  }
  return args;
}

function loadQuarantine() {
  const qPath = path.join(rootDir, 'tests', 'quarantine.json');
  if (!fs.existsSync(qPath)) return [];
  const data = JSON.parse(fs.readFileSync(qPath, 'utf8'));
  return Array.isArray(data) ? data : [];
}

function runVitestJson(configPath, runIndex) {
  const tmpJson = path.join(rootDir, 'reports', `flakiness-run-${runIndex}.json`);
  fs.mkdirSync(path.dirname(tmpJson), { recursive: true });
  const vitestBin = path.join(rootDir, 'node_modules', 'vitest', 'vitest.mjs');

  try {
    execFileSync(
      process.execPath,
      [vitestBin, 'run', '--config', configPath, '--reporter=json', `--outputFile=${tmpJson}`],
      { cwd: rootDir, stdio: 'pipe' }
    );
  } catch {
    // Vitest exits non-zero if a test fails, but still writes the JSON report
  }

  if (!fs.existsSync(tmpJson)) {
    throw new Error(`Vitest JSON report not generated at ${tmpJson}`);
  }
  return JSON.parse(fs.readFileSync(tmpJson, 'utf8'));
}

function main() {
  const { runs, config } = parseArgs(process.argv.slice(2));
  const quarantine = loadQuarantine();
  const now = Date.now();

  const expiredQuarantines = [];
  const activeQuarantineMap = new Map();

  for (const entry of quarantine) {
    if (!entry.testName || !entry.reason || !entry.expiresAt) {
      expiredQuarantines.push({
        ...entry,
        error: 'Quarantine entry missing testName, reason, or expiresAt',
      });
      continue;
    }
    const expMs = Date.parse(entry.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= now) {
      expiredQuarantines.push({ ...entry, error: 'Quarantine expired' });
    } else {
      activeQuarantineMap.set(entry.testName, entry);
    }
  }

  const history = new Map();

  for (let i = 1; i <= runs; i++) {
    console.info(`[flakiness] Running ${config} (${i}/${runs})...`);
    const report = runVitestJson(config, i);
    for (const suite of report.testResults || []) {
      for (const t of suite.assertionResults || []) {
        const key = `${suite.name} :: ${t.fullName}`;
        if (!history.has(key)) history.set(key, []);
        history.get(key).push(t.status);
      }
    }
  }

  const flaky = [];
  const consistentlyFailing = [];

  for (const [testName, statuses] of history.entries()) {
    const unique = new Set(statuses);
    if (unique.size > 1) {
      const q = activeQuarantineMap.get(testName);
      flaky.push({
        testName,
        statuses,
        quarantined: Boolean(q),
        reason: q?.reason || null,
        expiresAt: q?.expiresAt || null,
      });
    } else if (statuses[0] === 'failed') {
      consistentlyFailing.push(testName);
    }
  }

  const unquarantinedFlaky = flaky.filter((f) => !f.quarantined);
  const summary = {
    config,
    runs,
    totalTestsTracked: history.size,
    flakyCount: flaky.length,
    unquarantinedFlakyCount: unquarantinedFlaky.length,
    consistentlyFailingCount: consistentlyFailing.length,
    expiredQuarantinesCount: expiredQuarantines.length,
    flaky,
    expiredQuarantines,
  };

  console.info(JSON.stringify(summary, null, 2));

  if (unquarantinedFlaky.length > 0 || expiredQuarantines.length > 0) {
    console.error('Flakiness check failed: unquarantined flaky tests or expired quarantines.');
    process.exit(1);
  }
  console.info('Flakiness check passed: 0 unquarantined flaky tests.');
}

main();
