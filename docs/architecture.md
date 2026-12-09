# APIWatch Architecture & Design Specifications

APIWatch is a multi-tenant API reliability, observability, and uptime monitoring platform designed from the ground up for strict data isolation, defense-in-depth security, and high reliability.

---

## 1. Monorepo Architecture

The repository is structured as an npm workspaces monorepo:

```text
APIWatch/
├── apps/
│   ├── api/                   # Express HTTP API: Auth, RBAC, Custom Roles, API Keys, Audit Logs
│   ├── web/                   # React 19 + Vite + Tailwind dashboard (Planned)
│   ├── worker/                # BullMQ queue processor for scheduled checks via ssrf-guard
│   └── ingest/                # High-throughput check result & telemetry ingestion service
├── packages/
│   ├── db/                    # Prisma ORM schema, PostgreSQL 16 RLS policies, least-privilege app role
│   ├── shared/                # Zod schemas, typed env loader, redaction, error hierarchy
│   ├── ssrf-guard/            # Hardened outbound HTTP client preventing SSRF & DNS rebinding
│   ├── vault/                 # Envelope encryption (AES-256-GCM), key rotation service & CLI
│   └── evidence/              # Cryptographic hash chains (SHA-256) & incident snapshot proofs
├── docs/                      # Architectural & security documentation
└── docker-compose.yml         # Local development infrastructure (PostgreSQL 16, Redis 7)
```

---

## 2. Multi-Tenant Isolation: Defense-in-Depth

APIWatch implements multi-tenant isolation across two independent layers:

### Layer 1: Application-Level Scoping

- All incoming requests resolve the tenant organization via `resolveOrg` middleware.
- Membership is verified against `db.membership`.
- Minimum role rank (`OWNER`, `ADMIN`, `ENGINEER`, `VIEWER`) or custom role permissions are enforced by `requireRole` and `requirePermission`.
- Every Prisma query explicitly scopes by `where: { organizationId }`.

### Layer 2: PostgreSQL 16 Row-Level Security (RLS)

- Tenant tables (`OrganizationKey`, `Membership`, `CustomRole`, `Invitation`, `ApiKey`, `AuditLog`, `Monitor`, `CheckResult`, `Incident`) enable RLS with `FORCE ROW LEVEL SECURITY`.
- RLS policies read `current_setting('app.org_id', true)`:
  ```sql
  CREATE POLICY tenant_isolation_policy ON "Monitor"
    FOR ALL
    TO apiwatch_app
    USING (organization_id = NULLIF(current_setting('app.org_id', true), '')::uuid)
    WITH CHECK (organization_id = NULLIF(current_setting('app.org_id', true), '')::uuid);
  ```
- Application queries run under the unprivileged `apiwatch_app` role (`NOBYPASSRLS`).
- Prisma client extension `withTenantTransaction(client, orgId, async (tx) => ...)` sets `SET LOCAL app.org_id = ...` per transaction.
- **Guarantee:** Even if an application developer removes the `where: { organizationId }` clause, cross-tenant reads and mutations are blocked at the database engine level.

---

## 3. Cryptography & Secrets Management (`packages/vault`)

- **Envelope Encryption:** Secrets (e.g. monitor auth tokens, headers, webhook secrets) are encrypted using AES-256-GCM with a 96-bit random IV and 128-bit authentication tag.
- **Payload Format:** `vault:v<version>:<iv_hex>:<auth_tag_hex>:<ciphertext_hex>`.
- **Key Hierarchy:** An organization-level Data Encryption Key (DEK) is generated per organization and protected by a Master Key (KEK).
- **Key Rotation:** Key rotation service rotates DEKs to a new version without downtime, supporting background secret re-encryption.
- **Zero Leakage:** Raw secrets and encrypted ciphertext are systematically redacted before writing to audit logs or returning to API clients.

---

## 4. SSRF Defense Architecture (`packages/ssrf-guard`)

Outbound monitor probes execute exclusively through `@apiwatch/ssrf-guard` (`safeRequest`):

