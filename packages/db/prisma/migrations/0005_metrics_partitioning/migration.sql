-- APIWatch - Monthly Range Partitioning for metrics + Rollups, Hosts & Metric Alerting
-- PostgreSQL 16+ raw SQL migration

-- ============================================================================
-- 1. Extend Partition Maintenance Functions to include 'metrics'
-- ============================================================================
CREATE OR REPLACE FUNCTION create_monthly_partition(target_table TEXT, target_date TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  start_date TIMESTAMP(3);
  end_date TIMESTAMP(3);
  partition_name TEXT;
BEGIN
  IF target_table NOT IN ('check_results', 'logs', 'spans', 'metrics') THEN
    RAISE EXCEPTION 'Invalid partitioned table name: %', target_table;
  END IF;

  start_date := date_trunc('month', target_date AT TIME ZONE 'UTC');
  end_date := start_date + INTERVAL '1 month';
  partition_name := target_table || '_y' || to_char(start_date, 'YYYY') || 'm' || to_char(start_date, 'MM');

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L);',
    partition_name,
    target_table,
    start_date,
    end_date
  );

  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO apiwatch_app;', partition_name);
  EXECUTE format('GRANT SELECT ON TABLE %I TO apiwatch_readonly;', partition_name);

  RETURN partition_name;
END;
$$;

CREATE OR REPLACE FUNCTION drop_expired_monthly_partitions(target_table TEXT, retention_months INT)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  cutoff_date DATE;
  rec RECORD;
  dropped_count INT := 0;
  prefix_len INT;
BEGIN
  IF target_table NOT IN ('check_results', 'logs', 'spans', 'metrics') THEN
    RAISE EXCEPTION 'Invalid partitioned table name: %', target_table;
  END IF;

  cutoff_date := (date_trunc('month', NOW() AT TIME ZONE 'UTC') - (retention_months || ' month')::INTERVAL)::DATE;
  prefix_len := length(target_table) + 3;

  FOR rec IN
    SELECT c.relname AS partition_name
    FROM pg_inherits i
    JOIN pg_class p ON i.inhparent = p.oid
    JOIN pg_class c ON i.inhrelid = c.oid
    WHERE p.relname = target_table
  LOOP
    IF rec.partition_name ~ ('^' || target_table || '_y[0-9]{4}m[0-9]{2}$') THEN
      DECLARE
        part_year INT := substring(rec.partition_name from prefix_len for 4)::INT;
        part_month INT := substring(rec.partition_name from prefix_len + 5 for 2)::INT;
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
$$;

-- ============================================================================
-- 2. Partitioned metrics table (range partitioned by ts)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "metrics" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ts" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metricName" TEXT NOT NULL,
    "metricType" TEXT NOT NULL DEFAULT 'GAUGE',
    "unit" TEXT,
    "host" TEXT,
    "serviceName" TEXT NOT NULL DEFAULT 'unknown',
    "environment" TEXT NOT NULL DEFAULT 'prod',
    "value" DOUBLE PRECISION,
    "isMonotonic" BOOLEAN,
    "temporality" TEXT,
    "histogramData" JSONB,
    "exemplars" JSONB,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "seriesHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metrics_pkey" PRIMARY KEY ("id", "ts")
) PARTITION BY RANGE ("ts");

CREATE INDEX IF NOT EXISTS "metrics_organizationId_metricName_ts_idx"
  ON "metrics"("organizationId", "metricName", "ts" DESC);
CREATE INDEX IF NOT EXISTS "metrics_organizationId_host_ts_idx"
  ON "metrics"("organizationId", "host", "ts" DESC);
CREATE INDEX IF NOT EXISTS "metrics_organizationId_serviceName_ts_idx"
  ON "metrics"("organizationId", "serviceName", "ts" DESC);
CREATE INDEX IF NOT EXISTS "metrics_organizationId_seriesHash_ts_idx"
  ON "metrics"("organizationId", "seriesHash", "ts" DESC);
CREATE INDEX IF NOT EXISTS "metrics_organizationId_ts_idx"
  ON "metrics"("organizationId", "ts" DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'metrics_organizationId_fkey') THEN
    ALTER TABLE "metrics" ADD CONSTRAINT "metrics_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Transfer ownership to apiwatch_migrator before calling SECURITY DEFINER create_monthly_partition
DO $$
BEGIN
  IF (SELECT usesuper FROM pg_user WHERE usename = current_user) THEN
    ALTER TABLE "metrics" OWNER TO apiwatch_migrator;
  END IF;
