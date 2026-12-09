import { defineConfig } from 'vitest/config';
import { sharedResolveAlias } from './vitest.unit.config.js';

export default defineConfig({
  resolve: {
    alias: sharedResolveAlias,
  },
  test: {
    name: 'integration',
    globals: true,
    environment: 'node',
    globalSetup: ['./tests/integration/global-setup.js'],
    include: [
      'packages/**/*.integration.test.{js,mjs,cjs,ts}',
      'apps/**/*.integration.test.{js,mjs,cjs,ts}',
      'tests/integration/**/*.integration.test.{js,mjs,cjs,ts}',
      'packages/db/src/__tests__/rls-postgres.test.js',
    ],
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/e2e/**'],
    testTimeout: 60000,
    hookTimeout: 60000,
    pool: 'forks',
  },
});
