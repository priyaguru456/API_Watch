import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const sharedResolveAlias = {
  '@apiwatch/db': path.resolve(__dirname, 'packages/db/src/index.js'),
  '@apiwatch/shared/schemas': path.resolve(__dirname, 'packages/shared/src/schemas.js'),
  '@apiwatch/shared': path.resolve(__dirname, 'packages/shared/src/index.js'),
  '@apiwatch/vault': path.resolve(__dirname, 'packages/vault/src/index.js'),
  '@apiwatch/ssrf-guard': path.resolve(__dirname, 'packages/ssrf-guard/src/index.js'),
  '@apiwatch/evidence': path.resolve(__dirname, 'packages/evidence/src/index.js'),
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: sharedResolveAlias,
  },
  test: {
    name: 'unit',
    globals: true,
    environment: 'node',
    include: [
      'packages/**/*.{test,spec}.{js,jsx,mjs,cjs,ts}',
      'apps/**/*.{test,spec}.{js,jsx,mjs,cjs,ts}',
      'tests/**/*.{test,spec}.{js,jsx,mjs,cjs,ts}',
    ],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      'tests/e2e/**',
      '**/*.integration.test.{js,mjs,cjs,ts}',
      'packages/db/src/__tests__/rls-postgres.test.js',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: [
        'packages/ssrf-guard/src/**/*.js',
        'packages/vault/src/**/*.js',
        'apps/worker/src/incidents/incident-engine.js',
        'packages/shared/src/assertions.js',
        'apps/worker/src/rollups/**/*.js',
      ],
      exclude: ['**/__tests__/**', '**/*.test.js', '**/*.spec.js'],
      thresholds: {
        'packages/ssrf-guard/src/**/*.js': {
          statements: 89,
          branches: 71,
          functions: 100,
          lines: 89,
        },
        'packages/vault/src/**/*.js': {
          statements: 77,
          branches: 66,
          functions: 60,
          lines: 77,
        },
        'apps/worker/src/incidents/incident-engine.js': {
          statements: 90,
          branches: 63,
          functions: 100,
          lines: 90,
        },
        'packages/shared/src/assertions.js': {
          statements: 71,
          branches: 58,
          functions: 100,
          lines: 71,
        },
        'apps/worker/src/rollups/**/*.js': {
          statements: 72,
          branches: 61,
          functions: 80,
          lines: 72,
        },
      },
    },
  },
});
