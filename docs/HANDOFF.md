# APIWatch — Project Handoff Guide

**Last Updated:** 2026-12-24  
**Audited Commit:** `4357664` (branch `main`; `local/ultra-hardening` is currently at `fb30cb2`, 7 commits behind `main`)  
**Current Audit Status:** **76.4%** overall (`2675 / 35`), **80.8%** MVP (`1050 / 13`) — see [docs/PROJECT_STATUS.md](./PROJECT_STATUS.md) and [docs/status.json](./status.json).

---

## 1. Prerequisites & Isolation Rules

- **Node.js:** `>= 20` (tested on `v26.13.1`, `npm 12.2.3`)
- **Docker & Docker Compose:** v2+
- **Dedicated Redis:** Host port **`6380`** with key prefix **`apiwatch:`** (never use another project's Redis on `6379`).
- **Dedicated Databases:** Use `_dev`, `_test`, or `_audit` databases (e.g. `apiwatch`, `apiwatch_test`, `apiwatch_audit`). `npm run db:reset` refuses to run unless `NODE_ENV !== 'production'` and the database name ends with `_dev`, `_test`, or `_audit`.

---

## 2. How to Run

### Local Development

```bash
cp .env.example .env
# Confirm .env uses REDIS_URL=redis://localhost:6380 and REDIS_KEY_PREFIX=apiwatch:

docker compose up -d postgres redis
npm install
npm run db:generate
npm run db:deploy        # applies versioned migrations 0001..0006 (incl. FORCE RLS & partitions)
npm run db:seed          # idempotent plans, flags, and probe regions

npm run doctor           # checks Node, env vars, Docker, Postgres, Redis 6380, migrations
npm run dev:all          # starts api (:5000), worker, web (:5173), ingest (:5001), status (:3002)
```

### Production-Hardened Local Container Stack

```bash
npm run docker:build     # builds all local Docker images
npm run stack:up         # starts docker-compose.prod.yml (PgBouncer, Nginx, non-root read-only)
npm run stack:smoke      # runs smoke checks against the running stack
npm run stack:down       # stops the stack
```

### Local Documentation Site (VitePress)

```bash
npm run docs:dev         # local dev server
npm run docs:build       # regenerates api-reference.md & builds docs/.vitepress/dist
```

### Optional Local Monitoring Stack

```bash
docker compose --profile monitoring up -d prometheus alertmanager alert-webhook
```

---

## 3. How to Test

### Verified in Offline Sandbox (`2026-12-24`)

```bash
npm run lint             # Exit 0 — 0 errors, 128 warnings
npm run format:check     # Exit 0 — All matched files use Prettier code style
npm run check:imports    # Exit 0 — 220 modules dynamically imported, 0 errors
npm run check:ssrf       # Exit 0 — 0 violations outside @apiwatch/ssrf-guard
npm run check:parity     # Exit 0 — 288 UI calls match 2,052 Express routes & 1,184 OpenAPI ops
npm run test:unit        # Exit 0 — 86/86 files, 489/489 tests passed (87.87s)
npm run build            # Exit 0 — 2,361 modules built (41.40s)
node scripts/check-perf-budget.js   # Exit 0 — JS=630.39 KB / 650 KB, CSS=17.52 KB / 50 KB
npm run eval             # Exit 0 — 22 incidents: 100% citation / hit / guardrail
```

### Requires Live Docker (Postgres 16 + Redis `6380`) / Network

```bash
npm run test:coverage       # Unit suite + ratcheted V8 coverage thresholds
npm run test:integration    # Real Postgres + Redis 6380 suite (incl. rls-postgres.test.js)
npm run test:all            # Unit + integration summary runner
npm run e2e:install         # One-time Playwright Chromium install (if missing)
npm run test:e2e:web        # Web E2E + Axe a11y + Web Vitals
npm run test:e2e:lifecycle  # Boots Postgres + Redis + API + Worker + Web & runs full lifecycle
npm run test:flakiness      # 3x run flakiness detector (tests/quarantine.json)
npm run test:fuzz           # OpenAPI fuzzer against dedicated apiwatch_fuzz_test DB
npm run db:drift            # Prisma migrate diff drift check
npm run audit:check         # Dependency audit gate (requires internet access to registry.npmjs.org)
```

---

## 4. How to Demo (Offline & Idempotent)

```bash
docker compose up -d postgres redis
npm run db:deploy
npm run demo
npm run dev:all
```

- **Organization:** Acme Cloud Platform (`acme-cloud-demo`)
- **Demo Login:** `demo@apiwatch.local` / `DemoPassword!2026`
- **Web App:** `http://localhost:5173`
- **API:** `http://localhost:5000` (OpenAPI docs at `/docs`, spec at `/openapi.json`)
- **Public Status Page:** `http://localhost:3002/acme-cloud-status`
- **OTLP Ingest Key:** `ak_ingest_demo_acme_cloud_offline_2026` (`http://localhost:5001`)

Re-running `npm run demo` is safe and idempotent (deterministic UUIDs and upserts).

---

## 5. Known Gaps & Open Issues

| ID                        | Severity | Area                                   | Description                                                                                                                                                                                                                                                      |
| ------------------------- | -------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **NEW-01**                | **P1**   | Git safety hook                        | `.git/hooks/pre-push` exists (`exit 1`), **but** `.git/config` has `core.hookspath=.husky/_` and `.husky/pre-push` is missing — so `git push` bypasses `.git/hooks/pre-push`.                                                                                    |
| **NEW-02**                | **P1**   | Audit gate                             | `scripts/check-security-audit.mjs` fails open when offline (`ENOTFOUND registry.npmjs.org` yields 0 findings and exit `0`).                                                                                                                                      |
| **NEW-03**                | **P2**   | Lint warnings                          | `128` ESLint warnings remain (`no-console` in scripts/docs, unused `orderBy` args in `mock-db.js`). `0` errors.                                                                                                                                                  |
| **NEW-04**                | **P2**   | Legacy SQL                             | `packages/db/src/rls.sql` lists only `54` `FORCE RLS` tables; migrations `0002_rls` + `0006_sync_schema_and_rls` are the real source of truth (`114/114` org-scoped models).                                                                                     |
| **NEW-05**                | **P2**   | Branch state                           | Workspace is on `main` (`4357664`), 7 commits ahead of `local/ultra-hardening` (`fb30cb2`). Version bump commit and local tag were left for the user to execute on `local/ultra-hardening`.                                                                      |
| **NEW-06**                | **P3**   | Bundle headroom                        | Dashboard JS bundle is `630.39 KB gzip` vs `650 KB` limit (`19.61 KB` headroom).                                                                                                                                                                                 |
| **NEW-07**                | **P3**   | Stale doc notes                        | `docs/quality.md` mentions two issues (`api-parity.test.js` failure and `redactObject` lint error) that are now resolved at `4357664`.                                                                                                                           |
| **Partial items**         | Info     | `docs/quality.md`, `docs/game-days.md` | Partial Stryker runs on Windows (`assertions.js`, `slo-engine.js`, `incident-reducer.js`); headless Axe `color-contrast` disabled; chaos drills #4/#7 slowed under WSL2 Postgres fsync; `3` tests quarantined in `tests/quarantine.json` (expires `2027-01-15`). |
| **Transitive advisories** | Info     | `docs/security/dependency-audit.md`    | `zod` v3 (`GHSA-mrhx-c7xc-m3w5`, mitigated by `1mb` body limit) and dev-only `vitepress` -> `vite@5.4.21`. Re-verify online before sharing.                                                                                                                      |
| **Licenses**              | Info     | `docs/licenses.md`                     | `0` strong copyleft, `0` unknown; `15` weak-copyleft `MPL-2.0` packages to review before public redistribution.                                                                                                                                                  |

---

## 6. Planned List (From `docs/feature-matrix.md` & ADRs)

- **Billing & Stripe Metering** — architecture in [docs/adr/0001-billing-integration.md](./adr/0001-billing-integration.md).
- **SSO / SAML 2.0** — architecture in [docs/adr/0001-saml-sso-integration.md](./adr/0001-saml-sso-integration.md).
- **SMS Alerting (Twilio / SNS)** — channel enum/UI placeholder only; no live SMS provider wired.
- **Email (SMTP) & Web Push Live Providers** — delivery engines built; require real SMTP/VAPID credentials (currently `Partial`).
- **Kubernetes / Helm Charts** — Docker Compose production stack is built; Helm/K8s manifests planned.
- **SOC 2 / ISO 27001 Certifications** — ASVS L2 & STRIDE checklists documented; formal external audit planned.

---

## 7. Exact Commands to Run Yourself Before Sharing

Run these locally in order:

```powershell
# 1. Confirm you are on local/ultra-hardening with the latest fixes (no rebase/force-reset)
git checkout local/ultra-hardening
git merge --ff-only main

# 2. Fix the pre-push safety hook under Husky so pushes remain blocked locally (NEW-01)
Set-Content -Path .husky/pre-push -Value "#!/bin/sh`necho `"Pushing is disabled for this task`"`nexit 1"
git hook run pre-push   # should print "Pushing is disabled for this task" and exit 1

# 3. Verify environment, live DB, Redis 6380, security audit, and full suites
npm run doctor
npm run audit:check
npm run lint
npm run format:check
npm run test:all
npm run test:e2e:web
npm run test:e2e:lifecycle
npm run stack:up
npm run stack:smoke
npm run stack:down

# 4. Scan for leaked secrets before sharing (if gitleaks is installed)
gitleaks detect --config .gitleaks.toml --source .

# 5. Confirm no untracked .env, .secrets/, or backups/ will be shared
git status --ignored -s

# 6. Local version bump (1.0.0 -> 1.1.0), conventional commits, and LOCAL tag (DO NOT PUSH)
npm version 1.1.0 --no-git-tag-version
git add package.json package-lock.json
git commit -m "chore(release): bump version to 1.1.0"

git add docs/audit/history/ docs/PROJECT_STATUS.md docs/status.json docs/sbom.cdx.json docs/licenses.md CHANGELOG.md docs/HANDOFF.md
git commit -m "docs(release): add 2026-12-24 audit, SBOM, license report, CHANGELOG, and HANDOFF"

git tag -a v1.1.0 -m "APIWatch v1.1.0 (local hardened release)"
git tag -l
```

_(Optional cleanup when you decide to share externally: remove the temporary `.husky/pre-push` and `.git/hooks/pre-push` block only when you are intentionally ready to publish to a remote you control.)_
