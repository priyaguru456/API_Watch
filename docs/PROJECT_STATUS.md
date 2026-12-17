# APIWatch — Project Status & Read-Only Audit Report

**Audit Date:** 2026-12-07  
**Audit Scope:** Full-repository read-only engineering and QA audit (Steps A1–E3)  
**Overall Completion:** **68.6%** (`2400 / 35` steps across Phases A–E)

---

## 1. Executive Summary

**Overall Completion: 68.6%** (Phase A: 75.0%, Phase B: 71.9%, Phase C: 64.3%, Phase D: 72.9%, Phase E: 41.7%).

APIWatch has an extensive, well-structured codebase spanning 5 apps (`api`, `worker`, `web`, `ingest`, `status`, plus `otel-demo`) and 7 workspace packages (`db`, `shared`, `ssrf-guard`, `vault`, `evidence`, `cli`, `client`), with 104 Prisma models and 51 passing Vitest suites (349/350 tests passing against mock-db/in-memory doubles). However, **the platform is currently blocked from running end-to-end** by a fatal ESM import `SyntaxError` in `apps/api/src/services/studio.service.js:10` that prevents the API server from booting, several ESLint errors including undefined `logger` references in `status-page.routes.js`, a Prisma `db:push` failure when run from the root without manual `DATABASE_URL` export, and missing container/migration artifacts for production deployment.

### Top 5 Blockers

1. **[P0] API Server Crashes on Startup (`apps/api/src/services/studio.service.js:10`):** Imports `{ logger } from '../services/audit.service.js'`, which does not export `logger`. `npm run dev:api` immediately throws `SyntaxError` and exits, preventing all live API, auth, and frontend-to-backend flows.
2. **[P0] `npm run db:push` Fails Out of the Box (`packages/db/prisma/schema.prisma:6`):** Running `npm run db:push` from root executes inside `packages/db`, which cannot read root `.env` (`Error: P1012: Environment variable not found: DATABASE_URL`). Also, there is **no `packages/db/prisma/migrations` directory** (`prisma db push` only).
3. **[P1] ESLint Fails with 26 Errors (`npx eslint . --quiet`):** Includes 2 runtime `no-undef` errors (`logger` not defined in `apps/api/src/routes/status-page.routes.js:605,658`), 1 `no-constant-binary-expression` (`apps/api/src/services/ai-copilot-tools.service.js:220`), 1 `no-dupe-keys` (`packages/db/src/mock-db.js:231`), `no-empty` catch blocks in 8 frontend files, and 3 `no-undef` errors in `tests/e2e/dashboard-and-palette.spec.js`.
4. **[P1] Test Suite Failures (`npm test` & `npx playwright test`):** `vitest.config.js` includes `tests/**/*.{test,spec}.js`, causing Vitest to execute Playwright's `tests/e2e/dashboard-and-palette.spec.js` and fail; `apps/api/src/__tests__/status-page-and-public.test.js:382` failed under concurrent load (`1036ms` vs `<1000ms`); and `npx playwright test` fails because Playwright's Chromium binary is not installed.
5. **[P1] Frontend Stubs, Unwired Routes & Unhandled Errors:** `apps/web/src/pages/Monitoring/MonitoringPage.jsx` is a 23-line static stub; `apps/web/src/services/monitoring.api.js` calls `/monitoring/*` routes that do not exist in `apps/api/src/app.js`; `AutomationBuilderPage.jsx:49` lacks `.catch()` causing unhandled `Network Error` pageErrors; and `SettingsPage.jsx:67-71` has a silent demo fallback that fakes invite success on error.

---

## 2. How the Audit Was Done and What Could Not Be Verified

### Methodology

1. **Static Discovery:** Mapped all apps, packages, 104 Prisma models, 17 enums, Express routers, BullMQ workers/queues, React routes/pages/API clients, TODOs/stubs/console logs, and DevOps/CI files.
2. **Automated Checks:** Executed `npm run lint`, `npx eslint . --quiet`, `npm run format:check`, `npm test` (Vitest), `npm run build`, `node scripts/check-perf-budget.js`, `npm run eval`, `npx playwright test`, and `npm audit --omit=dev`.
3. **Runtime & Infrastructure:** Started `apiwatch-postgres` (`postgres:16-alpine`) via `docker compose up -d postgres` (Redis 7 was already running on host port `6379` via container `nexusops-redis`), pushed Prisma schema to clean Postgres (`DATABASE_URL=... npm run db:push`), and started `dev:api`, `dev:worker`, and `dev:web`.
4. **Browser Route Audit:** Ran a Playwright script using installed Microsoft Edge (`channel: 'msedge'`) across all 28 static/public frontend routes on `http://localhost:5173` to capture `pageerror`, `console.error`, failed network requests, and rendered headings/text.

### NOT VERIFIED Items (and Why)

- **Live API Smoke Tests (`/health`, `/ready`, register, login, create org, create service, check result, incident, alert delivery):** **NOT VERIFIED** because `apps/api` crashes on startup at `apps/api/src/services/studio.service.js:10` (`SyntaxError: The requested module '../services/audit.service.js' does not provide an export named 'logger'`), so `localhost:5000` refused connections (`curl: (7) Failed to connect to localhost:5000`).
- **Live Frontend-to-Backend Data Flows:** **NOT VERIFIED** for authenticated pages because `apps/api` could not boot (`net::ERR_CONNECTION_REFUSED` on all `/api/v1/*` requests from Edge).
- **Playwright E2E Suite (`npx playwright test`):** **NOT VERIFIED** as passing because Playwright's bundled `chromium_headless_shell` executable is not installed on this machine.
- **PostgreSQL RLS & Partition SQL Execution on Live DB:** **NOT VERIFIED** against the live Postgres container (`packages/db/src/rls.sql` and `partitions.sql` were not applied to Postgres; RLS behavior was only verified via `packages/db/src/__tests__/rls.test.js` mock tests).

