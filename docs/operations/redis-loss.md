# Runbook: Redis Loss

## Scope & Impact

APIWatch uses a dedicated Redis instance on port `6380` with key prefix `apiwatch:` for:

- BullMQ job queues (`service-checks`, `automations`, `alert-notifications`, `dlq`)
- Scheduler leader election (`apiwatch:scheduler:leader`)
- Worker/probe heartbeats (`apiwatch:worker:heartbeat:*`)
- Status page cache & telemetry ingest stream buffer (`telemetry:ingest`)

**Postgres is the source of truth** for all configured services, workflows, check history, and audit logs.

## Recovery Behavior

If Redis is completely lost (crash, OOM, or `FLUSHALL`):

1. `ServiceScheduler` queries Postgres (`db.service.findMany({ where: { status: { notIn: ['PAUSED'] } } })` and active `Workflow`s) on every tick and automatically rebuilds the `service-checks` BullMQ queue.
2. `OutboxRelay` polls Postgres `domain_events` for unpublished events and re-enqueues them into `automations`.
3. `StatusPageCache` falls back to Postgres and repopulates on read.
4. `WorkerHeartbeat` recreates heartbeat keys within 10 seconds.

## Mitigation Steps

1. Restart Redis (`docker compose up -d redis`) and verify `redis-cli -p 6380 ping` returns `PONG`.
2. Restart `apiwatch-worker` if `LeaderElector` or BullMQ connections are in a stale error state.
3. Verify `apiwatch_redis_up == 1` and `apiwatch_scheduler_enqueued_total` resumes incrementing.
4. Run `npx vitest run --config vitest.unit.config.js tests/redis-loss-recovery.test.js` to validate queue-rebuild behavior in CI/local drills.
