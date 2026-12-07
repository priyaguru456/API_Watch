# APIWatch Data Inventory & Classification

This document inventories the data classes processed by APIWatch, their storage locations, encryption controls, retention defaults, and deletion/export behavior.

## 1. Data Classes

| Data Class | Primary Tables / Stores | Contains PII / Secrets | Encryption at Rest | Default Retention (Free / Pro / Enterprise) | Exportable | Deletable / Pseudonymizable |
| --- | --- | --- | --- | --- | --- | --- |
| **Account & Identity** | `users`, `memberships`, `invitations` | Email, name (PII); `passwordHash` (Argon2id), `totpSecret` (Vault AES-256-GCM) | DB disk + Vault DEK for TOTP | Active account lifetime; pseudonymized on DSR deletion | Yes (DSR `/auth/me/export`, no hashes/secrets) | Pseudonymized (`anon_<id>@deleted.apiwatch.local`) |
| **Sessions & Credentials** | `refresh_tokens`, `api_keys`, `ingest_api_keys`, `delivery_keys` | Token/key SHA-256 hashes, IP, User-Agent | SHA-256 one-way hash | Until revoked/expired | Metadata only (no raw secrets/hashes) | Revoked & deleted on user/org deletion |
| **Services & Monitors** | `services`, `monitors`, `service_groups` | `encryptedAuth` (Vault AES-256-GCM) | Vault per-org DEK | Org lifetime | Yes (JSON + CSV, `encryptedAuth` stripped) | Purged on org deletion |
| **Check Results** | `check_results_partitioned` | Response metadata, latency, status | DB disk | 7d / 30d / 365d | Summary / usage | Retention job + Org purge |
| **Telemetry Logs & Spans** | `logs`, `spans` (partitioned) | Scrubbed via `ScrubbingRule` | DB disk | Logs: 7d / 30d / 365d; Spans: 3d / 14d / 90d | Usage metrics | Retention job + Org purge |
| **Incidents & Postmortems** | `incidents`, `incident_events`, `incident_comments`, `postmortems`, `postmortem_action_items` | Author references, timeline | DB disk | Org lifetime | Yes (JSON + CSV) | Purged on org deletion |
| **Alert Configuration** | `alert_channels`, `alert_rules`, `escalation_policies` | Webhook/Slack tokens (redacted on export) | DB disk / Vault | Org lifetime | Yes (JSON + CSV, secrets redacted) | Purged on org deletion |
| **Notifications** | `notifications`, `notification_deliveries` | Recipient metadata | DB disk | 14d / 90d / 365d | User notifications in DSR export | Retention job + User/Org deletion |
| **Audit Logs** | `audit_logs` | Actor `userId`, IP, User-Agent, redacted diffs | DB disk + SHA-256 hash chain | 30d / 365d / 2555d | Yes (JSON + CSV) | Preserved with pseudonymized actor on user delete; purged on org delete |
| **Org Secrets & Keys** | `org_secrets`, `organization_keys` | Encrypted secrets & wrapped DEKs | Vault AES-256-GCM | Until rotated/deleted | **Never exported** | Revoked & purged on org deletion |

## 2. Roadmap & Compliance Status

- **SOC 2 Type II Certification:** **Planned** (not yet completed).
- **ISO 27001 Certification:** **Planned** (not yet completed).
- **SAML 2.0 / OIDC Enterprise SSO:** **Planned** (architecture documented in [ADR 0001](../adr/0001-saml-sso-integration.md)).
