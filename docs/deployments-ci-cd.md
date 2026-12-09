# CI/CD Deployment Tracking & Change Correlation

APIWatch tracks deployments from GitHub, GitLab, Jenkins, Vercel, manual submissions, and API keys (`deployments:write`), correlating them with incidents and anomalies and computing DORA metrics per team and environment.

## Webhook Receivers

Endpoint: `POST /hooks/deployments/:source`  
Supported `:source` values: `github`, `gitlab`, `jenkins`, `vercel`.

### Signature Verification Headers

- **GitHub (`github`)**: `X-Hub-Signature-256: sha256=<hmac_sha256_hex>` + `X-GitHub-Delivery: <uuid>`
- **GitLab (`gitlab`)**: `X-Gitlab-Token: <secret>` + `X-Gitlab-Event-UUID: <uuid>`
- **Jenkins (`jenkins`)**: `X-Jenkins-Secret: <secret>` (or `sha256=<hmac>`) + `X-Jenkins-Delivery: <id>`
- **Vercel (`vercel`)**: `X-Vercel-Signature: <hmac_sha1_or_sha256_hex>` + `X-Vercel-Delivery: <id>`

Optional headers:

- `X-Webhook-Timestamp`: Unix epoch seconds/ms or ISO-8601 timestamp (must be within ±5 minutes).
- `X-Organization-Id`: Target organization UUID (recommended when multiple organizations share a source).

---

## Ready-to-Use GitHub Actions Step

Add this step to your `.github/workflows/deploy.yml` after your deployment completes (using an APIWatch API key with `deployments:write` scope stored in `APIWATCH_API_KEY`):

```yaml
- name: Notify APIWatch of Deployment
  if: always()
  env:
    APIWATCH_URL: ${{ secrets.APIWATCH_URL }}
    APIWATCH_API_KEY: ${{ secrets.APIWATCH_API_KEY }}
    APIWATCH_ORG_ID: ${{ secrets.APIWATCH_ORG_ID }}
  run: |
    STATUS="SUCCEEDED"
    if [ "${{ job.status }}" != "success" ]; then
      STATUS="FAILED"
    fi

    curl -fsSL -X POST "${APIWATCH_URL}/api/v1/deployments" \
      -H "Content-Type: application/json" \
      -H "X-API-Key: ${APIWATCH_API_KEY}" \
      -H "X-Organization-Id: ${APIWATCH_ORG_ID}" \
      -d "{
        \"environment\": \"prod\",
        \"version\": \"${{ github.sha }}\",
        \"commitSha\": \"${{ github.sha }}\",
        \"branch\": \"${{ github.ref_name }}\",
        \"author\": \"${{ github.actor }}\",
        \"status\": \"${STATUS}\",
        \"source\": \"GITHUB\",
        \"project\": \"${{ github.repository }}\",
        \"deliveryId\": \"gha-${{ github.run_id }}-${{ github.run_attempt }}\",
        \"url\": \"${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}\"
      }"
```

---

## `curl` Example (API Key with `deployments:write` scope)

```bash
curl -X POST "https://api.apiwatch.io/api/v1/deployments" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: ak_live_your_key_with_deployments_write" \
  -H "X-Organization-Id: 00000000-0000-0000-0000-000000000000" \
  -d '{
    "environment": "prod",
    "version": "v2.14.0",
    "commitSha": "a1b2c3d4e5f6789012345678901234567890abcd",
    "branch": "main",
    "author": "alice@acme.dev",
    "status": "SUCCEEDED",
    "source": "API",
    "project": "acme/payments-api",
    "commitTimestamp": "2026-12-04T10:00:00Z",
    "url": "https://github.com/acme/payments-api/releases/tag/v2.14.0"
  }'
```
