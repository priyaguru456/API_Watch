import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@apiwatch/db': path.resolve(__dirname, 'packages/db/src/index.js'),
      '@apiwatch/shared': path.resolve(__dirname, 'packages/shared/src/index.js'),
      '@apiwatch/vault': path.resolve(__dirname, 'packages/vault/src/index.js'),
      '@apiwatch/ssrf-guard': path.resolve(__dirname, 'packages/ssrf-guard/src/index.js'),
      '@apiwatch/evidence': path.resolve(__dirname, 'packages/evidence/src/index.js'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: [
      'packages/**/*.{test,spec}.{js,mjs,cjs,ts}',
      'apps/**/*.{test,spec}.{js,mjs,cjs,ts}',
      'tests/**/*.{test,spec}.{js,mjs,cjs,ts}',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
  },
});
