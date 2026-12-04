-- APIWatch - Monthly Range Partitioning for check_results & Metric Aggregates
-- PostgreSQL 16 raw SQL migration

-- 1. Create partitioned check_results table with composite primary key (id, "checkedAt")
CREATE TABLE IF NOT EXISTS "check_results_partitioned" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "monitorId" UUID,
  "serviceId" UUID,
  "statusCode" INTEGER NOT NULL,
  "responseTimeMs" INTEGER NOT NULL,
  "isSuccess" BOOLEAN NOT NULL,
  "errorMessage" TEXT,
  "errorType" TEXT,
  "timing" JSONB,
  "headers" JSONB,
  "region" TEXT NOT NULL DEFAULT 'us-east-1',
  "assertionResults" JSONB,
  "checkedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "pk_check_results_partitioned" PRIMARY KEY ("id", "checkedAt")
) PARTITION BY RANGE ("checkedAt");

-- 2. Enable and Force Row-Level Security on partitioned table
ALTER TABLE "check_results_partitioned" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "check_results_partitioned" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON "check_results_partitioned";
CREATE POLICY tenant_isolation_policy ON "check_results_partitioned"
  FOR ALL
  USING ("organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId"::text = current_tenant_org_id());

-- 3. Indexes on partitioned table (automatically propagated to all child partitions)
CREATE INDEX IF NOT EXISTS "idx_cr_part_org_checked" ON "check_results_partitioned" ("organizationId", "checkedAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_cr_part_service_checked" ON "check_results_partitioned" ("serviceId", "checkedAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_cr_part_failures" ON "check_results_partitioned" ("serviceId", "checkedAt" DESC) WHERE "isSuccess" = false;
CREATE INDEX IF NOT EXISTS "idx_cr_part_region" ON "check_results_partitioned" ("region", "checkedAt" DESC);

-- 4. Stored Procedure / Function to create monthly partition idempotently
CREATE OR REPLACE FUNCTION create_check_results_monthly_partition(target_date TIMESTAMPTZ)
RETURNS TEXT AS $$
DECLARE
  start_date DATE;
  end_date DATE;
  partition_name TEXT;
  sql_query TEXT;
BEGIN
  start_date := date_trunc('month', target_date)::DATE;
  end_date := (start_date + INTERVAL '1 month')::DATE;
  partition_name := 'check_results_y' || to_char(start_date, 'YYYY') || 'm' || to_char(start_date, 'MM');

  sql_query := format(
    'CREATE TABLE IF NOT EXISTS %I PARTITION OF "check_results_partitioned"
     FOR VALUES FROM (%L) TO (%L);',
    partition_name,
    start_date,
    end_date
  );

  EXECUTE sql_query;
  RETURN partition_name;
END;
$$ LANGUAGE plpgsql;

-- 5. Stored Procedure / Function to drop expired partitions
CREATE OR REPLACE FUNCTION drop_expired_check_results_partitions(retention_months INT)
RETURNS INT AS $$
DECLARE
  cutoff_date DATE;
  rec RECORD;
  dropped_count INT := 0;
BEGIN
  cutoff_date := (date_trunc('month', NOW()) - (retention_months || ' month')::INTERVAL)::DATE;

  FOR rec IN
    SELECT c.relname AS partition_name
    FROM pg_inherits i
    JOIN pg_class p ON i.inhparent = p.oid
    JOIN pg_class c ON i.inhrelid = c.oid
    WHERE p.relname = 'check_results_partitioned'
  LOOP
    -- Partition names formatted as check_results_yYYYYmMM
    IF rec.partition_name ~ '^check_results_y[0-9]{4}m[0-9]{2}$' THEN
      DECLARE
        part_year INT := substring(rec.partition_name from 15 for 4)::INT;
        part_month INT := substring(rec.partition_name from 20 for 2)::INT;
        part_date DATE := make_date(part_year, part_month, 1);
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

-- 6. Metric Aggregates table definition
CREATE TABLE IF NOT EXISTS "metric_aggregates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "serviceId" UUID NOT NULL,
  "bucketResolution" TEXT NOT NULL, -- '1m' | '1h' | '1d'
  "bucketStart" TIMESTAMPTZ NOT NULL,
  "bucketEnd" TIMESTAMPTZ NOT NULL,
  "totalChecks" INTEGER NOT NULL DEFAULT 0,
  "failedChecks" INTEGER NOT NULL DEFAULT 0,
  "successRate" DOUBLE PRECISION NOT NULL DEFAULT 100.0,
  "avgResponseTimeMs" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  "minResponseTimeMs" INTEGER NOT NULL DEFAULT 0,
  "maxResponseTimeMs" INTEGER NOT NULL DEFAULT 0,
  "p50Ms" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  "p75Ms" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  "p90Ms" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  "p95Ms" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  "p99Ms" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  "regions" JSONB DEFAULT '[]',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "pk_metric_aggregates" PRIMARY KEY ("id"),
  CONSTRAINT "uq_metric_aggregates_bucket" UNIQUE ("organizationId", "serviceId", "bucketResolution", "bucketStart")
);

-- RLS on metric_aggregates
ALTER TABLE "metric_aggregates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "metric_aggregates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "metric_aggregates";
CREATE POLICY tenant_isolation_policy ON "metric_aggregates"
  FOR ALL
  USING ("organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId"::text = current_tenant_org_id());

CREATE INDEX IF NOT EXISTS "idx_metric_aggregates_query" ON "metric_aggregates" ("organizationId", "serviceId", "bucketResolution", "bucketStart" DESC);
CREATE INDEX IF NOT EXISTS "idx_metric_aggregates_resolution" ON "metric_aggregates" ("organizationId", "bucketResolution", "bucketStart" DESC);
