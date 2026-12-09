# APIWatch — Multi-Tenant API Monitoring and Reliability Platform

APIWatch is a developer-centric, multi-tenant API monitoring, uptime tracking, and reliability platform. It continuously probes HTTP/HTTPS endpoints, tracks latency percentiles, detects outages, manages incident lifecycles, and triggers real-time alerts.

---

## Architecture & Monorepo Layout

APIWatch is structured as an npm workspaces monorepo:

```text
APIWatch/
├── apps/
│   ├── api/                   # Express HTTP API: Auth, RBAC, Custom Roles, API Keys, Audit Logs
│   ├── web/                   # React 19 + Vite + Tailwind web application (Command Center, Services, Incidents, Alerting, Team)
│   ├── worker/                # BullMQ queue processor for scheduled checks
│   └── ingest/                # High-throughput check result & telemetry ingestion service
├── packages/
│   ├── db/                    # Prisma ORM, PostgreSQL 16 RLS policies, least-privilege role
│   ├── shared/                # Zod-validated schemas, typed env loader, redaction, error hierarchy
│   ├── ssrf-guard/            # Outbound HTTP client with SSRF, DNS rebinding & adversarial defense
│   ├── vault/                 # AES-256-GCM envelope encryption, key rotation service & CLI
│   └── evidence/              # Cryptographic SHA-256 hash chains & HMAC incident snapshot proofs
├── docs/                      # Architectural & security specifications
├── docker-compose.yml         # PostgreSQL 16 (named volume, healthcheck) + Redis 7
├── .env.example               # Root environment variable template
├── vitest.config.js           # Monorepo-wide Vitest configuration
├── eslint.config.js           # ESLint 9 configuration with restricted imports
└── package.json               # Root npm workspaces configuration
```

---

## Architectural Rules & Guarantees

1. **Multi-Tenant Isolation:** Every database query and worker job is strictly scoped by `organizationId`. Client-supplied IDs are never trusted without tenant verification.
2. **PostgreSQL 16 Row-Level Security (RLS):** Enforced natively on all tenant tables using `current_setting('app.org_id')` and a least-privilege `apiwatch_app` role without `BYPASSRLS`. Tests prove cross-tenant reads are blocked even if application-layer filters are deliberately omitted.
3. **Zod Validation & Central Error Handling:** All inputs are validated with Zod schemas. Centralized error handling guarantees stable error codes and **never leaks stack traces** in client API responses.
4. **Envelope Encryption at Rest (`@apiwatch/vault`):** Secrets and sensitive authentication headers are encrypted at rest with AES-256-GCM (`vault:v1:...`) and never returned in API payloads or printed in logs. Supports zero-downtime key rotation.
5. **SSRF Guarding (`@apiwatch/ssrf-guard`):** All outbound network probes route strictly through `@apiwatch/ssrf-guard`, preventing access to private IPv4/IPv6 subnets (127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, link-local, AWS/cloud metadata 169.254.169.254), normalizing decimal/hex/octal encodings, pinning resolved IPs against DNS rebinding, and strictly revalidating redirects.
6. **Cryptographic Incident Evidence (`@apiwatch/evidence`):** Generates immutable SHA-256 evidence hash chains and HMAC incident snapshot proofs for verifiable SLA compliance.

---

## Authentication & Security Architecture

### 1. Password Hashing & 2FA

- Passwords hashed using **Argon2id** (memory: 19456 KB, iterations: 2, parallelism: 1).
- Optional **TOTP 2FA** (RFC 6238, 30s window, dynamic truncation) with setup, verify, enable, challenge, and disable flows.
- Email verification and secure password reset token flows.

### 2. Token Lifecycle & Rotation

