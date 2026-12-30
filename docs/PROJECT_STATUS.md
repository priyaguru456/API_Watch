# APIWatch — Project Status & Read-Only Audit Report

**Audit Date:** 2026-12-24  
**Audited Commit:** `4357664` (branch `main`; see `NEW-05` regarding `local/ultra-hardening`)  
**Baseline:** `a6d9326` (2026-12-07) — archived in [docs/audit/history/PROJECT_STATUS-2026-12-07-baseline.md](./audit/history/PROJECT_STATUS-2026-12-07-baseline.md) and [docs/audit/history/status-2026-12-07-baseline.json](./audit/history/status-2026-12-07-baseline.json)  
**Overall Completion:** **76.4%** (`2675 / 35` steps across Phases A–E)  
**MVP Completion (Phases A + B):** **80.8%** (`1050 / 13` steps)

---

## 1. Changes Since Baseline (`a6d9326` → `4357664`)

| Metric                                |                           Baseline (`2026-12-07`) |                                                                                              Current (`2026-12-24`) |                                                   Delta |
| ------------------------------------- | ------------------------------------------------: | ------------------------------------------------------------------------------------------------------------------: | ------------------------------------------------------: |
| **Overall Completion**                |                             `68.6%` (`2400 / 35`) |                                                                                           **`76.4%`** (`2675 / 35`) |                                    **+7.8 pp** (`+275`) |
| **MVP Completion (Phases A + B)**     |                              `73.1%` (`950 / 13`) |                                                                                           **`80.8%`** (`1050 / 13`) |                                    **+7.7 pp** (`+100`) |
| **Phase A (Foundation)**              |                               `75.0%` (`375 / 5`) |                                                                                             **`85.0%`** (`425 / 5`) |                                            **+10.0 pp** |
| **Phase B (Core Platform & UI)**      |                               `71.9%` (`575 / 8`) |                                                                                             **`78.1%`** (`625 / 8`) |                                             **+6.2 pp** |
| **Phase C (Pro Features)**            |                               `64.3%` (`450 / 7`) |                                                                                             **`75.0%`** (`525 / 7`) |                                            **+10.7 pp** |
| **Phase D (Ultra Features)**          |                              `72.9%` (`875 / 12`) |                                                                                            **`75.0%`** (`900 / 12`) |                                             **+2.1 pp** |
| **Phase E (Production Readiness)**    |                               `41.7%` (`125 / 3`) |                                                                                             **`66.7%`** (`200 / 3`) |                                            **+25.0 pp** |
| **Unit Tests (`npm run test:unit`)**  |                    53 files, 351 tests (4 failed) |                                                                                  **86 files, 489 tests (0 failed)** |                      +33 files, +138 tests, -4 failures |
| **ESLint (`npm run lint`)**           | 22 errors, 102 warnings (baseline doc: 26 errors) |                                                                                          **0 errors**, 128 warnings |                            **-22 errors**, +26 warnings |
| **Prettier (`npm run format:check`)** |                                 224 files failing |                                                                                                 **0 files failing** |                                                **-224** |
| **Prisma Models / `FORCE RLS`**       |                   104 models / 54 RLS (`rls.sql`) |                                                              **125 models / 114 of 114 org-scoped (`0002`+`0006`)** |                         +21 models, 100% org-scoped RLS |
| **Dockerfiles**                       |                                   1 (`otel-demo`) | **10** (`agent`, `api`, `browser-probe`, `ingest`, `otel-demo`, `status`, `web`, `worker`, `migrator`, `pgbouncer`) |                                                      +9 |
| **Dashboard Bundle (gzip)**           |                   JS `532.96 KB` / CSS `15.84 KB` |                                                                             JS **`630.39 KB`** / CSS **`17.52 KB`** | +97.43 KB JS / +1.68 KB CSS (within 650 / 50 KB limits) |

### Steps Whose Score Changed (8 Steps)

