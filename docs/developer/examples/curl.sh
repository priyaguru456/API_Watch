#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${APIWATCH_BASE_URL:-http://localhost:3000/v1}"
API_KEY="${APIWATCH_API_KEY:?Set APIWATCH_API_KEY}"

# 1. Create a service idempotently
curl -sS -X POST "$BASE_URL/services" \
  -H "X-API-Key: $API_KEY" \
  -H "Idempotency-Key: example-svc-1" \
  -H "Content-Type: application/json" \
  -d '{"name":"Billing API","url":"https://billing.example.com/health","environment":"prod"}'

# 2. List services with cursor pagination
curl -sS "$BASE_URL/services?limit=10" -H "X-API-Key: $API_KEY"

# 3. Record a deployment
curl -sS -X POST "$BASE_URL/deployments" \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"environment":"prod","version":"v2.4.0","commitSha":"abc1234"}'

# 4. Generate a weekly PDF report
curl -sS -X POST "$BASE_URL/reports/generate" \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"reportType":"RELIABILITY","frequency":"WEEKLY","format":"PDF"}'
