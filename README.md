# APIWatch — Multi-Tenant API Monitoring & Reliability Platform

APIWatch is a self-hostable, multi-tenant API monitoring, uptime tracking, incident management, and observability platform. It continuously probes HTTP/HTTPS and security endpoints across regions, tracks latency percentiles and SLO error budgets, ingests OpenTelemetry logs/traces/metrics, and drives automated alerting and postmortems.

---

## Screenshots

### Command Center & Custom Dashboards

![APIWatch Command Center](docs/public/images/dashboard.png)

### Services & Multi-Region Probes

![APIWatch Services](docs/public/images/services.png)

### Incident Lifecycle & Correlation

![APIWatch Incidents](docs/public/images/incidents.png)

### Standalone Public Status Page

![APIWatch Public Status Page](docs/public/images/status-page.png)

---

## Architecture

```mermaid
flowchart LR
  Web["React 19 Web UI (:5173 / :8080)"] --> Proxy["Nginx Reverse Proxy (:8080)"]
  Status["Standalone Status App (:3002)"] --> Proxy
  SDK["OTel Collectors / SDKs"] --> Ingest["Ingest Service (:5001)"]
  Proxy --> API["Express Control Plane API (:5000)"]
  API --> PgBouncer["PgBouncer (:6432)"]
  PgBouncer --> Postgres["PostgreSQL 16 (FORCE RLS)"]
  API --> Redis["Redis 7 (:6380, prefix apiwatch:)"]
  Ingest --> Postgres
  Ingest --> Redis
  Status --> Postgres
  Scheduler["Leader-Elected Scheduler"] --> Redis
  Worker["BullMQ Check & Alert Workers"] --> Redis
  Worker --> SSRF["@apiwatch/ssrf-guard"]
  SSRF --> Targets["Monitored Target APIs"]
  Worker --> Postgres
```

---

## Verified Quick Start

### Prerequisites

- **Node.js:** v20.0.0+ (tested on Node v26.13.1)
- **npm:** v10+ (workspaces enabled)
- **Docker & Docker Compose:** v2+

### 1. Configure Environment & Start Infrastructure

```bash
cp .env.example .env
docker compose up -d postgres redis
npm install
npm run db:generate
npm run db:push
```

### 2. Seed the Offline Demo Organization

```bash
npm run demo
```

Idempotently seeds **Acme Cloud Platform** (`acme-cloud-demo`) with services, groups, multi-region probe history with outages, deployments, an SLO near breach, runbooks, a public status page, a postmortem, customers, dashboards, logs, traces, and metrics:

- **Demo Login:** `demo@apiwatch.local` / `DemoPassword!2026`
- **Public Status Page:** `http://localhost:3002/acme-cloud-status`

### 3. Run Locally or in Production Containers

```bash
# Local development (API, Worker, Ingest, Status, Web)
npm run dev:all

# Production-hardened container stack (PgBouncer, Nginx proxy, non-root read-only containers)
npm run stack:up
npm run stack:smoke

# Build local documentation site (VitePress)
npm run docs:build
```

---

## Measured Performance

Measured locally on an Intel Core i5-1135G7 (4C/8T, 7.73 GiB host RAM; Docker WSL2 8 vCPU, 3.69 GiB RAM) using `grafana/k6` and `tests/load/mock-fleet.mjs`. Full methodology and capacity model are in [docs/performance.md](docs/performance.md).

| Workload                                         | Measured Throughput                 | Latency (avg / p50 / p95)         | Error Rate              |
| ------------------------------------------------ | ----------------------------------- | --------------------------------- | ----------------------- |
| **API Read Paths** (35 VUs, Enterprise org)      | **59.47 req/s**                     | 292.89 ms / 298.79 ms / 678.32 ms | **0.00%** (2,388/2,388) |
| **OTLP Log Ingest** (40 VUs, 10 logs/req)        | **96.07 req/s (960.7 events/s)**    | 181.20 ms / 182.57 ms / 304.99 ms | **0.00%** (3,850/3,850) |
| **Standalone Status Page** (60 VUs, HTML + JSON) | **211.27 req/s**                    | 134.30 ms / 105.26 ms / 295.05 ms | **0.00%** (8,458/8,458) |
| **Scheduler + Worker (1,000 services)**          | **387.7 enq/s**, **111.5 checks/s** | 220.34 ms / 209 ms / 470 ms       | **0.00%** (1,000/1,000) |
| **Scheduler + Worker (5,000 services)**          | **859.5 enq/s**, **15.7 checks/s**  | 1,591.62 ms / 1,540 ms / 3,056 ms | **0.00%** (5,000/5,000) |

See [docs/game-days.md](docs/game-days.md) for chaos drill results (Toxiproxy Postgres/webhook latency, worker crash recovery, scheduler failover, Redis restart, region cut, and 10x burst).

---

## Security Summary

- **Multi-Tenant Isolation:** PostgreSQL 16 `FORCE ROW LEVEL SECURITY` on tenant tables under least-privilege `apiwatch_app` role (`NOBYPASSRLS`) + application `resolveOrg` RBAC guards.
- **SSRF & DNS Rebinding Defense (`@apiwatch/ssrf-guard`):** Enforced by ESLint across all apps; blocks private/loopback/metadata CIDRs, normalizes obfuscated IPs, pins resolved IPs, and revalidates redirects.
- **Envelope Encryption (`@apiwatch/vault`):** Per-organization DEKs protected with AES-256-GCM (`vault:v1:...`) and zero-downtime key rotation.
- **Tamper-Evident Audit & Incident Evidence (`@apiwatch/evidence`):** SHA-256 hash chains and HMAC incident snapshot proofs with deep secret redaction.
- **Auth Hardening:** Argon2id password hashing, rotating refresh-token families with replay detection, double-submit CSRF, and optional RFC 6238 TOTP 2FA.

---

## Planned Roadmap

The following capabilities are **Planned** and documented in ADRs/roadmaps, not yet built:

- **Kubernetes / Helm Charts:** Production deployment currently targets Docker Compose (`docker-compose.prod.yml`); Helm charts and K8s operators are planned.
- **Billing & Metering Integration:** Usage metering exists internally; Stripe checkout/subscription sync is planned ([ADR 0001: Billing](docs/adr/0001-billing-integration.md)).
- **SSO / SAML 2.0:** Enterprise SAML/OIDC federation is planned ([ADR 0001: SAML SSO](docs/adr/0001-saml-sso-integration.md)).
- **SMS Alerting:** Channel placeholder exists; live Twilio/AWS SNS SMS delivery is planned.
- **External Compliance Certifications:** ASVS L2 and STRIDE threat models are documented; formal SOC 2 / ISO 27001 audits are planned.
