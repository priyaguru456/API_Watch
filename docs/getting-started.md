# Getting Started

Run APIWatch locally in under two minutes with Docker Compose and Node.js 20+.

## Prerequisites

- **Node.js:** v20.0.0+ (tested on Node 26)
- **npm:** v10+ (workspaces enabled)
- **Docker & Docker Compose:** Docker Compose v2+

## 1. Configure Environment

```bash
cp .env.example .env
```

Ensure `.env` points to the dedicated APIWatch Postgres (`5432`) and Redis (`6380`, prefix `apiwatch:`):

```ini
DATABASE_URL=postgresql://postgres:postgrespassword@localhost:5432/apiwatch?schema=public
REDIS_URL=redis://localhost:6380
REDIS_KEY_PREFIX=apiwatch:
```

## 2. Start Infrastructure & Push Schema

```bash
docker compose up -d postgres redis
npm install
npm run db:generate
npm run db:push
```

## 3. Seed the Offline Demo Organization

```bash
npm run demo
```

This idempotently creates the `Acme Cloud Platform` (`acme-cloud-demo`) organization with services, groups, multi-region probe history with outages, deployments, an SLO near breach, runbooks, a public status page, a postmortem, customers, dashboards, logs, traces, and metrics.

- **Demo Login:** `demo@apiwatch.local` / `DemoPassword!2026`
- **Public Status Page:** `/status/acme-cloud-status`

## 4. Start All Services

```bash
npm run dev:all
```

Or run the production-hardened container stack:

```bash
npm run stack:up
npm run stack:smoke
```
