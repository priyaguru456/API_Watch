# Runbook: Worker Down (`ApiWatchMissingHeartbeat`)

## Symptoms

- Alert `ApiWatchMissingHeartbeat` firing (`time() - max(apiwatch_worker_heartbeat_timestamp_seconds) > 60`).
- `GET http://localhost:5002/health` or `/ready` unreachable or returning 503.
- Service check latency flatlines and `apiwatch_queue_depth{state="waiting"}` climbs.

## Triage

1. Check worker process / container status and recent logs:
   ```bash
   docker ps -a --filter "name=apiwatch-worker"
   ```
2. Check Redis heartbeat keys on port `6380` with `apiwatch:` prefix:
   ```bash
   redis-cli -p 6380 --scan --pattern "apiwatch:worker:heartbeat:*"
   ```
3. Verify Postgres and Redis connectivity from the worker host (`GET /ready`).

## Mitigation

1. Restart the worker process (`npm run dev:worker` locally or `docker compose restart worker`).
2. Confirm `apiwatch_worker_heartbeat_timestamp_seconds` updates within 10s (`WorkerHeartbeat` default interval).
3. Monitor `apiwatch_queue_depth{state="waiting"}` until backlog drains.

## Post-Incident

- Inspect `apiwatch_job_failures_total` and DLQ size (`apiwatch_dlq_size`) for jobs that timed out during the outage.