END $$;

-- Ensure current and next month partitions exist
SELECT create_monthly_partition('metrics', NOW());
SELECT create_monthly_partition('metrics', NOW() + INTERVAL '1 month');

-- ============================================================================
-- 3. Metric Rollups, Hosts, Host-Service Mappings, AlertRule & RetentionPolicy
-- ============================================================================
CREATE TABLE IF NOT EXISTS "metric_rollups" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "metricName" TEXT NOT NULL,
    "metricType" TEXT NOT NULL DEFAULT 'GAUGE',
    "unit" TEXT,
    "host" TEXT,
    "serviceName" TEXT NOT NULL DEFAULT 'unknown',
    "environment" TEXT NOT NULL DEFAULT 'prod',
    "seriesHash" TEXT NOT NULL,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "bucketResolution" TEXT NOT NULL,
    "bucketStart" TIMESTAMP(3) NOT NULL,
    "bucketEnd" TIMESTAMP(3) NOT NULL,
    "sampleCount" INTEGER NOT NULL DEFAULT 0,
    "sum" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "min" DOUBLE PRECISION,
    "max" DOUBLE PRECISION,
    "avg" DOUBLE PRECISION,
    "lastValue" DOUBLE PRECISION,
    "p50" DOUBLE PRECISION,
    "p95" DOUBLE PRECISION,
    "p99" DOUBLE PRECISION,
    "histogramBuckets" JSONB,
    "exemplars" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metric_rollups_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "metric_rollups_organizationId_seriesHash_bucketResolution_bucketStart_key"
  ON "metric_rollups"("organizationId", "seriesHash", "bucketResolution", "bucketStart");
CREATE INDEX IF NOT EXISTS "metric_rollups_organizationId_metricName_bucketResolution_bucketStart_idx"
  ON "metric_rollups"("organizationId", "metricName", "bucketResolution", "bucketStart" DESC);
CREATE INDEX IF NOT EXISTS "metric_rollups_organizationId_host_bucketResolution_bucketStart_idx"
  ON "metric_rollups"("organizationId", "host", "bucketResolution", "bucketStart" DESC);
CREATE INDEX IF NOT EXISTS "metric_rollups_organizationId_serviceName_bucketResolution_bucketStart_idx"
  ON "metric_rollups"("organizationId", "serviceName", "bucketResolution", "bucketStart" DESC);

CREATE TABLE IF NOT EXISTS "hosts" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "environment" TEXT NOT NULL DEFAULT 'prod',
    "os" TEXT,
    "arch" TEXT,
    "cpuCores" INTEGER,
    "memoryBytes" BIGINT,
    "agentVersion" TEXT,
    "metadata" JSONB,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hosts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "hosts_organizationId_hostname_key"
  ON "hosts"("organizationId", "hostname");
CREATE INDEX IF NOT EXISTS "hosts_organizationId_lastSeenAt_idx"
  ON "hosts"("organizationId", "lastSeenAt" DESC);

CREATE TABLE IF NOT EXISTS "host_service_mappings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'AUTO_TELEMETRY',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "host_service_mappings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "host_service_mappings_organizationId_hostname_serviceId_key"
  ON "host_service_mappings"("organizationId", "hostname", "serviceId");
CREATE INDEX IF NOT EXISTS "host_service_mappings_organizationId_hostname_idx"
  ON "host_service_mappings"("organizationId", "hostname");
CREATE INDEX IF NOT EXISTS "host_service_mappings_organizationId_serviceId_idx"
  ON "host_service_mappings"("organizationId", "serviceId");

ALTER TABLE "alert_rules"
  ADD COLUMN IF NOT EXISTS "ruleType" TEXT NOT NULL DEFAULT 'INCIDENT_ROUTING',
  ADD COLUMN IF NOT EXISTS "metricName" TEXT,
  ADD COLUMN IF NOT EXISTS "metricHost" TEXT,
  ADD COLUMN IF NOT EXISTS "conditionOp" TEXT,
  ADD COLUMN IF NOT EXISTS "threshold" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "evaluationWindowMinutes" INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "sustainedMinutes" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "anomalySensitivity" TEXT NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS "metricSeverity" "IncidentSeverity";

ALTER TABLE "retention_policies"
  ADD COLUMN IF NOT EXISTS "metricsDays" INTEGER NOT NULL DEFAULT 7;