---

## 3. Completion by Phase and by Step

**Scoring Rubric:** `0` = not started, `25` = code exists, `50` = works when run, `75` = tests pass, `100` = meets DONE WHEN criteria.

### Phase Summary

| Phase                          |  Steps | Sum of Scores |   Phase % | Formula                        |
| ------------------------------ | -----: | ------------: | --------: | ------------------------------ |
| Phase A (Foundation)           |      5 |           375 | **75.0%** | `(50+75+75+100+75)/5`          |
| Phase B (Core Platform & UI)   |      8 |           575 | **71.9%** | `(75+75+100+75+75+75+50+50)/8` |
| Phase C (Pro Features)         |      7 |           450 | **64.3%** | `(75+75+75+25+75+75+50)/7`     |
| Phase D (Ultra Features)       |     12 |           875 | **72.9%** | `(75*11+50)/12`                |
| Phase E (Production Readiness) |      3 |           125 | **41.7%** | `(25+50+50)/3`                 |
| **Overall**                    | **35** |      **2400** | **68.6%** | `2400 / 35`                    |

### Step Status Table (A1–E3)

| Step    | Name                                  | Status  | Score | Evidence (Files & Tests)                                                                                                                                                                                                        | What Is Missing / Failing                                                                                                                                                    |
| ------- | ------------------------------------- | ------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A1**  | Monorepo & Shared                     | PARTIAL |    50 | `package.json`, `eslint.config.js`, `vitest.config.js`, `packages/shared/*` (5 test files pass)                                                                                                                                 | `npm run lint` fails (26 errors); `npm run format:check` fails (224 files); `vitest.config.js` mis-includes Playwright spec                                                  |
| **A2**  | Schema & RLS                          | PARTIAL |    75 | `packages/db/prisma/schema.prisma` (104 models), `rls.sql`, `extension.js`, `rls.test.js` (7/7 pass)                                                                                                                            | No `prisma/migrations/` folder; `npm run db:push` fails without manual `DATABASE_URL`; `rls.sql` covers 54/104 models                                                        |
| **A3**  | Auth & RBAC                           | PARTIAL |    75 | `auth.routes.js`, `org.routes.js`, `auth.js`, `csrf.js`, `auth.test.js` (14/14), `multi-tenant.test.js`                                                                                                                         | Live HTTP endpoints NOT VERIFIED due to API boot crash (`studio.service.js:10`)                                                                                              |
| **A4**  | SSRF Guard                            | DONE    |   100 | `packages/ssrf-guard/src/guard.js`, `ip.js`, `guard.test.js` (5/5 pass)                                                                                                                                                         | Meets criteria; all backend outbound probes/webhooks route through `ssrf-guard`                                                                                              |
| **A5**  | Vault & Audit                         | PARTIAL |    75 | `packages/vault/*`, `audit.routes.js`, `audit.service.js`, `vault.test.js` (11/11), `audit.test.js`, `secrets-safety.test.js` (6/6)                                                                                             | Live API audit endpoints NOT VERIFIED due to API boot crash                                                                                                                  |
| **B1**  | Services                              | PARTIAL |    75 | `service.routes.js`, `service-group.routes.js`, `services.test.js`                                                                                                                                                              | Live API CRUD NOT VERIFIED due to API boot crash                                                                                                                             |
| **B2**  | Scheduler & Workers                   | PARTIAL |    75 | `apps/worker/src/scheduler/*`, `worker.js`, `service-processor.js`, `scheduler-and-worker.test.js`; worker boots & elects leader                                                                                                | `prisma.probe.create()` fails on clean DB (`probes_regionCode_fkey` FK violation)                                                                                            |
| **B3**  | Assertions                            | DONE    |   100 | `packages/shared/src/assertions.js`, `assertions-and-incidents.test.js` (8/8 pass)                                                                                                                                              | Meets criteria                                                                                                                                                               |
| **B4**  | Incidents                             | PARTIAL |    75 | `incident.routes.js`, `incident-engine.js`, `packages/evidence/*`, `incidents.test.js`, `evidence.test.js` (4/4)                                                                                                                | Live API incident lifecycle NOT VERIFIED due to API boot crash                                                                                                               |
| **B5**  | Alerting                              | PARTIAL |    75 | `alerting.routes.js`, `alert.routes.js`, `apps/worker/src/alerting/*`, `alerting.test.js`, `alerting-and-escalation.test.js` (6/6)                                                                                              | Live API & alert delivery NOT VERIFIED due to API boot crash                                                                                                                 |
| **B6**  | Rollups & Analytics                   | PARTIAL |    75 | `analytics.routes.js`, `apps/worker/src/rollups/*`, `partitions.sql`, `analytics.test.js`, `rollups-and-partitioning.test.js` (5/5)                                                                                             | Live SQL rollups & analytics endpoints NOT VERIFIED                                                                                                                          |
| **B7**  | Frontend Shell & Command Center       | PARTIAL |    50 | `DashboardLayout.jsx`, `CommandPalette.jsx`, `DashboardPage.jsx`, Vite build passes (532.96 KB gzip)                                                                                                                            | Playwright E2E fails (Chromium not installed); `vitest` runs `dashboard-and-palette.spec.js` and fails; live API blocked                                                     |
| **B8**  | Frontend Services/Incidents/Alerts    | PARTIAL |    50 | `ServicesPage.jsx`, `IncidentsPage.jsx`, `AlertingPage.jsx`, `MonitoringPage.jsx`, `SettingsPage.jsx`                                                                                                                           | `MonitoringPage.jsx` is a 23-line stub; `monitoring.api.js` calls non-existent `/monitoring/*` routes; `SettingsPage.jsx` has silent demo fallback; ESLint `no-empty` errors |
| **C1**  | Real-Time SSE & Notifications         | PARTIAL |    75 | `events.routes.js`, `notification.routes.js`, `useEventStream.js`, `events-and-alerts.test.js`                                                                                                                                  | 6 ESLint `no-empty` errors in `useEventStream.js`; live SSE NOT VERIFIED                                                                                                     |
| **C2**  | Multi-Region Probes & Security Checks | PARTIAL |    75 | `probe.routes.js`, `domain-verification.routes.js`, `security-event.routes.js`, `probes-and-security.test.js`, `regional-probes-and-checks.test.js` (18/18)                                                                     | Worker fails `Probe` upsert on clean DB (`probes_regionCode_fkey`); live API blocked                                                                                         |
| **C3**  | Service Dependencies                  | PARTIAL |    75 | `dependency.routes.js`, `dependency.service.js`, `DependencyMapPage.jsx`, `dependencies.test.js`, `dependency-graph.test.js` (9/9)                                                                                              | Live API blocked                                                                                                                                                             |
| **C4**  | Workflows & Studio                    | PARTIAL |    25 | `workflow.routes.js`, `studio.routes.js`, `studio.service.js`, `WorkflowsPage.jsx`, `StudioPage.jsx`, `workflows-and-studio.test.js` (6/6), `workflows.test.js`                                                                 | **P0 crash in `studio.service.js:10`** breaks entire `apps/api` startup                                                                                                      |
| **C5**  | SLOs & SLA Reports                    | PARTIAL |    75 | `slo.routes.js`, `slo-engine.js`, `SloPage.jsx`, `slo-and-burn-rate.test.js` (9/9), `reports.test.js`                                                                                                                           | `ROUTES.SLA_REPORTS` (`/sla-reports`) in `routes.js:29` is not mounted in `router.jsx`; live API blocked                                                                     |
| **C6**  | Anomaly Detection                     | PARTIAL |    75 | `anomaly.routes.js`, `anomaly-detector.js`, `AnomaliesPage.jsx`, `anomaly-detector.test.js` (9/9, 100% precision)                                                                                                               | Live API blocked                                                                                                                                                             |
| **C7**  | Status Pages & Standalone App         | PARTIAL |    50 | `status-page.routes.js`, `apps/status/*`, `StatusPagesPage.jsx`, `status-app.test.js` (7/7)                                                                                                                                     | `status-page-and-public.test.js:382` FAILED (`1036ms` >= `1000ms`); `status-page.routes.js:605,658` has `logger` undefined ESLint error                                      |
| **D1**  | Deployments & DORA                    | PARTIAL |    75 | `deployment.routes.js`, `deployment-analytics.service.js`, `DeploymentsPage.jsx`, `deployments.test.js`                                                                                                                         | Live API blocked                                                                                                                                                             |
| **D2**  | Ingest & OTLP Telemetry               | PARTIAL |    75 | `apps/ingest/*`, `telemetry.routes.js`, `LogsExplorerPage.jsx`, `TracesPage.jsx`, `ingest.test.js` (3/3), `otlp-ingest.test.js`, `telemetry-explorer.test.js`                                                                   | Live ingest/API E2E NOT VERIFIED                                                                                                                                             |
| **D3**  | AI Copilot & Eval                     | PARTIAL |    75 | `ai.routes.js`, `ai-*.service.js`, `IncidentCopilotPanel.jsx`, `ai-copilot.test.js`, `ai-evidence.test.js` (4/4), `eval/run-eval.js` (100%)                                                                                     | ESLint errors in `ai-copilot-tools.service.js:220`, `IncidentCopilotPanel.jsx`, `AiUsagePage.jsx`                                                                            |
| **D4**  | Automations & Outbox                  | PARTIAL |    50 | `automation.routes.js`, `apps/worker/src/automations/*`, `AutomationsPage.jsx`, `AutomationBuilderPage.jsx`, `automations.test.js`                                                                                              | `AutomationBuilderPage.jsx:49` throws unhandled `Network Error` pageErrors when API unreachable                                                                              |
| **D5**  | Custom Dashboards & Sharing           | PARTIAL |    75 | `dashboard.routes.js`, `dashboard-query.service.js`, `DashboardPage.jsx`, `SharedDashboardPage.jsx`, `dashboards-and-search.test.js`                                                                                            | Playwright E2E test failed (missing Chromium binary)                                                                                                                         |
| **D6**  | Search & Preferences                  | PARTIAL |    75 | `search.routes.js`, `preferences.routes.js`, `PreferencesContext.jsx`, `dashboards-and-search.test.js`                                                                                                                          | Live API blocked                                                                                                                                                             |
| **D7**  | Postmortems & Insights                | PARTIAL |    75 | `postmortem.routes.js`, `insights.routes.js`, `PostmortemsPage.jsx`, `PostmortemEditorPage.jsx`, `InsightsPage.jsx`, `postmortems-and-insights.test.js`                                                                         | Live API blocked                                                                                                                                                             |
| **D8**  | Slack ChatOps                         | PARTIAL |    75 | `slack.routes.js`, `slack-*.service.js`, `slack-chatops.test.js` (9/9)                                                                                                                                                          | Live API blocked                                                                                                                                                             |
| **D9**  | Webhooks & Integrations               | PARTIAL |    75 | `webhook.service.js`, `integration.service.js`, `webhooks-and-integrations.test.js`                                                                                                                                             | Live API blocked                                                                                                                                                             |
| **D10** | GitOps Sync & Drift                   | PARTIAL |    75 | `apps/api/src/v1/sync.routes.js`, `sync.service.js`, `drift-detector.js`, `sync-gitops.test.js`, `drift-detector.test.js` (2/2), `sync-yaml.test.js` (6/6)                                                                      | Live API blocked                                                                                                                                                             |
| **D11** | Public API v1, Client & CLI           | PARTIAL |    75 | `apps/api/src/v1/*`, `packages/client/*`, `packages/cli/*`, `platform-v1.test.js`, `cli.test.js`                                                                                                                                | Live `/v1` API blocked                                                                                                                                                       |
| **D12** | Entitlements, Flags & Admin           | PARTIAL |    75 | `billing-usage.routes.js`, `feature-flags.routes.js`, `org-governance.routes.js`, `platform-admin.routes.js`, `UsagePage.jsx`, `PlatformAdminPage.jsx`, `entitlements-and-usage.test.js` (8/8), `enterprise-governance.test.js` | Live API blocked                                                                                                                                                             |
| **E1**  | Containers & Deployment               | PARTIAL |    25 | `docker-compose.yml`, `apps/otel-demo/Dockerfile`, `apps/status/Caddyfile`                                                                                                                                                      | No Dockerfiles for `api`, `worker`, `web`, `ingest`, or `status`; `compose` Redis port 6379 conflicted on host                                                               |
| **E2**  | CI/CD, E2E & Perf Budget              | PARTIAL |    50 | `.github/workflows/ci.yml`, `playwright.config.js`, `scripts/check-perf-budget.js` (passes: 532.96 KB JS / 15.84 KB CSS)                                                                                                        | CI only runs 3 test files, skips lint/format; Playwright fails without browser install                                                                                       |
| **E3**  | Compliance, Security & Retention      | PARTIAL |    50 | `docs/compliance/*`, `retention-job.js`, `retention.service.js`, `audit-chain-verifier.js`                                                                                                                                      | `npm audit --omit=dev` reports 5 high-severity vulnerabilities; RLS covers 54/104 models; no DB backup script                                                                |

