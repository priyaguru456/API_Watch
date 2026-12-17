# GitHub Actions — APIWatch Deploy Gate Example

> **Documentation Example Only** — This file is a reference snippet for integrating `apiwatch gate` into GitHub Actions workflows.

## Usage

1. Store your scoped API key (`gate:read` and `deployments:write`) in repository secrets as `APIWATCH_API_KEY`.
2. Run `npx @apiwatch/cli gate <service> --env prod --json` before deploying.
3. Exit codes:
   - `0`: `ALLOW` (proceed with deployment)
   - `10`: `WARN` (proceed with warning)
   - `20`: `BLOCK` (halt deployment)
4. Attach the signed `proof` JSON to your deployment record (`POST /v1/deployments`).

```yaml
name: Production Deploy with APIWatch Gate

on:
  push:
    branches: [main]

jobs:
  deploy-gate:
    runs-on: ubuntu-latest
    outputs:
      gate_proof: ${{ steps.gate.outputs.proof }}
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Evaluate APIWatch Deploy Gate
        id: gate
        env:
          APIWATCH_API_KEY: ${{ secrets.APIWATCH_API_KEY }}
          APIWATCH_API_URL: ${{ vars.APIWATCH_API_URL }}
        run: |
          set +e
          GATE_JSON=$(npx @apiwatch/cli gate payments-api --env prod --json)
          EXIT_CODE=$?
          set -e

          echo "$GATE_JSON"
          echo "proof<<EOF" >> "$GITHUB_OUTPUT"
          echo "$GATE_JSON" | jq -c '.proof' >> "$GITHUB_OUTPUT"
          echo "EOF" >> "$GITHUB_OUTPUT"

          if [ "$EXIT_CODE" -eq 20 ]; then
            echo "::error::Deployment blocked by APIWatch Deploy Gate"
            exit 20
          elif [ "$EXIT_CODE" -eq 10 ]; then
            echo "::warning::APIWatch Deploy Gate returned WARN; proceeding"
          elif [ "$EXIT_CODE" -ne 0 ]; then
            echo "::error::Deploy Gate check failed (exit $EXIT_CODE)"
            exit "$EXIT_CODE"
          fi

  deploy:
    needs: deploy-gate
    runs-on: ubuntu-latest
    steps:
      - name: Deploy Application
        run: echo "Deploying version ${{ github.sha }}..."

      - name: Record Deployment with Signed Gate Proof
        env:
          APIWATCH_API_KEY: ${{ secrets.APIWATCH_API_KEY }}
          APIWATCH_API_URL: ${{ vars.APIWATCH_API_URL }}
          GATE_PROOF: ${{ needs.deploy-gate.outputs.gate_proof }}
        run: |
          curl -sfS -X POST "$APIWATCH_API_URL/deployments" \
            -H "X-API-Key: $APIWATCH_API_KEY" \
            -H "Content-Type: application/json" \
            -d "{\"serviceId\":\"payments-api\",\"environment\":\"prod\",\"version\":\"${{ github.sha }}\",\"status\":\"SUCCEEDED\",\"gateProof\":$GATE_PROOF}"
```
