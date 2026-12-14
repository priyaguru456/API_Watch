# Runbook: Missing Partition (`ApiWatchPartitionJobFailure`)

## Symptoms

- Alert `ApiWatchPartitionJobFailure` firing (`increase(apiwatch_partition_job_runs_total{status="failure"}[5m]) > 0`).
- Inserts into partitioned tables (`check_results`, `logs`, `spans`) fail with `no partition of relation "..." found for row`.

## Triage

1. Check `PartitionManager` logs in `apiwatch-worker` for the failing `tableName` (`check_results`, `logs`, `spans`).
2. Verify existing partitions in Postgres:
   ```sql
   SELECT relname FROM pg_class WHERE relname ~ '^(check_results|logs|spans)_y[0-9]{4}m[0-9]{2}$' ORDER BY relname;
   ```
3. Confirm the DB user has `CREATE` privilege on the target schema and `create_monthly_partition(text, timestamptz)` exists.

## Mitigation

1. Run `PartitionManager.ensurePartitionsExist()` manually for the current and next month (or execute `SELECT create_monthly_partition('check_results', now());` and for `logs`/`spans` + next month).
2. Confirm `apiwatch_partition_job_runs_total{status="success"}` increments and inserts succeed.