---

## 4. Extra Features Beyond the Plan

Items present in the repository beyond the baseline A1–E3 outline:

- **OTel Demo Generator App (`apps/otel-demo/src/index.js`, `apps/otel-demo/Dockerfile`):** Standalone synthetic OpenTelemetry trace/log generator feeding `apps/ingest`.
- **Standalone Read-Only Status Page App (`apps/status/`):** Separate Express + Caddy (`apps/status/Caddyfile`) service with in-memory cache (`cache.js`), RSS/Atom feeds (`feeds.js`), SVG badges & JS embed widget (`badge.js`), and SSR HTML (`renderer.js`).
- **AI Investigation Evaluation Harness (`eval/run-eval.js`, `eval/incidents.json`, `eval/REPORT.md`):** Automated 22-incident benchmark measuring citation validity, hypothesis hit rate, and guardrail compliance.
- **GitHub Action & GitOps Example Repo (`action.yml`, `docs/examples/gitops-repo/`):** Reusable GitHub Action and sample `apiwatch.yml` workflow.
- **Compliance & ADR Pack (`docs/compliance/`, `docs/adr/0001-billing-integration.md`, `docs/adr/0001-saml-sso-integration.md`):** Data inventory, privacy notice, subprocessors, `security.txt`, and architecture decision records.
- **RFC 9116 `/.well-known/security.txt` (`apps/api/src/app.js:155-165`):** Served directly by the Express API.