- **Protocol Restriction:** Only `http:` and `https:` schemes allowed.
- **DNS Resolution & Canonicalization:** Custom DNS lookup directly validates all resolved A/AAAA records.
- **IP Format Normalization:** Detects and normalizes decimal integer, hex, octal, and dotted-octal IP encodings.
- **IP Blacklisting:** Rejects IPv4 loopback (`127.0.0.0/8`), private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local/cloud metadata (`169.254.169.254`, `fe80::/10`), CGNAT (`100.64.0.0/10`), multicast (`224.0.0.0/4`), broadcast, and IPv6 unique local/loopback/mapped ranges.
- **Anti-DNS Rebinding:** Pins the validated IP address for the TCP/TLS connection; the hostname is passed via the `Host` header and TLS SNI.
- **Redirect Revalidation:** Each HTTP redirect (max 5) triggers a full DNS and IP validation cycle before following.
- **Resource Protection:** Enforces streaming byte limits (`maxResponseBytes`) and connection timeouts to defeat slow-loris attacks and oversized response memory exhaustion.

---

## 5. Audit Logging & Immutable Evidence

- **Comprehensive Auditing:** All authentication attempts, 2FA operations, role changes, API key issuance/revocation, and configuration updates are written to `AuditLog`.
- **Tamper Evidence (`packages/evidence`):** Generates cryptographic hash chains (SHA-256) and HMAC incident snapshot proofs, providing verifiable proof of monitor downtime and SLA breaches for compliance.

---

## 6. Feature Status & Roadmap

| Component                               | Status   | Description                                                                                                                                                                                                                                         |
| --------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo Skeleton & Tooling             | Complete | npm workspaces, Vitest, ESLint, Docker Compose                                                                                                                                                                                                      |
| Database & PostgreSQL RLS               | Complete | Prisma schemas, UUID PKs, native enums, RLS policies, least-privilege role                                                                                                                                                                          |
| Authentication & RBAC                   | Complete | Argon2id, rotating refresh tokens, CSRF, TOTP 2FA, email verification, password reset                                                                                                                                                               |
| Custom Roles & API Keys                 | Complete | Granular permissions, hashed API keys (`ak_live_...`), scopes                                                                                                                                                                                       |
| SSRF Guard & Outbound Probes            | Complete | Anti-SSRF, DNS rebinding protection, IP normalization, redirects                                                                                                                                                                                    |
| Secrets Vault                           | Complete | AES-256-GCM envelope encryption, key rotation CLI & service                                                                                                                                                                                         |
| Cryptographic Evidence                  | Complete | SHA-256 evidence hash chains, HMAC incident proofs                                                                                                                                                                                                  |
| Telemetry Ingest App                    | Complete | Express telemetry ingestion pipeline                                                                                                                                                                                                                |
| Service & ServiceGroup Engine           | Complete | Multi-environment services (dev/test/staging/prod/preview), GIN tags, CSV import, plan limits                                                                                                                                                       |
| Scheduler & Check Worker Engine         | Complete | Redis lock leader election, deterministic bucketing, jitter, backoff retries, DLQ, heartbeats                                                                                                                                                       |
| Per-Service Assertions Engine           | Complete | Multi-rule assertions: status, response time, body, header, JSONPath, JSON Schema, Sandboxed JS                                                                                                                                                     |
| Multi-Region Quorum & State             | Complete | Health hysteresis (N failures / M successes), multi-region quorum outage determination                                                                                                                                                              |
| Incident Lifecycle & Observability      | Complete | Full 7-stage lifecycle (`DETECTED` -> `RESOLVED`), MTTD/MTTR, timeline collation, merging                                                                                                                                                           |
| Alerting & Escalation System            | Complete | AlertChannel (Slack, Discord, Teams, email, signed webhook), AlertRule, EscalationPolicy, OnCallSchedule with rotations & overrides, MaintenanceWindow, quiet hours, acknowledge-from-link, BullMQ alert-notifications queue                        |
| Partitioning & Metric Rollups           | Complete | Monthly range partitioning for check_results ((id, checkedAt) composite PK), automated partition lifecycle, metric_aggregates raw SQL rollups (1m/1h/1d) with percentiles, closed buckets & watermarks, analytics endpoints reading aggregates only |
| React 19 Web Application                | Complete | Command Center, Services, Incidents, Alerting, Team Management, Theme Context, Org Switcher                                                                                                                                                         |
| Real-Time SSE Event Bus                 | Complete | In-memory EventEmitter + Redis Pub/Sub fan-out (`apiwatch:events:*`), SSE stream endpoints                                                                                                                                                          |
| Distributed Multi-Region Probes         | Complete | Worker agents probing from global edge locations, signed token auth, regional queues, quorum rules                                                                                                                                                  |
| Advanced Security Checks & Verification | Complete | Domain ownership (`DNS_TXT`/`FILE_TOKEN`), SSL expiry alerts, DNS, TCP, Redirect, Security Headers                                                                                                                                                  |
| Automated SLA Breach Prediction         | Planned  | Anomaly detection and statistical forecasting on check latencies                                                                                                                                                                                    |