| Step   | Name                               | Baseline Score | New Score | Delta | Evidence                                                                                                                                                               |
| ------ | ---------------------------------- | -------------: | --------: | ----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A1** | Monorepo & Shared                  |             50 |   **100** |   +50 | `lint` 0 errors, `format:check` pass, `check:imports` (220 modules, 0 errors), `vitest.unit.config.js` excludes `tests/e2e/**`, shared & property tests pass           |
| **B7** | Frontend Shell & Command Center    |             50 |    **75** |   +25 | Build pass, perf budget pass, `route-integrity.test.jsx` (3/3), `state-components.test.jsx` (7/7), Playwright excluded from Vitest, ERR-12 fixed                       |
| **B8** | Frontend Services/Incidents/Alerts |             50 |    **75** |   +25 | `MonitoringPage.jsx` rebuilt (522 lines, wired to `/services/:id/checks` + SSE), `SettingsPage.jsx` demo fallback removed, `check:parity` 100%                         |
| **C4** | Workflows & Studio                 |             25 |    **75** |   +50 | P0 crash ERR-01 fixed (`studio.service.js:10` imports `../config/logger.js`); `workflows-and-studio.test.js` (6/6) and `boot-smoke.test.js` (8/8) pass                 |
| **C7** | Status Pages & Standalone App      |             50 |    **75** |   +25 | ERR-03 (`logger` imported) and ERR-08 (median `< 5000ms`, measured `140.0ms`) fixed; `status-page-and-public.test.js` (8/8) and `status-app.test.js` (7/7) pass        |
| **D4** | Automations & Outbox               |             50 |    **75** |   +25 | ERR-06 fixed (`.catch()` in `AutomationBuilderPage.jsx:63-68`); `automations.test.js` (6/6) passes                                                                     |
| **E1** | Containers & Deployment            |             25 |    **75** |   +50 | 10 Dockerfiles, `docker-compose.yml` (Redis `6380`, `apiwatch:`), `docker-compose.prod.yml` (PgBouncer, Nginx), `scripts/stack.mjs`, `monitoring-config.test.js` (3/3) |
| **E2** | CI/CD, E2E & Perf Budget           |             50 |    **75** |   +25 | Full multi-job `.github/workflows/ci.yml`, `check-perf-budget.js` pass (`630.39 KB / 650 KB`), `check:imports`/`check:ssrf`/`check:parity` pass                        |

### Baseline Errors Fixed (14 of 14)

- **ERR-01 (P0):** `apps/api/src/services/studio.service.js:10` now imports `{ logger } from '../config/logger.js'`. Verified via `workflows-and-studio.test.js` (6/6) and `boot-smoke.test.js` (8/8).
- **ERR-02 (P0):** `packages/db/src/cli.js` loads root `.env` (`dotenv.config({ path: rootEnvPath })`) and 6 versioned migrations exist under `packages/db/prisma/migrations/` (`0001_init` through `0006_sync_schema_and_rls`).
- **ERR-03 (P1):** `apps/api/src/routes/status-page.routes.js:26` imports `{ logger } from '../config/logger.js'`. ESLint reports 0 errors.
- **ERR-04 (P1):** `apps/worker/src/heartbeat.js:112` calls `await ensureProbeRegion(this.db, this.region)` before `this.db.probe.create(...)`.
- **ERR-05 (P1):** `apps/web/src/pages/Monitoring/MonitoringPage.jsx` is now a 522-line live monitoring console; `monitoring.api.js` calls `/health`, `/services`, `/services/:serviceId/checks`, `/probes/regions`, and `/services/test-request`. `npm run check:parity` passed 100%.
- **ERR-06 (P1):** `apps/web/src/pages/Automations/AutomationBuilderPage.jsx:63-68` catches `getCatalog()` failures and sets error state + toast.
- **ERR-07 (P1):** `vitest.unit.config.js` excludes `tests/e2e/**`. Chromium launched and passed in `apps/worker/src/__tests__/browser-e2e.test.js` (19s).
- **ERR-08 (P1):** `apps/api/src/__tests__/status-page-and-public.test.js:365-396` asserts median of 3 runs `< 5000ms` (measured `140.0ms` median, passed).
- **ERR-09 (P1):** `apps/api/src/services/ai-copilot-tools.service.js:225` uses `Number(r.successRate ?? 100)`.
- **ERR-10 (P2):** Duplicate `_auditLogs` key removed from `packages/db/src/mock-db.js` (0 ESLint errors).
- **ERR-11 (P2):** Silent demo fallback removed from `apps/web/src/pages/Settings/SettingsPage.jsx`; `catch` sets error state and triggers `toast.error`.
- **ERR-12 (P2):** All 16 ESLint `no-empty` catch block errors resolved (`npm run lint` reports 0 errors).
- **ERR-13 (P2):** Dead `ROUTES.SLA_REPORTS` constant removed from `apps/web/src/constants/routes.js`; `route-integrity.test.jsx` (3/3) passes.
- **ERR-14 (P2):** `npm run format:check` reports `All matched files use Prettier code style!`.