---

## 5. Backend Status

- **Apps:**
  - `apps/api`: 38 route modules in `apps/api/src/routes/` + `apps/api/src/v1/` (OpenAPI 3.1, ETags, cursor pagination, idempotency, RFC 7807 problem details, scopes). **Currently fails to boot** due to `studio.service.js:10`.
  - `apps/worker`: BullMQ workers & scheduler (`ServiceScheduler`, `LeaderElector`, `OutboxRelay`, `AutomationEngine`, `IncidentEngine`, `AlertProcessor`, `EscalationEngine`, `SloEngine`, `AnomalyDetector`, `PartitionManager`, `RollupEngine`, `DriftDetector`, `RetentionJob`). Boots and elects leader, but logs `probes_regionCode_fkey` FK violation on clean DB.
  - `apps/ingest`: Express OTLP/HTTP + check-result ingestion pipeline (`apps/ingest/src/app.js`, `pipeline.js`). Unit tests pass (`ingest.test.js`, `otlp-ingest.test.js`).
  - `apps/status`: Standalone status server (`apps/status/src/index.js`). Unit/load tests pass (`status-app.test.js`).
- **Packages:** `db` (104 Prisma models, 17 enums, `mock-db.js`, `rls.sql`), `shared` (Zod schemas, redaction, telemetry query parser, sync YAML), `ssrf-guard`, `vault`, `evidence`, `cli`, `client`.
- **Unit/Integration Tests:** 51/53 Vitest files passed (349/350 tests) using `mock-db.js` / in-memory doubles. Real Postgres/Redis integration was **not** exercised by the test suite.

