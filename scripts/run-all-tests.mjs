import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function runVitestSuite(label, configFile) {
  const reportFile = path.join(os.tmpdir(), `apiwatch-${label}-${Date.now()}.json`);
  console.info(`\n=== Running ${label.toUpperCase()} Tests (${configFile}) ===`);

  const result = spawnSync(
    process.execPath,
    [
      path.resolve('node_modules/vitest/vitest.mjs'),
      'run',
      '--config',
      configFile,
      '--reporter=default',
      '--reporter=json',
      `--outputFile=${reportFile}`,
    ],
    {
      stdio: 'inherit',
      env: process.env,
    }
  );

  let summary = {
    filesPassed: 0,
    filesFailed: 0,
    testsPassed: 0,
    testsFailed: 0,
    testsSkipped: 0,
    testsTotal: 0,
  };

  if (fs.existsSync(reportFile)) {
    try {
      const json = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
      summary = {
        filesPassed: json.numPassedTestSuites ?? 0,
        filesFailed: json.numFailedTestSuites ?? 0,
        testsPassed: json.numPassedTests ?? 0,
        testsFailed: json.numFailedTests ?? 0,
        testsSkipped: (json.numPendingTests ?? 0) + (json.numTodoTests ?? 0),
        testsTotal: json.numTotalTests ?? 0,
      };
    } catch {
      // ignore parse errors
    } finally {
      fs.rmSync(reportFile, { force: true });
    }
  }

  return {
    label,
    exitCode: result.status ?? 1,
    summary,
  };
}

const unitResult = runVitestSuite('unit', 'vitest.unit.config.js');
const integrationResult = runVitestSuite('integration', 'vitest.integration.config.js');

console.info('\n=== Test Summary (Unit vs Integration) ===');
const unitLine = `Unit Tests:        ${unitResult.summary.testsPassed} passed, ${unitResult.summary.testsFailed} failed, ${unitResult.summary.testsSkipped} skipped (${unitResult.summary.filesPassed} passed / ${unitResult.summary.filesFailed} failed suites)`;
const integrationLine = `Integration Tests: ${integrationResult.summary.testsPassed} passed, ${integrationResult.summary.testsFailed} failed, ${integrationResult.summary.testsSkipped} skipped (${integrationResult.summary.filesPassed} passed / ${integrationResult.summary.filesFailed} failed suites)`;

console.info(unitLine);
console.info(integrationLine);

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Test Counts\n- **Unit**: ${unitResult.summary.testsPassed} passed, ${unitResult.summary.testsFailed} failed, ${unitResult.summary.testsSkipped} skipped (${unitResult.summary.filesPassed} files)\n- **Integration**: ${integrationResult.summary.testsPassed} passed, ${integrationResult.summary.testsFailed} failed, ${integrationResult.summary.testsSkipped} skipped (${integrationResult.summary.filesPassed} files)\n`
  );
}

if (unitResult.exitCode !== 0 || integrationResult.exitCode !== 0) {
  process.exit(1);
}
