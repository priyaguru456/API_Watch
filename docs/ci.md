# Continuous Integration (CI)

APIWatch enforces code quality, formatting, security, test coverage, and bundle performance budgets in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). All Node.js jobs use `actions/setup-node@v4` with `cache: npm` and `npm ci`.

## Required Jobs

| Job                     | Purpose                                                                                                                                                              | Commands / Actions                                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `lint-and-format`       | Static analysis, promise hygiene, formatting, and ESM module resolution                                                                                              | `npm run lint`, `npm run format:check`, `npm run check:imports`                                                             |
| `security-audit`        | Dependency vulnerability gate (`high` / `critical`) and secret scanning                                                                                              | `npm audit --audit-level=high`, `gitleaks/gitleaks-action@v2`                                                               |
| `unit-tests`            | Full Vitest unit suite (excludes `tests/e2e/**`) with V8 coverage thresholds on critical modules (`ssrf-guard`, `vault`, `incident-engine`, `assertions`, `rollups`) | `npm run db:generate`, `npm run test:coverage`                                                                              |
| `build-and-perf-budget` | Workspace production build, gzipped asset budget gate, Playwright E2E + Axe accessibility checks, and AI eval                                                        | `npm run build`, `node scripts/check-perf-budget.js`, `npm run e2e:install`, `npm run test:e2e`, `npm run eval`             |
| `db-migrations-and-rls` | Applies Prisma migrations to a clean PostgreSQL 16 database, verifies idempotent seeding, checks schema drift, and runs real-Postgres RLS/partition tests            | `npm run db:deploy`, `npm run db:seed`, `npm run db:drift`, `npx vitest run packages/db/src/__tests__/rls-postgres.test.js` |

## Local Verification

Before pushing or opening a PR, run the local equivalents:

```bash
npm run lint
npm run format:check
npm run check:imports
npm run test:unit
npm run test:coverage
npm run build
node scripts/check-perf-budget.js
```

For Playwright E2E tests, install the Chromium browser once locally:

```bash
npm run e2e:install
npm run test:e2e
```

## Pre-Commit Hooks

Husky + `lint-staged` automatically run ESLint and Prettier on staged files before every commit.