- **Access Token:** Short-lived JWT (15 minutes), containing `{ sub: userId, email, jti: uuid }`.
- **Refresh Token:** Cryptographically strong token stored hashed (SHA-256) in the database with an assigned `family` UUID.
- **HTTP-Only Secure Cookie:** Delivered via `Set-Cookie: refresh_token=...; HttpOnly; SameSite=Lax; Path=/; Secure`.
- **Rotation & Replay Detection:** On each `/api/v1/auth/refresh`, the previous token is invalidated, and a new token in the same family is issued. If a revoked token is re-submitted, the entire token family is immediately revoked.
- **CSRF Protection:** Cookie-based operations enforce double-submit verification matching the `csrf_token` cookie against the `X-CSRF-Token` request header.
- **Login Rate Limiting:** Sliding window limiter protects `/api/v1/auth/login` against brute force.

### 3. Tenant RBAC & Middleware Guards

- **Standard Roles:** `OWNER` (rank 4) > `ADMIN` (rank 3) > `ENGINEER` (rank 2) > `VIEWER` (rank 1).
- **Custom Roles Table:** Supports organization-defined roles with granular permission arrays (e.g. `monitors:create`, `members:invite`, `*` wildcards).
- **Hashed API Keys:** `ak_live_...` format with SHA-256 hash lookup, granular scopes, expiration, and asynchronous last-used tracking. Plain secret is shown only once at creation.
- `resolveOrg`: Scopes requests by verifying user's active membership or API key in `organizationId`. Returns 403 Forbidden for cross-tenant access.
- `requireRole(...roles)`: Verifies minimum standard role rank.
- `requirePermission(...permissions)`: Verifies granular permissions against standard roles, custom roles, or API key scopes.
- **Invite Member Flow:** `OWNER` or `ADMIN` creates an invitation (`POST /api/v1/orgs/:organizationId/invites`), supporting standard and custom roles, accepted via `POST /api/v1/invites/:token/accept`.

### 4. Audit Logging & Redaction

- Centralized audit service records every authentication, 2FA, invitation, role mutation, and monitor action.
- Deep recursive redaction scrubs all passwords, tokens, API keys, and sensitive headers before storage.
- Search API with filters by action, actor, entityType, entityId, and date range.
- CSV and JSON export capabilities for compliance and forensics.

---

## Prerequisites

- **Node.js:** v20.0.0+ (Tested on Node 26)
- **npm:** v10+ (Workspaces enabled)
- **Docker & Docker Compose:** Docker Compose v2+

---

## Quickstart

### 1. Clone & Configure Environment

```bash
cp .env.example .env
```

Verify or adjust environment variables in `.env`:

```ini
PORT=5000
DATABASE_URL=postgresql://postgres:postgrespassword@localhost:5432/apiwatch?schema=public
REDIS_URL=redis://localhost:6380
REDIS_KEY_PREFIX=apiwatch:
JWT_SECRET=apiwatch_dev_super_secret_jwt_key_at_least_32_characters_long
ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
```

### 2. Start Infrastructure Containers

Start PostgreSQL 16 and Redis 7 in the background:

```bash
docker compose up -d
docker compose ps
```

### 3. Install Dependencies & Generate Prisma Client

```bash
npm install
npm run db:generate
npm run db:push
```

### 4. Run Development Servers

Run services individually or concurrently:

```bash
# Run Express API server (starts on http://localhost:5000)
npm run dev:api

# Run BullMQ background worker
npm run dev:worker

# Run Telemetry Ingestion service
npm run dev:ingest

# Run React Vite frontend (starts on http://localhost:5173)
npm run dev:web

# Run Standalone Status Page service (starts on http://localhost:3002)
npm run dev:status

# Run all 5 services concurrently with prefixed logs ([api], [worker], [web], [ingest], [status])
npm run dev:all

# Verify local environment, Docker, Postgres, Redis (6380), and Prisma migrations
npm run doctor
```

---

## Health & Readiness Probes

### Liveness Probe (`/health` and `/api/v1/health`)

Returns immediate HTTP 200 indicating the API service process is up.

```bash
curl -i http://localhost:5000/health
```

### Readiness Probe (`/ready` and `/api/v1/ready`)

Verifies live connectivity to both PostgreSQL (via `SELECT 1`) and Redis (via `PING`).

```bash
curl -i http://localhost:5000/ready
```

---

## API Endpoints Reference

### Authentication & 2FA

