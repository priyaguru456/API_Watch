# Operations Runbooks

This directory contains actionable incident response runbooks for APIWatch platform operations.

| Failure Mode                   | Alert                                                 | Runbook                                                              |
| ------------------------------ | ----------------------------------------------------- | -------------------------------------------------------------------- |
| Worker Down                    | `ApiWatchMissingHeartbeat`                            | [worker-down.md](./worker-down.md)                                   |
| Scheduler Stuck                | `ApiWatchSchedulerLag`                                | [scheduler-stuck.md](./scheduler-stuck.md)                           |
| Queue Backlog                  | `ApiWatchQueueBacklog`                                | [queue-backlog.md](./queue-backlog.md)                               |
| Database Failover / Saturation | `ApiWatchDatabaseSaturation`, `ApiWatchHighErrorRate` | [database-failover.md](./database-failover.md)                       |
| Missing Monthly Partition      | `ApiWatchPartitionJobFailure`                         | [missing-partition.md](./missing-partition.md)                       |
| Redis Loss                     | `ApiWatchMissingHeartbeat`, `ApiWatchQueueBacklog`    | [redis-loss.md](./redis-loss.md)                                     |
| Notification Provider Outage   | `ApiWatchNotificationFailures`                        | [notification-provider-outage.md](./notification-provider-outage.md) |
| Suspected SSRF Abuse           | `apiwatch_ssrf_blocks_total` spike                    | [suspected-ssrf-abuse.md](./suspected-ssrf-abuse.md)                 |
| Key & Certificate Rotation     | `ApiWatchCertificateExpirySoon`                       | [key-rotation.md](./key-rotation.md)                                 |