### New Errors & Findings Discovered in This Audit (7)

| ID         | Severity | Where                              | Finding                                                                                                                                                                                                                                                           |
| ---------- | -------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **NEW-01** | **P1**   | `.git/config` & `.husky/`          | **Pre-push hook bypassed by Husky:** `.git/hooks/pre-push` is present (`exit 1`), **but** `core.hookspath=.husky/_` redirects Git hooks to `.husky/`, which has no `pre-push` file. `git push` would invoke `.husky/_/pre-push` instead of `.git/hooks/pre-push`. |
| **NEW-02** | **P1**   | `scripts/check-security-audit.mjs` | **Fail-open offline audit gate:** When `npm audit --json` fails offline (`ENOTFOUND registry.npmjs.org`), `report.vulnerabilities` is empty/undefined and the script prints `PASSED: No unmitigated high or critical vulnerabilities` (exit `0`).                 |
| **NEW-03** | **P2**   | Repository-wide (`npm run lint`)   | `128` ESLint warnings remain (up from `102` at baseline; mostly `no-console` in scripts/docs and unused `orderBy` vars in `mock-db.js`). `0` errors.                                                                                                              |
| **NEW-04** | **P2**   | `packages/db/src/rls.sql`          | Legacy `rls.sql` only defines `FORCE ROW LEVEL SECURITY` on `54` tables, while migrations `0002_rls` + `0006_sync_schema_and_rls` cover **114 / 114** models with `organizationId`. Keep migrations as the source of truth or regenerate/deprecate `rls.sql`.     |
| **NEW-05** | **P2**   | Git branch state                   | HEAD is on `main` (`4357664`), 7 commits ahead of `local/ultra-hardening` (`fb30cb2`). Switching/fast-forwarding `local/ultra-hardening` was denied during this session, so no commit or tag was applied on `main`.                                               |
| **NEW-06** | **P3**   | `apps/web` Vite build              | Dashboard bundle JS is `630.39 KB gzip` vs `650 KB` limit (`19.61 KB` headroom; up from `532.96 KB` at baseline), with Vite warnings for chunks > `500 KB` minified (`index`, `generateCategoricalChart`, `DependencyMapPage`).                                   |
| **NEW-07** | **P3**   | `docs/quality.md`                  | Lists two stale issues (`api-parity.test.js` failure and `redactObject` lint error) that are now resolved at `4357664`.                                                                                                                                           |

---

## 2. How This Audit Was Done & What Could Not Be Verified

### Verified Commands Run in This Session (`2026-12-24`)