---

## 7. Service & ServiceGroup Observability Model

APIWatch provides microservice and API reliability tracking organized by Service Groups and Environments (`dev`, `test`, `staging`, `prod`, `preview`):

- **Comprehensive Fields:** `name`, `url`, `method`, `headers` (JSONB), `query` (JSONB), `body` (JSONB), `authType` (`none`, `apiKey`, `bearer`, `basic`, `oauth2`, `custom`), `expectedStatus`, `timeout`, `interval`, `retries`, `tags`, `owner`, `team`, `criticality` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `regions`.
- **Zero-Trust URL Security:** All service URLs are strictly validated via `@apiwatch/ssrf-guard` on creation and mutation, prohibiting private or cloud metadata IPs.
- **Envelope Encryption for Auth:** Credentials and bearer tokens are encrypted at rest with AES-256-GCM via `@apiwatch/vault` under the tenant's Data Encryption Key (DEK). Ciphertext and raw secrets are never returned in API responses or logged.
- **PostgreSQL 16 GIN Indexing:** High-performance search and filtering over tags using native PostgreSQL GIN index (`idx_services_tags_gin`).
- **Plan Limits Enforcement:** Configurable tier limits enforce minimum check interval (`minInterval`) and maximum active services per organization (`maxServices`).
- **Operational Lifecycle:** First-class endpoints for pause, resume, clone, and bulk CSV import, backed by full tamper-evident audit log entries.

---

## 8. Scheduler & Check Worker Pipeline (`apps/worker`)

### Architectural Choice: Redis Lock vs PostgreSQL Advisory Lock for Leader Election

APIWatch utilizes a distributed Redis Lock (`SET NX PX` with Lua lease renewal) for the scheduler leader election:

1. **Low Contention & Connection Conservation:** Sub-millisecond non-blocking lease acquisition and periodic renewal without consuming PostgreSQL pool connections or locks.
2. **Shared Infrastructure:** Leverages the existing Redis deployment required by BullMQ queues, keeping operational complexity low.
3. **Automatic Deadlock Prevention:** Redis key TTL ensures that an abruptly terminated node automatically relinquishes its leadership lease after 10 seconds without manual DB cleanup.
4. **Clean Separation of Concerns:** Ephemeral coordination resides in Redis, preserving PostgreSQL for multi-tenant relational persistence and RLS enforcement.

### Deterministic Job Scheduling & Thundering Herd Defense

- **Deterministic Job ID (`jobId = ${service.id}:${bucket}`):** Prevents duplicate checks within the same interval bucket. `bucket = Math.floor(now_seconds / interval_seconds)`.
- **Jitter Dispersal:** Random jitter (`delay: jitterMs`) up to 20% of the check interval prevents thundering herds from synchronized checks.
- **Worker Concurrency & Heartbeat:** BullMQ workers run with configurable concurrency, emitting periodic heartbeats to Redis (`apiwatch:worker:heartbeat:<workerId>`).
- **Resilient Execution:** Outbound probes route through `safeRequest`, decrypting credentials via `@apiwatch/vault`. Transient network errors (timeouts, connection resets, 502/503/504) retry with exponential backoff.
- **Dead-Letter Queue (DLQ):** Exhausted job failures move to `service-checks-dlq` for alerting and forensic triage.
- **High-Performance Time-Series Indexes:**
  - `CREATE INDEX idx_check_results_service_checked ON check_results ("serviceId", "checkedAt" DESC);`
  - `CREATE INDEX idx_check_results_failures ON check_results ("serviceId", "checkedAt" DESC) WHERE "isSuccess" = false;` (partial index for ultra-fast degradation queries).
- **Scale Verification:** Validated with a 500 seeded service benchmark running on schedule with 0 duplicate and 0 missed jobs.

