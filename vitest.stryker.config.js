import { defineConfig } from 'vitest/config';
import { sharedResolveAlias } from './vitest.unit.config.js';

export default defineConfig({
  resolve: {
    alias: sharedResolveAlias,
  },
  test: {
    name: 'stryker',
    globals: true,
    environment: 'node',
    include: [
      'packages/ssrf-guard/src/__tests__/**/*.test.js',
      'packages/vault/src/__tests__/**/*.test.js',
      'packages/shared/src/__tests__/properties.test.js',
      'apps/worker/src/__tests__/assertions-and-incidents.test.js',
      'apps/worker/src/__tests__/incident-reducer-golden.test.js',
      'apps/worker/src/__tests__/slo-and-burn-rate.test.js',
    ],
  },
});
