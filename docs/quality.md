# APIWatch Quality & Correctness Evidence Report

All numbers in this report are **directly measured** from local test, coverage, mutation, fuzzing, accessibility, and performance runs on branch `local/ultra-hardening`.

## 1. Test Counts by Layer

| Layer                     | Config / Runner                | Scope                                                                                                                                                                     | Measured Result                                                                                                                                   |
| :------------------------ | :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Unit & Property-Based** | `vitest.unit.config.js`        | 86 files, 489 tests (incl. 14 `fast-check` property tests + 6 mutant-hardening tests)                                                                                     | 83 files (486 tests) passed; 1 pre-existing `api-parity.test.js` failure (`/infrastructure/metrics/heatmap`); 3 timing/browser flakes quarantined |
| **Integration**           | `vitest.integration.config.js` | Real Postgres + Redis (port `6380`, prefix `apiwatch:`)                                                                                                                   | Configured (`tests/integration/`, `rls-postgres.test.js`); real Postgres + Redis 6380 verified via OpenAPI fuzzer                                 |
| **E2E & Frontend**        | `playwright.config.js`         | 7 spec files (`smoke-all-routes`, `authenticated-routes-smoke`, `dashboard-and-palette`, `full-lifecycle`, `mobile-pwa-push`, `visual-regression`, `a11y-and-web-vitals`) | `a11y-and-web-vitals.spec.js`: **11/11 passed**; `24` visual regression baseline PNGs                                                             |

### Property-Based Tests (`fast-check`)

- `packages/ssrf-guard/src/__tests__/ssrf-guard.property.test.js` (5 properties): IPv4 canonicalization idempotence across dotted/hex/octal/DWORD; `isPrivateIp` RFC/IANA policy agreement across IPv4, `::ffff:` mapped IPv6, and `2002::/16` 6to4; parser total-function fail-closed behavior; protocol & private-IP rejection; redirect normalization.
- `packages/shared/src/__tests__/properties.test.js` (5 properties): `interpolateVariables` type preservation; `resolveJsonPath` safety; `evaluateAssertion` / `evaluateAllAssertions` / `validateJsonSchema` invariants; `parseAndCompileQuery` SQL injection & parameterization invariants (**caught and fixed a real infinite-loop DoS bug in `tokenizeQuery` on bare `!`**).
- `apps/worker/src/__tests__/properties.test.js` (4 properties): `calculatePercentile` bounds & monotonicity; `RollupEngine` closed-bucket watermark alignment & idempotent rollup invariants; `reduceIncidentState` at-most-one-open-incident & monotonic lifecycle invariants; `PAUSED` immutability.

---

## 2. Coverage Thresholds (Ratcheted from Measured V8 Values)

