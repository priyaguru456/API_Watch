# Runbook: Key & Certificate Rotation (`ApiWatchCertificateExpirySoon`)

## Symptoms

- Alert `ApiWatchCertificateExpirySoon` firing (`min(apiwatch_tls_certificate_expiry_seconds) < 14 days`).
- Scheduled rotation window for `JWT_SECRET`, `ENCRYPTION_KEY`, `BACKUP_ENCRYPTION_KEY`, or `METRICS_TOKEN`.

## TLS Certificate Rotation

1. Issue/renew the TLS certificate via Caddy/ACME or your local CA.
2. Reload the reverse proxy and verify `apiwatch_tls_certificate_expiry_seconds` resets above 30 days.

## Application Secret & Key Rotation

1. **JWT_SECRET**: Rotate via `JWT_SECRET` / `JWT_SECRET_FILE` and roll `api` processes. Active short-lived access tokens expire within `JWT_EXPIRES_IN`; refresh tokens remain revocable via `refresh_tokens`.
2. **ENCRYPTION_KEY (Vault)**: Use a dual-key or re-encryption window to decrypt existing `Service.encryptedCredentials` and `User.totpSecret` with the old key and re-encrypt with the new 64-hex-char AES-256-GCM key.
3. **BACKUP_ENCRYPTION_KEY**: Keep the previous backup key in cold storage until all retained backups encrypted with it age out (`BACKUP_RETENTION_COUNT`), then run `npm run db:backup` and `npm run db:restore-drill` to verify the new key.
4. **METRICS_TOKEN**: Update `METRICS_TOKEN` on all 4 services (`api`, `worker`, `ingest`, `status`) and `monitoring/prometheus/prometheus.yml`, then reload Prometheus (`POST http://localhost:9090/-/reload`).
