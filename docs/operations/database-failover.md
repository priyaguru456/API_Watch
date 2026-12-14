# Runbook: Database Failover & Saturation (`ApiWatchDatabaseSaturation`, `ApiWatchHighErrorRate`)

## Symptoms

- `ApiWatchDatabaseSaturation` firing (`apiwatch_db_up == 0` or active/total pool ratio > 0.8).
- `/ready` returns `503` with `database: unhealthy`.
- `ApiWatchHighErrorRate` firing on `apiwatch-api` and `apiwatch-ingest`.

## Triage

1. Check PostgreSQL container/process health (`docker ps --filter "name=apiwatch-postgres"` and `pg_isready`).
2. Inspect active/waiting queries and locks:
   ```sql
   SELECT pid, state, wait_event_type, wait_event, now() - query_start AS duration, left(query, 120)
   FROM pg_stat_activity
   WHERE datname = current_database()
   ORDER BY duration DESC;
   ```
3. Check if `apiwatch-ingest` batch flushes or rollup jobs are causing lock contention.

## Mitigation

1. Terminate runaway queries if safe (`SELECT pg_terminate_backend(<pid>);`).
2. For primary failure, promote the standby or update `DATABASE_URL` / `DIRECT_URL` to the new primary and restart `api`, `worker`, `ingest`, and `status`.
3. If data recovery is required, execute the encrypted restore drill (`npm run db:restore-drill`) and point `DATABASE_URL` to the verified restored instance.
4. **Next Step (Production)**: Enable continuous PostgreSQL WAL archiving (`archive_mode=on` with `pgBackRest` or `wal-g`) for sub-minute RPO point-in-time recovery.
