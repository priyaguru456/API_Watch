# Row-Level Security (RLS) Exceptions

Every table in `packages/db/prisma/schema.prisma` with an `organizationId` column has
`ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and a `tenant_isolation_policy`
with `USING` and `WITH CHECK` on `current_setting('app.org_id', true)` (via `current_tenant_org_id()`),
explicitly rejecting `NULL` `organizationId` rows (`"organizationId" IS NOT NULL`).

The following tables intentionally do **not** have an `organizationId` column and are
excluded from `tenant_isolation_policy`:

| Table                 | Prisma Model        | Justification                                                                                                                        |
| --------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `organizations`       | `Organization`      | Root tenant entity (`id` is the tenant identifier). Looked up by slug/id during auth, onboarding, and public status page resolution. |
| `users`               | `User`              | Global user identity. A single user can belong to multiple organizations via `memberships` (which is RLS-protected).                 |
| `refresh_tokens`      | `RefreshToken`      | Per-user authentication session tokens (`userId`), independent of active organization context.                                       |
| `escalation_steps`    | `EscalationStep`    | Child table of `escalation_policies` (`policyId` FK); tenant isolation is enforced through the parent `escalation_policies` table.   |
| `on_call_overrides`   | `OnCallOverride`    | Child table of `on_call_schedules` (`scheduleId` FK); tenant isolation is enforced through the parent `on_call_schedules` table.     |
| `probe_regions`       | `ProbeRegion`       | Global shared catalog of synthetic probe regions (`us-east-1`, `eu-west-1`, etc.) used across all tenants.                           |
| `probes`              | `Probe`             | Global shared registry of probe workers and their heartbeats, linked to `probe_regions`.                                             |
| `automation_settings` | `AutomationSetting` | Global key-value configuration settings (`key`, `value`) for the automation subsystem.                                               |
| `user_preferences`    | `UserPreference`    | Per-user UI/notification preferences (`userId`), scoped to a user rather than a single tenant.                                       |
| `plans`               | `Plan`              | Global subscription plan catalog (`FREE`, `PRO`, `TEAM`, `ENTERPRISE`) shared by all organizations.                                  |
| `feature_flags`       | `FeatureFlag`       | Global feature flag definitions; per-organization overrides live in `feature_flag_overrides` (which is RLS-protected).               |
| `_prisma_migrations`  | _(Prisma internal)_ | Prisma migration history metadata table managed by `prisma migrate`.                                                                 |
