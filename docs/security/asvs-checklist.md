# OWASP ASVS Level 2 & OWASP API Security Top 10 Checklist

> **Disclaimer:** This checklist tracks internal engineering controls and test evidence for APIWatch. It is a self-assessment matrix and does not constitute a third-party security certification.

Status legend:

- **Built**: Implemented and verified by automated tests or CI checks.
- **Partial**: Implemented in part or with documented limitations/mitigations.
- **Planned**: Not yet implemented; tracked for future hardening.

---

## OWASP ASVS Level 2 Mapping

| Category / Requirement                                                                                                                          | Status      | Evidence & Implementation                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **V1 Architecture & Threat Modeling**: Component threat model & trust boundaries                                                                | **Built**   | [threat-model.md](threat-model.md), [security.md](../security.md)                                                                                                                              |
| **V2 Authentication**: Strong password hashing (Argon2id), 2FA (TOTP), brute-force rate limiting                                                | **Built**   | `apps/api/src/routes/auth.routes.js`, `apps/api/src/middleware/rate-limiter.js`, `apps/api/src/__tests__/auth.test.js`, `apps/api/src/__tests__/headers-and-abuse.test.js`                     |
| **V3 Session Management**: `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookies; rotating refresh tokens with replay revocation; CSRF protection | **Built**   | `apps/api/src/routes/auth.routes.js`, `apps/api/src/__tests__/auth-cors.test.js`, `apps/api/src/__tests__/headers-and-abuse.test.js`                                                           |
| **V4 Access Control**: RBAC permissions, multi-tenant org scoping, PostgreSQL `FORCE ROW LEVEL SECURITY`                                        | **Built**   | `apps/api/src/middleware/auth.js`, `packages/db`, `apps/api/src/__tests__/multi-tenant.test.js`, `apps/api/src/__tests__/authorization-sweep.test.js`, `docs/security/authorization-matrix.md` |
| **V5 Validation & Sanitization**: Schema validation on inputs; SSRF-safe outbound HTTP/DNS/TCP/TLS                                              | **Built**   | `packages/shared/src/schemas.js`, `packages/ssrf-guard/src/guard.js`, `packages/ssrf-guard/src/__tests__/guard.test.js`, `scripts/check-ssrf-enforcement.mjs`                                  |
| **V6 Cryptography**: AES-256-GCM envelope encryption, key rotation, startup refusal of weak/default keys outside development                    | **Built**   | `packages/vault/src/vault-service.js`, `packages/shared/src/env.js`, `packages/shared/src/__tests__/env.test.js`                                                                               |
| **V7 Error Handling & Logging**: Central error handler without stack traces; deep secret redaction in Pino logs, responses, audit logs, exports | **Built**   | `apps/api/src/middleware/error-handler.js`, `packages/shared/src/redact.js`, `apps/api/src/__tests__/secret-leak.test.js`, `apps/api/src/__tests__/headers-and-abuse.test.js`                  |
| **V8 Data Protection**: Secret scanning (Gitleaks), privacy export scrubbing                                                                    | **Built**   | `.gitleaks.toml`, `.github/workflows/ci.yml`, `apps/api/src/services/org-export.service.js`                                                                                                    |
| **V13 API & Web Service**: Strict CORS allowlist, body size limits (`1mb`), HTTP server timeouts                                                | **Built**   | `apps/api/src/app.js`, `apps/api/src/server.js`, `apps/api/src/__tests__/headers-and-abuse.test.js`                                                                                            |
| **V14 Configuration & Dependencies**: Automated dependency updates, vulnerability audit & documented mitigations                                | **Partial** | `.github/dependabot.yml`, `docs/security/dependency-audit.md` (`zod` v3->v4 major upgrade deferred with `1mb` body-cap mitigation)                                                             |

---

## OWASP API Security Top 10 (2023) Mapping

| Risk                                                      | Status    | Evidence & Mitigations                                                                                                                                                                                               |
| --------------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API1: Broken Object Level Authorization (BOLA)**        | **Built** | Org-scoped queries + PostgreSQL `FORCE ROW LEVEL SECURITY` (`withTenantTransaction`); verified by `multi-tenant.test.js` and `rls-postgres.test.js`.                                                                 |
| **API2: Broken Authentication**                           | **Built** | Argon2id, TOTP 2FA, rotating refresh tokens with family revocation, `LoginRateLimiter`, `AuthEndpointRateLimiter` on register/reset/2FA.                                                                             |
| **API3: Broken Object Property Level Authorization**      | **Built** | Zod input schemas strip unexpected fields; `sanitizeService` redacts sensitive headers and strips `encryptedCredentials`.                                                                                            |
| **API4: Unrestricted Resource Consumption**               | **Built** | `1mb` JSON/urlencoded limits, per-org API/Studio/AI rate limits, `safeFetch` `maxResponseBytes` (5 MB) & `maxDecompressedBytes` (10 MB) & `timeoutMs`, HTTP `requestTimeout` (30s).                                  |
| **API5: Broken Function Level Authorization**             | **Built** | `requirePermission(...)` and `requirePlatformAdmin`; enforced across routes and audited by `authorization-sweep.test.js` & `docs/security/authorization-matrix.md`.                                                  |
| **API6: Unrestricted Access to Sensitive Business Flows** | **Built** | Rate limiting on auth, studio execution, AI endpoints, and public status endpoints; plan/quota enforcement middleware.                                                                                               |
| **API7: Server Side Request Forgery (SSRF)**              | **Built** | `@apiwatch/ssrf-guard` (IPv4/IPv6/decimal/hex/octal/NAT64 blocking, DNS rebinding IP pinning, redirect revalidation, HTTPS->HTTP downgrade block, zip-bomb defense) + ESLint & `scripts/check-ssrf-enforcement.mjs`. |
| **API8: Security Misconfiguration**                       | **Built** | Helmet + strict CSP, CORS allowlist, `HttpOnly`/`SameSite`/`Secure` cookies, startup refusal of weak/default keys outside dev, no stack traces in errors.                                                            |
| **API9: Improper Inventory Management**                   | **Built** | OpenAPI 3.1 contract tests (`openapi-contract.test.js`), `check:parity`, and generated `docs/security/authorization-matrix.md`.                                                                                      |
| **API10: Unsafe Consumption of APIs**                     | **Built** | All outbound webhook, Slack, integration, workflow, studio, and probe HTTP/DNS/TCP/TLS calls route through `@apiwatch/ssrf-guard` with bounded response size, decompression limits, and timeouts.                    |
