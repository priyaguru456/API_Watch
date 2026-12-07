# Privacy Notice (Template)

> **Template Notice:** This template must be reviewed by legal counsel and customized with your company name, registered address, Data Protection Officer (DPO) contact, and governing jurisdiction before publication.

**Effective Date:** `[YYYY-MM-DD]`
**Controller / Provider:** `[Company Legal Name] ("APIWatch", "we", "us")`
**Privacy Contact:** `[privacy@yourdomain.com]`

## 1. Information We Collect

- **Account Information:** Name, email address, hashed password (Argon2id), and optional 2FA configuration.
- **Organization & Monitoring Data:** Service definitions, monitor endpoints, incidents, postmortems, alert configurations, and telemetry (logs/spans/metrics) submitted by your organization.
- **Security & Audit Logs:** IP addresses, user agents, authentication events, and tamper-evident audit trail entries.

## 2. How We Use Information

- To operate, secure, and maintain the APIWatch monitoring platform.
- To detect suspicious logins, enforce organization security policies (2FA, IP allowlists), and maintain audit integrity.
- To send transactional and security notices (e.g., deletion confirmations, rotation reminders).

## 3. Data Retention & Legal Hold

- Data is retained according to your organization's configured retention policy per data class (check results, logs, spans, notifications, audit logs) within your plan limits.
- Organizations may enable a **Legal Hold** flag, which pauses automated retention deletion and blocks organization purge until lifted.

## 4. Your Rights (Data Subject Requests)

- **Right of Access / Portability:** Authenticated users can export their personal data via `GET /api/v1/auth/me/export`. Organization owners/admins can export all organization data (without secrets) as a ZIP archive via `POST /api/v1/orgs/:organizationId/exports`.
- **Right to Erasure:** Users can request account deletion via `DELETE /api/v1/auth/me`, which removes credentials and active sessions and replaces personal data with a pseudonymous identifier while preserving cryptographic audit chain integrity.
- **Organization Deletion:** Organization owners can request full tenant deletion with a 14-day grace period and verified zero-row purge.

## 5. Enterprise Controls Roadmap

- **SAML 2.0 / OIDC SSO:** Planned
- **SOC 2 Type II / ISO 27001 Certifications:** Planned
