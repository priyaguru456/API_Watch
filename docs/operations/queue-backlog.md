# Runbook: Queue Backlog (`ApiWatchQueueBacklog`)

## Symptoms

- Alert `ApiWatchQueueBacklog` firing (`sum(apiwatch_queue_depth{state="waiting"}) > 50`).
- `apiwatch_queue_job_wait_seconds` p95 increases; checks execute late.

## Triage

1. Inspect queue counts by state (`waiting`, `active`, `delayed`, `failed`) and DLQ size (`apiwatch_dlq_size`) via `GET http://localhost:5002/metrics`.
2. Check if downstream targets are timing out (causing workers to block up to `timeout` ms) or if worker concurrency (`WORKER_CONCURRENCY`, default `10`) is saturated.
3. Check `apiwatch_ingest_queue_depth` if telemetry ingest is also backed up.

## Mitigation

1. Scale worker replicas horizontally (`WORKER_MODE=worker`) or increase `WORKER_CONCURRENCY`.
2. If a single noisy tenant or unreachable target is saturating workers, verify per-job timeouts and pause offending synthetic checks if needed.
3. Replay or purge dead-lettered jobs in `service-checks-dlq` after root cause is resolved.