---

## 6. Frontend and UI Status (Per Page)

All 28 static/public routes were opened in headless Microsoft Edge via Playwright against `http://localhost:5173`. Because `apps/api` failed to boot, live API data loading could not be verified.

| Route                                  | Page Component                                                     | Render Status               | UI Completeness    | Notes / Observed Issues                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------ | --------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `/login`, `/register`                  | `LoginPage.jsx`, `RegisterPage.jsx`                                | Rendered (`0` errors)       | COMPLETE (UI)      | Forms render; auth API call not verified (API down)                                                        |
| `/dashboard`                           | `DashboardPage.jsx`                                                | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`dashboards.api.js`), 12 failed API calls (API down)                                       |
| `/share/dashboard/:token`              | `SharedDashboardPage.jsx`                                          | Rendered (`0` pageErrors)   | PARTIAL            | Shows "Access Unavailable" when API down                                                                   |
| `/services`, `/services/:id`           | `ServicesPage.jsx`, `ServiceDetailsPage.jsx`                       | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired; `ServiceDetailsPage.jsx:95` has empty `catch`                                              |
| `/dependencies`                        | `DependencyMapPage.jsx`                                            | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`dependencies.api.js`)                                                                     |
| `/workflows`, `/workflows/builder`     | `WorkflowsPage.jsx`, `WorkflowBuilderPage.jsx`                     | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`workflows.api.js`)                                                                        |
| `/automations`, `/automations/builder` | `AutomationsPage.jsx`, `AutomationBuilderPage.jsx`                 | Rendered (**2 pageErrors**) | PARTIAL            | `AutomationBuilderPage.jsx:49` lacks `.catch()`, throwing unhandled `Network Error`                        |
| `/studio`                              | `StudioPage.jsx`                                                   | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`studio.api.js`); heading empty during error state                                         |
| `/monitoring`                          | `MonitoringPage.jsx`                                               | Rendered (`0` pageErrors)   | **MISSING (Stub)** | 23-line static `EmptyState` stub; does not call `monitoring.api.js`                                        |
| `/incidents`, `/incidents/:id`         | `IncidentsPage.jsx`, `IncidentDetailsPage.jsx`                     | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired; empty `catch` blocks in both files                                                         |
| `/postmortems`, `/postmortems/:id`     | `PostmortemsPage.jsx`, `PostmortemEditorPage.jsx`                  | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`postmortems.api.js`)                                                                      |
| `/insights`                            | `InsightsPage.jsx`                                                 | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`insights.api.js`)                                                                         |
| `/analytics`, `/ai-usage`              | `AnalyticsPage.jsx`, `AiUsagePage.jsx`                             | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired; `AiUsagePage.jsx:17` has empty `catch`                                                     |
| `/slos`                                | `SloPage.jsx`                                                      | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`slo.api.js`); `ROUTES.SLA_REPORTS` not routed in `router.jsx`                             |
| `/anomalies`                           | `AnomaliesPage.jsx`                                                | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`anomaly.api.js`)                                                                          |
| `/status-pages`, `/status-pages/:id`   | `StatusPagesPage.jsx`, `StatusPageDetailsPage.jsx`                 | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`status-page.api.js`)                                                                      |
| `/status/:slug`                        | `PublicStatusViewPage.jsx`                                         | Rendered (`0` pageErrors)   | PARTIAL            | Shows "Status Page Not Found" when API down                                                                |
| `/alerting`                            | `AlertingPage.jsx`                                                 | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired; `AlertingPage.jsx:73,88` have empty `catch`                                                |
| `/logs`, `/traces`, `/traces/:id`      | `LogsExplorerPage.jsx`, `TracesPage.jsx`, `TraceWaterfallPage.jsx` | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`telemetry.api.js`)                                                                        |
| `/deployments`, `/deployments/:id`     | `DeploymentsPage.jsx`, `DeploymentDetailsPage.jsx`                 | Rendered (`0` pageErrors)   | PARTIAL            | Real API wired (`deployments.api.js`)                                                                      |
| `/usage`                               | `UsagePage.jsx`                                                    | Rendered (`0` pageErrors)   | PARTIAL            | Shows error banner without `<h1>` when API down                                                            |
| `/admin/platform`                      | `PlatformAdminPage.jsx`                                            | Rendered (`0` pageErrors)   | PARTIAL            | Shows error banner without `<h1>` when API down                                                            |
| `/settings`                            | `SettingsPage.jsx`                                                 | Rendered (`0` pageErrors)   | PARTIAL            | `handleInvite` (`lines 67-71`) has `// demo fallback` faking success on API error; `line 78` empty `catch` |

---

## 7. Frontend-to-Backend Integration Matrix & Mismatches

All live integration results are **NOT VERIFIED** because `apps/api` crashes on startup. Static route-matching audit found the following:

