# Core Concepts

## Organizations & Multi-Tenant Isolation

Every resource in APIWatch belongs to an `Organization`. Isolation is enforced at two independent layers:

1. **Application layer:** `resolveOrg` middleware verifies active `Membership` or scoped `ApiKey`, and `requireRole` / `requirePermission` enforce RBAC.
2. **Database layer:** PostgreSQL 16 `FORCE ROW LEVEL SECURITY` policies filter every tenant table using `SET LOCAL app.org_id` under the unprivileged `apiwatch_app` role.

## Services, Groups & Multi-Region Probes

Services define monitored HTTP/HTTPS endpoints (or security checks: SSL, DNS, TCP, Redirects, Security Headers) organized into `ServiceGroup`s and environments (`dev`, `test`, `staging`, `prod`, `preview`).

- **Scheduler:** `ServiceScheduler` uses Redis-backed `LeaderElector` and deterministic `serviceId:bucket` BullMQ job IDs with jitter to prevent thundering herds.
- **Quorum & Hysteresis:** Outages require `failureThreshold` consecutive failures across `quorumCount` probe regions before opening an incident.

## Incidents, Alerting & Escalations

Incidents progress through a 7-stage lifecycle (`DETECTED` -> `ACKNOWLEDGED` -> `INVESTIGATING` -> `MITIGATED` -> `RESOLVED` -> `POSTMORTEM` -> `CLOSED`).
Alert rules route notifications to Slack, Discord, Microsoft Teams, Email, Web Push, or HMAC-signed Webhooks via `EscalationPolicy` and `OnCallSchedule` rotations.

## SLOs, Error Budgets & Deploy Gates

SLOs track rolling or calendar availability and latency targets. Multi-window burn-rate alerts detect rapid budget erosion, and CI/CD deploy gates evaluate open incidents, SLO error budget, and recent failures before approving a release.
