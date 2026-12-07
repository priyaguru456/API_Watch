-- APIWatch - OpenTelemetry Logs & Spans Partitioned Schema
-- PostgreSQL 16 raw SQL migration
-- Supports time-range partitioning, Row-Level Security, full-text/trigram search, and selective JSONB indexes.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ============================================================================
-- 1. LOGS TABLE (Partitioned by ts)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "ts" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "serviceName" TEXT NOT NULL,
  "environment" TEXT NOT NULL DEFAULT 'prod',
  "level" TEXT NOT NULL DEFAULT 'INFO',
  "message" TEXT NOT NULL,
  "attributes" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "traceId" TEXT,
  "spanId" TEXT,
  "patternHash" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "pk_logs_partitioned" PRIMARY KEY ("id", "ts")
) PARTITION BY RANGE ("ts");

ALTER TABLE "logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "logs" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON "logs";
CREATE POLICY tenant_isolation_policy ON "logs"
  FOR ALL
  USING ("organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId"::text = current_tenant_org_id());

-- Required Indexes on logs (automatically propagated to all child partitions)
CREATE INDEX IF NOT EXISTS "idx_logs_org_service_ts"
  ON "logs" ("organizationId", "serviceName", "ts" DESC);

CREATE INDEX IF NOT EXISTS "idx_logs_trace_id"
  ON "logs" ("traceId")
  WHERE "traceId" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_logs_message_tsv"
  ON "logs" USING GIN (to_tsvector('english', "message"));

CREATE INDEX IF NOT EXISTS "idx_logs_message_trgm"
  ON "logs" USING GIN ("message" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "idx_logs_attributes_path"
  ON "logs" USING GIN ("attributes" jsonb_path_ops);

CREATE INDEX IF NOT EXISTS "idx_logs_http_status"
  ON "logs" (("attributes"->>'http.status_code'))
  WHERE "attributes" ? 'http.status_code';

CREATE INDEX IF NOT EXISTS "idx_logs_org_pattern"
  ON "logs" ("organizationId", "patternHash", "ts" DESC)
  WHERE "patternHash" IS NOT NULL;

-- ============================================================================
-- 2. SPANS TABLE (Partitioned by startTs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "spans" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "traceId" TEXT NOT NULL,
  "spanId" TEXT NOT NULL,
  "parentSpanId" TEXT,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'INTERNAL',
  "serviceName" TEXT NOT NULL,
  "environment" TEXT NOT NULL DEFAULT 'prod',
  "startTs" TIMESTAMPTZ NOT NULL,
  "durationNs" BIGINT NOT NULL,
  "statusCode" TEXT NOT NULL DEFAULT 'UNSET',
  "statusMessage" TEXT,
  "attributes" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "events" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "pk_spans_partitioned" PRIMARY KEY ("id", "startTs")
) PARTITION BY RANGE ("startTs");

ALTER TABLE "spans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spans" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON "spans";
CREATE POLICY tenant_isolation_policy ON "spans"
  FOR ALL
  USING ("organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId"::text = current_tenant_org_id());

-- Required Indexes on spans
CREATE INDEX IF NOT EXISTS "idx_spans_org_service_start"
  ON "spans" ("organizationId", "serviceName", "startTs" DESC);

CREATE INDEX IF NOT EXISTS "idx_spans_trace_id"
  ON "spans" ("traceId");

CREATE INDEX IF NOT EXISTS "idx_spans_org_duration"
  ON "spans" ("organizationId", "durationNs" DESC);

CREATE INDEX IF NOT EXISTS "idx_spans_attributes_path"
  ON "spans" USING GIN ("attributes" jsonb_path_ops);

CREATE INDEX IF NOT EXISTS "idx_spans_db_system"
  ON "spans" (("attributes"->>'db.system'))
  WHERE "attributes" ? 'db.system';

CREATE INDEX IF NOT EXISTS "idx_spans_http_status"
  ON "spans" (("attributes"->>'http.status_code'))
  WHERE "attributes" ? 'http.status_code';

-- ============================================================================
-- 3. DAILY PARTITION MANAGEMENT & RETENTION BY PLAN
-- ============================================================================
CREATE OR REPLACE FUNCTION create_telemetry_daily_partition(table_name TEXT, target_date TIMESTAMPTZ)
RETURNS TEXT AS $$
DECLARE
  start_date DATE;
  end_date DATE;
  partition_name TEXT;
BEGIN
  IF table_name NOT IN ('logs', 'spans') THEN
    RAISE EXCEPTION 'Invalid telemetry table name: %', table_name;
  END IF;

  start_date := date_trunc('day', target_date)::DATE;
  end_date := (start_date + INTERVAL '1 day')::DATE;
  partition_name := table_name || '_y' || to_char(start_date, 'YYYY') || 'm' || to_char(start_date, 'MM') || 'd' || to_char(start_date, 'DD');

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L);',
    partition_name,
    table_name,
    start_date,
    end_date
  );

  RETURN partition_name;
