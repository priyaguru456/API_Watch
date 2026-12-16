/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  packageManager: 'npm',
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.stryker.config.js',
  },
  coverageAnalysis: 'perTest',
  ignoreStatic: true,
  reporters: ['progress', 'clear-text', 'json'],
  jsonReporter: {
    fileName: 'reports/mutation/mutation.json',
  },
  tempDirName: '.stryker-tmp',
  concurrency: 4,
  timeoutMS: 5000,
  ignorePatterns: [
    'node_modules',
    '.git',
    '.stryker-tmp',
    'reports',
    'test-results',
    'playwright-report',
    'tests/e2e',
  ],
};
