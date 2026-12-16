# API Reference (OpenAPI 3.1)

**Title:** APIWatch Public REST API  
**Version:** `1.0.0`  
**OpenAPI:** `3.1.0`

## Authentication

Authenticate requests using either a Bearer JWT (`Authorization: Bearer <token>`) or a scoped API key (`X-API-Key: ak_live_...`).

## Endpoints

### `/analytics/availability`

- **GET** — Get availability analytics
  - Auth / Scopes: Public
  - Parameters: `range` (query), `serviceId` (query)

### `/deploy-gate`

- **GET** — Evaluate deployment gate safety for a service and environment
  - Auth / Scopes: Public
  - Parameters: `service` (query), `environment` (query)

### `/deployments`

- **GET** — List deployments
  - Auth / Scopes: Public
  - Parameters: `cursor` (query), `limit` (query), `serviceId` (query)
- **POST** — Record a deployment
  - Auth / Scopes: Public

### `/incidents`

- **GET** — List incidents
  - Auth / Scopes: Public
  - Parameters: `cursor` (query), `limit` (query), `status` (query), `severity` (query)

### `/incidents/{id}`

- **GET** — Get incident
  - Auth / Scopes: Public
  - Parameters: `id` (path)

### `/incidents/{id}/acknowledge`

- **POST** — Acknowledge incident
  - Auth / Scopes: Public
  - Parameters: `id` (path)

### `/incidents/{id}/resolve`

- **POST** — Resolve incident
  - Auth / Scopes: Public
  - Parameters: `id` (path)

### `/integrations`

- **GET** — List integrations
  - Auth / Scopes: Public

### `/reports`

- **GET** — List reports
  - Auth / Scopes: Public
  - Parameters: `cursor` (query), `limit` (query)

### `/reports/generate`

- **POST** — Generate report
  - Auth / Scopes: Public

### `/reports/schedules`

- **POST** — Create report schedule
  - Auth / Scopes: Public
- **GET** — List report schedules
  - Auth / Scopes: Public

### `/reports/schedules/{id}/run`

- **POST** — Run report schedule now
  - Auth / Scopes: Public
  - Parameters: `id` (path)

### `/services`

- **GET** — List services
  - Auth / Scopes: Public
  - Parameters: `cursor` (query), `limit` (query), `environment` (query), `status` (query)
- **POST** — Create a service
  - Auth / Scopes: Public

### `/services/{id}`

- **GET** — Get service by ID
  - Auth / Scopes: Public
  - Parameters: `id` (path)
- **PATCH** — Update service
  - Auth / Scopes: Public
  - Parameters: `id` (path)
- **DELETE** — Delete service
  - Auth / Scopes: Public
  - Parameters: `id` (path)

### `/slos`

- **GET** — List SLOs
  - Auth / Scopes: Public
  - Parameters: `cursor` (query), `limit` (query)

### `/webhooks`

- **GET** — List webhooks
  - Auth / Scopes: Public
  - Parameters: `cursor` (query), `limit` (query)
- **POST** — Create webhook
  - Auth / Scopes: Public

### `/webhooks/{id}/deliveries`

- **GET** — List webhook deliveries
  - Auth / Scopes: Public
  - Parameters: `id` (path), `cursor` (query), `limit` (query)

### `/webhooks/{id}/deliveries/{deliveryId}/replay`

- **POST** — Replay webhook delivery
  - Auth / Scopes: Public
  - Parameters: `id` (path), `deliveryId` (path)

### `/webhooks/{id}/rotate-secret`

- **POST** — Rotate webhook secret
  - Auth / Scopes: Public
  - Parameters: `id` (path)