- `POST /api/v1/auth/register` - Register user & default organization (`OWNER`).
- `POST /api/v1/auth/login` - Authenticate, supports TOTP 2FA challenge, sets rotating refresh token cookie.
- `POST /api/v1/auth/2fa/setup` - Generate TOTP secret & QR data URL.
- `POST /api/v1/auth/2fa/enable` - Verify code and enable TOTP 2FA.
- `POST /api/v1/auth/2fa/verify` - Complete 2FA login challenge with code.
- `POST /api/v1/auth/2fa/disable` - Disable TOTP 2FA with current password.
- `POST /api/v1/auth/refresh` - Rotates refresh token in cookie, issues new access token (CSRF protected).
- `POST /api/v1/auth/logout` - Revokes session and clears cookie.
- `POST /api/v1/auth/verify-email/request` & `/confirm` - Email verification flow.
- `POST /api/v1/auth/password-reset/request` & `/confirm` - Password reset flow.

### Organizations, RBAC & API Keys

- `GET /api/v1/orgs/:organizationId/members` - List organization members.
- `POST /api/v1/orgs/:organizationId/invites` - Invite a new member (`OWNER` or `ADMIN`).
- `POST /api/v1/invites/:token/accept` - Accept invitation and join organization.
- `GET /api/v1/orgs/:organizationId/roles` & `POST ...` - Manage custom roles.
- `GET /api/v1/orgs/:organizationId/api-keys` & `POST ...` - Manage hashed API keys.
- `GET /api/v1/orgs/:organizationId/monitors` - List monitors scoped strictly by organization.
- `POST /api/v1/orgs/:organizationId/monitors` - Create monitor (`OWNER`, `ADMIN`, `ENGINEER`).
- `GET /api/v1/orgs/:organizationId/services` & `POST ...` - Manage services, service groups, environments, and assertion configurations.
- `POST /api/v1/services/test-request` - Live probe with SSRF guard and real-time assertion evaluation breakdown.
- `GET /api/v1/services/:id/checks` - Retrieve recent check result history with per-assertion failure diagnostics.
- `POST /api/v1/services/bulk-actions` - Perform bulk pause, resume, or delete across selected services.
- `POST /api/v1/services/:id/simulate-flip` - Trigger simulated outage flip, opening an incident and broadcasting real-time SSE.
- `GET /api/v1/events` & `GET /api/v1/orgs/:organizationId/events` - Server-Sent Events (SSE) stream with Redis pub/sub fan-out (`apiwatch:events:*`).
- `GET /api/v1/orgs/:organizationId/incidents` - Query incidents with multi-state filters and severity breakdown.
- `GET /api/v1/orgs/:organizationId/incidents/:id` - Detailed incident view with timeline, comments, links, and MTTD/MTTR metrics.
- `GET /api/v1/incidents/ack/:token` - One-click incident acknowledgment from notification links without requiring login.
- `POST /api/v1/orgs/:organizationId/incidents/:id/status` - Transition incident lifecycle (`DETECTED` -> `ACKNOWLEDGED` -> `INVESTIGATING` -> `IDENTIFIED` -> `MITIGATING` -> `MONITORING` -> `RESOLVED`).
- `POST /api/v1/orgs/:organizationId/incidents/:id/merge` - Merge duplicate/related incidents into a parent incident.
- `GET /api/v1/orgs/:organizationId/incidents/metrics` - Compute MTTD, MTTR, and severity metrics.
- `GET /api/v1/orgs/:organizationId/alert-channels` & `POST ...` - Manage notification channels (`EMAIL`, `SLACK`, `DISCORD`, `TEAMS`, `WEBHOOK`) with AES-256-GCM vault encryption.
- `POST /api/v1/orgs/:organizationId/alert-channels/:id/test` - Test-notification endpoint validating dispatch before production alerting.
- `GET /api/v1/orgs/:organizationId/alert-rules` & `POST ...` - Manage alert rules with severity, environment, team routing, and quiet hours.
- `GET /api/v1/orgs/:organizationId/escalation-policies` & `POST ...` - Manage multi-step escalation policies with step delay timeouts.
- `GET /api/v1/orgs/:organizationId/on-call-schedules` & `POST ...` - Manage on-call rotations (daily/weekly/custom) with temporary user overrides.
- `GET /api/v1/orgs/:organizationId/maintenance-windows` & `POST ...` - Manage scheduled maintenance windows suppressing notifications.
- `GET /api/v1/orgs/:organizationId/analytics/availability` - Aggregate service availability calculations over time ranges.
- `GET /api/v1/orgs/:organizationId/analytics/percentiles` - Rolling latency percentiles (p50, p75, p90, p95, p99) over time.
- `GET /api/v1/orgs/:organizationId/analytics/error-rate` - Aggregated error rates and failure counts.
- `GET /api/v1/orgs/:organizationId/analytics/top-failing` & `slowest` - Top failing services and latency leaderboards.
- `GET /api/v1/orgs/:organizationId/analytics/most-unstable` - Outage frequency and degradation counts.
- `GET /api/v1/orgs/:organizationId/analytics/region-comparison` & `environment-comparison` - Regional and environment breakdowns.
- `GET /api/v1/orgs/:organizationId/analytics/region-health` - Map-style region health, latency, active probes, and quorum status.
- `GET /api/v1/orgs/:organizationId/audit-logs` - Query audit logs with filtering.
- `GET /api/v1/orgs/:organizationId/audit-logs/export` - Export audit logs as CSV or JSON (`OWNER`, `ADMIN`).

