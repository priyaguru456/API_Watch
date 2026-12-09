# Slack & Microsoft Teams ChatOps

Run incidents directly from Slack without opening the APIWatch web app.

## 1. Slack App Architecture & Security

- **OAuth 2.0 Install**: `/api/v1/integrations/slack/oauth/start` and `/api/v1/integrations/slack/oauth/callback` encrypt Slack bot and refresh tokens per organization using `@apiwatch/vault` (AES-256-GCM).
- **Request Signature & Replay Protection**: Every incoming request to `/integrations/slack/commands`, `/integrations/slack/interactions`, and `/integrations/slack/events` is verified against `X-Slack-Signature` (`v0=HMAC-SHA256`) and `X-Slack-Request-Timestamp` using constant-time comparison (`crypto.timingSafeEqual`). Requests outside a 5-minute (300s) window are rejected with `401` to prevent replay attacks.
- **< 3s Response & Deferred Follow-ups**: Slash commands with a `response_url` acknowledge immediately (`200 OK`) and post full results asynchronously via `response_url`. Interactive actions and Events API callbacks also acknowledge immediately.
- **Rate Limiting**: Per-workspace (120 req/min) and per-user (30 req/min) sliding-window rate limits protect Slack endpoints (`429`).

## 2. Identity, RBAC & Auditing

- **Verified Email Mapping**: Slack users are mapped to APIWatch users via `SlackUserMapping` using verified emails (`emailVerified: true` and active organization `Membership`).
- **Safe Link Flow**: Unmapped or unverified Slack users receive an ephemeral message with a short-lived HMAC-signed link URL (`/integrations/slack/link`). No privileged command executes until linked.
- **RBAC & Audit Trail**: Every Slack command and interactive button runs with the mapped user's organization role (`OWNER`, `ADMIN`, `ENGINEER`, `VIEWER`, or custom role) and records an `AuditLog` entry (including denied attempts).

## 3. Slash Commands (`/apiwatch`)

| Command                          | Required Permission | Description                                                        |
| -------------------------------- | ------------------- | ------------------------------------------------------------------ |
| `/apiwatch status [service]`     | `services:read`     | Org-wide summary or single-service health & active incident        |
| `/apiwatch incidents`            | `incidents:read`    | List open incidents with severity, `INC-<n>` code, and status      |
| `/apiwatch ack INC-12`           | `incidents:update`  | Acknowledge an incident and record MTTD                            |
| `/apiwatch resolve INC-12`       | `incidents:update`  | Resolve an incident, record MTTR, post recovery notice             |
| `/apiwatch assign INC-12 @user`  | `incidents:update`  | Assign incident to a team member (`<@U...>` or email)              |
| `/apiwatch oncall`               | `incidents:read`    | Show current on-call responders across schedules & overrides       |
| `/apiwatch silence <service> 1h` | `monitors:update`   | Create a timed `MaintenanceWindow` suppressing alerts              |
| `/apiwatch check <service>`      | `monitors:update`   | Trigger an immediate one-off health check                          |
| `/apiwatch explain INC-12`       | `incidents:read`    | Run D4 AI investigation (`explain` mode) with citations & fallback |

## 4. Interactive Alerts, Threads & War-Room Mode

- **Interactive Alerts**: Incident notifications include Block Kit controls for **Acknowledge**, **Escalate**, **Assign to me**, **Open in app**, and a **Status** select menu. Messages update in place (`chat.update`) whenever the incident changes from Slack or the web app.
- **1:1 Incident Threads & Two-Way Sync**: Each incident maps to one `IncidentSlackThread`. Comments posted in the web app (`source: 'WEB'`) sync to the Slack thread; replies in the Slack thread (`POST /integrations/slack/events`) sync back as `IncidentComment` (`source: 'SLACK'`) with `externalId` deduplication and bot-message filtering to prevent duplicate loops.
- **War-Room Mode**: Alert rules with `warRoomEnabled: true` can spin up a dedicated channel for `SEV1` incidents, invite on-call and team members, pin links to the incident, dashboard, and runbook, and automatically archive the channel upon resolution.

## 5. Microsoft Teams Support

- **Supported Now**: **Adaptive Card notifications** (`application/vnd.microsoft.card.adaptive` v1.4) with `Action.OpenUrl` links to acknowledge the incident or open it in APIWatch (`apps/worker/src/alerting/delivery.js`).
- **Planned**: Interactive Teams bot commands and in-channel message actions are **Planned** (not yet implemented).

## 6. Failure Behavior

If Slack is unreachable or returns `5xx`/`429`, outbound Slack API calls retry with exponential backoff and record a `NotificationDelivery` (`RETRYING`) entry. The APIWatch web app and database remain the authoritative source of truth—incident state mutations never fail or roll back due to Slack downtime.
