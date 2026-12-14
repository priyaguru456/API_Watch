# Runbook: Scheduler Stuck (`ApiWatchSchedulerLag`)

## Symptoms

- Alert `ApiWatchSchedulerLag` firing (`max(apiwatch_scheduler_lag_seconds) > 30`).
- `apiwatch_scheduler_enqueued_total` stops incrementing while active services exist in Postgres.

## Triage

1. Check leader election key in Redis (port `6380`):
   ```bash
   redis-cli -p 6380 GET apiwatch:scheduler:leader
   ```
2. Check worker logs for `LeaderElector` or `ServiceScheduler` errors and verify `WORKER_MODE` is `all` or `scheduler`.
3. Check `apiwatch_scheduler_tick_duration_seconds` for slow Postgres queries (`db.service.findMany`).

## Mitigation

1. If a dead scheduler instance holds the leader lock, wait for TTL expiry or delete the stale lock key (`redis-cli -p 6380 DEL apiwatch:scheduler:leader`) so a healthy standby acquires leadership.
2. If DB queries are slow, check `pg_stat_activity` for locks on `services` or `workflows`.
3. Restart the scheduler process if the event loop is blocked.

## Verification

- Confirm `apiwatch_scheduler_lag_seconds` drops below 5s and `apiwatch_scheduler_enqueued_total` resumes increasing.