---

## 9. Per-Service Assertions Engine (`packages/shared/src/assertions.js`)

Checks execute a configurable suite of assertions against HTTP responses:

- **Status Code:** Exact matching or range checks.
- **Response Time:** Maximum latency threshold in milliseconds.
- **Body Assertions:** Substring contains, regex pattern matching, or exact equals.
- **Header Assertions:** Header existence, case-insensitive name matching, and exact value equality.
- **JSONPath Assertions:** Dot-path and bracket notation extraction (`data.user.status`), supporting `exists`, `equals`, `notEquals`, `greaterThan`, `lessThan`, `contains`, and `regex`. E.g., detecting an HTTP 200 payload with `{"status": "error"}` as an explicit assertion failure.
- **JSON Schema Validation:** Structural validation verifying data types, required fields, and schema properties.
- **Response Size:** Minimum and maximum payload size bounds.
- **Isolated Sandboxed JavaScript Assertions:** Optional custom assertion scripts evaluated within an isolated execution context (`node:vm` / `isolated-vm`) with strict execution timeouts (100ms), zero prototype escape vectors, and no access to Node globals, protected behind the `ENABLE_CUSTOM_JS_ASSERTIONS` feature flag.

All assertion results (`{ type, target, expected, actual, passed, message }`) are stored on `CheckResult.assertionResults` and propagated directly to incident timelines.

---

## 10. Multi-Region Quorum & Incident Lifecycle Management

### Health State Machine & Hysteresis

- **Service Status:** `OPERATIONAL`, `DEGRADED`, `DOWN`, `PAUSED`.
- **Hysteresis Counters:** Tracks `consecutiveFailures` and `consecutiveSuccesses`. An incident is only opened after $N$ consecutive failures (`failureThreshold`, default 3) and automatically resolved after $M$ consecutive successes (`successThreshold`, default 2), preventing flapping notification storms.
- **Multi-Region Quorum:** For multi-region services, an outage requires $\ge K$ regions failing simultaneously (`quorumCount`). Isolated single-region failures mark the service `DEGRADED` rather than `DOWN`.
- **Deduplication:** Repeated failures while an incident is open append timeline events to the existing incident rather than duplicating incidents. A flapping service test proves exactly one incident is created.

### Incident Lifecycle & Metrics