### Probes & Distributed Multi-Region Workers

- `GET /api/v1/probes/regions` - List all active probe regions and edge locations.
- `POST /api/v1/probes/regions` - Register a new probe region (`OWNER`, `ADMIN`).
- `PATCH /api/v1/probes/regions/:code` - Update probe region status or coordinates.
- `GET /api/v1/probes` - List registered probe worker instances and their health status.
- `POST /api/v1/probes/register` - Register a probe worker with a region.
- `POST /api/v1/probes/token` - Generate an HMAC-SHA256 signed probe authentication token.
- `POST /api/v1/probes/heartbeat` - Probe heartbeat reporting with signed token authentication.

### Domain Ownership Verification

- `GET /api/v1/domain-verification` - List domain verifications for the active tenant organization.
- `POST /api/v1/domain-verification/verify-request` - Generate DNS TXT record or file token challenge.
- `POST /api/v1/domain-verification/verify` - Perform live verification check (`DNS_TXT` or `FILE_TOKEN`).
- `DELETE /api/v1/domain-verification/:id` - Delete domain verification record.

### Security Checks & Security Events

- `GET /api/v1/security-events` - Query security events with filtering by severity, check type, status, and service.
- `GET /api/v1/security-events/summary` - Aggregated security event counts by severity and check type.
- `GET /api/v1/security-events/:id` - Detailed security event record.
- `PATCH /api/v1/security-events/:id/resolve` - Resolve security event with resolution notes.

### Multi-Step Workflows

- `GET /api/v1/workflows` & `POST ...` - Manage ordered multi-step synthetic HTTP workflows with regional scheduling.
- `POST /api/v1/workflows/test-run` - Execute ephemeral test runs of workflow steps in real time without persisting to database.
- `GET /api/v1/workflows/:id` & `PATCH ...` & `DELETE ...` - View, update, and delete workflow definitions.
- `POST /api/v1/workflows/:id/run` - Trigger an immediate manual workflow run.
- `GET /api/v1/workflows/:id/runs` - List past workflow execution history and run status.
- `GET /api/v1/workflows/runs/:runId` - Retrieve detailed workflow run breakdown with per-step results, timings, and extracted variables.

### Postman-like Studio

