---
layout: home

hero:
  name: APIWatch
  text: Multi-Tenant API Monitoring & Reliability Platform
  tagline: Continuous synthetic probes, multi-region quorum, incident lifecycles, SLO burn alerts, and OTLP telemetry in one self-hostable monorepo.
  actions:
    - theme: brand
      text: Getting Started
      link: /getting-started
    - theme: alt
      text: Architecture
      link: /architecture
    - theme: alt
      text: API Reference
      link: /api-reference

features:
  - title: Multi-Tenant Defense-in-Depth
    details: PostgreSQL 16 Row-Level Security (FORCE RLS) + least-privilege apiwatch_app role + AES-256-GCM envelope encryption.
  - title: SSRF-Hardened Probes
    details: All outbound HTTP, DNS, TCP, SSL, and webhook requests route through @apiwatch/ssrf-guard with DNS rebinding protection.
  - title: Full Reliability Lifecycle
    details: Multi-region quorum, 7-stage incident lifecycle, escalation policies, SLO error budgets, postmortems, and public status pages.
  - title: OTLP Telemetry & AI Copilot
    details: High-throughput logs, traces, and metrics ingestion with customer impact correlation and deploy gates.
---