| Frontend Client / Page                                                                                                                                                                                                                                                                                         | Frontend Call                                                              | Backend Route Status                         | Verified Result | Mismatch / Issue                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------- | --------------- | --------------------------------------------------------------------------------------- |
| `monitoring.api.js:9-10`                                                                                                                                                                                                                                                                                       | `GET /monitoring/:serviceId/checks`, `POST /monitoring/:serviceId/trigger` | **MISSING** in `apps/api/src/app.js`         | Broken (404)    | Backend has `/services/:id/checks`, not `/monitoring/*`; `MonitoringPage.jsx` is a stub |
| `routes.js:29` (`SLA_REPORTS`)                                                                                                                                                                                                                                                                                 | `/sla-reports`                                                             | N/A (Frontend route)                         | Broken          | Defined in `ROUTES` but missing from `apps/web/src/app/router.jsx`                      |
| `SettingsPage.jsx:58,67-71`                                                                                                                                                                                                                                                                                    | `POST /orgs/invites`                                                       | Exists (`org.routes.js`)                     | NOT VERIFIED    | `catch` block silently fakes invite success (`// demo fallback`)                        |
| `alerting.api.js`                                                                                                                                                                                                                                                                                              | `/alerts/channels`, `/alerts/rules`                                        | Exists (`app.js:221` + `alerting.routes.js`) | NOT VERIFIED    | Static path match OK                                                                    |
| `auth.api.js`, `services.api.js`, `incidents.api.js`, `dashboards.api.js`, `slo.api.js`, `postmortems.api.js`, `telemetry.api.js`, `ai.api.js`, `automations.api.js`, `status-page.api.js`, `studio.api.js`, `deployments.api.js`, `dependencies.api.js`, `analytics.api.js`, `anomaly.api.js`, `usage.api.js` | Standard `/api/v1/*` endpoints                                             | Mounted in `apps/api/src/app.js`             | NOT VERIFIED    | Blocked by `apps/api` startup crash                                                     |

---

## 8. Errors Found

| ID         | Severity | Where                                                                              | Message / Symptom                                                                                              | Likely Cause                                                                                                                  | Suggested Fix                                                                                                  |
| ---------- | -------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **ERR-01** | **P0**   | `apps/api/src/services/studio.service.js:10`                                       | `SyntaxError: The requested module '../services/audit.service.js' does not provide an export named 'logger'`   | `studio.service.js` imports `logger` from `audit.service.js` instead of `../config/logger.js`                                 | Import `logger` from `../config/logger.js`                                                                     |
| **ERR-02** | **P0**   | `packages/db/prisma/schema.prisma:6` (`npm run db:push`)                           | `Error: P1012: Environment variable not found: DATABASE_URL`                                                   | `npm --workspace=@apiwatch/db run push` runs in `packages/db` where `.env` does not exist; also no `prisma/migrations` folder | Load root `.env` (e.g. `dotenv -e ../../.env`) or document `DATABASE_URL`; generate baseline Prisma migrations |
| **ERR-03** | **P1**   | `apps/api/src/routes/status-page.routes.js:605,658`                                | ESLint `no-undef`: `'logger' is not defined`                                                                   | `logger` used in `.catch()` without importing it                                                                              | Import `logger` from `../config/logger.js`                                                                     |
| **ERR-04** | **P1**   | `apps/worker/src/index.js` (runtime)                                               | `Foreign key constraint violated on the constraint: probes_regionCode_fkey`                                    | Worker attempts `prisma.probe.create()` for `us-east-1` before `ProbeRegion` rows are seeded                                  | Seed default `ProbeRegion` rows or upsert `ProbeRegion` before registering probe                               |
| **ERR-05** | **P1**   | `apps/web/src/pages/Monitoring/MonitoringPage.jsx:1-23` & `monitoring.api.js:9-10` | Stub page + 404 API paths `/monitoring/:id/checks`                                                             | `MonitoringPage` never wired; `monitoring.api.js` points to unmounted `/monitoring` prefix                                    | Wire `MonitoringPage` to `/services/:id/checks` and SSE events                                                 |
| **ERR-06** | **P1**   | `apps/web/src/pages/Automations/AutomationBuilderPage.jsx:49`                      | Unhandled promise rejection `Network Error` (`pageerror` in Edge)                                              | `automationsApi.getCatalog().then(...)` has no `.catch()` handler                                                             | Add `.catch()` and display error state                                                                         |
| **ERR-07** | **P1**   | `tests/e2e/dashboard-and-palette.spec.js` (Vitest & Playwright)                    | Vitest fails (`Playwright Test did not expect test.describe()`); Playwright fails (`Executable doesn't exist`) | `vitest.config.js` includes `tests/**`; Chromium binary not installed                                                         | Exclude `tests/e2e/**` in `vitest.config.js`; run `npx playwright install chromium`                            |
| **ERR-08** | **P1**   | `apps/api/src/__tests__/status-page-and-public.test.js:382`                        | `AssertionError: expected 1036 to be less than 1000`                                                           | Tight `<1000ms` timing assertion flakes under parallel Vitest execution                                                       | Relax threshold or isolate timing test                                                                         |
| **ERR-09** | **P1**   | `apps/api/src/services/ai-copilot-tools.service.js:220`                            | ESLint `no-constant-binary-expression` on `Number(r.successRate) ?? 100`                                       | `Number(undefined)` is `NaN`, not nullish, so `?? 100` is dead code                                                           | Use `r.successRate ?? 100` before `Number(...)`                                                                |
| **ERR-10** | **P2**   | `packages/db/src/mock-db.js:231`                                                   | ESLint `no-dupe-keys`: `Duplicate key '_auditLogs'`                                                            | Duplicate property in mock-db object literal                                                                                  | Remove duplicate `_auditLogs` key                                                                              |
| **ERR-11** | **P2**   | `apps/web/src/pages/Settings/SettingsPage.jsx:67-71`                               | Silent `// demo fallback` fakes invite success on API failure                                                  | Leftover demo fallback in `handleInvite`                                                                                      | Show real error message instead of faking success                                                              |
| **ERR-12** | **P2**   | `apps/web/src/hooks/useEventStream.js` + 6 frontend files                          | 16 ESLint `no-empty` errors on `catch (_err) {}`                                                               | Empty catch blocks swallow errors silently                                                                                    | Handle or log errors, or add explicit comment if intentional                                                   |
| **ERR-13** | **P2**   | `apps/web/src/constants/routes.js:29`                                              | `ROUTES.SLA_REPORTS` (`/sla-reports`) not in `router.jsx`                                                      | Dead route constant                                                                                                           | Mount route or remove unused constant                                                                          |
| **ERR-14** | **P2**   | `npm run format:check`                                                             | 224 files fail Prettier formatting check                                                                       | Formatting not enforced in CI                                                                                                 | Run `npm run format` and add to CI                                                                             |

