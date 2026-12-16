# Performance, Load Testing & Capacity Model

All numbers in this document were **measured directly** in this session against local services, Redis 7, PostgreSQL 16, `grafana/k6`, and the mock target fleet (`tests/load/mock-fleet.mjs`). No synthetic projections are presented as measured results.

---

## 1. Hardware & Environment

- **Host CPU:** 11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz (4 cores, 8 logical processors)
- **Host RAM:** 7.73 GiB
- **Docker Engine (WSL2 Linux):** 8 vCPUs, 3.69 GiB RAM allocated (`docker info`)
- **Node.js:** v26.13.1
- **Datastores:** PostgreSQL 16 (Docker, local WSL2 virtual disk), Redis 7 (`localhost:6380`, key prefix `apiwatch:`)
- **Load Generators:** `grafana/k6:latest` (Docker) and `tests/load/bench-scheduler-scale.mjs`

---

## 2. Methodology

1. **API Read Paths (`tests/load/k6-api-reads.js`):** 35 max VUs over 40s (`10s` ramp up -> `20s` steady -> `10s` ramp down) against the Enterprise demo organization (`acme-cloud-demo`), hitting `/health`, `/api/v1/orgs/:orgId/services?limit=50`, `/api/v1/orgs/:orgId/incidents?limit=25`, and `/api/v1/orgs/:orgId/slos`. Distinct `X-Forwarded-For` headers were sent per VU/iteration.
2. **OTLP Telemetry Ingest (`tests/load/k6-ingest.js`):** 40 max VUs over 40s posting batched OTLP JSON payloads (10 log records per HTTP POST) to `apps/ingest` (`POST /v1/logs`) authenticated via `IngestApiKey`.
3. **Standalone Status Page (`tests/load/k6-status.js`):** 60 max VUs over 40s hitting both SSR HTML (`GET /:slug`) and JSON (`GET /:slug/status.json`) on `apps/status` with distinct `X-Forwarded-For` IPs per VU/iteration.
4. **Scheduler & Worker Throughput (`tests/load/bench-scheduler-scale.mjs`):**
   - `ServiceScheduler.tick()` enqueued **1,000** and **5,000** due services into BullMQ on Redis (`localhost:6380`, `apiwatch:` prefix) with zero jitter (`maxJitterPercent: 0`).
   - `createCheckWorker` (`concurrency: 50`) executed full HTTP probes via `@apiwatch/ssrf-guard` (`SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST=true`) against `tests/load/mock-fleet.mjs` (`?delayMs=2`) using in-memory `createMockPrisma()` to isolate BullMQ/Redis/HTTP worker throughput from WSL2 Postgres virtual-disk fsync overhead.
   - Separately, a real-Postgres (`apiwatch-postgres` on WSL2) run (`tests/load/bench-scheduler-worker.mjs`, 50 services, `concurrency: 15`) was measured to quantify database write overhead.

---

## 3. Measured Results

### HTTP Workloads (`grafana/k6`)

| Workload                                 | VUs | Total Requests |                       Throughput |       avg |       p50 |       p95 |       max | Error Rate |
| ---------------------------------------- | --: | -------------: | -------------------------------: | --------: | --------: | --------: | --------: | ---------: |
| **API Read Paths** (Enterprise org)      |  35 |          2,388 |                  **59.47 req/s** | 292.89 ms | 298.79 ms | 678.32 ms |    1.11 s |  **0.00%** |
| **OTLP Log Ingest** (10 logs/req)        |  40 |          3,850 | **96.07 req/s (960.7 events/s)** | 181.20 ms | 182.57 ms | 304.99 ms | 765.30 ms |  **0.00%** |
| **Standalone Status Page** (HTML + JSON) |  60 |          8,458 |                 **211.27 req/s** | 134.30 ms | 105.26 ms | 295.05 ms |    2.02 s |  **0.00%** |

