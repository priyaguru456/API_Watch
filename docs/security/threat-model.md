# APIWatch STRIDE Threat Model

This document provides a component-level STRIDE threat model (Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, Elevation of Privilege) for APIWatch.

## Architecture & Trust Boundaries

1. **Public Internet -> API (`apps/api`) & Status (`apps/status`)**: Untrusted client HTTP/TLS traffic, webhooks, Slack callbacks, and public status page requests.
2. **API / Worker -> PostgreSQL 16 (`packages/db`) & Redis (`6380`, `apiwatch:` prefix)**: Internal data-tier boundary enforced by least-privilege role (`apiwatch_app`), PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`), and key-prefixed Redis namespaces.
3. **Worker (`apps/worker`) / API -> External Targets (`@apiwatch/ssrf-guard`)**: Outbound monitoring probes, webhooks, Slack, and workflow steps crossing into untrusted external networks.

---

## STRIDE Analysis by Component

### 1. API Server & Auth (`apps/api`)

- **Spoofing**: Stolen or forged JWTs, session replay, or CSRF on cookie endpoints.
  - _Mitigations_: Argon2id password hashing; rotating single-use refresh tokens with replay-family revocation; TOTP 2FA (RFC 6238); double-submit CSRF tokens (`X-CSRF-Token` vs `csrf_token` cookie); SHA-256 hashed API keys (`ak_live_...`); Slack HMAC signature verification (`X-Slack-Signature`).
- **Tampering**: Malicious payloads, prototype pollution, or oversized JSON.
  - _Mitigations_: Zod schema validation on route inputs; `1mb` body size limit (`express.json({ limit: '1mb' })`); Helmet CSP & `X-Content-Type-Options: nosniff`; strict CORS origin allowlist.
- **Repudiation**: Unattributed destructive actions or tampered audit trails.
  - _Mitigations_: `requestIdMiddleware` attaches `X-Request-Id` to every request/log/error; `AuditService` records actor, action, resource, IP, and timestamp for mutations.
- **Information Disclosure**: Stack trace leaks, secret leaks in responses/logs/exports, cross-origin data reads.
  - _Mitigations_: Central `errorHandler` suppresses stack traces across all environments; `sanitizeService` and `pinoRedactionSerializer` / `redactSensitiveData` scrub credentials, auth headers, and tokens from responses, Pino logs, audit rows, and org/user exports.
- **Denial of Service**: Brute-force login/reset, slow-loris, or expensive endpoint abuse.
  - _Mitigations_: `LoginRateLimiter` on `/login`; `AuthEndpointRateLimiter` on `/register`, `/2fa/verify`, `/password-reset/*`, `/verify-email/*`; per-org API/Studio/AI rate limits; HTTP server `requestTimeout` (30s), `headersTimeout` (15s), and `keepAliveTimeout` (5s).
- **Elevation of Privilege**: Missing auth/RBAC/org-scoping on routes or IDOR.
  - _Mitigations_: `requireAuth`, `resolveOrg`, `requirePermission(...)`, `requirePlatformAdmin`; automated `authorization-sweep.test.js` fails CI if any new route declares none of auth, role, org scoping, or validation.

### 2. Multi-Tenant Data Layer (`packages/db` & PostgreSQL 16)

- **Spoofing / Elevation of Privilege**: Application query omits `organizationId` filter (IDOR).
  - _Mitigations_: PostgreSQL `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on tenant tables; non-superuser `apiwatch_app` role; `withTenantTransaction` sets `SET LOCAL app.org_id` per transaction.
- **Tampering**: Schema drift or unreviewed migrations.
  - _Mitigations_: CI `db-migrations-and-rls` job verifies `npm run db:deploy` and `npm run db:drift` against a fresh PostgreSQL 16 instance.

### 3. Outbound Network & Monitoring (`@apiwatch/ssrf-guard`, `apps/worker`)

- **Spoofing / Tampering (DNS Rebinding & Protocol Downgrade)**: Attacker changes DNS A record between validation and socket connect, or redirects `https://` to `http://`.
  - _Mitigations_: `validateUrl` resolves once and pins `resolvedIps[0]` directly into `http.request` / `https.request` / `net.Socket` / `tls.connect` with `Host` and TLS `servername` preserved; `validateRedirectTarget` blocks `https: -> http:` downgrades and revalidates every redirect hop (max 5, loop detection).
- **Information Disclosure (SSRF)**: Probing loopback, RFC 1918, link-local, or cloud metadata (`169.254.169.254`, `metadata.google.internal`) via decimal/hex/octal/IPv4-mapped/NAT64 encodings.
  - _Mitigations_: `parseIpv4Octets` & `parseIpv6Hextets` canonicalize all alternate IP forms; `isPrivateIp` blocks all private/reserved/metadata/NAT64/6to4/Teredo ranges; ESLint rules + `scripts/check-ssrf-enforcement.mjs` fail CI if any code outside `@apiwatch/ssrf-guard` calls `fetch`, `axios`, `got`, `node-fetch`, `undici`, `http.request`, `https.request`, `net`, `dns`, or `tls`.
- **Denial of Service**: Slow-loris targets, oversized responses, or gzip/brotli bombs.
  - _Mitigations_: `safeFetch` enforces overall `timeoutMs` deadline, `maxResponseBytes` (5 MB default), and `maxDecompressedBytes` (10 MB default) on `gzip`/`deflate`/`br` streams.

### 4. Secrets & Cryptography (`@apiwatch/vault`, `@apiwatch/shared/env`)

- **Information Disclosure**: Hardcoded secrets in git, weak/default keys in production, or plaintext credentials at rest.
  - _Mitigations_: AES-256-GCM envelope encryption with per-org DEKs and 96-bit IVs; `isWeakOrDefaultSecret` startup check in `env.js` refuses weak/default `JWT_SECRET` and `ENCRYPTION_KEY` in `production`/`staging`; `.gitleaks.toml` + CI Gitleaks scan; `secret-leak.test.js` verifies canary secrets never appear in logs, responses, audit rows, or exports.

### 5. Status Pages & Public Endpoints (`apps/status`, `apps/api`)

- **Information Disclosure / Tampering**: Exposing private services or XSS on public status pages.
  - _Mitigations_: Public status routes return only explicitly published non-sensitive fields; password-protected status pages enforce verification; `helmet` CSP restricts script/frame sources.

### 6. Web Dashboard (`apps/web`) & Ingestion (`apps/ingest`)

- **Information Disclosure / Tampering**: XSS, CSRF, or unauthenticated telemetry ingestion.
  - _Mitigations_: React JSX escaping, `HttpOnly` refresh cookies + CSRF double-submit header, and OTel/ingest payload validation & scrubbing (`packages/shared/src/telemetry/scrubber.js`).
