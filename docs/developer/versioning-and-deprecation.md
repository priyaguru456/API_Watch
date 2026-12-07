# Versioning & Deprecation Policy

## URL Versioning

All Public REST API endpoints are prefixed with a major version (`/v1`).

- **Additive changes** (new endpoints, new optional request fields, new response properties, new webhook event types) are **non-breaking** and released within `/v1` without a version bump.
- **Breaking changes** (removing fields, changing field types, altering error semantics) require a new major version (`/v2`).

## Deprecation & Sunset Headers

When an endpoint or field is deprecated:

1. It is marked `deprecated: true` in `/v1/openapi.json`.
2. Responses include standard `Deprecation: true` and `Sunset: <RFC 8594 HTTP-date>` headers.
3. A minimum **12-month** sunset window is guaranteed for any `/v1` major version or endpoint before removal.

## Rate Limiting & Idempotency

- Every response includes `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`.
- Mutating requests (`POST`, `PUT`, `PATCH`) accept `Idempotency-Key` with a 24-hour deduplication window.
