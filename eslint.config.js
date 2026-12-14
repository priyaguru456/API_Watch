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
    files: ['apps/worker/**/*.{js,mjs}'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            'Direct fetch is strictly forbidden in worker code. All outbound HTTP monitoring requests must route exclusively through @apiwatch/ssrf-guard safeRequest.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'axios',
              message:
                'Direct axios is strictly forbidden in worker code. All outbound HTTP monitoring requests must route exclusively through @apiwatch/ssrf-guard safeRequest.',
            },
          ],
        },
      ],
    },
  },
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.next/**',
      'packages/db/generated/**',
      'apps/web/dist/**',
    ],
  },
];