Measured via `npx vitest run --config vitest.unit.config.js --coverage --coverage.reportOnFailure` and ratcheted in [vitest.unit.config.js](file:///c:/Users/DELL/APIWatch/vitest.unit.config.js):

| Target                                         | Measured Stmts | Measured Branch | Measured Funcs | Measured Lines |               Ratcheted Thresholds (S/B/F/L)               |
| :--------------------------------------------- | :------------: | :-------------: | :------------: | :------------: | :--------------------------------------------------------: |
| `packages/ssrf-guard/src/**/*.js`              |     81.07%     |     81.58%      |     72.88%     |     81.97%     |  81 / 81 / 72 / 81 (`ip.js`: 96.36% stmts, 99.12% lines)   |
| `packages/vault/src/**/*.js`                   |     74.63%     |     73.50%      |     62.22%     |     74.81%     | 74 / 73 / 62 / 74 (`vault.js`: 97.50% stmts, 97.36% lines) |
| `apps/worker/src/incidents/incident-engine.js` |     79.76%     |     63.35%      |     75.86%     |     81.32%     |                     79 / 63 / 75 / 81                      |
| `packages/shared/src/assertions.js`            |     61.65%     |     51.36%      |    100.00%     |     61.38%     |                     61 / 51 / 100 / 61                     |
| `apps/worker/src/rollups/**/*.js`              |     77.50%     |     58.88%      |     75.67%     |     80.00%     |                     77 / 58 / 75 / 80                      |

---

## 3. Mutation Testing (Stryker)

Executed with `@stryker-mutator/core` + `@stryker-mutator/vitest-runner` ([stryker.config.mjs](file:///c:/Users/DELL/APIWatch/stryker.config.mjs)):

| Package / Module                             |              Baseline Score               |                    Post-Hardening Score                    | Mutant Breakdown                                         | Notes                                                                                                                     |
| :------------------------------------------- | :---------------------------------------: | :--------------------------------------------------------: | :------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| `packages/ssrf-guard/src/ip.js`              |       60.78% total (61.78% covered)       | — (44.56% without property tests + `ip-hardening.test.js`) | 341 killed, 211 survived, 9 no cov, 0 timeout (of 561)   | Added `ip-hardening.test.js` for bracketed IPv6, `2001:2::/48`, `fec0::/10`, `100::/64`, `2001::/32`, malformed IPv4/IPv6 |
| `packages/vault/src/*.js` (excl. `index.js`) |       37.19% total (65.41% covered)       |             **49.92% total (68.95% covered)**              | 300 killed, 2 timeout, 136 survived, 167 no cov (of 605) | Added `vault-hardening.test.js`; `vault.js` rose from **0.00% -> 79.38% total (81.91% covered)**                          |
| `packages/shared/src/assertions.js`          |         610/611 tested (partial)          |                             —                              | 133 survived, 0 timeout at 610/611                       | Stalled on final `vm.Script` sandbox mutant on Windows                                                                    |
| `apps/worker/src/slo/slo-engine.js`          | 606/608 tested (partial, 69.4% of tested) |                             —                              | 422 killed, 1 timeout, 183 survived at 606/608           | Stalled on final 2 mutants on Windows                                                                                     |
| `packages/shared/src/incident-reducer.js`    |         265/569 tested (partial)          |                             —                              | 4 survived, 0 timeout at 265/569                         | Stalled on Vitest worker IPC on Windows                                                                                   |

---

## 4. OpenAPI Fuzzing (`scripts/fuzz-openapi.mjs`)

Executed against a live Express API instance backed by dedicated PostgreSQL (`apiwatch_fuzz_test` on port `5432`) and Redis (port `6380`, prefix `apiwatch:fuzz:`):

- **Endpoints fuzzed**: `1,162`
- **Total requests sent**: `3,444`
- **Response status distribution**: `2xx: 98`, `3xx: 0`, `4xx: 3,346`, **`5xx: 0`**
- **Stack trace leaks**: **`0`**
- **Cross-tenant data leaks** (Tenant A probing Tenant B IDs): **`0`**

---

## 5. Frontend Accessibility, Visual Regression & Performance Budget

- **Axe WCAG 2A/2AA (`tests/e2e/a11y-and-web-vitals.spec.js`)**: **10 pages × 2 themes (`light` & `dark`) = 20 scans**, **0 critical/serious violations** (`color-contrast` disabled for headless theme variance).
  - Pages verified: `/login`, `/dashboard`, `/services`, `/monitoring`, `/incidents`, `/slos`, `/analytics`, `/status-pages`, `/alerting`, `/settings`.
- **Visual Regression (`tests/e2e/visual-regression.spec.js`)**: **24** baseline PNG snapshots in `tests/e2e/visual-regression.spec.js-snapshots/`.
- **Bundle Size Budget (`scripts/check-perf-budget.js`)**: `JS = 629.98 KB gzip` (limit `650 KB`), `CSS = 17.52 KB gzip` (limit `50 KB`) — **Passed**.
- **Web Vitals (`/dashboard`)**: `TTFB = 23 ms` (<1500ms), `FCP = 436 ms` (<3500ms), `LCP = 436 ms` (<4500ms), `CLS = 0` (<0.1) — **Passed**.

---

## 6. Flakiness & Quarantine (`scripts/check-flakiness.mjs`)

- **3x Run (`vitest.unit.config.js`, 489 tests tracked)**:
  - Identified and fixed a `fast-check` generator flake in `packages/shared/src/__tests__/properties.test.js` (generated `AND`/`OR`/`NOT` keywords as bare values).
  - Quarantined **3** CPU-contention timing/Chromium-launch tests in [tests/quarantine.json](file:///c:/Users/DELL/APIWatch/tests/quarantine.json) with written reasons and expiry `2027-01-15T00:00:00Z`.

---

## 7. Known Gaps

1. **Partial Stryker runs on Windows**: `assertions.js` (610/611), `slo-engine.js` (606/608), and `incident-reducer.js` (265/569) stalled on final mutants / Vitest worker IPC under Windows; `packages/ssrf-guard/src/guard.js` network/DNS mutants were not run to completion.
2. **Pre-existing uncommitted workspace failures**: `apps/api/src/__tests__/api-parity.test.js` fails on `/infrastructure/metrics/heatmap`, and `apps/ingest/src/pipeline.js` has a pre-existing ESLint error (`redactObject not found in '@apiwatch/shared'`).
3. **Headless Axe `color-contrast`**: Disabled in headless Chromium E2E runs (`disableRules(['color-contrast'])`).