- `POST /api/v1/studio/execute` - Execute server-side HTTP requests through `@apiwatch/ssrf-guard` with per-org rate limits.
- `POST /api/v1/studio/import/postman` - Import Postman collections (v2.0 / v2.1) into collections and requests.
- `POST /api/v1/studio/import/openapi` - Import OpenAPI 3.0+ specifications into collections and requests.
- `GET /api/v1/studio/collections` & `POST ...` - Manage request collections and folder structures.
- `GET /api/v1/studio/collections/:id/export` - Export collections as standard Postman v2.1 JSON.
- `GET /api/v1/studio/requests` & `POST ...` - Manage saved studio requests.
- `POST /api/v1/studio/requests/:id/promote-to-monitor` - **Promote to Monitor in Two Clicks**: Converts a saved studio request into an active production `Service` monitor with encrypted vault credentials.
- `GET /api/v1/studio/environments` & `POST ...` - Manage environment variable sets for request interpolation.
- `GET /api/v1/studio/history` & `DELETE ...` - Query and clear recent request execution history.

---

## Testing & Quality Assurance

APIWatch includes comprehensive unit, integration, tenant-isolation, and adversarial test suites:

```bash
# Run unit tests (Vitest, excludes tests/e2e/**)
npm run test:unit

# Run unit tests with V8 coverage thresholds for critical packages
npm run test:coverage

# One-time local setup for Playwright Chromium browser
npm run e2e:install

# Run Playwright E2E tests
npm run test:e2e

# Run linter
npm run lint
```

Test coverage includes:

- **Multi-Step Workflows Engine & Incident Pinpointing:** Tests sequential execution of ordered HTTP steps, per-step assertions, nested JSONPath variable extraction, `{{variable}}` interpolation across headers/urls/bodies, shared authentication inheritance and step overrides, conditional step skips, per-step backoff retries, step timings, and automated incident creation naming the exact failing step (e.g. 6-step checkout flow failing at step 5 opens incident explicitly naming step 5).
- **Postman-like Studio & Promotion in Two Clicks:** Tests server-side request execution via SSRF guard, sliding-window per-organization rate limits (120 req/min), automated history logging, OpenAPI 3 import, Postman v2.1 import/export, and seamless two-click promotion from an imported Postman request into an active monitored `Service` with envelope-encrypted vault secrets.
- **Distributed Multi-Region Probes & Worker Queues:** Tests regional BullMQ check queues (`service-checks-${region}`), HMAC-SHA256 signed probe token generation & verification, periodic worker heartbeats, and region health aggregations.
- **Quorum Rules & Degradation vs Outage:** Proves an isolated regional outage degrades service health (`DEGRADED`) without declaring the service `DOWN` or triggering false-positive incidents; full outage incidents open only when failing regions meet or exceed quorum count.
- **Domain Ownership Verification:** Tests challenge generation and live verification for `DNS_TXT` records (`_apiwatch-challenge.<domain>`) and `FILE_TOKEN` HTTP challenges. Proves security checks reject unverified target domains with `OWNERSHIP_NOT_VERIFIED` (HTTP 403).
- **Advanced Security Checks & Security Events:** Tests SSL certificate chain validity, hostname matching, and expiry warnings at 30, 14, 7, and 3 days; DNS record matches and propagation consistency; TCP connect handshake latency; HTTP-to-HTTPS redirect validation and loop detection; security headers (HSTS, CSP, server version banners, weak TLS 1.0/1.1 detection); and automated `SecurityEvent` creation.
- **Tenant Isolation:** Proves PostgreSQL RLS blocks cross-tenant reads even when app filters are disabled.
- **Service & ServiceGroup Engine:** Tests full CRUD, GIN-indexed tag filtering, plan limits (min interval, max services), pause/resume, clone, bulk CSV import, and zero secret leakage.
- **Scheduler & Check Worker Pipeline:** Tests Redis lock leader election, deterministic `jobId = serviceId:bucket` deduplication, jitter dispersal, transient backoff retries, dead-letter queue (DLQ), and a 500 seeded service benchmark running on schedule with 0 missed and 0 duplicate jobs.
- **Per-Service Assertions Engine:** Tests status code, response time, body contains/regex, header equals, JSONPath exists/equals/compare, JSON Schema, response size, and isolated VM sandboxed JavaScript assertions.
- **Multi-Region Quorum & Incident Lifecycle:** Tests multi-region quorum outage determination, failure/success hysteresis thresholds, flapping service deduplication (guaranteeing exactly 1 incident during flapping), complete 7-stage lifecycle transitions, MTTD/MTTR computation, chronological timeline collation, comments, and links.
- **Alerting & Escalation System:** Tests channels (email, Slack, Discord, Teams, signed HMAC-SHA256 webhook with vault encryption), multi-step escalation policies, on-call rotation schedules with overrides, quiet hours suppression, maintenance window suppression, recovery notifications, and token-based link acknowledgment.
- **Monthly Range Partitioning & Raw SQL Rollups:** Tests raw SQL monthly range partitioning (`check_results_partitioned`), automated partition lifecycle manager (creating next month's partition, dropping expired partitions), rollup engine into `metric_aggregates` (1m, 1h, 1d) with watermarks, closed buckets, ON CONFLICT upsert, percentile aggregations (p50, p75, p90, p95, p99), and index usage verification with EXPLAIN ANALYZE on 10M rows.
- **Adversarial SSRF:** Tests loopbacks, RFC1918, 169.254.169.254, hex/octal/decimal IPs, DNS rebinding, redirect-to-internal, slow-loris, and oversized payloads.
- **Auth & RBAC Matrix:** Argon2id, rotating refresh tokens, 2FA, custom roles, API key authentication, and audit trails.
- **Secrets Safety:** Proves raw credentials and ciphertexts never appear in API responses or logs.

---

## Feature Roadmap

- [x] Multi-Tenant PostgreSQL RLS & Prisma Extension
- [x] Complete Auth Lifecycle (Argon2id, Refresh Tokens, CSRF, TOTP 2FA)
- [x] Custom Roles & Hashed API Keys
- [x] Adversarially Hardened SSRF Guard
- [x] Envelope Encryption & Zero-Downtime Key Rotation
- [x] Cryptographic SLA Evidence Chains
- [x] Audit Logging & Compliance Export
- [x] Service, ServiceGroup & Environment Observability Model (with GIN index & CSV import)
- [x] BullMQ Distributed Scheduler (Redis lock leader election, deterministic bucketing, jitter, DLQ)
- [x] Per-Service Multi-Rule Assertions Engine (JSONPath, JSON Schema, Regex, Sandboxed JS)
- [x] Multi-Region Quorum & Health Hysteresis State Machine
- [x] Full Incident Lifecycle Management (`DETECTED` -> `RESOLVED`), MTTD/MTTR, Timeline & Merging
- [x] Alert Channels (Email, Slack, Discord, Teams, Signed Webhooks with Vault Encryption)
- [x] Alert Rules (Conditions, Severity Routing, Team Routing, Quiet Hours)
- [x] Multi-Step Escalation Policies & On-Call Rotation Schedules with Overrides
- [x] Scheduled Maintenance Windows (Alert Suppression) & Acknowledge-from-Link
- [x] Check Results Monthly Range Partitioning (`(id, checkedAt)` Composite PK) & Automated Lifecycle
- [x] Raw SQL Metric Rollup Engine (`metric_aggregates` 1m/1h/1d with Closed Buckets & Percentiles)
- [x] Aggregate Analytics Endpoints (Availability, Latency Percentiles, Error Rates, Top Failing)
- [x] React 19 + TanStack Query Web UI (Alerting, Analytics Dashboards & Map-Style Region Health)
- [x] Distributed Multi-Region Probe Workers & Signed Token Authentication
- [x] Domain Ownership Verification (`DNS_TXT` & `FILE_TOKEN`)
- [x] Advanced Security Checks (SSL Expiry Warnings, DNS, TCP, Redirect, Security Headers) & `SecurityEvent` Records
- [x] Multi-Step Workflows (Ordered Steps, JSONPath Variable Extraction, `{{var}}` Interpolation, Exact Failing Step Incident Naming, Visual Builder)
- [x] Postman-like Studio (Request Builder, Environments, Collections, History, Postman & OpenAPI Import/Export, Two-Click 'Promote to Monitor')
- [ ] Automated SLA Anomaly Detection _(Planned)_
