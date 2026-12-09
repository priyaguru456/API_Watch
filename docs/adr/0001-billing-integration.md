# ADR 0001: Billing Integration Point (Entitlements & Usage Metering)

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** APIWatch Platform Architecture Team

## Context

APIWatch is a multi-tenant API monitoring and reliability platform. Previously, plan limits were partially hard-coded for services and check intervals, with no unified entitlement model, usage metering pipeline, or tenant lifecycle controls (trials, grace periods, suspensions).

To become billing-ready **without** coupling core platform code to a specific payment processor (Stripe, Paddle, Chargebee, etc.), we need a clean, provider-agnostic boundary between:

1. **Entitlements & Enforcement** (owned by APIWatch)
2. **Usage Metering & Ledger** (owned by APIWatch)
3. **Payment & Subscription Lifecycle** (external billing adapter)

## Decision

We implement a data-driven **Plan -> Organization -> Override** entitlement model and an **idempotent Redis-to-Postgres daily usage ledger**, exposing well-defined integration points for a future billing adapter:

### 1. Inbound Integration Point (Billing Provider -> APIWatch)

A future billing webhook adapter will translate external subscription events into mutations on APIWatch's `organizations` and `org_entitlement_overrides` tables:

- `subscription.activated` / `subscription.plan_changed` -> Update `Organization.planCode` (`FREE`, `PRO`, `TEAM`, `ENTERPRISE`), clear `gracePeriodEndsAt`, and record an `AuditLog` entry. Changes take effect **immediately** on the next API request because `resolveOrgEntitlements()` reads directly from the database.
- `subscription.trial_started` / `subscription.trial_updated` -> Set `Organization.trialPlanCode` and `Organization.trialEndsAt`.
- `invoice.payment_failed` -> Set `Organization.gracePeriodEndsAt` (e.g., `now + 7 days`) to trigger **graceful degradation**: existing monitoring checks continue running, while new resource creation (services, workflows, status pages) is paused.
- `subscription.canceled` / `account.delinquent` -> Downgrade `planCode` to `FREE` or set `Organization.suspendedAt` + `suspendedReason`.

### 2. Outbound Integration Point (APIWatch -> Billing Provider)

A future metered-billing exporter will read directly from `UsageDaily` (`usage_daily` table) rather than Redis:

- `UsageFlushLedger` (`usage_flush_ledger`) guarantees that each `(organizationId, date, flushId)` batch is flushed from Redis to `UsageDaily` **at most once**.
- The billing exporter can safely poll `UsageDaily` by `(organizationId, date)` and report `checksExecuted`, `notificationsSent`, `ingestBytes`, `aiTokens`, `apiCalls`, and `reportGenerations` using `UsageDaily.id` or `${organizationId}:${date}` as the external idempotency key.

### 3. Feature Gating

Unfinished billing UI/API surfaces (such as `billing_portal_v2`) remain gated behind the `feature_flags` table (`isFeatureEnabled()` on the server and `useFeatureFlag()` on the client) until a payment provider adapter is connected.

## Consequences

- **Positive:** Zero payment-provider SDKs or secrets exist in the core APIWatch codebase; changing plans in PostgreSQL immediately updates enforcement; usage totals are auditable and idempotent.
- **Negative:** Requires a small adapter service/webhook handler when a payment provider is selected in the future.
