# Runbook: Suspected SSRF Abuse

## Symptoms

- Spike in `apiwatch_ssrf_blocks_total` across `apiwatch-api` or `apiwatch-worker`.
- Audit/security logs show repeated `SsrfError` (`SSRF_BLOCKED`) attempts targeting `169.254.169.254`, `127.0.0.1`, `::1`, or RFC1918 ranges.

## Triage

1. Query `apiwatch_ssrf_blocks_total` by `reason` on `/metrics`.
2. Inspect `security_events` and `audit_logs` in Postgres for the offending `organizationId`, `userId`, or `serviceId`.
3. Check `apiwatch_rate_limit_hits_total` to see if the same tenant/IP is also hitting rate limits.

## Mitigation

1. Confirm `@apiwatch/ssrf-guard` blocked all attempts (verify `SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST` is NOT set outside unit tests).
2. Pause offending services/workflows or suspend abusive tenant via the Platform Admin API (`POST /api/v1/platform-admin/tenants/:id/suspend`).
3. Rotate any exposed API keys or probe tokens if unauthorized access is suspected.
