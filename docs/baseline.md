# Baseline Measurement Report

Measured on branch `local/ultra-hardening` before hardening changes. All numbers below were obtained by executing the corresponding commands in this session.

## Git & Environment

- **Commit Hash**: `a6d93267d4a08bd275de03c847adc258d7a5d2f4` (`a6d9326`)
- **Branch**: `local/ultra-hardening` (created from `a6d9326`)
- **Git Remotes (`git remote -v`)** _(unchanged)_:
  ```
  origin	https://github.com/priyaguru456/API_Watch.git (fetch)
  origin	https://github.com/priyaguru456/API_Watch.git (push)
  ```
- **Pre-push Safety Hook**: `.git/hooks/pre-push` (untracked) verified via `git hook run pre-push` -> prints `Pushing is disabled for this task` and exits `1`.
- **Dedicated Redis**: Configured on host port `6380` with `apiwatch:` key prefix (`REDIS_URL=redis://localhost:6380`, `REDIS_KEY_PREFIX=apiwatch:`).

## Tool Versions

| Tool    | Version                    |
| ------- | -------------------------- |
| Node.js | `v26.13.1`                 |
| npm     | `12.2.3`                   |
| Git     | `2.48.1.windows.1`         |
| Docker  | `29.9.3` (build `5457199`) |

## Test Counts (Vitest: `npm test`)

Command: `npm test` (`vitest run`, `v3.2.7`)

- **Total Test Files**: 53 (49 passed, 4 failed)
- **Total Tests**: 351 (347 passed, 4 failed)
- **Duration**: 176.60s

### Split: Mock-Based vs Real-Database

| Category                                              | Files | Tests | Passed | Failed | Notes                                                                                                                                                                                     |
| ----------------------------------------------------- | ----: | ----: | -----: | -----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Real-database tests**                               |     0 |     0 |      0 |      0 | No test file connects to a live PostgreSQL database. Even `packages/db/src/__tests__/rls.test.js` uses `createMockPrisma`.                                                                |
| **Mock-DB tests** (`createMockPrisma` / `mock-db.js`) |    39 |   273 |    269 |      4 | Failures: `auth.test.js` (1 timeout), `status-page-and-public.test.js` (1 timeout + 1 latency assertion `1273ms < 1000ms`), `status-app.test.js` (1 latency assertion `2707ms < 2000ms`). |
| **Unit / In-memory tests** (no DB)                    |    13 |    78 |     78 |      0 | Pure unit, schema, crypto, SSRF, evidence, CLI, and env validation tests.                                                                                                                 |
| **Playwright E2E picked up by Vitest**                |     1 |     0 |      0 |      0 | `tests/e2e/dashboard-and-palette.spec.js` failed to load under Vitest (`Playwright Test did not expect test.describe() to be called here`).                                               |

## Lint (`npm run lint`)

Command: `npm run lint` (`eslint .`)

- **Exit Code**: `1`
- **Total Problems**: `124`
- **Errors**: `22`
- **Warnings**: `102`

## Build (`npm run build`)

Command: `npm run build` (`npm run --workspaces --if-present build`)

- **Exit Code**: `0`
- **Built Workspace**: `@apiwatch/web` (`vite build`, `vite v6.4.6`)
- **Duration**: `3m 4s` (`2327 modules transformed`)
- **Artifacts**:
  - `dist/index.html`: `0.50 kB` (gzip `0.34 kB`)
  - `dist/assets/index-Dmo5ZME7.css`: `102.40 kB` (gzip `16.22 kB`)
  - `dist/assets/index-D0ut_fUP.js`: `1,954.77 kB` (gzip `545.75 kB`, chunk size warning > 500 kB)

## Security Audit (`npm audit`)

Command: `npm audit --json`

- **Total Vulnerabilities**: `9`
  - `critical`: `3`
  - `high`: `5`
  - `moderate`: `1`
  - `low`: `0`
  - `info`: `0`
