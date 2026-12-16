import js from '@eslint/js';
import importPlugin from 'eslint-plugin-import';
import promisePlugin from 'eslint-plugin-promise';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    plugins: {
      import: importPlugin,
      promise: promisePlugin,
    },
    settings: {
      'import/resolver': {
        node: {
          extensions: ['.js', '.mjs', '.jsx'],
          moduleDirectory: ['node_modules', 'apps/web/node_modules'],
        },
      },
    },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.es2024,
      },
    },
    rules: {
      'import/named': 'error',
      'import/no-unresolved': [
        'error',
        {
          // @tailwindcss/vite and @apiwatch/shared/* use package.json exports subpaths, which eslint-plugin-import's node resolver does not resolve
          ignore: [
            '^node:',
            '^playwright',
            '^@playwright/',
            '^vitest',
            '^k6',
            '^@tailwindcss/vite',
            '^@apiwatch/shared/',
          ],
        },
      ],
      'no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    },
  },
  {
    files: ['apps/web/**/*.{js,jsx}'],
    languageOptions: {
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      'no-unused-vars': 'off', // JSX React components frequently import React/components
      'promise/catch-or-return': ['error', { allowFinally: true }],
      'promise/always-return': 'warn',
      'promise/no-return-wrap': 'error',
      'promise/param-names': 'error',
      'promise/no-new-statics': 'error',
      'promise/no-return-in-finally': 'error',
    },
  },
  {
    files: ['apps/api/**/*.{js,mjs}'],
    rules: {
      'promise/catch-or-return': ['error', { allowFinally: true }],
      'promise/always-return': 'warn',
      'promise/no-return-wrap': 'error',
      'promise/param-names': 'error',
      'promise/no-new-statics': 'error',
      'promise/no-return-in-finally': 'error',
    },
  },
  {
    files: ['tests/e2e/**/*.{js,mjs}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  {
    files: [
      'apps/api/src/**/*.{js,mjs}',
      'apps/worker/src/**/*.{js,mjs}',
      'apps/ingest/src/**/*.{js,mjs}',
      'apps/status/src/**/*.{js,mjs}',
      'packages/!(ssrf-guard|client)/src/**/*.{js,mjs}',
    ],
    ignores: ['**/__tests__/**', '**/*.test.{js,mjs}', '**/*.spec.{js,mjs}'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            'Direct fetch is strictly forbidden outside @apiwatch/ssrf-guard. Route all outbound HTTP requests through safeFetch/safeRequest.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'axios',
              message: 'Direct axios is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'got',
              message: 'Direct got is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'node-fetch',
              message: 'Direct node-fetch is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'undici',
              message: 'Direct undici is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'node:net',
              message: 'Direct node:net is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'net',
              message: 'Direct net is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'node:dns',
              message: 'Direct node:dns is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'node:dns/promises',
              message: 'Direct node:dns/promises is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'dns',
              message: 'Direct dns is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'node:tls',
              message: 'Direct node:tls is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'tls',
              message: 'Direct tls is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'node:https',
              message: 'Direct node:https is forbidden outside @apiwatch/ssrf-guard.',
            },
            {
              name: 'https',
              message: 'Direct https is forbidden outside @apiwatch/ssrf-guard.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'http',
          property: 'request',
          message: 'Direct http.request is forbidden outside @apiwatch/ssrf-guard.',
        },
        {
          object: 'http',
          property: 'get',
          message: 'Direct http.get is forbidden outside @apiwatch/ssrf-guard.',
        },
        {
          object: 'https',
          property: 'request',
          message: 'Direct https.request is forbidden outside @apiwatch/ssrf-guard.',
        },
        {
          object: 'https',
          property: 'get',
          message: 'Direct https.get is forbidden outside @apiwatch/ssrf-guard.',
        },
      ],
    },
  },
  {
    files: ['tests/load/k6-*.js'],
    languageOptions: {
      globals: {
        __ENV: 'readonly',
        __VU: 'readonly',
        __ITER: 'readonly',
      },
    },
  },
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.next/**',
      '**/.stryker-tmp/**',
      'packages/db/generated/**',
      'apps/web/dist/**',
    ],
  },
];