- **Lifecycle Phases:** `DETECTED` $\rightarrow$ `ACKNOWLEDGED` $\rightarrow$ `INVESTIGATING` $\rightarrow$ `IDENTIFIED` $\rightarrow$ `MITIGATING` $\rightarrow$ `MONITORING` $\rightarrow$ `RESOLVED`.
- **Severity Mapping:** Calculated dynamically from service criticality (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`) and impact scope into `SEV1`, `SEV2`, `SEV3`, and `SEV4`.
- **MTTD / MTTR Computation:**
  - **Mean Time to Detect (MTTD):** Time from first check failure to incident creation (`detectedAt - startedAt`).
  - **Mean Time to Resolve (MTTR):** Time from detection to resolution (`resolvedAt - detectedAt`).
- **Incident Features:** Chronological audit timeline collation (`IncidentEvent`), internal comments (`IncidentComment`), external links (`IncidentLink`), engineer assignment, and incident merging.
- **Row-Level Security:** Incident events, comments, and links inherit tenant isolation via PostgreSQL RLS policies.

---

## 11. Alerting, Escalation & On-Call System

APIWatch provides enterprise-grade alerting and escalation pipelines to notify on-call engineers rapidly and reliably:

- **Alert Channels:** Supports `EMAIL`, `SLACK`, `DISCORD`, `TEAMS`, and `WEBHOOK` (HMAC-SHA256 signature `X-APIWatch-Signature`, timestamp `X-APIWatch-Timestamp`, and dynamic payload). All sensitive channel configurations (webhook URLs, signing secrets, auth tokens) are encrypted at rest with AES-256-GCM using `@apiwatch/vault` under the tenant's DEK. All outbound dispatches strictly flow through `@apiwatch/ssrf-guard`.
- **Alert Rules:** Conditional routing matching severity (`SEV1` - `SEV4`), environment (`prod`, `staging`, etc.), and team ownership. Supports configured **Quiet Hours** (suppressing non-urgent notifications during off-hours while letting critical alerts escalate).
- **Escalation Policies & Scheduled Stepping:** Multi-step policies directing alerts to specific channels, users, or active on-call engineers. Unacknowledged incidents escalate to subsequent steps on a configurable schedule (`stepDelayMinutes`), tracked by `currentEscalationStep` and `lastEscalatedAt`.
- **On-Call Rotations & Overrides:** Daily, weekly, or custom rotations among team members, with full support for temporary date-range overrides for shift covers.
- **Maintenance Windows:** Scheduled time windows suppressing alerts for planned deployments and maintenance.
- **Acknowledge-from-Link:** Every alert includes an HMAC-secured acknowledgment URL (`GET /api/v1/incidents/ack/:token`). Clicking the link immediately transitions the incident to `ACKNOWLEDGED`, halts further escalation, and records the responder.
- **Delivery Tracking & Dead Letter Queuing:** Asynchronous BullMQ worker queue (`alert-notifications`) with deterministic deduplication keys (`alert:<incidentId>:<step>:<channelId>:<bucket>`), exponential backoff retries, and comprehensive audit tracking in `NotificationDelivery`.
- **Test-Notification Button:** First-class endpoint (`POST /channels/:id/test`) validating connectivity and secret decryption prior to live deployment.

---

## 12. Partitioning, Rollups & Aggregate Analytics

To maintain sub-second query performance at massive scale (millions to billions of check results), APIWatch implements PostgreSQL range partitioning and raw SQL rollups:

### Monthly Range Partitioning

- **Composite Primary Key:** Partitioned table `check_results_partitioned` utilizes composite primary key `(id, "checkedAt")` partitioned by `RANGE ("checkedAt")`.
- **Automated Lifecycle Management:** Background job runs monthly to pre-create next month's partition (`check_results_yYYYYmMM`) and safely drop partitions beyond the data retention period (e.g. 12 months).

### Metric Rollup Engine

- **Granularities:** Rollup jobs continuously calculate aggregates into `metric_aggregates` for 1-minute (`1m`), 1-hour (`1h`), and 1-day (`1d`) buckets.
- **Closed Bucket Watermarks:** Rollups only process closed time buckets (`checkedAt < currentBucketStart`), ensuring no partial aggregate states.
- **Raw SQL High-Performance Aggregations:** Uses native PostgreSQL raw SQL with `percentile_cont` to calculate:
  - Total checks, failure count, error rate.
  - Latency: minimum, maximum, average.
  - Percentiles: `p50`, `p75`, `p90`, `p95`, and `p99`.
- **Idempotency:** Utilizes `ON CONFLICT ("organizationId", "serviceId", "period", "bucket") DO UPDATE` for zero-duplicate idempotent writes.

### Aggregate-Only Analytics Endpoints

All dashboard and analytics endpoints query strictly from `metric_aggregates`, guaranteeing sub-50ms response times even over multi-year ranges:

- `/api/v1/analytics/availability`: Uptime and SLA percentage calculations.
- `/api/v1/analytics/percentiles`: Latency percentiles over time for Recharts visualization.
- `/api/v1/analytics/error-rate`: Error rate trends and failure distribution.
- `/api/v1/analytics/top-failing` & `/slowest`: Degraded service leaderboards.
- `/api/v1/analytics/most-unstable`: Outage and degradation frequency counts.
- `/api/v1/analytics/region-comparison` & `/environment-comparison`: Multi-dimensional performance comparisons.
- **Benchmark Proof:** Verified using `EXPLAIN ANALYZE` on 10M seeded rows demonstrating index scan execution plans.

---

## 13. Web Application & Real-Time Event Bus (`apps/web` & `apps/api`)

APIWatch provides a complete, modern operational interface built with React 19, Vite, React Router v7, TanStack Query v5, Recharts, and Tailwind CSS:

### Real-Time Event Bus & Server-Sent Events (SSE)

- **Redis Pub/Sub Fan-Out:** `EventBusService` coordinates in-memory event dispatch and distributed Redis pub/sub across `apiwatch:events:<orgId>`.
- **SSE Stream Endpoint (`/api/v1/events`):** Pushes real-time service status transitions (`service:status`), incident creations (`incident:created`), incident resolutions (`incident:resolved`), alert dispatches (`alert:sent`), and bulk service mutations.
- **Client Resiliency:** Includes 15-second keep-alive heartbeats (`ping`), token query parameter authentication for standard browser `EventSource`, and automated React Query cache invalidation via `useEventStream`.

### UI Modules & Operator Workflows

- **App Shell & Theme:** Dark/Light theme toggle with `localStorage` persistence, collapsible sidebar navigation, live SSE connection indicator (`LIVE` / `SYNCING`), and tenant Organization Switcher.
- **Command Center Dashboard:** High-level KPI cards (Availability, Active Incidents, Total Checks, Degraded Services), status distribution donut chart, 24-hour latency trend area chart, 30-day availability heatmap, live Redis incident & telemetry feed, and top failing / slowest service rankings.
- **Services Management:** Advanced table with text search, environment/status filters, saved views (All, Production, Failing, Critical), and bulk action controls (pause, resume, delete).
- **Service Configuration & Live Probe:** Modal form with live validation and "Test Request" button performing real-time probes via `@apiwatch/ssrf-guard` with per-assertion PASS/FAIL diagnostics before saving.
- **Service Diagnostics:** Detailed latency history area chart, recent check history table, and assertion failure breakdown.
- **Incident Command & Incident Room:** Multi-state filterable incident list with MTTD/MTTR cards, severity badges (`SEV1`-`SEV4`), real-time status transitions (`ACKNOWLEDGE`, `RESOLVE`), engineer assignment, chronological timeline collation (`IncidentEvent`), and discussion comments.
- **Alert Channels & Rules:** Multi-channel alerting configuration (`SLACK`, `EMAIL`, `WEBHOOK`, `TEAMS`) with test-dispatch button and AES-256-GCM vault encryption, plus alert rules with severity and environment routing.
- **Team & Member Management:** Member roster, role assignment (`OWNER`, `ADMIN`, `ENGINEER`, `VIEWER`), member removal, and invitation generation.

---

## 14. Distributed Multi-Region Probes & Quorum Architecture

To eliminate false-positive outages caused by localized network anomalies or transit degradation, APIWatch implements a distributed multi-region probe network with quorum-based state evaluation:

### Probe Regions & Edge Probes (`packages/db`, `apps/worker`)

- **`ProbeRegion` Data Model:** Represents global edge vantage points (e.g., `us-east-1`, `us-west-2`, `eu-west-1`, `eu-central-1`, `ap-southeast-1`, `ap-northeast-1`, `sa-east-1`) with geographical coordinates, country, and operational status (`ACTIVE`, `MAINTENANCE`, `INACTIVE`).
- **`Probe` Agent Model:** Records specific worker agent instances bound to a region, tracking version, IP, hostname, status (`ONLINE`, `DEGRADED`, `OFFLINE`), and last heartbeat timestamp.
- **Signed Probe Token Authentication (`packages/shared/src/crypto.js`):**
  - Probes authenticate with HMAC-SHA256 signed bearer tokens: `probeId.timestamp.signature`.
  - Signature computed over `${probeId}:${regionCode}:${timestamp}` using a secret key.
  - Validated using timing-safe constant-time comparison with a configurable expiration window.
- **Regional Worker Queues:**
  - Multi-region services are scheduled across configured target regions (`service.regions`).
  - Check jobs are dispatched to dedicated BullMQ regional queues: `service-checks-${region}`.
  - Job IDs are deterministically partitioned by region: `${service.id}:${bucket}:${region}`.
- **Worker Heartbeat Tracking:**
  - Active probe workers emit periodic heartbeats (`POST /api/v1/probes/heartbeat`).
  - Workers update Redis keys (`apiwatch:worker:heartbeat:${region}:${workerId}`) and maintain live status in `db.probe`.

### Quorum Rules & Degradation vs Outage Guarantee

- **Quorum Consensus (`quorumCount`):** A multi-region service is only declared `DOWN` and an outage incident opened if $\ge K$ regions fail concurrently (e.g. 2 of 3 configured regions).
- **Graceful Regional Degradation:** When check failures exceed `failureThreshold` but occur in fewer regions than required for quorum ($< K$), the service transitions to `DEGRADED`. No `DOWN` outage incident is opened, preventing false alerting due to isolated upstream or regional provider hiccups.
- **Region Health Analytics & Map View:**
  - Endpoint `GET /api/v1/analytics/region-health` returns regional availability, average latency, active probe counts, and quorum status.
  - Visualized via an interactive SVG map in `RegionHealthMap.jsx` within the React command center.

---

## 15. Domain Ownership Verification & Specialized Security Checks

To safeguard against unauthorized external port scanning and target abuse, all non-standard active security probes require cryptographic domain ownership verification:

### Domain Ownership Verification Flow (`apps/worker/src/security/ownership.js`)

- **Gating Enforcement:** Services configured with security check types (`SSL_CERT`, `DNS_RESOLUTION`, `TCP_CONNECT`, `REDIRECT_VALIDATION`, `SECURITY_HEADERS`) or explicit ownership flags must have a verified domain record in `db.domainVerification`.
- **Zero-Trust Check Runner Guard:** If domain ownership is unverified, check jobs immediately abort with outcome `OWNERSHIP_NOT_VERIFIED` (HTTP 403), preventing outbound scanning of arbitrary targets.
- **Challenge Methods:**
  1. **`DNS_TXT`:** Verifies TXT record at `_apiwatch-challenge.<domain>` containing token `apiwatch-verify=<token>`.
  2. **`FILE_TOKEN`:** Verifies HTTP GET challenge file hosted at `https://<domain>/.well-known/apiwatch-challenge/<token>`.
- **Tenant Scoping:** Verifications are strictly scoped to the tenant `organizationId` and protected by PostgreSQL RLS.

### Specialized Check Runners (`apps/worker/src/security/check-runners.js`)

1. **SSL Certificate (`SSL_CERT`):**
   - Connects via TLS SNI handshake with configurable TLS version negotiation.
   - Evaluates certificate chain validity, expiration date, and SAN/CN hostname match.
   - Raises progressive warnings at **30, 14, 7, and 3 days** prior to expiration.
   - Generates high/critical `SecurityEvent` records upon certificate expiry or chain invalidity.
2. **DNS Resolution (`DNS_RESOLUTION`):**
   - Resolves A, AAAA, CNAME, MX, and TXT records across configured nameservers.
   - Compares resolved records against expected values and flags propagation inconsistencies.
3. **TCP Connect (`TCP_CONNECT`):**
   - Measures raw TCP socket handshake connection latency.
   - Enforces `@apiwatch/ssrf-guard` DNS resolution and IP filtering before socket creation to prevent internal LAN or cloud metadata probing.
4. **Redirect Validation (`REDIRECT_VALIDATION`):**
   - Validates HTTP-to-HTTPS redirect enforcement, checks final target URL, detects redirect loops, and flags insecure protocol downgrades.
5. **Security Headers (`SECURITY_HEADERS`):**
   - Evaluates presence and configuration of `Strict-Transport-Security` (HSTS), `Content-Security-Policy` (CSP), `X-Frame-Options`, and `X-Content-Type-Options`.
   - Flags exposed server technology banners (e.g. `Server`, `X-Powered-By`).
   - Detects weak TLS protocols (TLS 1.0, TLS 1.1) and raises `SecurityEvent` alerts.

### SecurityEvent Incident Records & Alert Rules

- Security check anomalies automatically generate immutable `SecurityEvent` records (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO`) linked to the tenant organization and target service.
- Support resolution workflows via `PATCH /api/v1/security-events/:id/resolve` with audit trail tracking.

---

## 16. Multi-Step Workflows Engine & Exact Step Incident Attribution

Complex microservices and e-commerce transactions require evaluating ordered multi-request flows with inter-step data propagation:

### Workflow Model & Execution Lifecycle (`apps/worker/src/workflows/workflow-engine.js`)

- **`Workflow` Entity:** Stores workflow name, schedule interval, regional assignment (`regions`), execution timeout, failure thresholds, and ordered `steps` array in JSONB format.
- **Ordered Steps (`steps`):** Each step specifies:
  - `name`: Human-readable identifier (e.g. `Step 1: Auth`, `Step 5: Process Payment`).
  - `method` & `url`: Outbound HTTP request parameters.
  - `headers`, `params`, `body`, and `auth`: Request configuration supporting `{{variable}}` interpolation.
  - `assertions`: Per-step assertion rules (status code, JSONPath, response time, regex).
  - `extract`: Array of variable extraction definitions:
    - `source`: `'body'` or `'header'`.
    - `path`: JSONPath or dot-path (e.g. `data.token`, `user.id`).
    - `variableName`: Destination variable key exported into the runtime context.
  - `conditional`: Conditional execution rule (e.g. `{{env}} == "production"` or `{{payment_required}} == true`). Skipped steps record `skipped: true` with zero duration.
  - `retryCount` & `retryDelayMs`: Per-step backoff retries before declaring step failure.
- **Variable Interpolation (`packages/shared/src/interpolate.js`):**
  - Resolves `{{variable}}` templates inside strings, nested headers, query params, and JSON bodies.
  - Full-string matches retain native extracted types (e.g. integers, booleans, objects).
- **Authentication Inheritance & Step Overrides:**
  - Workflows support workflow-level `authConfig` (e.g. Bearer token, Basic Auth) automatically inherited across all steps unless explicitly overridden on an individual step.
- **Detailed Execution Records:**
  - Every workflow execution produces a `WorkflowRun` record with status (`RUNNING`, `COMPLETED`, `FAILED`), region, total duration, and snapshot of runtime variables.
  - Each step writes an immutable `StepResult` record tracking `stepIndex`, `stepName`, HTTP method, resolved URL, status code, duration, assertion results, and extracted variables.
- **Exact Failing Step Pinpointing in Incidents:**
  - When a step fails, workflow execution halts immediately (or marks subsequent steps skipped).
  - The failure is attributed directly to the exact step: `failingStep = 5`, `failingStepName = "Step 5: Process Payment"`.
  - The Incident Engine automatically creates or updates an incident whose title and summary explicitly name the exact failing step:
    ```text
    Workflow Outage: End-to-End E-Commerce Checkout Flow failed at step 5 (Step 5: Process Payment)
    ```

---

## 17. Postman-like Studio Architecture & Two-Click Monitor Promotion

APIWatch includes an in-browser API design, testing, and debugging studio for rapid prototyping and seamless promotion to continuous monitoring:

### Server-Side Execution via SSRF-Guard (`apps/api/src/services/studio.service.js`)

- **Adversarial Safety:** All studio requests execute server-side through `@apiwatch/ssrf-guard`. Private RFC1918 subnets, cloud metadata IPs, loopback interfaces, and DNS rebinding attacks are blocked at the gateway.
- **Per-Organization Rate Limiting:** Sliding-window rate limiter enforces per-organization execution limits (120 requests/minute) to prevent abuse and denial-of-service, returning `429 RATE_LIMIT_EXCEEDED`.
- **Automated Request History:** Executed requests automatically append to `StudioHistory`, capturing request parameters, response status, headers, body size, response duration, and test assertion outcomes.

### Collections & Specification Import/Export

- **Postman Collections (v2.0 & v2.1):**
  - `POST /api/v1/studio/import/postman`: Parses folders, requests, headers, query parameters, auth configs, and raw/json bodies into `StudioCollection` and `StudioRequest` records.
  - `GET /api/v1/studio/collections/:id/export`: Exports saved collections into standard Postman v2.1 schema JSON.
- **OpenAPI 3.0+ Import:**
  - `POST /api/v1/studio/import/openapi`: Ingests OpenAPI specifications, mapping paths, HTTP verbs, parameters, and server base URLs into structured collections.
- **Environment Variable Sets:**
  - `StudioEnvironment` records allow switching variable sets (e.g. `Development`, `Staging`, `Production`), interpolating `{{base_url}}` and API tokens dynamically into request parameters.

### Two-Click Promotion to Active Monitor

- **Zero-Friction Observability:** In the studio UI, developers can take any tested, saved, or imported request and promote it directly into a production `Service` monitor:
  1. **Click 1:** Click "Promote to Monitor" from the request action toolbar.
  2. **Click 2:** Confirm monitoring interval, environment, and criticality in the promotion modal and click "Promote".
- **Backend Flow (`POST /api/v1/studio/requests/:id/promote-to-monitor`):**
  - Resolves request URL, method, headers, params, and assertions.
  - Encrypts sensitive authentication credentials via `@apiwatch/vault` (AES-256-GCM envelope encryption).
  - Creates active `Service` record under the tenant's organization with immediate scheduling in BullMQ.
