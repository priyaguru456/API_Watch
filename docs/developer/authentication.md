# Authentication & Scopes

APIWatch `/v1` supports **Scoped API Keys** (recommended for automation) and **JWT Bearer tokens**.

## Passing Credentials

Send your API key in either header:

- `X-API-Key: ak_live_...`
- `Authorization: Bearer ak_live_...`

## API-Key Scopes

Every `/v1` endpoint enforces least-privilege scopes. Write scopes do **not** implicitly grant read scopes unless both (or `<resource>:*`) are assigned.

| Scope                | Grants                                                      |
| -------------------- | ----------------------------------------------------------- |
| `services:read`      | List and inspect services                                   |
| `services:write`     | Create, update, and delete services                         |
| `incidents:read`     | List and inspect incidents                                  |
| `incidents:write`    | Acknowledge and resolve incidents                           |
| `deployments:read`   | List deployment records                                     |
| `deployments:write`  | Record new deployments                                      |
| `slos:read`          | List SLO definitions                                        |
| `analytics:read`     | Query pre-aggregated availability and latency metrics       |
| `webhooks:read`      | List webhook endpoints and delivery logs                    |
| `webhooks:write`     | Register webhooks, rotate secrets, and replay deliveries    |
| `integrations:read`  | List connected integrations and health status               |
| `integrations:write` | Connect, health-check, trigger, and disconnect integrations |
| `reports:read`       | List report history and download reports                    |
| `reports:write`      | Generate reports and manage report schedules                |

## Error Format (RFC 7807)

Missing or insufficient scopes return `403 Forbidden` with `Content-Type: application/problem+json`:

```json
{
  "type": "https://apiwatch.dev/errors/forbidden",
  "title": "Forbidden",
  "status": 403,
  "detail": "Insufficient scope: 'services:write' is required for this endpoint.",
  "instance": "/v1/services"
}
```