END;
$$ LANGUAGE plpgsql;

-- Retention by plan helper: free=7d, pro=30d, enterprise=90d
CREATE OR REPLACE FUNCTION telemetry_retention_days_for_plan(plan_name TEXT)
RETURNS INT AS $$
BEGIN
  RETURN CASE lower(COALESCE(plan_name, 'free'))
    WHEN 'enterprise' THEN 90
    WHEN 'pro' THEN 30
    ELSE 7
  END;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION drop_expired_telemetry_partitions(table_name TEXT, retention_days INT)
RETURNS INT AS $$
DECLARE
  cutoff_date DATE;
  rec RECORD;
  dropped_count INT := 0;
  prefix_len INT;
BEGIN
  IF table_name NOT IN ('logs', 'spans') THEN
    RAISE EXCEPTION 'Invalid telemetry table name: %', table_name;
  END IF;

  cutoff_date := (date_trunc('day', NOW()) - (retention_days || ' day')::INTERVAL)::DATE;
  prefix_len := length(table_name) + 2; -- e.g., logs_y -> 6

  FOR rec IN
    SELECT c.relname AS partition_name
    FROM pg_inherits i
    JOIN pg_class p ON i.inhparent = p.oid
    JOIN pg_class c ON i.inhrelid = c.oid
    WHERE p.relname = table_name
  LOOP
    IF rec.partition_name ~ ('^' || table_name || '_y[0-9]{4}m[0-9]{2}d[0-9]{2}$') THEN
      DECLARE
        part_year INT := substring(rec.partition_name from prefix_len for 4)::INT;
        part_month INT := substring(rec.partition_name from prefix_len + 5 for 2)::INT;
        part_day INT := substring(rec.partition_name from prefix_len + 8 for 2)::INT;
        part_date DATE := make_date(part_year, part_month, part_day);
      BEGIN
        IF part_date < cutoff_date THEN
          EXECUTE format('DROP TABLE IF EXISTS %I;', rec.partition_name);
          dropped_count := dropped_count + 1;
        END IF;
      END;
    END IF;
  END LOOP;

  RETURN dropped_count;
END;
$$ LANGUAGE plpgsql;

-- Seed partitions for yesterday, today, and next 3 days
SELECT create_telemetry_daily_partition('logs', NOW() - INTERVAL '1 day');
SELECT create_telemetry_daily_partition('logs', NOW());
SELECT create_telemetry_daily_partition('logs', NOW() + INTERVAL '1 day');
SELECT create_telemetry_daily_partition('logs', NOW() + INTERVAL '2 day');

SELECT create_telemetry_daily_partition('spans', NOW() - INTERVAL '1 day');
SELECT create_telemetry_daily_partition('spans', NOW());
SELECT create_telemetry_daily_partition('spans', NOW() + INTERVAL '1 day');
SELECT create_telemetry_daily_partition('spans', NOW() + INTERVAL '2 day');
