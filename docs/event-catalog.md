# APIWatch Event Catalog

APIWatch uses a **Transactional Outbox** (`domain_outbox_events`) + **BullMQ Relay** (`automations` queue) to guarantee that domain events are persisted atomically in the same database transaction as the state change and delivered reliably to the Automation Engine.

## Outbox Envelope

Every outbox row has:

- `id` (UUID) — unique event identifier used for idempotency (`(automationId, eventId)`).
- `organizationId` (UUID) — tenant boundary.
- `eventType` (String) — one of the cataloged event types below.
- `aggregateType` (String) — `service` | `incident` | `deployment` | `slo` | `anomaly` | `schedule`.
- `aggregateId` (String) — primary entity ID.
- `payload` (JSONB) — structured event fields available to Condition ASTs and Action templates.
- `causeChainId` (UUID) — correlation ID propagated across chained automations.
- `causeDepth` (Int) — hop counter starting at `0`; blocked when `causeDepth >= 5` or when an automation repeats in the same `causeChainId`.
- `status` — `PENDING` → `PUBLISHED` (or `FAILED` after max relay attempts).

---

## Domain Events

| Event Type                    | Aggregate    | Triggered When                                  | Key Payload Fields                                                                                             |
| ----------------------------- | ------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `check.failed_n`              | `service`    | Service health check fails N consecutive times  | `service.{id,name,criticality,environment,tags}`, `check.{consecutiveFailures,statusCode,errorMessage,region}` |
| `incident.created`            | `incident`   | New incident is opened                          | `incident.{id,title,severity,status}`, `service.{id,name,criticality}`                                         |
| `incident.acknowledged`       | `incident`   | Incident transitions to `ACKNOWLEDGED`          | `incident.{id,severity,acknowledgedBy}`, `service.name`                                                        |
| `incident.resolved`           | `incident`   | Incident transitions to `RESOLVED`              | `incident.{id,severity,durationMs}`, `service.name`                                                            |
| `incident.escalated`          | `incident`   | Escalation policy advances                      | `incident.{id,severity}`, `escalation.{stepOrder,policyId}`                                                    |
| `metric.latency_threshold`    | `service`    | Check latency exceeds threshold                 | `service.{id,name}`, `metric.{latencyMs,thresholdMs}`, `check.region`                                          |
| `metric.error_rate_threshold` | `service`    | Error rate exceeds threshold                    | `service.{id,name}`, `metric.{errorRatePct,thresholdPct}`                                                      |
| `ssl.expiring`                | `service`    | TLS/SSL certificate within expiration threshold | `service.{id,name}`, `ssl.{domain,daysRemaining,expiresAt}`                                                    |
| `slo.burn_alert`              | `slo`        | SLO error-budget burn rate breaches threshold   | `slo.{id,name,burnRate,severity}`, `service.{id,name}`                                                         |
| `deployment.finished`         | `deployment` | Deployment completes                            | `deployment.{id,version,environment,status}`, `service.{id,name}`                                              |
| `deployment.failed`           | `deployment` | Deployment fails                                | `deployment.{id,version,environment,author}`, `service.{id,name}`                                              |
| `anomaly.detected`            | `anomaly`    | Anomaly detector flags a spike/drop             | `anomaly.{id,metric,severity,zScore}`, `service.{id,name}`                                                     |
| `schedule.cron`               | `schedule`   | Recurring schedule tick fires                   | `schedule.{cron,triggeredAt}`                                                                                  |
