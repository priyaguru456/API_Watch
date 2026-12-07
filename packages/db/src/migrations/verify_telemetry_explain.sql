-- Verify index selection and partition pruning on logs and spans with EXPLAIN
-- Run against PostgreSQL 16 after applying telemetry_partitions.sql

-- 1. Log search by org, service, time range, level, JSONB attribute, and text search
-- Expected: Partition pruning to active day(s), Index Scan / Bitmap Index Scan on idx_logs_org_service_ts + idx_logs_message_tsv
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, ts, "serviceName", environment, level, message, attributes, "traceId", "spanId"
FROM "logs"
WHERE "organizationId" = '11111111-1111-1111-1111-111111111111'::uuid
  AND "serviceName" = 'payment'
  AND "ts" >= NOW() - INTERVAL '1 hour'
  AND "ts" <= NOW()
  AND ("attributes"->>'http.status_code') = '500'
  AND to_tsvector('english', "message") @@ plainto_tsquery('english', 'timeout')
ORDER BY "ts" DESC
LIMIT 50;

-- 2. Log trigram substring search (for text:'timeout' / partial match)
-- Expected: Bitmap Index Scan using idx_logs_message_trgm
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, ts, "serviceName", level, message
FROM "logs"
WHERE "organizationId" = '11111111-1111-1111-1111-111111111111'::uuid
  AND "message" ILIKE '%timeout%'
  AND "ts" >= NOW() - INTERVAL '24 hours'
ORDER BY "ts" DESC
LIMIT 50;

-- 3. Trace lookup by traceId
-- Expected: Index Scan using idx_spans_trace_id across active partitions
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, "traceId", "spanId", "parentSpanId", name, kind, "serviceName", "startTs", "durationNs", "statusCode", attributes, events
FROM "spans"
WHERE "organizationId" = '11111111-1111-1111-1111-111111111111'::uuid
  AND "traceId" = '4bf92f3577b34da6a3ce929d0e0e4736'
ORDER BY "startTs" ASC;

-- 4. Slow traces search by service and duration
-- Expected: Partition pruning + Index Scan using idx_spans_org_service_start or idx_spans_org_duration
EXPLAIN (ANALYZE, BUFFERS)
SELECT "traceId", "serviceName", name, "startTs", "durationNs", "statusCode"
FROM "spans"
WHERE "organizationId" = '11111111-1111-1111-1111-111111111111'::uuid
  AND "serviceName" = 'payment'
  AND "durationNs" >= 200000000
  AND "startTs" >= NOW() - INTERVAL '6 hours'
ORDER BY "startTs" DESC
LIMIT 50;
