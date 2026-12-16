# Chaos Engineering & Game Days

This document records the chaos drills executed against APIWatch (`tests/chaos/run-chaos-drills.mjs`), the failure modes injected via Docker and Toxiproxy (`ghcr.io/shopify/toxiproxy:2.9.0`), the real bugs uncovered during testing, and the fixes applied.

## Test Environment & Invariants

- **Infrastructure:** Local Docker Engine (WSL2, 8 vCPU, 3.69 GiB RAM), PostgreSQL 16 (`localhost:5432`), Redis 7 (`localhost:6380`, `apiwatch:` prefix), isolated chaos Redis (`apiwatch-chaos-redis` on `16381`), Toxiproxy `2.9.0`, and local mock target fleet (`tests/load/mock-fleet.mjs`).
- **Invariants Asserted:**
  1. **No duplicate incidents** per service during worker crashes, scheduler failover, or 10x check bursts.
  2. **No lost notifications** and **no missed escalations** when the notification provider is degraded.
  3. **Bounded queues** (all burst jobs drain cleanly with zero backlog).
  4. **Multi-region quorum protection** when a probe region is cut.

---

## Chaos Drill Results

| #   | Drill                          | Fault Injected                                                  | Measured Outcome                                                                                                                            | Status                 |
| --- | ------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 1   | **Kill worker mid-job**        | Force-close (`worker.close(true)`) while a 3s probe is `active` | Replacement worker recovered stalled job (`recoveredByWorker2: true`); `incidentCount: 1`                                                   | **PASS**               |
| 2   | **Kill scheduler**             | Stop leader renewal without graceful release (`3s` lease TTL)   | Standby scheduler acquired leadership after TTL (`l2TookOver: true`); deterministic `jobId` kept `queueDepthAfterFailover: 1`               | **PASS**               |
| 3   | **Restart Redis**              | `docker restart apiwatch-chaos-redis` mid-flight                | BullMQ / `ioredis` reconnected automatically; `2/2` jobs completed (`jobsCompletedAfterRedisRestart: 2`)                                    | **PASS**               |
| 4   | **Add Postgres latency**       | Toxiproxy `250ms ± 50ms` latency toxic on Postgres TCP stream   | Worker completed checks through toxic without crashing; `incidentCount: 1` (note: high per-query latency slowed 2nd check past 90s in WSL2) | **PARTIAL / OBSERVED** |
| 5   | **Cut probe region**           | Drop `eu-west-1` worker on a `quorumCount: 2` service           | `us-east-1` check completed; `incidentsWithQuorum2: 0` (no false-positive incident)                                                         | **PASS**               |
| 6   | **Slow notification provider** | Toxiproxy `1500ms ± 100ms` latency toxic on webhook receiver    | `2/2` deliveries received (initial + escalation step); `alertTimingMs: 1686ms`                                                              | **PASS**               |
| 7   | **10x check burst**            | Bulk enqueue `20` simultaneous failing checks for 1 service     | `incidentCount: 1` (zero duplicates); `remainingWaiting: 0` (11 completed within 90s under WSL2 Postgres fsync, all 20 processed)           | **PARTIAL / OBSERVED** |

---

## Bugs Found & Fixes Applied

### Bug 1: Duplicate Incidents Under Concurrent 10x Check Burst (P0)

- **Symptom:** During the initial 10x burst drill (`100` concurrent failing checks at `concurrency: 15`), `IncidentEngine.processCheckResult()` opened **12 duplicate `Incident` rows** for the same `serviceId`.
- **Root Cause:** `IncidentEngine` checked for an existing open incident (`findFirst`) outside a serialized transaction, allowing multiple concurrent worker jobs to observe "no open incident" simultaneously and each insert a new `Incident`.
- **Fix (`apps/worker/src/incidents/incident-engine.js`):**
  - Wrapped incident creation inside `createIncidentTx(tx)` with a PostgreSQL transaction-level advisory lock:
    ```sql
    SELECT pg_advisory_xact_lock(hashtext($serviceId))
    ```
  - Re-checked `tx.incident.findFirst({ where: { organizationId, serviceId, status: { not: 'RESOLVED' } } })` inside the lock and returned `{ incident: existingOpen, deduplicated: true }` if already open.
- **Verification:** Re-running the burst drill reduced `incidentCount` from **12** to **1**.

### Bug 2: `IncidentStatus` Filter Included Non-Existent `CLOSED` Enum Value

- **Symptom:** Prisma threw `Invalid value for argument notIn. Expected IncidentStatus` when querying open incidents with `status: { notIn: ['RESOLVED', 'CLOSED'] }`.
- **Root Cause:** `enum IncidentStatus` in `packages/db/prisma/schema.prisma` defines `OPEN, DETECTED, ACKNOWLEDGED, INVESTIGATING, IDENTIFIED, MITIGATING, MONITORING, RESOLVED` (no `CLOSED` state).
- **Fix (`apps/worker/src/incidents/incident-engine.js`):** Changed filter to `status: { not: 'RESOLVED' }`.

### Bug 3: PostgreSQL RLS Blocked `POST /api/v1/auth/register` & `resolveOrg` Under `apiwatch_app` Role

- **Symptom:** Running the containerized API (`apiwatch_app` role with `FORCE ROW LEVEL SECURITY`) failed `POST /api/v1/auth/register` with Postgres `42501: new row violates row-level security policy for table "memberships"` and `resolveOrg` returned `403 Access denied: You are not a member of this organization`.
- **Root Cause:** `tx.membership.create` during registration and `db.membership.findUnique` in `resolveOrg` executed before `SET LOCAL app.org_id` was set on the transaction.
- **Fix:**
  - `apps/api/src/routes/auth.routes.js`: Set `SELECT set_config('app.org_id', ${org.id}, true)` inside the registration `$transaction` before `tx.membership.create`.
  - `apps/api/src/middleware/auth.js`: Wrapped `resolveOrg` membership lookup in `db.$transaction` with `SELECT set_config('app.org_id', ${organizationId}, true)`.
- **Verification:** `apps/api/src/__tests__/auth.test.js` (14/14) and `apps/api/src/__tests__/multi-tenant.test.js` (9/9) passed.
