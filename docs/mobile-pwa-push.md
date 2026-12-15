# Mobile PWA & Web Push Notifications

APIWatch ships as an installable Progressive Web App (PWA) with Web Push incident alerting and a one-handed mobile incident view.

## Features Implemented

- **PWA App Shell & Offline Read-Only Cache** (`apps/web/public/manifest.webmanifest`, `apps/web/public/sw.js`):
  - Installable standalone app with `192x192`, `512x512`, and maskable `512x512` icons.
  - App-shell cache (`apiwatch-shell-v1`) and offline read-only data cache (`apiwatch-data-v1`) for active incidents (`/api/v1/incidents`) and on-call schedules (`/api/v1/alerting/oncall-schedules`).
  - Mutations (`POST`, `PATCH`, `PUT`, `DELETE`) are never cached and return `503` read-only JSON errors while offline.
  - Service worker update flow prompts the user to reload when a new version is waiting (`SKIP_WAITING`).
- **Web Push with VAPID**:
  - VAPID keys are read from environment variables (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) and never committed to source control.
  - Per-user, per-device subscriptions (`PushSubscription`) with device list and revocation.
  - Per-user severity filters and quiet hours (`PushPreference`) with **SEV1 override**.
  - Worker `PUSH` channel with transient retries, expired-subscription (`404`/`410`) cleanup, `NotificationDelivery` tracking, and escalation integration (Push first, then Email/Slack if unacknowledged).
- **Short-Lived Signed Notification Actions**:
  - Push payloads contain only sanitized incident summary fields and a short-lived HMAC-SHA256 signed `ackToken` (15-minute TTL) — never secrets, passwords, or stack traces.
  - Tapping **Acknowledge** calls `POST /api/v1/incidents/push-ack`, which verifies signature, expiry, tenant scope, and user permissions, acknowledges the incident, and stops the escalation timer.
- **One-Handed Mobile Incident View**:
  - Large touch targets (`>= 48px`), status stepper, quick actions (**Acknowledge**, **Assign to me**, **Add note**), live updates, and matched runbook link.

## Platform Limits (Honest Support Matrix)

| Platform / Context                    | Installable PWA | Web Push & Action Buttons | Notes                                                                                                                                  |
| ------------------------------------- | --------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Android (Chrome / Edge)**           | Yes             | Yes                       | Background delivery works when browser/OS battery optimization is not aggressively killing background services.                        |
| **Desktop (Chrome / Edge / Firefox)** | Yes             | Yes                       | Requires non-Incognito/non-Private window and OS notification permission.                                                              |
| **iOS / iPadOS (Safari 16.4+)**       | Yes (Manual)    | **Home Screen Only**      | Apple requires the user to tap **Share &rarr; Add to Home Screen** first. Web Push is **not** available in regular Safari tabs on iOS. |
| **Private / Incognito Windows**       | No              | No                        | Browsers block `PushManager.subscribe()` and persistent Service Worker storage.                                                        |
| **Offline Mode**                      | Yes             | No                        | Cached incidents and on-call schedules are **read-only**. Acknowledge/Assign/Note actions require network connectivity.                |

## Roadmap / Planned Channels

- **SMS Notifications**: **Planned** (not implemented in this release).
- **Voice / Phone Call Escalations**: **Planned** (not implemented in this release).