---

## 9. Security Status

- **SSRF Guard (`packages/ssrf-guard`):** `safeFetch` / `validateUrl` blocks private/loopback/metadata IPs, normalizes IP encodings, pins resolved IP, and revalidates redirects. Grep across `apps/api`, `apps/worker`, `apps/ingest`, `apps/status`, and `packages` found **no** unguarded `fetch`/`axios`/`http.request` calls for monitor/webhook outbound requests (only client SDK `packages/client` and OpenAPI Swagger UI inline JS).
- **PostgreSQL RLS (`packages/db/src/rls.sql`):** `FORCE ROW LEVEL SECURITY` and `apiwatch_app` (`NOBYPASSRLS`) defined for **54 tables**, but `schema.prisma` has **104 models** (many newer Phase C/D tables lack RLS policies in `rls.sql`, and `rls.sql` is not auto-applied by `db:push`).
- **Secrets & Vault (`packages/vault`):** AES-256-GCM envelope encryption (`vault:v1:...`), key rotation CLI, and recursive Pino/audit redaction (`packages/shared/src/redact.js`). `secrets-safety.test.js` passes (6/6).
- **Auth & Rate Limiting:** Argon2id hashing, rotating refresh tokens with family revocation, double-submit CSRF (`csrf.js`), TOTP 2FA, login rate limiter, and Helmet + CORS.
- **Dependency Audit (`npm audit --omit=dev`):** **5 high-severity vulnerabilities** (`deepmerge-ts <8.0.0`, `effect <=3.22.0`, `@prisma/config`, `prisma`, `zod <4.6.6`).

---

## 10. Data, Performance & DevOps Status

- **Data & Performance:** Composite PK partitioning SQL exists (`packages/db/src/migrations/partitions.sql`, `telemetry_partitions.sql`), plus `PartitionManager` and `RollupEngine` (`1m`/`1h`/`1d` percentiles). Frontend bundle passes budget: **JS = 532.96 KB gzip** (limit 650 KB), **CSS = 15.84 KB gzip** (limit 50 KB).
- **DevOps:**
  - `docker-compose.yml` only defines `postgres`, `redis`, `ingest`, and `otel-demo` — **missing `api`, `worker`, `web`, and `status` services**.
  - Only `apps/otel-demo/Dockerfile` exists; **no Dockerfiles** for `api`, `worker`, `web`, `ingest`, or `status`.
  - `.github/workflows/ci.yml` only runs 3 Vitest files + `web` build + `check-perf-budget.js` + Playwright + `eval` — it **skips `npm run lint`, `npm run format:check`, and the other 50 Vitest suites**.
  - No automated database backup scripts found.

---

## 11. Tech Debt & Risks

1. **API Boot Fragility & Mock-Heavy Test Blindspot (Critical):** All 51 passing Vitest suites use `mock-db.js` or mocks, which completely missed the fatal `studio.service.js:10` import `SyntaxError` that crashes the real Express server.
2. **Schema/Migration Drift:** No `prisma/migrations` directory; relying on `prisma db push` + manual SQL files (`rls.sql`, `partitions.sql`) risks drift between dev and prod.
3. **Partial RLS Coverage:** 54 RLS policies vs 104 models means newer tenant tables rely solely on application-layer `organizationId` scoping.
4. **CI Coverage Gap:** CI runs only 3 of 53 test files and skips ESLint, allowing syntax/undef bugs to land on `main`.

---

## 12. Prioritized Next Steps

- **P0 (Now):**
  1. **[ERR-01 / C4]** Fix `logger` import in `apps/api/src/services/studio.service.js:10` to `../config/logger.js` and re-run live API smoke tests.
  2. **[ERR-02 / A2]** Fix root `db:push` env loading (e.g. `dotenv`) and generate baseline `prisma/migrations` + automated `rls.sql` application.
- **P1 (Next):** 3. **[ERR-03, ERR-09 / C7, D3]** Fix undefined `logger` in `status-page.routes.js:605,658` and `Number(r.successRate) ?? 100` in `ai-copilot-tools.service.js:220`. 4. **[ERR-04 / B2, C2]** Seed default `ProbeRegion` rows so `apps/worker` probe registration succeeds on clean DBs. 5. **[ERR-05, ERR-06 / B8, D4]** Implement `MonitoringPage.jsx` against `/services/:id/checks` and add `.catch()` to `AutomationBuilderPage.jsx:49`. 6. **[ERR-07, ERR-08 / A1, E2]** Exclude `tests/e2e` from `vitest.config.js`, install Playwright Chromium, and expand `.github/workflows/ci.yml` to run full `npm test` and `npm run lint`.
- **P2 (Later):** 7. **[E1]** Add Dockerfiles and Compose services for `api`, `worker`, `web`, and `status`. 8. **[A2 / E3]** Audit all 104 Prisma models for missing RLS policies in `rls.sql` and upgrade `zod` / `prisma` to resolve the 5 high-severity `npm audit` advisories. 9. **[ERR-10..14]** Clean up `mock-db.js` duplicate key, `SettingsPage.jsx` demo fallback, empty `catch` blocks, and Prettier formatting.

