# Runbook: Notification Provider Outage (`ApiWatchNotificationFailures`)

## Symptoms

- Alert `ApiWatchNotificationFailures` firing (`increase(apiwatch_notifications_total{status="failure"}[5m]) > 0`).
- `apiwatch_notifications_total{status="failure"}` climbs for `SLACK`, `WEBHOOK`, `DISCORD`, `PAGERDUTY`, or `TEAMS`.

## Triage

1. Inspect `apiwatch_notifications_total` by `channel_type` and `status` on `http://localhost:5002/metrics`.
2. Check worker logs for `Failed to deliver notification` (`channelId`, `channelType`, HTTP status code or timeout).
3. Determine whether the failure is a third-party provider outage (5xx/timeout) or a misconfigured/expired customer webhook URL (401/404/SSRF block).

## Mitigation

1. BullMQ retries transient notification jobs with exponential backoff; verify `alert-notifications` queue depth.
2. If a single provider (e.g. Slack) is degraded, incidents remain recorded in Postgres and visible on the APIWatch UI and Status Page.
3. For SSRF-blocked or permanently 4xx webhooks, notify the tenant owner to update the `AlertChannel` URL.
