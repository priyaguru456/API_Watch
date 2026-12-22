import { defineConfig } from 'vitest/config';
import { sharedResolveAlias } from './vitest.unit.config.js';

export default defineConfig({
  resolve: {
    alias: sharedResolveAlias,
  },
  test: {
    name: 'rls',
    globals: true,
    environment: 'node',
    include: ['packages/db/src/__tests__/rls-postgres.test.js'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
