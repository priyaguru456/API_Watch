# API Authorization & Validation Matrix

Generated automatically by `scripts/generate-authz-sweep.mjs` (2020 routes).

| Method   | Path                                                                                    | Auth Requirement | Role / Permission | Org Scoping | Validation    |
| -------- | --------------------------------------------------------------------------------------- | ---------------- | ----------------- | ----------- | ------------- |
| `GET`    | `/.well-known/security.txt`                                                             | Public           | None              | None        | None          |
| `POST`   | `/ai/actions/:approvalId/approve`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/ai/analytics/query`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/ai/incidents/:incidentId/actions`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/ai/incidents/:incidentId/actions/request`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/ai/incidents/:incidentId/chat`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/ai/incidents/:incidentId/evidence`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/ai/incidents/:incidentId/investigate`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/ai/settings`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/ai/settings`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/ai/usage`                                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-channels/channels`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-channels/channels`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-channels/channels/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-channels/channels/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-channels/channels/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alert-channels/channels/:id/test`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-channels/deliveries`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-channels/escalation-policies`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-channels/escalation-policies`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-channels/escalation-policies/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-channels/escalation-policies/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-channels/escalation-policies/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alert-channels/maintenance-windows`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-channels/maintenance-windows`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-channels/maintenance-windows/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-channels/maintenance-windows/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alert-channels/rules`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-channels/rules`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-channels/rules/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-channels/rules/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-channels/rules/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alert-channels/schedules`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-channels/schedules`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-channels/schedules/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-channels/schedules/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-channels/schedules/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alert-channels/schedules/:id/overrides`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alert-rules/:id/backtest`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alert-rules/channels`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-rules/channels`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-rules/channels/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-rules/channels/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-rules/channels/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alert-rules/channels/:id/test`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-rules/deliveries`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-rules/escalation-policies`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-rules/escalation-policies`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-rules/escalation-policies/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-rules/escalation-policies/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-rules/escalation-policies/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alert-rules/maintenance-windows`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-rules/maintenance-windows`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-rules/maintenance-windows/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-rules/maintenance-windows/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alert-rules/rules`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-rules/rules`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-rules/rules/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-rules/rules/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-rules/rules/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alert-rules/rules/:id/backtest`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alert-rules/schedules`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alert-rules/schedules`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alert-rules/schedules/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alert-rules/schedules/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alert-rules/schedules/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alert-rules/schedules/:id/overrides`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alerting/:id/backtest`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alerting/channels`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerting/channels`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerting/channels/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerting/channels/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerting/channels/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alerting/channels/:id/test`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerting/deliveries`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerting/escalation-policies`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerting/escalation-policies`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerting/escalation-policies/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerting/escalation-policies/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerting/escalation-policies/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alerting/maintenance-windows`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerting/maintenance-windows`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerting/maintenance-windows/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerting/maintenance-windows/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alerting/rules`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerting/rules`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerting/rules/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerting/rules/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerting/rules/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alerting/rules/:id/backtest`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alerting/schedules`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerting/schedules`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerting/schedules/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerting/schedules/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerting/schedules/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alerting/schedules/:id/overrides`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alerts/channels`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerts/channels`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerts/channels/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerts/channels/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerts/channels/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alerts/channels/:id/test`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerts/deliveries`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerts/escalation-policies`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerts/escalation-policies`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerts/escalation-policies/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerts/escalation-policies/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerts/escalation-policies/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alerts/maintenance-windows`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerts/maintenance-windows`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerts/maintenance-windows/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerts/maintenance-windows/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alerts/rules`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerts/rules`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerts/rules/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerts/rules/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerts/rules/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/alerts/schedules`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/alerts/schedules`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/alerts/schedules/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/alerts/schedules/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/alerts/schedules/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/alerts/schedules/:id/overrides`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/availability`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/environment-comparison`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/error-rate`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/explain-analyze`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/analytics/most-unstable`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/percentiles`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/region-comparison`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/region-health`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/slowest`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/analytics/top-failing`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/anomalies/benchmark`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/anomalies/detect`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/anomalies/events`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/anomalies/events/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/anomalies/events/:id/feedback`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/anomalies/settings`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/anomalies/settings`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/admin/abuse-signals`                                                           | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | None          |
| `GET`    | `/api/v1/admin/tenants`                                                                 | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/admin/tenants/:orgId/plan`                                                     | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/admin/tenants/:orgId/suspend`                                                  | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/admin/tenants/:orgId/unsuspend`                                                | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | None          |
| `GET`    | `/api/v1/admin/top-consumers`                                                           | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | None          |
| `POST`   | `/api/v1/ai/actions/:approvalId/approve`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/ai/analytics/query`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/ai/incidents/:incidentId/actions`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/ai/incidents/:incidentId/actions/request`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/ai/incidents/:incidentId/chat`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/ai/incidents/:incidentId/evidence`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/ai/incidents/:incidentId/investigate`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/ai/settings`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/ai/settings`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/ai/usage`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-channels/channels`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-channels/channels`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-channels/channels/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-channels/channels/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-channels/channels/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alert-channels/channels/:id/test`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-channels/deliveries`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-channels/escalation-policies`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-channels/escalation-policies`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-channels/escalation-policies/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-channels/escalation-policies/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-channels/escalation-policies/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alert-channels/maintenance-windows`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-channels/maintenance-windows`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-channels/maintenance-windows/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-channels/maintenance-windows/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alert-channels/rules`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-channels/rules`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-channels/rules/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-channels/rules/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-channels/rules/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alert-channels/schedules`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-channels/schedules`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-channels/schedules/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-channels/schedules/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-channels/schedules/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alert-channels/schedules/:id/overrides`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alert-rules/:id/backtest`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alert-rules/channels`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-rules/channels`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-rules/channels/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-rules/channels/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-rules/channels/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alert-rules/channels/:id/test`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-rules/deliveries`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-rules/escalation-policies`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-rules/escalation-policies`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-rules/escalation-policies/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-rules/escalation-policies/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-rules/escalation-policies/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alert-rules/maintenance-windows`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-rules/maintenance-windows`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-rules/maintenance-windows/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-rules/maintenance-windows/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alert-rules/rules`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-rules/rules`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-rules/rules/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-rules/rules/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-rules/rules/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alert-rules/rules/:id/backtest`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alert-rules/schedules`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alert-rules/schedules`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alert-rules/schedules/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alert-rules/schedules/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alert-rules/schedules/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alert-rules/schedules/:id/overrides`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alerting/:id/backtest`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alerting/channels`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerting/channels`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerting/channels/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerting/channels/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerting/channels/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alerting/channels/:id/test`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerting/deliveries`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerting/escalation-policies`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerting/escalation-policies`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerting/escalation-policies/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerting/escalation-policies/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerting/escalation-policies/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alerting/maintenance-windows`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerting/maintenance-windows`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerting/maintenance-windows/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerting/maintenance-windows/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alerting/rules`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerting/rules`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerting/rules/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerting/rules/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerting/rules/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alerting/rules/:id/backtest`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alerting/schedules`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerting/schedules`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerting/schedules/:id`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerting/schedules/:id`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerting/schedules/:id`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alerting/schedules/:id/overrides`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alerts/channels`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerts/channels`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerts/channels/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerts/channels/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerts/channels/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alerts/channels/:id/test`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerts/deliveries`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerts/escalation-policies`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerts/escalation-policies`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerts/escalation-policies/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerts/escalation-policies/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerts/escalation-policies/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alerts/maintenance-windows`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerts/maintenance-windows`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerts/maintenance-windows/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerts/maintenance-windows/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alerts/rules`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerts/rules`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerts/rules/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerts/rules/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerts/rules/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/alerts/schedules`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/alerts/schedules`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/alerts/schedules/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/alerts/schedules/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/alerts/schedules/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/alerts/schedules/:id/overrides`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/availability`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/environment-comparison`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/error-rate`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/explain-analyze`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/analytics/most-unstable`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/percentiles`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/region-comparison`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/region-health`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/slowest`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/analytics/top-failing`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/anomalies/benchmark`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/anomalies/detect`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/anomalies/events`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/anomalies/events/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/anomalies/events/:id/feedback`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/anomalies/settings`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/anomalies/settings`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/auth/2fa/disable`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/auth/2fa/enable`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/auth/2fa/setup`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/auth/2fa/verify`                                                               | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/auth/login`                                                                    | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/auth/logout`                                                                   | JWT / API Key    | None              | Org-Scoped  | Input Checked |
| `DELETE` | `/api/v1/auth/me`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/auth/me`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/auth/me/delete`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/auth/me/export`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/auth/password-reset/confirm`                                                   | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/auth/password-reset/request`                                                   | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/auth/refresh`                                                                  | JWT / API Key    | None              | Org-Scoped  | Input Checked |
| `POST`   | `/api/v1/auth/register`                                                                 | Public           | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/auth/sessions`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/auth/sessions`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/auth/sessions/:sessionId`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/auth/verify-email/confirm`                                                     | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/auth/verify-email/request`                                                     | JWT / API Key    | None              | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/automations`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/automations`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `DELETE` | `/api/v1/automations/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/automations/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/automations/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `POST`   | `/api/v1/automations/:id/dry-run`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/automations/:id/toggle`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/automations/:id/versions`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/automations/approvals`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/automations/approvals/:approvalId/decide`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/automations/approvals/expire`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/automations/catalog`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/automations/executions`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/automations/executions/:executionId/rerun`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/automations/from-recipe/:recipeId`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/automations/recipes`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/automations/settings/kill-switch`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/automations/settings/kill-switch`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/browser-monitors`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/browser-monitors`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/browser-monitors/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/browser-monitors/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/browser-monitors/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/browser-monitors/:id/run`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/browser-monitors/:id/runs`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/browser-monitors/:id/runs/:runId`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/browser-monitors/artifacts/:artifactId/download`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/browser-monitors/test-run`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/customers`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/customers`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/customers/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/customers/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/customers/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/customers/:id/services`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/customers/import`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/customers/import-csv`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/customers/reports/impact`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/dashboards`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/dashboards`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/dashboards/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/dashboards/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/dashboards/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/dashboards/:id/duplicate`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/dashboards/:id/share-tokens`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/dashboards/:id/share-tokens`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/dashboards/:id/share-tokens/:tokenId`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/dashboards/:id/versions`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/dashboards/:id/versions/:versionId/restore`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/dashboards/import`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/dashboards/query`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/dashboards/templates`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/dependencies`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/dependencies`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/dependencies/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/dependencies/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/dependencies/blast-radius/:serviceId`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/dependencies/graph`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/dependencies/import`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/dependencies/paths`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/dependencies/propagate`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/deploy-gate/decisions`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/deploy-gate/evaluate`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/deploy-gate/overrides`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/deploy-gate/overrides`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/deploy-gate/overrides/:id/revoke`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/deploy-gate/policies`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/deploy-gate/policies`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/deploy-gate/policies/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/deploy-gate/policies/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/deploy-gate/summary`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/deploy-gate/verify-proof`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/deployments`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/deployments`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/deployments/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/deployments/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/deployments/:id/compare`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/deployments/dora`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/deployments/freeze`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/deployments/freeze`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/deployments/freeze/:freezeId`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/deployments/keys`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/deployments/keys`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/deployments/keys/:keyId`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/deployments/mappings`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/deployments/mappings`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/deployments/mappings/:mappingId`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/domains`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/domains/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/domains/verify`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/domains/verify-request`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/events`                                                                        | JWT / API Key    | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/events/broadcast`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/events/stream`                                                                 | JWT / API Key    | None              | Org-Scoped  | None          |
| `GET`    | `/api/v1/feature-flags`                                                                 | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | None          |
| `PUT`    | `/api/v1/feature-flags`                                                                 | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/feature-flags/:key/overrides`                                                  | JWT / API Key    | PLATFORM_ADMIN    | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/health`                                                                        | Public           | None              | None        | None          |
| `POST`   | `/api/v1/hooks/deployments/:source`                                                     | Signed / CSRF    | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/incident-config/backtest`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/incident-config/backtest/:jobId`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/incident-config/backtest/:jobId`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/incident-config/backtest/:jobId/cancel`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/incidents`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/incidents`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/incidents/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/incidents/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/incidents/:id/assign`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/incidents/:id/comments`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/incidents/:id/explain`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/incidents/:id/links`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/incidents/:id/merge`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/incidents/:id/replay`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/incidents/:id/status`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/incidents/:id/status-page-draft`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/incidents/:id/telemetry`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/incidents/:id/timeline`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/incidents/ack/:token`                                                          | None             | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/incidents/ack/:token`                                                          | None             | None              | Org-Scoped  | None          |
| `GET`    | `/api/v1/incidents/correlation-settings`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/incidents/correlation-settings`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/incidents/metrics`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/insights/action-items`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/insights/recurring-failures`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/insights/reliability-scores`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/insights/weekly-digest`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/insights/weekly-digest/send`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/integrations/slack/commands`                                                   | None             | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/integrations/slack/events`                                                     | None             | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/integrations/slack/interactions`                                               | None             | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/integrations/slack/link`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/invites/:token/accept`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/metrics`                                                                       | Public           | None              | None        | None          |
| `GET`    | `/api/v1/notifications`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/notifications`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/notifications/:id/read`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/notifications/mute-rules`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/notifications/mute-rules`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/notifications/mute-rules/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/notifications/read-all`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/ai/actions/:approvalId/approve`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/ai/analytics/query`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/ai/incidents/:incidentId/actions`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/ai/incidents/:incidentId/actions/request`                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/ai/incidents/:incidentId/chat`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/ai/incidents/:incidentId/evidence`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/ai/incidents/:incidentId/investigate`                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/ai/settings`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/ai/settings`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/ai/usage`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/channels`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-channels/channels`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-channels/channels/:id`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/channels/:id`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-channels/channels/:id`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-channels/channels/:id/test`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/deliveries`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/escalation-policies`                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-channels/escalation-policies`                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-channels/escalation-policies/:id`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/escalation-policies/:id`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-channels/escalation-policies/:id`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/maintenance-windows`                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-channels/maintenance-windows`                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-channels/maintenance-windows/:id`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-channels/maintenance-windows/:id`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/rules`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-channels/rules`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-channels/rules/:id`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/rules/:id`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-channels/rules/:id`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/schedules`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-channels/schedules`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-channels/schedules/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-channels/schedules/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-channels/schedules/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-channels/schedules/:id/overrides`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/:id/backtest`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/channels`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/channels`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-rules/channels/:id`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/channels/:id`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-rules/channels/:id`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/channels/:id/test`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/deliveries`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/escalation-policies`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/escalation-policies`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-rules/escalation-policies/:id`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/escalation-policies/:id`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-rules/escalation-policies/:id`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/maintenance-windows`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/maintenance-windows`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-rules/maintenance-windows/:id`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-rules/maintenance-windows/:id`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/rules`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/rules`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-rules/rules/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/rules/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-rules/rules/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/rules/:id/backtest`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/schedules`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/schedules`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alert-rules/schedules/:id`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alert-rules/schedules/:id`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alert-rules/schedules/:id`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alert-rules/schedules/:id/overrides`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/:id/backtest`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/channels`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/channels`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerting/channels/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/channels/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerting/channels/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/channels/:id/test`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/deliveries`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/escalation-policies`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/escalation-policies`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerting/escalation-policies/:id`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/escalation-policies/:id`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerting/escalation-policies/:id`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/maintenance-windows`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/maintenance-windows`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerting/maintenance-windows/:id`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerting/maintenance-windows/:id`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/rules`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/rules`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerting/rules/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/rules/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerting/rules/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/rules/:id/backtest`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/schedules`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/schedules`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerting/schedules/:id`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerting/schedules/:id`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerting/schedules/:id`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerting/schedules/:id/overrides`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/channels`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerts/channels`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerts/channels/:id`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/channels/:id`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerts/channels/:id`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerts/channels/:id/test`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/deliveries`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/escalation-policies`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerts/escalation-policies`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerts/escalation-policies/:id`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/escalation-policies/:id`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerts/escalation-policies/:id`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/maintenance-windows`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerts/maintenance-windows`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerts/maintenance-windows/:id`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerts/maintenance-windows/:id`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/rules`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerts/rules`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerts/rules/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/rules/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerts/rules/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/schedules`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerts/schedules`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/alerts/schedules/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/alerts/schedules/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/alerts/schedules/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/alerts/schedules/:id/overrides`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/availability`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/environment-comparison`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/error-rate`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/explain-analyze`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/most-unstable`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/percentiles`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/region-comparison`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/region-health`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/slowest`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/analytics/top-failing`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/anomalies/benchmark`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/anomalies/detect`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/anomalies/events`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/anomalies/events/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/anomalies/events/:id/feedback`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/anomalies/settings`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/orgs(?:/([^/]+?))/anomalies/settings`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/audit-logs`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/audit-logs/export`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/audit-logs/verify`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/automations`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/automations`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/automations/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/automations/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/automations/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/automations/:id/dry-run`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/automations/:id/toggle`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/automations/:id/versions`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/automations/approvals`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/automations/approvals/:approvalId/decide`                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/automations/approvals/expire`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/automations/catalog`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/automations/executions`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/automations/executions/:executionId/rerun`                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/automations/from-recipe/:recipeId`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/automations/recipes`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/automations/settings/kill-switch`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/orgs(?:/([^/]+?))/automations/settings/kill-switch`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/browser-monitors`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/browser-monitors`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/browser-monitors/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/browser-monitors/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/browser-monitors/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/browser-monitors/:id/run`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/browser-monitors/:id/runs`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/browser-monitors/:id/runs/:runId`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/browser-monitors/artifacts/:artifactId/download`             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/browser-monitors/test-run`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/customers`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/customers`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/customers/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/customers/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/customers/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/orgs(?:/([^/]+?))/customers/:id/services`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/customers/import`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/customers/import-csv`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/customers/reports/impact`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dashboards`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dashboards`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id/duplicate`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id/share-tokens`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id/share-tokens`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id/share-tokens/:tokenId`                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id/versions`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dashboards/:id/versions/:versionId/restore`                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dashboards/import`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dashboards/query`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dashboards/templates`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dependencies`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dependencies`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/dependencies/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/dependencies/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dependencies/blast-radius/:serviceId`                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dependencies/graph`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dependencies/import`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/dependencies/paths`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/dependencies/propagate`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/decisions`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/evaluate`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/overrides`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/overrides`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/overrides/:id/revoke`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/policies`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/policies`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/policies/:id`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/policies/:id`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/summary`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/deploy-gate/verify-proof`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deployments`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/deployments`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deployments/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/deployments/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deployments/:id/compare`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deployments/dora`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deployments/freeze`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/deployments/freeze`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/deployments/freeze/:freezeId`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deployments/keys`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/deployments/keys`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/deployments/keys/:keyId`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/deployments/mappings`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/deployments/mappings`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/deployments/mappings/:mappingId`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/domains`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/domains/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/domains/verify`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/domains/verify-request`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/events`                                                      | JWT / API Key    | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/events/broadcast`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/events/stream`                                               | JWT / API Key    | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incident-config/backtest`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/incident-config/backtest/:jobId`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incident-config/backtest/:jobId`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incident-config/backtest/:jobId/cancel`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incidents`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incidents`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incidents/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/incidents/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/assign`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/comments`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/explain`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/links`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/merge`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/replay`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/status`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/status-page-draft`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/telemetry`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incidents/:id/timeline`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incidents/ack/:token`                                        | None             | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/incidents/ack/:token`                                        | None             | None              | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incidents/correlation-settings`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/incidents/correlation-settings`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/incidents/metrics`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/insights/action-items`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/insights/recurring-failures`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/insights/reliability-scores`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/insights/weekly-digest`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/insights/weekly-digest/send`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/notifications`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/notifications`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/notifications/:id/read`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/notifications/mute-rules`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/notifications/mute-rules`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/notifications/mute-rules/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/notifications/read-all`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/postmortems`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/ai-draft`                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/assemble-timeline`                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/comments`                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/comments/:commentId`               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/export`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/public`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/publish`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/request-review`                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems/:postmortemId/review`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/postmortems/action-items`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems/action-items`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/postmortems/action-items/:actionItemId`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/postmortems/action-items/:actionItemId`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/postmortems/action-items/remind-overdue`                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/postmortems/action-items/stats`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/runbooks/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/runbooks/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks/:id/export-markdown`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/:id/publish`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/:id/submit-review`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/:id/verify`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks/analytics`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/approvals/:approvalId/decide`                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/draft-from-postmortems`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/from-template/:templateKey`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/import-markdown`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks/match`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/sessions`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks/sessions/:sessionId`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/sessions/:sessionId/complete`                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/runbooks/sessions/:sessionId/steps/:stepId`                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/sessions/:sessionId/steps/:stepId/query`            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/runbooks/sessions/:sessionId/steps/:stepId/request-approval` | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks/sessions/incident/:incidentId`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks/settings`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/runbooks/settings`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/runbooks/templates`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/search`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/security-events`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/security-events/:id`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/security-events/:id/resolve`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/security-events/summary`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/service-groups`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/service-groups`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/service-groups/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/service-groups/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/service-groups/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/orgs(?:/([^/]+?))/service-groups/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/services`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/services`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/services/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/services/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/services/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/orgs(?:/([^/]+?))/services/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/services/:id/checks`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/services/:id/clone`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/services/:id/pause`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/services/:id/resume`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/services/:id/simulate-flip`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/services/bulk-actions`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/services/bulk-import`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/services/test-request`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/slos`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/slos`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/slos/:id`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/slos/:id`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/slos/:id`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/slos/:id/alerts`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/slos/:id/evaluate`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/slos/reports/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/slos/reports/all`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/slos/reports/generate`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/status-pages`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/status-pages`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/announcements`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/announcements/:announcementId`              | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/announcements/:announcementId/updates`      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/components`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/components/:componentId`                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/components/:componentId`                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/components/reorder`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/domain-instructions`                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/groups`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/groups/:groupId`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/groups/:groupId`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/subscribers`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/subscribers/:subscriberId`                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/status-pages/:id/verify-domain`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/status-pages/templates`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/studio/collections`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/studio/collections`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/studio/collections/:id`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/studio/collections/:id`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/studio/collections/:id`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/studio/collections/:id/export`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/studio/environments`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/studio/environments`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/studio/environments/:id`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/studio/environments/:id`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/studio/execute`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/studio/history`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/studio/history`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/studio/import/openapi`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/studio/import/postman`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/studio/promote-to-monitor`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/studio/requests`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/studio/requests`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/studio/requests/:id`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/studio/requests/:id`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/studio/requests/:id`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/studio/requests/:id/promote-to-monitor`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/ingest-keys`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/telemetry/ingest-keys`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/telemetry/ingest-keys/:keyId`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/logs`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/logs/export`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/logs/patterns`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/logs/tail`                                         | JWT / API Key    | None              | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/quota`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/saved-searches`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/telemetry/saved-searches`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/telemetry/saved-searches/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/scrubbing-rules`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/telemetry/scrubbing-rules`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/telemetry/scrubbing-rules/:ruleId`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/traces`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/telemetry/traces/:traceId`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/telemetry/traces/derive-dependencies`                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/workflows`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/workflows`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs(?:/([^/]+?))/workflows/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/workflows/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs(?:/([^/]+?))/workflows/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/workflows/:id/run`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/workflows/:id/runs`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs(?:/([^/]+?))/workflows/runs/:runId`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs(?:/([^/]+?))/workflows/test-run`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/:organizationId/api-keys`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/api-keys`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/:organizationId/api-keys/:apiKeyId`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:organizationId/api-keys/rotation-reminders`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/deletion`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/deletion/cancel`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/deletion/confirm`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/deletion/purge`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/exports`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:organizationId/exports/:exportId`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:organizationId/exports/:exportId/download`                               | None             | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/invites`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/:organizationId/keys/rotate`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/orgs/:organizationId/legal-hold`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:organizationId/members`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/orgs/:organizationId/members/:membershipId`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/:organizationId/members/:membershipId`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:organizationId/monitors`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/monitors`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/:organizationId/retention`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/orgs/:organizationId/retention`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:organizationId/retention/runs`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:organizationId/roles`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:organizationId/roles`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/:organizationId/security-policy`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/orgs/:organizationId/security-policy`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:organizationId/security/secrets-report`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:orgId/billing-portal`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:orgId/entitlements`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/:orgId/feature-flags`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/orgs/:orgId/overrides`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/:orgId/overrides/:key`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:orgId/trial`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/:orgId/usage`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/:orgId/usage/flush`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/ai/actions/:approvalId/approve`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/ai/analytics/query`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/ai/incidents/:incidentId/actions`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/ai/incidents/:incidentId/actions/request`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/ai/incidents/:incidentId/chat`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/ai/incidents/:incidentId/evidence`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/ai/incidents/:incidentId/investigate`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/ai/settings`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/ai/settings`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/ai/usage`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/anomalies/benchmark`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/anomalies/detect`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/anomalies/events`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/anomalies/events/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/anomalies/events/:id/feedback`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/anomalies/settings`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/orgs/anomalies/settings`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/api-keys`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/api-keys`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/api-keys/:apiKeyId`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/audit-logs`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/audit-logs/export`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/audit-logs/verify`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/browser-monitors`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/browser-monitors`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/browser-monitors/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/browser-monitors/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/browser-monitors/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/browser-monitors/:id/run`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/browser-monitors/:id/runs`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/browser-monitors/:id/runs/:runId`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/browser-monitors/artifacts/:artifactId/download`                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/browser-monitors/test-run`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/customers`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/customers`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/customers/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/customers/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/customers/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/orgs/customers/:id/services`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/customers/import`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/customers/import-csv`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/customers/reports/impact`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/dependencies`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/dependencies`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/dependencies/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/dependencies/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/dependencies/blast-radius/:serviceId`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/dependencies/graph`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/dependencies/import`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/dependencies/paths`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/dependencies/propagate`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/deploy-gate/decisions`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/deploy-gate/evaluate`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/deploy-gate/overrides`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/deploy-gate/overrides`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/deploy-gate/overrides/:id/revoke`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/deploy-gate/policies`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/deploy-gate/policies`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/deploy-gate/policies/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/deploy-gate/policies/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/deploy-gate/summary`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/deploy-gate/verify-proof`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/deployments`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/deployments`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/deployments/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/deployments/:id`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/deployments/:id/compare`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/deployments/dora`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/deployments/freeze`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/deployments/freeze`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/deployments/freeze/:freezeId`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/deployments/keys`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/deployments/keys`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/deployments/keys/:keyId`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/deployments/mappings`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/deployments/mappings`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/deployments/mappings/:mappingId`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/domains`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/orgs/domains/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/domains/verify`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/domains/verify-request`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/events`                                                                   | JWT / API Key    | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/events/broadcast`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/events/stream`                                                            | JWT / API Key    | None              | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/incidents`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/incidents`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/incidents/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/incidents/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/incidents/:id/assign`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/incidents/:id/comments`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/incidents/:id/explain`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/incidents/:id/links`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/incidents/:id/merge`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/incidents/:id/replay`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/orgs/incidents/:id/status`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/incidents/:id/status-page-draft`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/incidents/:id/telemetry`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/incidents/:id/timeline`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/incidents/ack/:token`                                                     | None             | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/incidents/ack/:token`                                                     | None             | None              | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/incidents/correlation-settings`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/incidents/correlation-settings`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/incidents/metrics`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/invites`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/keys/rotate`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/members`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/orgs/members/:membershipId`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/members/:membershipId`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/monitors`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/monitors`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/roles`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/roles`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/security-events`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/security-events/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/security-events/:id/resolve`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/security-events/summary`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/service-groups`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/service-groups`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/service-groups/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/service-groups/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/service-groups/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/orgs/service-groups/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/services`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/services`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/services/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/services/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/services/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/orgs/services/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/services/:id/checks`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/services/:id/clone`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/services/:id/pause`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/services/:id/resume`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/services/:id/simulate-flip`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/services/bulk-actions`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/services/bulk-import`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/services/test-request`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/orgs/slos`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/slos`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/slos/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/slos/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/slos/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/slos/:id/alerts`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/slos/:id/evaluate`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/slos/reports/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/slos/reports/all`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/slos/reports/generate`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/status-pages`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/status-pages`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/status-pages/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/orgs/status-pages/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/status-pages/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/status-pages/:id/announcements`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/status-pages/:id/announcements/:announcementId`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `POST`   | `/api/v1/orgs/status-pages/:id/announcements/:announcementId/updates`                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/status-pages/:id/components`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/status-pages/:id/components/:componentId`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/api/v1/orgs/status-pages/:id/components/:componentId`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/status-pages/:id/components/reorder`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/status-pages/:id/domain-instructions`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/status-pages/:id/groups`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/status-pages/:id/groups/:groupId`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/api/v1/orgs/status-pages/:id/groups/:groupId`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/status-pages/:id/subscribers`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/orgs/status-pages/:id/subscribers/:subscriberId`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/status-pages/:id/verify-domain`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/orgs/status-pages/templates`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/studio/collections`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/studio/collections`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/studio/collections/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/studio/collections/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/studio/collections/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/studio/collections/:id/export`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/studio/environments`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/studio/environments`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/studio/environments/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/studio/environments/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/studio/execute`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/studio/history`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/studio/history`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/studio/import/openapi`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/studio/import/postman`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/studio/promote-to-monitor`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/studio/requests`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/studio/requests`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/studio/requests/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/studio/requests/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/studio/requests/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/studio/requests/:id/promote-to-monitor`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/orgs/workflows`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/workflows`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/orgs/workflows/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/workflows/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/orgs/workflows/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/orgs/workflows/:id/run`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/workflows/:id/runs`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/orgs/workflows/runs/:runId`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/orgs/workflows/test-run`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/plans`                                                                         | Public           | None              | None        | None          |
| `GET`    | `/api/v1/postmortems`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/postmortems`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/postmortems/:postmortemId`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/postmortems/:postmortemId`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/postmortems/:postmortemId/ai-draft`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/postmortems/:postmortemId/assemble-timeline`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/postmortems/:postmortemId/comments`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/postmortems/:postmortemId/comments/:commentId`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/postmortems/:postmortemId/export`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/postmortems/:postmortemId/public`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/postmortems/:postmortemId/publish`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/postmortems/:postmortemId/request-review`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/postmortems/:postmortemId/review`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/postmortems/action-items`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/postmortems/action-items`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/postmortems/action-items/:actionItemId`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/postmortems/action-items/:actionItemId`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/postmortems/action-items/remind-overdue`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/postmortems/action-items/stats`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/preferences`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/api/v1/preferences`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/probe-regions`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/probe-regions/heartbeat`                                                       | JWT / API Key    | None              | None        | Zod Schema    |
| `GET`    | `/api/v1/probe-regions/regions`                                                         | Public           | None              | None        | None          |
| `POST`   | `/api/v1/probe-regions/regions`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/probe-regions/regions/:code`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/probe-regions/register`                                                        | Probe Token      | None              | None        | Zod Schema    |
| `POST`   | `/api/v1/probe-regions/token`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/probes`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/probes/heartbeat`                                                              | JWT / API Key    | None              | None        | Zod Schema    |
| `GET`    | `/api/v1/probes/regions`                                                                | Public           | None              | None        | None          |
| `POST`   | `/api/v1/probes/regions`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/probes/regions/:code`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/probes/register`                                                               | Probe Token      | None              | None        | Zod Schema    |
| `POST`   | `/api/v1/probes/token`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/public/dashboards/:token`                                                      | Public           | None              | None        | None          |
| `POST`   | `/api/v1/public/dashboards/:token/query`                                                | Public           | None              | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/public/status/:slug`                                                           | Public           | None              | None        | Input Checked |
| `GET`    | `/api/v1/public/status/:slug/postmortems`                                               | Public           | None              | Org-Scoped  | None          |
| `POST`   | `/api/v1/public/status/:slug/subscribe`                                                 | Signed / CSRF    | None              | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/public/status/:slug/subscribers/unsubscribe`                                   | Public           | None              | None        | None          |
| `POST`   | `/api/v1/public/status/:slug/subscribers/unsubscribe`                                   | Public           | None              | None        | None          |
| `GET`    | `/api/v1/public/status/:slug/subscribers/verify/:token`                                 | Public           | None              | None        | None          |
| `POST`   | `/api/v1/public/status/:slug/verify-password`                                           | Public           | None              | None        | None          |
| `GET`    | `/api/v1/public/status/domain/:domain`                                                  | Public           | None              | None        | Input Checked |
| `GET`    | `/api/v1/ready`                                                                         | Public           | None              | None        | None          |
| `GET`    | `/api/v1/runbooks`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/runbooks`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/runbooks/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/runbooks/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/runbooks/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/runbooks/:id/export-markdown`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/runbooks/:id/publish`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/runbooks/:id/submit-review`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/runbooks/:id/verify`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/runbooks/analytics`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/runbooks/approvals/:approvalId/decide`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/runbooks/draft-from-postmortems`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/runbooks/from-template/:templateKey`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/runbooks/import-markdown`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/runbooks/match`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/runbooks/sessions`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/runbooks/sessions/:sessionId`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/runbooks/sessions/:sessionId/complete`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/api/v1/runbooks/sessions/:sessionId/steps/:stepId`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/runbooks/sessions/:sessionId/steps/:stepId/query`                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/runbooks/sessions/:sessionId/steps/:stepId/request-approval`                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/runbooks/sessions/incident/:incidentId`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/runbooks/settings`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/runbooks/settings`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/runbooks/templates`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/search`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/security-events`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/security-events/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/security-events/:id/resolve`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/security-events/summary`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/service-groups`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/service-groups`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/service-groups/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/service-groups/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/service-groups/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/service-groups/:id`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/services`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/services`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/services/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/services/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/services/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/api/v1/services/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/services/:id/checks`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/services/:id/clone`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/services/:id/pause`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/services/:id/resume`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/services/:id/simulate-flip`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/services/bulk-actions`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/services/bulk-import`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/services/test-request`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/slos`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/slos`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/slos/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/slos/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/slos/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/slos/:id/alerts`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/slos/:id/evaluate`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/slos/reports/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/slos/reports/all`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/slos/reports/generate`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/status-pages`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/status-pages`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/status-pages/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/status-pages/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/status-pages/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/status-pages/:id/announcements`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/status-pages/:id/announcements/:announcementId`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `POST`   | `/api/v1/status-pages/:id/announcements/:announcementId/updates`                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/status-pages/:id/components`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/status-pages/:id/components/:componentId`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/api/v1/status-pages/:id/components/:componentId`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/status-pages/:id/components/reorder`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/status-pages/:id/domain-instructions`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/status-pages/:id/groups`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/status-pages/:id/groups/:groupId`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/api/v1/status-pages/:id/groups/:groupId`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/status-pages/:id/subscribers`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/api/v1/status-pages/:id/subscribers/:subscriberId`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/status-pages/:id/verify-domain`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/api/v1/status-pages/templates`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/studio/collections`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/studio/collections`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/studio/collections/:id`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/studio/collections/:id`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/studio/collections/:id`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/studio/collections/:id/export`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/studio/environments`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/studio/environments`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/studio/environments/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/studio/environments/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/studio/execute`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/studio/history`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/studio/history`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/studio/import/openapi`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/studio/import/postman`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/studio/promote-to-monitor`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/studio/requests`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/studio/requests`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/studio/requests/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/studio/requests/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/studio/requests/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/studio/requests/:id/promote-to-monitor`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/api/v1/telemetry/ingest-keys`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/telemetry/ingest-keys`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/telemetry/ingest-keys/:keyId`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/logs`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/logs/export`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/logs/patterns`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/logs/tail`                                                           | JWT / API Key    | None              | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/quota`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/saved-searches`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/telemetry/saved-searches`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/telemetry/saved-searches/:id`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/scrubbing-rules`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/telemetry/scrubbing-rules`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/telemetry/scrubbing-rules/:ruleId`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/traces`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/telemetry/traces/:traceId`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/telemetry/traces/derive-dependencies`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/workflows`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/workflows`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/api/v1/workflows/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/workflows/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/api/v1/workflows/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/api/v1/workflows/:id/run`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/workflows/:id/runs`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/api/v1/workflows/runs/:runId`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/api/v1/workflows/test-run`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/auth/2fa/disable`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/auth/2fa/enable`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/auth/2fa/setup`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/auth/2fa/verify`                                                                      | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/auth/login`                                                                           | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/auth/logout`                                                                          | JWT / API Key    | None              | Org-Scoped  | Input Checked |
| `DELETE` | `/auth/me`                                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/auth/me`                                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/auth/me/delete`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/auth/me/export`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/auth/password-reset/confirm`                                                          | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/auth/password-reset/request`                                                          | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/auth/refresh`                                                                         | JWT / API Key    | None              | Org-Scoped  | Input Checked |
| `POST`   | `/auth/register`                                                                        | Public           | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/auth/sessions`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/auth/sessions`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/auth/sessions/:sessionId`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/auth/verify-email/confirm`                                                            | Public           | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/auth/verify-email/request`                                                            | JWT / API Key    | None              | Org-Scoped  | Zod Schema    |
| `GET`    | `/browser-monitors`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/browser-monitors`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/browser-monitors/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/browser-monitors/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/browser-monitors/:id`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/browser-monitors/:id/run`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/browser-monitors/:id/runs`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/browser-monitors/:id/runs/:runId`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/browser-monitors/artifacts/:artifactId/download`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/browser-monitors/test-run`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/customers`                                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/customers`                                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/customers/:id`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/customers/:id`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/customers/:id`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/customers/:id/services`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/customers/import`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/customers/import-csv`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/customers/reports/impact`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/dashboards`                                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/dashboards`                                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/dashboards/:id`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/dashboards/:id`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/dashboards/:id`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/dashboards/:id/duplicate`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/dashboards/:id/share-tokens`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/dashboards/:id/share-tokens`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/dashboards/:id/share-tokens/:tokenId`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/dashboards/:id/versions`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/dashboards/:id/versions/:versionId/restore`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/dashboards/import`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/dashboards/query`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/dashboards/templates`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/dependencies`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/dependencies`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/dependencies/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/dependencies/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/dependencies/blast-radius/:serviceId`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/dependencies/graph`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/dependencies/import`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/dependencies/paths`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/dependencies/propagate`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/deployments`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/deployments`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/deployments/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/deployments/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/deployments/:id/compare`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/deployments/dora`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/deployments/freeze`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/deployments/freeze`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/deployments/freeze/:freezeId`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/deployments/keys`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/deployments/keys`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/deployments/keys/:keyId`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/deployments/mappings`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/deployments/mappings`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/deployments/mappings/:mappingId`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/docs`                                                                                 | Public           | None              | None        | None          |
| `GET`    | `/domains`                                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/domains/:id`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/domains/verify`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/domains/verify-request`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/events`                                                                               | JWT / API Key    | None              | Org-Scoped  | None          |
| `POST`   | `/events/broadcast`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/events/stream`                                                                        | JWT / API Key    | None              | Org-Scoped  | None          |
| `GET`    | `/health`                                                                               | Public           | None              | None        | None          |
| `POST`   | `/hooks/deployments/:source`                                                            | Signed / CSRF    | None              | Org-Scoped  | None          |
| `POST`   | `/incident-config/backtest`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/incident-config/backtest/:jobId`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/incident-config/backtest/:jobId`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/incident-config/backtest/:jobId/cancel`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/incidents`                                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/incidents`                                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/incidents/:id`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/incidents/:id`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/incidents/:id/assign`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/incidents/:id/comments`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/incidents/:id/explain`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/incidents/:id/links`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/incidents/:id/merge`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/incidents/:id/replay`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/incidents/:id/status`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/incidents/:id/status-page-draft`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/incidents/:id/telemetry`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/incidents/:id/timeline`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/incidents/ack/:token`                                                                 | None             | None              | Org-Scoped  | None          |
| `POST`   | `/incidents/ack/:token`                                                                 | None             | None              | Org-Scoped  | None          |
| `GET`    | `/incidents/correlation-settings`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/incidents/correlation-settings`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/incidents/metrics`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/insights/action-items`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/insights/recurring-failures`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/insights/reliability-scores`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/insights/weekly-digest`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/insights/weekly-digest/send`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/integrations/slack/commands`                                                          | None             | None              | Org-Scoped  | None          |
| `POST`   | `/integrations/slack/events`                                                            | None             | None              | Org-Scoped  | None          |
| `POST`   | `/integrations/slack/interactions`                                                      | None             | None              | Org-Scoped  | Zod Schema    |
| `POST`   | `/integrations/slack/link`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/invites/:token/accept`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/metrics`                                                                              | Public           | None              | None        | None          |
| `GET`    | `/notifications`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/notifications`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/notifications/:id/read`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/notifications/mute-rules`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/notifications/mute-rules`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/notifications/mute-rules/:id`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/notifications/read-all`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/openapi.json`                                                                         | Public           | None              | None        | None          |
| `POST`   | `/orgs`                                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/ai/actions/:approvalId/approve`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/ai/analytics/query`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/ai/incidents/:incidentId/actions`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/ai/incidents/:incidentId/actions/request`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/ai/incidents/:incidentId/chat`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/ai/incidents/:incidentId/evidence`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/ai/incidents/:incidentId/investigate`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/ai/settings`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/ai/settings`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/ai/usage`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/channels`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-channels/channels`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-channels/channels/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/channels/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-channels/channels/:id`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alert-channels/channels/:id/test`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/deliveries`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/escalation-policies`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-channels/escalation-policies`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-channels/escalation-policies/:id`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/escalation-policies/:id`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-channels/escalation-policies/:id`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/maintenance-windows`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-channels/maintenance-windows`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-channels/maintenance-windows/:id`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-channels/maintenance-windows/:id`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/rules`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-channels/rules`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-channels/rules/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/rules/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-channels/rules/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/schedules`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-channels/schedules`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-channels/schedules/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-channels/schedules/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-channels/schedules/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alert-channels/schedules/:id/overrides`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/:id/backtest`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/channels`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/channels`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-rules/channels/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/channels/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-rules/channels/:id`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/channels/:id/test`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/deliveries`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/escalation-policies`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/escalation-policies`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-rules/escalation-policies/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/escalation-policies/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-rules/escalation-policies/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/maintenance-windows`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/maintenance-windows`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-rules/maintenance-windows/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-rules/maintenance-windows/:id`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/rules`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/rules`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-rules/rules/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/rules/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-rules/rules/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/rules/:id/backtest`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/schedules`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/schedules`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alert-rules/schedules/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alert-rules/schedules/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alert-rules/schedules/:id`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alert-rules/schedules/:id/overrides`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/:id/backtest`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/channels`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/channels`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerting/channels/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/channels/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerting/channels/:id`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/channels/:id/test`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/deliveries`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/escalation-policies`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/escalation-policies`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerting/escalation-policies/:id`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/escalation-policies/:id`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerting/escalation-policies/:id`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/maintenance-windows`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/maintenance-windows`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerting/maintenance-windows/:id`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerting/maintenance-windows/:id`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/rules`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/rules`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerting/rules/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/rules/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerting/rules/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/rules/:id/backtest`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/schedules`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/schedules`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerting/schedules/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerting/schedules/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerting/schedules/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alerting/schedules/:id/overrides`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/channels`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerts/channels`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerts/channels/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/channels/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerts/channels/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alerts/channels/:id/test`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/deliveries`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/escalation-policies`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerts/escalation-policies`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerts/escalation-policies/:id`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/escalation-policies/:id`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerts/escalation-policies/:id`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/maintenance-windows`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerts/maintenance-windows`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerts/maintenance-windows/:id`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerts/maintenance-windows/:id`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/rules`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerts/rules`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerts/rules/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/rules/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerts/rules/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/schedules`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/alerts/schedules`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/alerts/schedules/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/alerts/schedules/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/alerts/schedules/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/alerts/schedules/:id/overrides`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/availability`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/environment-comparison`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/error-rate`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/explain-analyze`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/most-unstable`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/percentiles`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/region-comparison`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/region-health`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/slowest`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/analytics/top-failing`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/anomalies/benchmark`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/anomalies/detect`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/anomalies/events`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/anomalies/events/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/anomalies/events/:id/feedback`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/anomalies/settings`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/orgs(?:/([^/]+?))/anomalies/settings`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/audit-logs`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/audit-logs/export`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/audit-logs/verify`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/browser-monitors`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/browser-monitors`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/browser-monitors/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/browser-monitors/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/browser-monitors/:id`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/browser-monitors/:id/run`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/browser-monitors/:id/runs`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/browser-monitors/:id/runs/:runId`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/browser-monitors/artifacts/:artifactId/download`                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/browser-monitors/test-run`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/customers`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/customers`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/customers/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/customers/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/customers/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/orgs(?:/([^/]+?))/customers/:id/services`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/customers/import`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/customers/import-csv`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/customers/reports/impact`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/dashboards`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/dashboards`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/dashboards/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/dashboards/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/dashboards/:id`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/dashboards/:id/duplicate`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/dashboards/:id/share-tokens`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/dashboards/:id/share-tokens`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/dashboards/:id/share-tokens/:tokenId`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/dashboards/:id/versions`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/dashboards/:id/versions/:versionId/restore`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/dashboards/import`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/dashboards/query`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/dashboards/templates`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/dependencies`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/dependencies`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/dependencies/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/dependencies/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/dependencies/blast-radius/:serviceId`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/dependencies/graph`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/dependencies/import`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/dependencies/paths`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/dependencies/propagate`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/deployments`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/deployments`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/deployments/:id`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/deployments/:id`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/deployments/:id/compare`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/deployments/dora`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/deployments/freeze`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/deployments/freeze`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/deployments/freeze/:freezeId`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/deployments/keys`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/deployments/keys`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/deployments/keys/:keyId`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/deployments/mappings`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/deployments/mappings`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/deployments/mappings/:mappingId`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/domains`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/orgs(?:/([^/]+?))/domains/:id`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/domains/verify`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/domains/verify-request`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/events`                                                             | JWT / API Key    | None              | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/events/broadcast`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/events/stream`                                                      | JWT / API Key    | None              | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/incident-config/backtest`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/incident-config/backtest/:jobId`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/incident-config/backtest/:jobId`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/incident-config/backtest/:jobId/cancel`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/incidents`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/incidents`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/incidents/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/incidents/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/incidents/:id/assign`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/incidents/:id/comments`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/incidents/:id/explain`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/incidents/:id/links`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/incidents/:id/merge`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/incidents/:id/replay`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/orgs(?:/([^/]+?))/incidents/:id/status`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/incidents/:id/status-page-draft`                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/incidents/:id/telemetry`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/incidents/:id/timeline`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/incidents/ack/:token`                                               | None             | None              | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/incidents/ack/:token`                                               | None             | None              | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/incidents/correlation-settings`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/incidents/correlation-settings`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/incidents/metrics`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/insights/action-items`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/insights/recurring-failures`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/insights/reliability-scores`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/insights/weekly-digest`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/insights/weekly-digest/send`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/notifications`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/notifications`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/notifications/:id/read`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/notifications/mute-rules`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/notifications/mute-rules`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/notifications/mute-rules/:id`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/notifications/read-all`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/postmortems`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/postmortems/:postmortemId`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/postmortems/:postmortemId`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/ai-draft`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/assemble-timeline`                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/comments`                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/comments/:commentId`                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/export`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/public`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/publish`                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/request-review`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems/:postmortemId/review`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/postmortems/action-items`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems/action-items`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/postmortems/action-items/:actionItemId`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/postmortems/action-items/:actionItemId`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/postmortems/action-items/remind-overdue`                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/postmortems/action-items/stats`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/search`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/security-events`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/security-events/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/security-events/:id/resolve`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/security-events/summary`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/service-groups`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/service-groups`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/service-groups/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/service-groups/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/service-groups/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/orgs(?:/([^/]+?))/service-groups/:id`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/services`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/services`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/services/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/services/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/services/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/orgs(?:/([^/]+?))/services/:id`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/services/:id/checks`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/services/:id/clone`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/services/:id/pause`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/services/:id/resume`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/services/:id/simulate-flip`                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/services/bulk-actions`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/services/bulk-import`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/services/test-request`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/orgs(?:/([^/]+?))/slos`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/slos`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/slos/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/slos/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/slos/:id`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/slos/:id/alerts`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/slos/:id/evaluate`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/slos/reports/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/slos/reports/all`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/slos/reports/generate`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/status-pages`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/status-pages`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/status-pages/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/orgs(?:/([^/]+?))/status-pages/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/status-pages/:id`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/status-pages/:id/announcements`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/status-pages/:id/announcements/:announcementId`                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `POST`   | `/orgs(?:/([^/]+?))/status-pages/:id/announcements/:announcementId/updates`             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/status-pages/:id/components`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/status-pages/:id/components/:componentId`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/orgs(?:/([^/]+?))/status-pages/:id/components/:componentId`                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/status-pages/:id/components/reorder`                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/status-pages/:id/domain-instructions`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/status-pages/:id/groups`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/status-pages/:id/groups/:groupId`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/orgs(?:/([^/]+?))/status-pages/:id/groups/:groupId`                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/status-pages/:id/subscribers`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/orgs(?:/([^/]+?))/status-pages/:id/subscribers/:subscriberId`                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/status-pages/:id/verify-domain`                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/orgs(?:/([^/]+?))/status-pages/templates`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/studio/collections`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/studio/collections`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/studio/collections/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/studio/collections/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/studio/collections/:id`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/studio/collections/:id/export`                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/studio/environments`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/studio/environments`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/studio/environments/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/studio/environments/:id`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/studio/execute`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/studio/history`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/studio/history`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/studio/import/openapi`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/studio/import/postman`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/studio/promote-to-monitor`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/studio/requests`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/studio/requests`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/studio/requests/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/studio/requests/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/studio/requests/:id`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/studio/requests/:id/promote-to-monitor`                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs(?:/([^/]+?))/workflows`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/workflows`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs(?:/([^/]+?))/workflows/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/workflows/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs(?:/([^/]+?))/workflows/:id`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs(?:/([^/]+?))/workflows/:id/run`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/workflows/:id/runs`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs(?:/([^/]+?))/workflows/runs/:runId`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs(?:/([^/]+?))/workflows/test-run`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/:organizationId/api-keys`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/:organizationId/api-keys`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs/:organizationId/api-keys/:apiKeyId`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/:organizationId/invites`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/:organizationId/keys/rotate`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/:organizationId/members`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/orgs/:organizationId/members/:membershipId`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/:organizationId/members/:membershipId`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/:organizationId/monitors`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/:organizationId/monitors`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/:organizationId/roles`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/:organizationId/roles`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/ai/actions/:approvalId/approve`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/ai/analytics/query`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/ai/incidents/:incidentId/actions`                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/ai/incidents/:incidentId/actions/request`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/ai/incidents/:incidentId/chat`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/ai/incidents/:incidentId/evidence`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/ai/incidents/:incidentId/investigate`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/ai/settings`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/ai/settings`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/ai/usage`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/api-keys`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/api-keys`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs/api-keys/:apiKeyId`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/audit-logs`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/audit-logs/export`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/audit-logs/verify`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/customers`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/customers`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs/customers/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/customers/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/customers/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/orgs/customers/:id/services`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/customers/import`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/customers/import-csv`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/customers/reports/impact`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/dependencies`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/dependencies`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs/dependencies/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/dependencies/:id`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/dependencies/blast-radius/:serviceId`                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/dependencies/graph`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/dependencies/import`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/dependencies/paths`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/dependencies/propagate`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/incidents`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/incidents`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/incidents/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/incidents/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/incidents/:id/assign`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/incidents/:id/comments`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/incidents/:id/explain`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/incidents/:id/links`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/incidents/:id/merge`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/incidents/:id/replay`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/orgs/incidents/:id/status`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/incidents/:id/status-page-draft`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/incidents/:id/telemetry`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/incidents/:id/timeline`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/incidents/ack/:token`                                                            | None             | None              | Org-Scoped  | None          |
| `POST`   | `/orgs/incidents/ack/:token`                                                            | None             | None              | Org-Scoped  | None          |
| `GET`    | `/orgs/incidents/correlation-settings`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/incidents/correlation-settings`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/incidents/metrics`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/invites`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/keys/rotate`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/members`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/orgs/members/:membershipId`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/members/:membershipId`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/monitors`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/monitors`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/roles`                                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/roles`                                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/service-groups`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/service-groups`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs/service-groups/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/service-groups/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/service-groups/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/orgs/service-groups/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/services`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/services`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/orgs/services/:id`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/orgs/services/:id`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/orgs/services/:id`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/orgs/services/:id`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/orgs/services/:id/checks`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/services/:id/clone`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/services/:id/pause`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/services/:id/resume`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/services/:id/simulate-flip`                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/services/bulk-actions`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/orgs/services/bulk-import`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/orgs/services/test-request`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/postmortems`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/postmortems`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/postmortems/:postmortemId`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/postmortems/:postmortemId`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/postmortems/:postmortemId/ai-draft`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/postmortems/:postmortemId/assemble-timeline`                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/postmortems/:postmortemId/comments`                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/postmortems/:postmortemId/comments/:commentId`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/postmortems/:postmortemId/export`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/postmortems/:postmortemId/public`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/postmortems/:postmortemId/publish`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/postmortems/:postmortemId/request-review`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/postmortems/:postmortemId/review`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/postmortems/action-items`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/postmortems/action-items`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/postmortems/action-items/:actionItemId`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/postmortems/action-items/:actionItemId`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/postmortems/action-items/remind-overdue`                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/postmortems/action-items/stats`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/preferences`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/preferences`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/probe-regions`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/probe-regions/heartbeat`                                                              | JWT / API Key    | None              | None        | Zod Schema    |
| `GET`    | `/probe-regions/regions`                                                                | Public           | None              | None        | None          |
| `POST`   | `/probe-regions/regions`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/probe-regions/regions/:code`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/probe-regions/register`                                                               | Probe Token      | None              | None        | Zod Schema    |
| `POST`   | `/probe-regions/token`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/probes`                                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/probes/heartbeat`                                                                     | JWT / API Key    | None              | None        | Zod Schema    |
| `GET`    | `/probes/regions`                                                                       | Public           | None              | None        | None          |
| `POST`   | `/probes/regions`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PATCH`  | `/probes/regions/:code`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/probes/register`                                                                      | Probe Token      | None              | None        | Zod Schema    |
| `POST`   | `/probes/token`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/public/dashboards/:token`                                                             | Public           | None              | None        | None          |
| `POST`   | `/public/dashboards/:token/query`                                                       | Public           | None              | Org-Scoped  | Zod Schema    |
| `GET`    | `/public/status/:slug`                                                                  | Public           | None              | None        | Input Checked |
| `GET`    | `/public/status/:slug/postmortems`                                                      | Public           | None              | Org-Scoped  | None          |
| `POST`   | `/public/status/:slug/subscribe`                                                        | Signed / CSRF    | None              | Org-Scoped  | Zod Schema    |
| `GET`    | `/public/status/:slug/subscribers/unsubscribe`                                          | Public           | None              | None        | None          |
| `POST`   | `/public/status/:slug/subscribers/unsubscribe`                                          | Public           | None              | None        | None          |
| `GET`    | `/public/status/:slug/subscribers/verify/:token`                                        | Public           | None              | None        | None          |
| `POST`   | `/public/status/:slug/verify-password`                                                  | Public           | None              | None        | None          |
| `GET`    | `/public/status/domain/:domain`                                                         | Public           | None              | None        | Input Checked |
| `GET`    | `/ready`                                                                                | Public           | None              | None        | None          |
| `GET`    | `/search`                                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/security-events`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/security-events/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/security-events/:id/resolve`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/security-events/summary`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/service-groups`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/service-groups`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/service-groups/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/service-groups/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/service-groups/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/service-groups/:id`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/services`                                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/services`                                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/services/:id`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/services/:id`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/services/:id`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `PUT`    | `/services/:id`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/services/:id/checks`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/services/:id/clone`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/services/:id/pause`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/services/:id/resume`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/services/:id/simulate-flip`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/services/bulk-actions`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/services/bulk-import`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/services/test-request`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/slos`                                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/slos`                                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/slos/:id`                                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/slos/:id`                                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/slos/:id`                                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/slos/:id/alerts`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/slos/:id/evaluate`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/slos/reports/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/slos/reports/all`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/slos/reports/generate`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/status-pages`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/status-pages`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/status-pages/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/status-pages/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/status-pages/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/status-pages/:id/announcements`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/status-pages/:id/announcements/:announcementId`                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `POST`   | `/status-pages/:id/announcements/:announcementId/updates`                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/status-pages/:id/components`                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/status-pages/:id/components/:componentId`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/status-pages/:id/components/:componentId`                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/status-pages/:id/components/reorder`                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/status-pages/:id/domain-instructions`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/status-pages/:id/groups`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/status-pages/:id/groups/:groupId`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `PATCH`  | `/status-pages/:id/groups/:groupId`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/status-pages/:id/subscribers`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/status-pages/:id/subscribers/:subscriberId`                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/status-pages/:id/verify-domain`                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `GET`    | `/status-pages/templates`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/studio/collections`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/studio/collections`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/studio/collections/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/studio/collections/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/studio/collections/:id`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/studio/collections/:id/export`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/studio/environments`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/studio/environments`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/studio/environments/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/studio/environments/:id`                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/studio/execute`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/studio/history`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/studio/history`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/studio/import/openapi`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/studio/import/postman`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/studio/promote-to-monitor`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/studio/requests`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/studio/requests`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/studio/requests/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/studio/requests/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/studio/requests/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/studio/requests/:id/promote-to-monitor`                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/v1/analytics/availability`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/deploy-gate`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/deployments`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/deployments`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/v1/docs`                                                                              | Public           | None              | None        | None          |
| `GET`    | `/v1/incidents`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/incidents/:id`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/incidents/:id/acknowledge`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/incidents/:id/resolve`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/integrations`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/v1/integrations/:id`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/integrations/:id/events`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/integrations/:id/health-check`                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/integrations/github`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/integrations/jira`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/integrations/linear`                                                               | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/integrations/pagerduty`                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/integrations/slack/connect`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/integrations/slack/oauth/callback`                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/integrations/slack/oauth/start`                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/openapi.json`                                                                      | Public           | None              | None        | None          |
| `GET`    | `/v1/reports`                                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/reports/:id`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/reports/generate`                                                                  | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/v1/reports/schedules`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/reports/schedules`                                                                 | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/v1/reports/schedules/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/v1/reports/schedules/:id`                                                             | JWT / API Key    | RBAC Check        | Org-Scoped  | Input Checked |
| `POST`   | `/v1/reports/schedules/:id/run`                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/services`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/services`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/v1/services/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/services/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/v1/services/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/v1/slos`                                                                              | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/sync/apply`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/v1/sync/export`                                                                       | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/sync/plan`                                                                         | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/v1/sync/schema.json`                                                                  | None             | None              | None        | Zod Schema    |
| `GET`    | `/v1/sync/secrets`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `DELETE` | `/v1/sync/secrets/:name`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PUT`    | `/v1/sync/secrets/:name`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/v1/sync/validate`                                                                     | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/webhooks`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/webhooks`                                                                          | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/v1/webhooks/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/v1/webhooks/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/v1/webhooks/:id`                                                                      | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `GET`    | `/v1/webhooks/:id/deliveries`                                                           | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/webhooks/:id/deliveries/:deliveryId/replay`                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/v1/webhooks/:id/rotate-secret`                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/workflows`                                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/workflows`                                                                            | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `DELETE` | `/workflows/:id`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/workflows/:id`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `PATCH`  | `/workflows/:id`                                                                        | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
| `POST`   | `/workflows/:id/run`                                                                    | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/workflows/:id/runs`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `GET`    | `/workflows/runs/:runId`                                                                | JWT / API Key    | RBAC Check        | Org-Scoped  | None          |
| `POST`   | `/workflows/test-run`                                                                   | JWT / API Key    | RBAC Check        | Org-Scoped  | Zod Schema    |
