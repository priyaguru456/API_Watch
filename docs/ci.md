# Continuous Integration & Delivery (CI/CD)

APIWatch enforces code quality, formatting, security, test coverage, database migration safety, full-stack E2E, bundle performance budgets, and container image publishing in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). All Node.js jobs use `actions/setup-node@v4` (Node.js 26 / npm 12) with `cache: npm` and `npm ci`.

## Workflow Jobs

| Job                        | Purpose                                                                                                                                                              | Commands / Actions                                                                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lint-and-format`          | Static analysis, promise hygiene, formatting, ESM module resolution, SSRF guard enforcement, and frontend-to-OpenAPI parity                                          | `npm run db:generate`, `npm run lint`, `npm run format:check`, `npm run check:imports`, `npm run check:ssrf`, `npm run check:parity`                                       |
| `security-audit`           | Dependency vulnerability gate (`audit:check` for unmitigated `high` / `critical`) and secret scanning                                                                | `npm run audit:check`, `gitleaks/gitleaks-action@v2`                                                                                                                       |
| `unit-tests`               | Full Vitest unit suite (excludes `tests/e2e/**`) with V8 coverage thresholds on critical modules (`ssrf-guard`, `vault`, `incident-engine`, `assertions`, `rollups`) | `npm run db:generate`, `npm run test:coverage`, property-based Vitest suites                                                                                               |
| `db-migrations-and-rls`    | Applies Prisma migrations to a clean PostgreSQL 16 database, verifies idempotent seeding, checks schema drift, and runs real-Postgres RLS/partition tests            | `npm run db:deploy`, `npm run db:seed`, `npm run db:drift`, `npx vitest run packages/db/src/__tests__/rls-postgres.test.js`                                                |
| `integration-tests`        | Real PostgreSQL 16 + Redis 7 integration suite across queues, rollups, partitions, vault, notifications, and all-table RLS                                           | `npm run test:integration`                                                                                                                                                 |
| `build-and-perf-budget`    | Workspace production build, VitePress docs build, gzipped asset budget gate, Playwright Web E2E + Axe accessibility + Web Vitals, and AI eval                        | `npm run build`, `node scripts/check-perf-budget.js`, `npm run docs:build`, `npm run e2e:install:ci`, `npm run test:e2e:web`, `npm run eval`                               |
| `e2e-lifecycle`            | Boots Postgres + Redis + API + Worker + Web and runs full-stack Playwright lifecycle and authenticated route smoke tests                                             | `npm run e2e:install:ci`, `npm run test:e2e:lifecycle -- tests/e2e/full-lifecycle.spec.js tests/e2e/smoke-all-routes.spec.js tests/e2e/authenticated-routes-smoke.spec.js` |
| `docker-build-and-publish` | Builds all 9 Docker images (`api`, `worker`, `ingest`, `status`, `web`, `browser-probe`, `migrator`, `pgbouncer`, `agent`) and pushes to GHCR on `main`              | `docker/build-push-action@v6` (`ghcr.io/<owner>/<repo>-<service>`)                                                                                                         |

## Local Verification

Before pushing or opening a PR, run the local equivalents:

```bash
npm run db:generate
npm run lint
npm run format:check
npm run check:imports
npm run check:ssrf
npm run check:parity
npm run test:unit
npm run test:coverage
npm run build
node scripts/check-perf-budget.js
npm run docs:build
```

For Playwright E2E tests, install the Chromium browser once locally:

```bash
npm run e2e:install
npm run test:e2e:web
```

For full-stack lifecycle E2E tests (requires PostgreSQL on port 5432 and Redis on port 6380):

```bash
npm run test:e2e:lifecycle
```

## Pre-Commit Hooks

Husky + `lint-staged` automatically run ESLint and Prettier on staged files before every commit.
