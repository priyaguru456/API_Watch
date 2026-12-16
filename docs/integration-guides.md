# Integration Guides

## Webhooks (Outbound & Signed)

APIWatch signs all outbound webhook payloads using HMAC-SHA256 (`X-APIWatch-Signature`) and routes every request through `@apiwatch/ssrf-guard`.

See [developer/webhooks.md](./developer/webhooks.md) for signature verification examples.

## OpenTelemetry (OTLP/HTTP)

Send logs, traces, and metrics directly to `apps/ingest` (`/v1/logs`, `/v1/traces`, `/v1/metrics`) using an `IngestApiKey` (`X-API-Key: ak_ingest_...`).

See [opentelemetry-sdk-setup.md](./opentelemetry-sdk-setup.md) for Node.js, Python, and Go collector examples.

## CI/CD Deployments & Deploy Gates

- [GitHub Actions Deploy Gate](./ci/github-actions-deploy-gate.md)
- [Jenkins Deploy Gate](./ci/jenkins-deploy-gate.md)
- [Deployments & DORA Metrics](./deployments-ci-cd.md)

## ChatOps (Slack & Microsoft Teams)

Connect Slack slash commands and interactive incident war-rooms or Microsoft Teams incoming webhooks.

See [slack-and-teams-chatops.md](./slack-and-teams-chatops.md).

## GitOps Sync & Drift Detection

Manage services, SLOs, and alert rules declaratively from `apiwatch.yml` in Git.

See [gitops-sync.md](./gitops-sync.md).