---

## 13. How to Run the Project Locally (Verified Commands Only)

```powershell
# 1. Start PostgreSQL 16 (Note: Redis on port 6379 conflicted with an existing host container; ensure 6379 is free or already running)
docker compose up -d postgres

# 2. Generate Prisma Client & Push Schema (DATABASE_URL must be set in shell)
$env:DATABASE_URL="postgresql://postgres:postgrespassword@localhost:5432/apiwatch?schema=public"
npm run db:generate
npm run db:push

# 3. Build Web & Check Performance Budget
npm run build
node scripts/check-perf-budget.js

# 4. Run Tests & AI Eval
npm test
npm run eval

# 5. Start Worker & Web (Note: dev:api currently crashes on startup due to ERR-01)
npm run dev:worker
npm run dev:web
```

---

## 14. Appendix

### Trimmed Raw Command Outputs

- `npx eslint . --quiet`: Exit code 1 — `26 problems (26 errors, 0 warnings)` (`status-page.routes.js:605,658`, `ai-copilot-tools.service.js:220`, `mock-db.js:231`, `dashboard-and-palette.spec.js:34-36`, `useEventStream.js`, `IncidentCopilotPanel.jsx`, `AlertingPage.jsx`, `AiUsagePage.jsx`, `IncidentDetailsPage.jsx`, `IncidentsPage.jsx`, `ServiceDetailsPage.jsx`, `SettingsPage.jsx`).
- `npm run format:check`: Exit code 1 — `Code style issues found in 224 files.`
- `npm test`: Exit code 1 — `Test Files 2 failed | 51 passed (53)`, `Tests 1 failed | 349 passed (350)` (`tests/e2e/dashboard-and-palette.spec.js`, `apps/api/src/__tests__/status-page-and-public.test.js:382` `1036 < 1000`).
- `npm run build`: Exit code 0 — `✓ 2327 modules transformed`, `dist/assets/index-D0ut_fUP.js 1,954.77 kB | gzip: 545.75 kB`, `✓ built in 26.01s`.
- `node scripts/check-perf-budget.js`: Exit code 0 — `Dashboard Route Performance Budget: JS=532.96 KB gzip (limit 650 KB), CSS=15.84 KB gzip (limit 50 KB)`.
- `npm run eval`: Exit code 0 — `Eval complete (22 incidents): citationValidityRate=100%, hypothesisHitRate=100%, guardrailComplianceRate=100%`.
- `npx playwright test --reporter=list`: Exit code 1 — `2 failed` (`Executable doesn't exist at ...\chrome-headless-shell.exe`).
- `npm audit --omit=dev`: Exit code 1 — `5 high severity vulnerabilities` (`deepmerge-ts`, `effect`, `@prisma/config`, `prisma`, `zod`).
- `npm run dev:api`: Crashed — `SyntaxError` in `apps/api/src/services/studio.service.js:10`.
- `npm run dev:worker`: Started scheduler & leader election; logged `Foreign key constraint violated on the constraint: probes_regionCode_fkey`.
- `curl.exe -sS -i http://localhost:5000/health`: `curl: (7) Failed to connect to localhost:5000`.
- `curl.exe -sS -o NUL -w "HTTP %{http_code}\n" http://localhost:5173/`: `HTTP 200`.

### Key Files Inspected

- Root: `package.json`, `README.md`, `docker-compose.yml`, `.env.example`, `vitest.config.js`, `playwright.config.js`, `.github/workflows/ci.yml`, `scripts/check-perf-budget.js`, `docs/architecture.md`
- Backend: `apps/api/src/app.js`, `apps/api/src/server.js`, `apps/api/src/routes/health.js`, `apps/api/src/routes/alert.routes.js`, `apps/api/src/routes/alerting.routes.js`, `apps/api/src/routes/org.routes.js`, `apps/api/src/routes/status-page.routes.js`, `apps/api/src/middleware/auth.js`, `apps/api/src/services/studio.service.js`, `apps/api/src/services/ai-copilot-tools.service.js`, `apps/worker/src/index.js`, `apps/ingest/src/app.js`, `apps/status/src/app.js`
- Packages: `packages/db/package.json`, `packages/db/prisma/schema.prisma`, `packages/db/src/index.js`, `packages/db/src/rls.sql`, `packages/ssrf-guard/src/guard.js`
- Frontend: `apps/web/package.json`, `apps/web/src/app/router.jsx`, `apps/web/src/constants/routes.js`, `apps/web/src/services/api.js`, `apps/web/src/services/*.api.js`, `apps/web/src/pages/Monitoring/MonitoringPage.jsx`, `apps/web/src/pages/Settings/SettingsPage.jsx`, `apps/web/src/pages/Automations/AutomationBuilderPage.jsx`, `apps/web/src/pages/Usage/UsagePage.jsx`, `apps/web/src/pages/Admin/PlatformAdminPage.jsx`