- `npm run lint` → **Exit 0** (`128 problems: 0 errors, 128 warnings`)
- `npm run format:check` → **Exit 0** (`All matched files use Prettier code style!`)
- `npm run check:imports` → **Exit 0** (`dynamically imported 220 modules with 0 errors`)
- `npm run check:ssrf` → **Exit 0** (`0 direct outbound HTTP/net/dns/tls violations outside @apiwatch/ssrf-guard`)
- `npm run check:parity` → **Exit 0** (`288` frontend API calls, `2052` Express routes, `1184` OpenAPI operations — `100%` match)
- `npm run test:unit` → **Exit 0** (`86/86` test files, `489/489` tests passed in `87.87s`)
- `npm run build` → **Exit 0** (`2361` modules transformed in `41.40s`)
- `node scripts/check-perf-budget.js` → **Exit 0** (`JS=630.39 KB gzip` / `650 KB`, `CSS=17.52 KB gzip` / `50 KB`)
- `npm run eval` → **Exit 0** (`22` incidents: `citationValidityRate=100%`, `hypothesisHitRate=100%`, `guardrailComplianceRate=100%`)
- Offline RLS coverage check (`schema.prisma` vs `0002_rls` + `0006_sync_schema_and_rls`) → `125` models, `114` with `organizationId`, `114` with `FORCE ROW LEVEL SECURITY` (`0` missing). The 11 without `FORCE RLS` are non-`organizationId` tables: `organizations`, `users`, `refresh_tokens`, `escalation_steps`, `on_call_overrides`, `probe_regions`, `probes`, `automation_settings`, `user_preferences`, `plans`, `feature_flags`.
- Offline CycloneDX 1.5 SBOM & License Report → [docs/sbom.cdx.json](./sbom.cdx.json) (`1066` components: `15` workspaces + `1051` third-party) and [docs/licenses.md](./licenses.md) (`12` distinct licenses, `0` strong copyleft, `0` unknown, `15` weak-copyleft `MPL-2.0`).

### NOT VERIFIED Items (and Why)

- **Live `npm audit` / `npm run audit:check`:** **NOT VERIFIED** — sandbox has no network (`ENOTFOUND registry.npmjs.org`); `scripts/check-security-audit.mjs` failed open (see `NEW-02`). Last recorded online audit details are in [docs/security/dependency-audit.md](./security/dependency-audit.md).
- **Live Docker stack, PostgreSQL 16 migrations/RLS, Redis `6380`, `npm run doctor`, `npm run stack:smoke`:** **NOT VERIFIED** — Docker Engine named pipe (`//./pipe/docker_engine`) is inaccessible inside the sandbox.
- **Real-DB integration suite (`npm run test:integration`) & Playwright live lifecycle E2E (`npm run test:e2e`, `npm run test:e2e:lifecycle`):** **NOT VERIFIED** — requires live PostgreSQL 16 and Redis `6380`.
- **`git hook run pre-push` execution:** **NOT VERIFIED** — MSYS2 `env.exe` failed inside sandbox with `NtCreateDirectoryObject ... 0xC0000022`. Static inspection of `.git/config`, `.git/hooks/pre-push`, and `.husky/` uncovered `NEW-01`.

---

## 3. Completion by Phase and by Step

**Scoring Rubric:** `0` = not started, `25` = code exists, `50` = works when run, `75` = tests pass, `100` = meets DONE WHEN criteria.

### Phase Summary

| Phase                          |  Steps |      Sum |   Phase % | Baseline % |       Delta |
| ------------------------------ | -----: | -------: | --------: | ---------: | ----------: |
| Phase A (Foundation)           |      5 |      425 | **85.0%** |      75.0% |    +10.0 pp |
| Phase B (Core Platform & UI)   |      8 |      625 | **78.1%** |      71.9% |     +6.2 pp |
| Phase C (Pro Features)         |      7 |      525 | **75.0%** |      64.3% |    +10.7 pp |
| Phase D (Ultra Features)       |     12 |      900 | **75.0%** |      72.9% |     +2.1 pp |
| Phase E (Production Readiness) |      3 |      200 | **66.7%** |      41.7% |    +25.0 pp |
| **MVP (Phases A + B)**         | **13** | **1050** | **80.8%** |  **73.1%** | **+7.7 pp** |
| **Overall**                    | **35** | **2675** | **76.4%** |  **68.6%** | **+7.8 pp** |

### Step Status Table (A1–E3)

