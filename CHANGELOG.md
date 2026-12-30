# Changelog

All notable changes to APIWatch are documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

> **Note:** This repository is maintained locally on an offline hardening workflow. The version bump commit and local git tag (`v1.1.0`) are staged as instructions in [docs/HANDOFF.md](./docs/HANDOFF.md) because switching from `main` to `local/ultra-hardening` was not permitted during the audit session.

## [Unreleased] — Proposed `1.1.0` (Local Hardening Release)

### Added

- **Browser Monitors & Isolated Probe (`apps/browser-probe`, `apps/api`, `apps/worker`, `apps/web`):** Playwright-based synthetic browser journeys with SSRF egress proxy auditing, Web Vitals capture, signed artifact storage, script builder UI, and run viewer.
- **Runbooks & Live Checklists:** Shared schemas, API routes, Slack/alert matching, runbook library, analytics, and in-incident live checklist UI.
- **Infrastructure Metrics, Deploy Gate & Customer Correlation:** Host/infrastructure explorer, CI/CD deploy-gate API and UI, customer CSV/JSON import, impact computation, and incident correlation rules.
- **Self-Observability & Operations Pack:** Prometheus `/metrics` endpoints across all processes, local Prometheus/Grafana/Alertmanager stack, dead man's switch, internal self-monitoring tenant seed, and operations runbooks (`docs/operations/`).
- **Web Push & PWA:** Manifest/service worker offline cache, mobile incident view, Web Push subscription endpoints, push-ack handler, and push escalation notifier.
- **Production Container Stack & Demo:** 10 Dockerfiles (`api`, `worker`, `ingest`, `status`, `web`, `browser-probe`, `agent`, `otel-demo`, `migrator`, `pgbouncer`), `docker-compose.prod.yml` with PgBouncer and Nginx reverse proxy, `scripts/stack.mjs`, `scripts/doctor.mjs`, and idempotent offline `npm run demo` seed.
- **Quality, Chaos & Performance Suites:** Stryker mutation testing config, `fast-check` property-based tests, OpenAPI fuzzer (`scripts/fuzz-openapi.mjs`), Axe a11y/Web Vitals & visual regression Playwright suites, flakiness runner (`scripts/check-flakiness.mjs`), k6 load tests, and Toxiproxy chaos drills (`docs/game-days.md`).
- **Database Migrations & Security Tooling:** 6 versioned Prisma migrations (`0001_init`–`0006_sync_schema_and_rls`) with `114/114` organization-scoped tables covered by `FORCE ROW LEVEL SECURITY`, `scripts/check-imports.mjs`, `scripts/check-ssrf-enforcement.mjs`, `scripts/check-api-parity.mjs`, `scripts/check-security-audit.mjs`, `scripts/generate-authz-sweep.mjs`, `vitest.rls.config.js`, `.gitleaks.toml`, `.github/dependabot.yml`, `SECURITY.md`, STRIDE threat model, and ASVS L2 checklist.
- **Documentation & Release Artifacts:** Local VitePress docs site (`docs/`), OpenAPI reference, CycloneDX 1.5 SBOM (`docs/sbom.cdx.json`), offline third-party license report (`docs/licenses.md`), archived baseline audit (`docs/audit/history/`), and handoff guide (`docs/HANDOFF.md`).

### Fixed

- **ERR-01 (P0):** Fixed ESM startup crash in `apps/api/src/services/studio.service.js:10` (`logger` import path corrected to `../config/logger.js`).
- **ERR-02 (P0):** Fixed root `db:*` commands failing without manual `DATABASE_URL` by loading root `.env` in `packages/db/src/cli.js` and added baseline Prisma migrations.
- **ERR-03 (P1):** Imported `logger` in `apps/api/src/routes/status-page.routes.js`.
- **ERR-04 (P1):** Auto-ensured `ProbeRegion` rows via `ensureProbeRegion` in `apps/worker/src/heartbeat.js:112` before probe registration.
- **ERR-05 (P1):** Replaced `MonitoringPage.jsx` stub with a 522-line real-time monitoring console wired to `/services/:serviceId/checks`, `/probes/regions`, `/services/test-request`, and SSE.
- **ERR-06 (P1):** Added `.catch()` error handling in `apps/web/src/pages/Automations/AutomationBuilderPage.jsx`.
- **ERR-07 (P1):** Excluded `tests/e2e/**` from `vitest.unit.config.js` so Vitest no longer invokes Playwright specs.
- **ERR-08 (P1):** Stabilized concurrency timing assertion in `apps/api/src/__tests__/status-page-and-public.test.js` using median-of-3 measurement.
- **ERR-09 (P1):** Fixed `Number(r.successRate ?? 100)` precedence in `apps/api/src/services/ai-copilot-tools.service.js`.
- **ERR-10 (P2):** Removed duplicate `_auditLogs` key in `packages/db/src/mock-db.js`.
- **ERR-11 (P2):** Removed silent demo fallback on invite error in `apps/web/src/pages/Settings/SettingsPage.jsx`.
- **ERR-12 (P2):** Resolved all 16 ESLint `no-empty` catch blocks across frontend files.
- **ERR-13 (P2):** Removed unused `ROUTES.SLA_REPORTS` constant from `apps/web/src/constants/routes.js`.
- **ERR-14 (P2):** Formatted all 224 files to pass `npm run format:check`.
- **Reliability & RLS:** Serialized incident creation with `pg_advisory_xact_lock(hashtext($serviceId))` to prevent duplicate incidents under burst load; fixed invalid `CLOSED` enum filter; set `app.org_id` RLS context inside auth registration and `resolveOrg` transactions; fixed infinite loop on bare `!` in query parser.
- **CI Fixes (`c2ad027`–`4357664`):** Resolved unit, integration, `browser-probe` Dockerfile, and E2E lifecycle failures; added missing `LogsExplorerPage.jsx` and `0005_metrics_partitioning` adjustments.

### Security

- Upgraded vulnerable `cross-spawn`, `vitest`/`tinypool`, and `prisma` advisories; documented remaining Zod v3 / VitePress Vite 5 mitigations in [docs/security/dependency-audit.md](./docs/security/dependency-audit.md).
- Enforced `@apiwatch/ssrf-guard` across outbound HTTP/DNS/TCP/TLS calls via ESLint and `npm run check:ssrf`.
- **Known Open Security Audit Items:** `.husky/pre-push` is missing while `core.hookspath=.husky/_` bypasses `.git/hooks/pre-push` (`NEW-01`); `scripts/check-security-audit.mjs` fails open when offline (`NEW-02`).

## [1.0.0] — Baseline (`a6d9326`, 2026-12-07)

- Initial monorepo across 5 apps (`api`, `worker`, `web`, `ingest`, `status`, plus `otel-demo`) and 7 shared packages (`db`, `shared`, `ssrf-guard`, `vault`, `evidence`, `cli`, `client`).
- Core multi-tenant API monitoring, incident lifecycle, alerting, SLOs, anomaly detection, status pages, OTLP ingest, AI copilot + eval harness, automations, custom dashboards, postmortems, Slack ChatOps, GitOps sync, and public `/v1` API.
- Baseline audit archived in [docs/audit/history/PROJECT_STATUS-2026-12-07-baseline.md](./audit/history/PROJECT_STATUS-2026-12-07-baseline.md) (`68.6%` overall, `73.1%` MVP).
