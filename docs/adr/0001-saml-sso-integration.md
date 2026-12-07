# ADR 0001: SAML 2.0 / OIDC Enterprise SSO Integration

- **Status:** **Planned** (Not yet implemented; documented for enterprise architecture review)
- **Date:** 2026-12-07
- **Deciders:** APIWatch Engineering & Security

## Context

Enterprise buyers require centralized identity management (Okta, Microsoft Entra ID, Google Workspace, Ping Identity) using SAML 2.0 or OIDC, alongside Just-In-Time (JIT) provisioning and SCIM group-to-role mapping. Currently, APIWatch supports email/password (Argon2id), TOTP 2FA, rotating refresh tokens, and scoped API keys.

> **Important:** SAML/SSO and third-party compliance certifications (SOC 2 Type II, ISO 27001) are **Planned** and must not be represented as completed.

## Proposed Architecture

1. **Tenant SSO Configuration (`OrgSsoConfig` model — Planned):**
   - Fields: `organizationId`, `protocol` (`SAML` | `OIDC`), `enabled`, `enforceSso` (disables password login for org domain), `idpEntityId`, `ssoUrl`, `x509Certificate` (encrypted via `@apiwatch/vault`), `oidcClientId`, `oidcClientSecret` (encrypted via `@apiwatch/vault`), `verifiedDomainId` (linked to existing `DomainVerification` model).
2. **Authentication Flow:**
   - **SP-Initiated Login:** `GET /api/v1/auth/sso/:orgSlug/login` redirects to the IdP with a signed `RelayState` / PKCE `state` nonce stored in Redis (5-minute TTL).
   - **ACS / Callback:** `POST /api/v1/auth/sso/:orgSlug/acs` validates the XML signature (SAML) or ID token JWKS signature (OIDC), checks `InResponseTo` / `nonce` to prevent replay, and verifies the email domain matches the organization's `DomainVerification`.
   - **Token Issuance:** On success, issues standard APIWatch `accessToken` + rotating `refreshToken` (with `ipAddress` and `userAgent` recorded for session management) and enforces org `ipAllowlist` and `require2FA` (unless IdP MFA assertion is mapped).
3. **JIT Provisioning & Role Mapping:**
   - Maps IdP group claims to `MembershipRole` (`OWNER`, `ADMIN`, `ENGINEER`, `VIEWER`) or `CustomRole`.
   - Records `auth.sso_login_success` / `auth.sso_jit_provisioned` in the SHA-256 `AuditLog` chain.
4. **Org Deletion & Pseudonymization Compatibility:**
   - SSO identity links (`ExternalIdentity` table) will be scoped to `(organizationId, userId)` so org purge removes all SSO bindings and user pseudonymization unlinks external subject IDs cleanly.
