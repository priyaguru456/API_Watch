# GitOps & Monitoring-as-Code (`apiwatch.yml`)

APIWatch supports declarative, versioned monitoring configuration stored in Git and synced via `/v1/sync`, the `apiwatch` CLI, and the official GitHub Action.

## Features

- **Declarative YAML (`apiwatch.yml`)**: Manage groups, services, assertions, workflows, escalation policies, alert rules, SLOs, and status page components with stable `key` identifiers.
- **JSON Schema Validation**: Published at `/v1/sync/schema.json` for editor autocomplete and inline validation (`# yaml-language-server: $schema=...`).
- **Dry-Run Plan & Transactional Apply**: Preview field-level diffs before applying changes; apply is transactional per resource type and idempotent.
- **UI vs. Code Ownership (`managedBy`)**: Code-managed resources (`managedBy: CODE`) are read-only in the UI with a banner linking back to the source repository. `--prune` only deletes `CODE`-managed resources.
- **Secret References (`${secrets.NAME}`)**: Secrets are resolved from the encrypted organization secret store or CI environment variables and are **never** written back to YAML, plan output, or exports.
- **Drift Detection**: A scheduled worker job compares `CODE`-managed resources against their last synced hash and raises a drift alert incident if modified manually.

## Quickstart

### 1. Create `apiwatch.yml`

```yaml
# yaml-language-server: $schema=https://api.apiwatch.dev/v1/sync/schema.json
version: 1
sourceRepo: https://github.com/acme/monitoring-config

groups:
  - key: core-payments
    name: Core Payments
    description: Payment processing APIs

services:
  - key: payments-api
    name: Payments API
    url: https://payments.acme.com/health
    method: GET
    groupKey: core-payments
    interval: 30
    expectedStatus: 200
    headers:
      Authorization: "Bearer ${secrets.PAYMENT_TOKEN}"
    assertions:
      - type: jsonPath
        target: $.status
        operator: eq
        expected: ok

slos:
  - key: payments-availability
    name: Payments Availability 99.9%
    serviceKey: payments-api
    sliType: availability
    target: 99.9
    windowDays: 30
```

### 2. CLI Commands (`packages/cli`)

```bash
# Authenticate with an API key
apiwatch login --api-key aw_live_... --url https://api.apiwatch.dev/v1

# Validate locally with line-level error reporting
apiwatch validate apiwatch.yml

# Run checks locally against target endpoints
PAYMENT_TOKEN=secret apiwatch run-once apiwatch.yml

# Dry-run plan (colored diff, --json, --detailed-exitcode)
apiwatch plan apiwatch.yml

# Apply changes (--prune requires explicit confirmation unless --yes)
apiwatch apply apiwatch.yml --prune --yes

# Export existing org resources to YAML (secrets are never exported)
apiwatch export -o apiwatch.yml

# Record a deployment marker
apiwatch deploy-marker --service payments-api --version v1.4.2 --env prod
```

### 3. Secrets Management

Store secrets in the encrypted org secret store (powered by `@apiwatch/vault`) or pass them via CI environment variables:

```bash
curl -X PUT https://api.apiwatch.dev/v1/sync/secrets/PAYMENT_TOKEN \
  -H "X-API-Key: $APIWATCH_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"value":"super-secret-token","description":"Bearer token for payments healthcheck"}'
```

### 4. Example Repository Layout

See [`docs/examples/gitops-repo/`](./examples/gitops-repo/) for a complete repository layout:

```text
monitoring-config/
├── .github/
│   └── workflows/
│       └── apiwatch-sync.yml
├── apiwatch.yml
└── README.md
```