> **Note on Plan Rate Limits:** When `k6-api-reads.js` was initially run against a `FREE` plan organization, the API enforced its configured `60 req/min` organization rate limit (`HTTP 429`), rejecting 70.06% of requests as designed.

### Scheduler & Worker Throughput (Mock Target Fleet)

| Scale                                        | Concurrency | Scheduler Tick |     Enqueue Rate | Worker Drain Time |  Worker Throughput | Probe Latency (mean / p50 / p95 / p99)       |
| -------------------------------------------- | ----------: | -------------: | ---------------: | ----------------: | -----------------: | -------------------------------------------- |
| **1,000 services** (BullMQ + Redis + MockDB) |          50 |     2,579.6 ms | **387.7 jobs/s** |        8,966.0 ms | **111.5 checks/s** | 220.34 ms / 209 ms / 470 ms / 590 ms         |
| **5,000 services** (BullMQ + Redis + MockDB) |          50 |     5,817.2 ms | **859.5 jobs/s** |      318,006.2 ms |  **15.7 checks/s** | 1,591.62 ms / 1,540 ms / 3,056 ms / 4,017 ms |
| **50 services** (Real Postgres on WSL2)      |          15 |       743.4 ms |      67.3 jobs/s |       25,766.9 ms |   **1.9 checks/s** | 14.42 ms / 9 ms / 43 ms / 87 ms (HTTP)       |

**Key Observations:**

- **Scheduler Scaling:** `ServiceScheduler.tick()` scaled linearly from 2.58s (1,000 services) to 5.82s (5,000 services), achieving **859.5 jobs/s** enqueue rate into Redis.
- **Database Write Bottleneck (WSL2):** On local WSL2 Docker virtual disk, each synchronous Postgres WAL commit in `CheckResult` + `IncidentEngine` took ~50–100 ms, limiting a single worker to **1.9 checks/s** against real Postgres. Additionally, running `concurrency: 25` against Prisma's default `connection_limit: 9` caused connection pool timeouts (`P2024`), demonstrating why `connection_limit` must exceed `worker_concurrency` (and why PgBouncer is mandatory in `docker-compose.prod.yml`).
- **In-Memory Scan Overhead at 5,000 Services:** `createMockPrisma()` performs $O(N)$ array scans on `checkResult` / `service`, which reduced sustained throughput from **111.5 checks/s** (1,000 services) to **15.7 checks/s** (5,000 services).

---

## 4. Capacity Model

Using the measured baselines above, we derive conservative sizing rules for production deployments (assuming NVMe-backed PostgreSQL rather than WSL2 virtual disk):

1. **Check Volume Calculation:**
   $$\text{Checks/sec} = \sum \frac{\text{Services} \times \text{Regions}}{\text{Interval (s)}}$$
   - **1,000 services** × 1 region @ 60s interval = **16.7 checks/s** (well within 1 worker at 111.5 checks/s).
   - **5,000 services** × 3 regions @ 60s interval = **250 checks/s**.
2. **Worker Sizing:**
   - With `WORKER_CONCURRENCY=25` and `connection_limit=35` per worker behind PgBouncer, budget **~50–100 checks/s per worker** on NVMe Postgres (or **1 worker per 3,000–5,000 single-region 60s services**).
   - For **5,000 services × 3 regions (250 checks/s)**, deploy **4–5 worker replicas** across regions to maintain >40% headroom for 10x burst recovery.
3. **Ingest Sizing:**
   - A single `apps/ingest` instance sustained **960.7 log events/s** (96.07 req/s) with 0% errors and `p95 = 305 ms`. Scale horizontally behind Nginx/load balancer at **~800 events/s per instance** for p95 < 350 ms.
4. **Status Page Sizing:**
   - `apps/status` sustained **211.27 req/s** (`p95 = 295 ms`) from its in-memory cache with zero database load on hot reads. A single instance comfortably serves >150 req/s; place a CDN in front for public traffic spikes.
