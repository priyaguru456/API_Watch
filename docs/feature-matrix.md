# Feature Matrix

Status labels follow strict definitions:

- **Built:** Implemented, tested, and verified in this repository.
- **Partial:** Core implementation or ADR exists; external provider or production hardening incomplete.
- **Planned:** Documented roadmap item not yet implemented.

| Area                | Feature                                             | Status      | Notes                                                                               |
| ------------------- | --------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------- |
| **Core Monitoring** | HTTP/HTTPS Synthetic Probes & Assertions            | **Built**   | Status, latency, headers, body, JSONPath, JSON Schema, sandboxed JS                 |
| **Core Monitoring** | Multi-Region Probes & Quorum                        | **Built**   | Regional queues, quorum rules, hysteresis                                           |
| **Core Monitoring** | Security Checks (SSL, DNS, TCP, Redirects, Headers) | **Built**   | Domain ownership verification enforced                                              |
| **Core Monitoring** | Browser Monitors (Playwright)                       | **Built**   | Script builder, Web Vitals, egress proxy audit                                      |
| **Core Monitoring** | Workflows (Multi-step API Chains)                   | **Built**   | Variable extraction & assertions                                                    |
| **Reliability**     | 7-Stage Incident Lifecycle & Correlation            | **Built**   | Deduplication, dependency propagation, customer impact                              |
| **Reliability**     | Alerting & Escalation Policies                      | **Built**   | On-call schedules, overrides, quiet hours, maintenance windows                      |
| **Reliability**     | SLOs, Error Budgets & Burn Alerts                   | **Built**   | Availability & latency SLOs, SLA reports                                            |
| **Reliability**     | Runbooks & Live Checklists                          | **Built**   | Versioned runbooks, session execution                                               |
| **Reliability**     | Postmortems & Action Items                          | **Built**   | Blameless checks, Markdown/PDF export, public status publishing                     |
| **Observability**   | OTLP/HTTP Ingest (Logs, Traces, Metrics)            | **Built**   | Express ingest pipeline, scrubbing, cardinality limits                              |
| **Observability**   | Custom Dashboards & Sharing                         | **Built**   | Versioned layouts, share tokens                                                     |
| **Observability**   | Standalone Status Page App                          | **Built**   | SSR HTML, RSS/Atom, SVG badges, in-memory cache                                     |
| **Security**        | PostgreSQL 16 FORCE RLS & Least-Privilege Role      | **Built**   | `apiwatch_app` role, `withTenantTransaction`                                        |
| **Security**        | SSRF Guard & DNS Rebinding Defense                  | **Built**   | `@apiwatch/ssrf-guard` enforced by ESLint                                           |
| **Security**        | Envelope Encryption Vault & Key Rotation            | **Built**   | AES-256-GCM per-org DEKs (`@apiwatch/vault`)                                        |
| **Security**        | Cryptographic Audit & Incident Evidence             | **Built**   | SHA-256 hash chains (`@apiwatch/evidence`)                                          |
| **Platform**        | Public API v1 (OpenAPI 3.1), SDK & CLI              | **Built**   | `packages/client`, `packages/cli`                                                   |
| **Platform**        | Docker Compose Production Stack & Monitoring        | **Built**   | PgBouncer, Nginx proxy, Prometheus, Grafana, Alertmanager                           |
| **Platform**        | GitOps Sync & Deploy Gates                          | **Built**   | `apiwatch.yml` sync, GitHub Actions & Jenkins gates                                 |
| **Integrations**    | Slack & Teams ChatOps, Webhooks                     | **Built**   | Signed webhooks, Slack war-rooms                                                    |
| **Integrations**    | Email (SMTP) & Web Push Notifications               | **Partial** | Delivery engine built; requires external SMTP/VAPID credentials                     |
| **Enterprise**      | Billing & Stripe Metering                           | **Planned** | Architecture documented in [ADR 0001: Billing](./adr/0001-billing-integration.md)   |
| **Enterprise**      | SSO / SAML 2.0                                      | **Planned** | Architecture documented in [ADR 0001: SAML SSO](./adr/0001-saml-sso-integration.md) |
| **Enterprise**      | SMS Alerting (Twilio/SNS)                           | **Planned** | Channel enum/UI placeholder; no live SMS provider                                   |
| **Infrastructure**  | Kubernetes / Helm Charts                            | **Planned** | Docker Compose production stack is built; Helm/K8s manifests planned                |
| **Compliance**      | SOC 2 / ISO 27001 Certifications                    | **Planned** | ASVS L2 & STRIDE checklists documented; formal external audit planned               |