| Step    | Name                                  | Status   |   Score | Baseline | Key Evidence & Notes                                                                                                                                          |
| ------- | ------------------------------------- | -------- | ------: | -------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A1**  | Monorepo & Shared                     | **DONE** | **100** |       50 | `lint` (0 err), `format:check` pass, `check:imports` (220/0), Vitest excludes `tests/e2e/**`, shared & property tests pass                                    |
| **A2**  | Schema & RLS                          | PARTIAL  |      75 |       75 | 125 models, 6 migrations, 114/114 org-scoped `FORCE RLS` (ERR-02 fixed); live Postgres run not re-verified in sandbox                                         |
| **A3**  | Auth & RBAC                           | PARTIAL  |      75 |       75 | `auth.test.js` (14/14), `multi-tenant.test.js` (9/9), `boot-smoke.test.js` (8/8)                                                                              |
| **A4**  | SSRF Guard                            | **DONE** | **100** |      100 | `check:ssrf` (0 violations), `guard.test.js`, `ssrf-guard.property.test.js`, `ip-hardening.test.js`                                                           |
| **A5**  | Vault & Audit                         | PARTIAL  |      75 |       75 | `vault.test.js` (11/11), `vault-hardening.test.js` (3/3), `audit.test.js`, `secrets-safety.test.js`                                                           |
| **B1**  | Services                              | PARTIAL  |      75 |       75 | `services.test.js` (11/11)                                                                                                                                    |
| **B2**  | Scheduler & Workers                   | PARTIAL  |      75 |       75 | ERR-04 fixed (`ensureProbeRegion` in `heartbeat.js:112`); `scheduler-and-worker.test.js` pass                                                                 |
| **B3**  | Assertions                            | **DONE** | **100** |      100 | `assertions-and-incidents.test.js` (8/8) + property tests pass                                                                                                |
| **B4**  | Incidents                             | PARTIAL  |      75 |       75 | Advisory lock deduplication implemented; `incidents.test.js`, `evidence.test.js`, `incident-reducer-golden.test.js` pass                                      |
| **B5**  | Alerting                              | PARTIAL  |      75 |       75 | `alerting.test.js`, `alerting-and-escalation.test.js` (6/6)                                                                                                   |
| **B6**  | Rollups & Analytics                   | PARTIAL  |      75 |       75 | `analytics.test.js`, `rollups-and-partitioning.test.js` (5/5)                                                                                                 |
| **B7**  | Frontend Shell & Command Center       | PARTIAL  |  **75** |       50 | Build pass, perf budget pass (`630.39 KB`), `route-integrity.test.jsx` (3/3), `state-components.test.jsx` (7/7)                                               |
| **B8**  | Frontend Services/Incidents/Alerts    | PARTIAL  |  **75** |       50 | ERR-05, ERR-11, ERR-12 fixed; `check:parity` 100%                                                                                                             |
| **C1**  | Real-Time SSE & Notifications         | PARTIAL  |      75 |       75 | ERR-12 fixed (0 ESLint errors in `useEventStream.js`)                                                                                                         |
| **C2**  | Multi-Region Probes & Security Checks | PARTIAL  |      75 |       75 | ERR-04 fixed; `regional-probes-and-checks.test.js` (18/18), `probes-and-security.test.js` pass                                                                |
| **C3**  | Service Dependencies                  | PARTIAL  |      75 |       75 | `dependencies.test.js`, `dependency-graph.test.js` (9/9)                                                                                                      |
| **C4**  | Workflows & Studio                    | PARTIAL  |  **75** |       25 | ERR-01 P0 crash fixed; `workflows-and-studio.test.js` (6/6) & `boot-smoke.test.js` (8/8) pass                                                                 |
| **C5**  | SLOs & SLA Reports                    | PARTIAL  |      75 |       75 | ERR-13 fixed; `slo-and-burn-rate.test.js` (9/9), `reports.test.js` pass                                                                                       |
| **C6**  | Anomaly Detection                     | PARTIAL  |      75 |       75 | `anomaly-detector.test.js` (9/9, 100% precision)                                                                                                              |
| **C7**  | Status Pages & Standalone App         | PARTIAL  |  **75** |       50 | ERR-03 & ERR-08 fixed; `status-page-and-public.test.js` (8/8), `status-app.test.js` (7/7) pass                                                                |
| **D1**  | Deployments & DORA                    | PARTIAL  |      75 |       75 | `deployments.test.js` pass                                                                                                                                    |
| **D2**  | Ingest & OTLP Telemetry               | PARTIAL  |      75 |       75 | `ingest.test.js` (3/3), `otlp-ingest.test.js`, `telemetry-explorer.test.js` pass                                                                              |
| **D3**  | AI Copilot & Eval                     | PARTIAL  |      75 |       75 | ERR-09 fixed; `eval` 100%/100%/100% (22 incidents)                                                                                                            |
| **D4**  | Automations & Outbox                  | PARTIAL  |  **75** |       50 | ERR-06 fixed; `automations.test.js` (6/6) pass                                                                                                                |
| **D5**  | Custom Dashboards & Sharing           | PARTIAL  |      75 |       75 | `dashboards-and-search.test.js` pass                                                                                                                          |
| **D6**  | Search & Preferences                  | PARTIAL  |      75 |       75 | `dashboards-and-search.test.js` pass                                                                                                                          |
| **D7**  | Postmortems & Insights                | PARTIAL  |      75 |       75 | `postmortems-and-insights.test.js` pass                                                                                                                       |
| **D8**  | Slack ChatOps                         | PARTIAL  |      75 |       75 | `slack-chatops.test.js` (9/9) pass                                                                                                                            |
| **D9**  | Webhooks & Integrations               | PARTIAL  |      75 |       75 | `webhooks-and-integrations.test.js` pass                                                                                                                      |
| **D10** | GitOps Sync & Drift                   | PARTIAL  |      75 |       75 | `sync-gitops.test.js`, `drift-detector.test.js` (2/2), `sync-yaml.test.js` (6/6) pass                                                                         |
| **D11** | Public API v1, Client & CLI           | PARTIAL  |      75 |       75 | `platform-v1.test.js`, `cli.test.js` (6/6), `api-parity.test.js` (2/2), `openapi-contract.test.js` (6/6)                                                      |
| **D12** | Entitlements, Flags & Admin           | PARTIAL  |      75 |       75 | `entitlements-and-usage.test.js` (8/8), `enterprise-governance.test.js` (7/7)                                                                                 |
| **E1**  | Containers & Deployment               | PARTIAL  |  **75** |       25 | 10 Dockerfiles, `docker-compose.yml` (Redis `6380`), `docker-compose.prod.yml`, `monitoring-config.test.js` (3/3)                                             |
| **E2**  | CI/CD, E2E & Perf Budget              | PARTIAL  |  **75** |       50 | Multi-job CI workflow, `check-perf-budget.js` pass (`630.39 KB / 650 KB`)                                                                                     |
| **E3**  | Compliance, Security & Retention      | PARTIAL  |      50 |       50 | 114/114 org-scoped `FORCE RLS`, SBOM & license report generated, backup/restore test pass; held at 50 for `NEW-01`, `NEW-02`, and unverified live `npm audit` |

---

## 4. Recommended Next Actions

1. **[P1 / NEW-01]** Add `.husky/pre-push` containing the push-blocking guard (or unset `core.hooksPath` if not using Husky) so Git enforces the pre-push safety hook.
2. **[P1 / NEW-02]** Harden `scripts/check-security-audit.mjs` to exit non-zero when `report.error` is present or `report.vulnerabilities` is missing.
3. **[P1 / Live Verification]** Outside the sandbox (with Docker running and network enabled), run `npm run doctor`, `npm run audit:check`, `npm run test:integration`, `npm run test:e2e:lifecycle`, and `npm run stack:smoke` (see [docs/HANDOFF.md](./HANDOFF.md)).
4. **[P2 / Release Hygiene]** Switch to `local/ultra-hardening`, fast-forward from `main`, bump version (`1.0.0` → `1.1.0`), commit locally, and create the local annotated tag `v1.1.0` (exact commands in [docs/HANDOFF.md](./HANDOFF.md)).
5. **[P2 / Bundle & Lint]** Code-split `DashboardPage` / Recharts to keep headroom above `19.61 KB` on the `650 KB` JS budget, and gradually clear the `128` ESLint warnings.
