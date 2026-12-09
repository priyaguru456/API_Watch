-- APIWatch - Monthly Range Partitioning for check_results, logs, and spans
-- PostgreSQL 16+ raw SQL migration
-- Converts check_results, logs, and spans to monthly range-partitioned tables
-- with composite primary keys, RLS policies, and SECURITY DEFINER maintenance helpers.

-- ============================================================================
-- 1. Partition Maintenance Functions (SECURITY DEFINER for apiwatch_app)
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
  IF target_table NOT IN ('check_results', 'logs', 'spans') THEN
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

CREATE OR REPLACE FUNCTION create_check_results_monthly_partition(target_date TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN create_monthly_partition('check_results', target_date);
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
  IF target_table NOT IN ('check_results', 'logs', 'spans') THEN
    RAISE EXCEPTION 'Invalid partitioned table name: %', target_table;
  END IF;

  cutoff_date := (date_trunc('month', NOW() AT TIME ZONE 'UTC') - (retention_months || ' month')::INTERVAL)::DATE;
  prefix_len := length(target_table) + 3; -- e.g., check_results_y -> 16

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

CREATE OR REPLACE FUNCTION drop_expired_check_results_partitions(retention_months INT)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN drop_expired_monthly_partitions('check_results', retention_months);
END;
$$;

-- ============================================================================
-- 2. Convert check_results to Monthly Range Partitioned Table
-- ============================================================================
ALTER TABLE "check_results" RENAME TO "check_results_legacy";
ALTER TABLE "check_results_legacy" DROP CONSTRAINT IF EXISTS "check_results_pkey";
ALTER TABLE "check_results_legacy" DROP CONSTRAINT IF EXISTS "check_results_organizationId_fkey";
ALTER TABLE "check_results_legacy" DROP CONSTRAINT IF EXISTS "check_results_monitorId_fkey";
ALTER TABLE "check_results_legacy" DROP CONSTRAINT IF EXISTS "check_results_serviceId_fkey";
DROP INDEX IF EXISTS "check_results_organizationId_checkedAt_idx";
DROP INDEX IF EXISTS "check_results_monitorId_checkedAt_idx";
DROP INDEX IF EXISTS "check_results_serviceId_checkedAt_idx";

CREATE TABLE "check_results" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "monitorId" TEXT,
    "serviceId" TEXT,
    "statusCode" INTEGER NOT NULL,
    "responseTimeMs" INTEGER NOT NULL,
    "isSuccess" BOOLEAN NOT NULL,
    "errorMessage" TEXT,
    "errorType" TEXT,
    "timing" JSONB,
    "headers" JSONB,
    "region" TEXT NOT NULL DEFAULT 'us-east-1',
    "assertionResults" JSONB,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "check_results_pkey" PRIMARY KEY ("id", "checkedAt")
) PARTITION BY RANGE ("checkedAt");

CREATE INDEX "check_results_organizationId_checkedAt_idx" ON "check_results"("organizationId", "checkedAt");
CREATE INDEX "check_results_monitorId_checkedAt_idx" ON "check_results"("monitorId", "checkedAt");
CREATE INDEX "check_results_serviceId_checkedAt_idx" ON "check_results"("serviceId", "checkedAt" DESC);
CREATE INDEX "idx_check_results_failures" ON "check_results"("serviceId", "checkedAt" DESC) WHERE "isSuccess" = false;

ALTER TABLE "check_results" ADD CONSTRAINT "check_results_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "check_results" ADD CONSTRAINT "check_results_monitorId_fkey"
  FOREIGN KEY ("monitorId") REFERENCES "monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "check_results" ADD CONSTRAINT "check_results_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "check_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "check_results" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "check_results";
CREATE POLICY tenant_isolation_policy ON "check_results"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN SELECT DISTINCT date_trunc('month', "checkedAt") AS m FROM "check_results_legacy" LOOP
    PERFORM create_monthly_partition('check_results', rec.m);
  END LOOP;
END
$$;

SELECT create_monthly_partition('check_results', NOW() - INTERVAL '1 month');
SELECT create_monthly_partition('check_results', NOW());
SELECT create_monthly_partition('check_results', NOW() + INTERVAL '1 month');
SELECT create_monthly_partition('check_results', NOW() + INTERVAL '2 month');

INSERT INTO "check_results" SELECT * FROM "check_results_legacy";
DROP TABLE "check_results_legacy";

-- ============================================================================
-- 3. Convert logs to Monthly Range Partitioned Table
-- ============================================================================
ALTER TABLE "logs" RENAME TO "logs_legacy";
ALTER TABLE "logs_legacy" DROP CONSTRAINT IF EXISTS "logs_pkey";
ALTER TABLE "logs_legacy" DROP CONSTRAINT IF EXISTS "logs_organizationId_fkey";
DROP INDEX IF EXISTS "logs_organizationId_serviceName_ts_idx";
DROP INDEX IF EXISTS "logs_traceId_idx";
DROP INDEX IF EXISTS "logs_organizationId_ts_idx";

CREATE TABLE "logs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ts" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "serviceName" TEXT NOT NULL,
    "environment" TEXT NOT NULL DEFAULT 'prod',
    "level" TEXT NOT NULL DEFAULT 'INFO',
    "message" TEXT NOT NULL,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "traceId" TEXT,
    "spanId" TEXT,
    "patternHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "logs_pkey" PRIMARY KEY ("id", "ts")
) PARTITION BY RANGE ("ts");

CREATE INDEX "logs_organizationId_serviceName_ts_idx" ON "logs"("organizationId", "serviceName", "ts" DESC);
CREATE INDEX "logs_traceId_idx" ON "logs"("traceId");
CREATE INDEX "logs_organizationId_ts_idx" ON "logs"("organizationId", "ts" DESC);

ALTER TABLE "logs" ADD CONSTRAINT "logs_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "logs";
CREATE POLICY tenant_isolation_policy ON "logs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN SELECT DISTINCT date_trunc('month', "ts") AS m FROM "logs_legacy" LOOP
    PERFORM create_monthly_partition('logs', rec.m);
  END LOOP;
END
$$;

SELECT create_monthly_partition('logs', NOW() - INTERVAL '1 month');
SELECT create_monthly_partition('logs', NOW());
SELECT create_monthly_partition('logs', NOW() + INTERVAL '1 month');
SELECT create_monthly_partition('logs', NOW() + INTERVAL '2 month');

INSERT INTO "logs" SELECT * FROM "logs_legacy";
DROP TABLE "logs_legacy";

-- ============================================================================
-- 4. Convert spans to Monthly Range Partitioned Table
-- ============================================================================
ALTER TABLE "spans" RENAME TO "spans_legacy";
ALTER TABLE "spans_legacy" DROP CONSTRAINT IF EXISTS "spans_pkey";
ALTER TABLE "spans_legacy" DROP CONSTRAINT IF EXISTS "spans_organizationId_fkey";
DROP INDEX IF EXISTS "spans_organizationId_serviceName_startTs_idx";
DROP INDEX IF EXISTS "spans_traceId_idx";
DROP INDEX IF EXISTS "spans_organizationId_durationNs_idx";

CREATE TABLE "spans" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "traceId" TEXT NOT NULL,
    "spanId" TEXT NOT NULL,
    "parentSpanId" TEXT,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'INTERNAL',
    "serviceName" TEXT NOT NULL,
    "environment" TEXT NOT NULL DEFAULT 'prod',
    "startTs" TIMESTAMP(3) NOT NULL,
    "durationNs" BIGINT NOT NULL,
    "statusCode" TEXT NOT NULL DEFAULT 'UNSET',
    "statusMessage" TEXT,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "events" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spans_pkey" PRIMARY KEY ("id", "startTs")
) PARTITION BY RANGE ("startTs");

CREATE INDEX "spans_organizationId_serviceName_startTs_idx" ON "spans"("organizationId", "serviceName", "startTs" DESC);
CREATE INDEX "spans_traceId_idx" ON "spans"("traceId");
CREATE INDEX "spans_organizationId_durationNs_idx" ON "spans"("organizationId", "durationNs" DESC);

ALTER TABLE "spans" ADD CONSTRAINT "spans_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "spans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spans" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "spans";
CREATE POLICY tenant_isolation_policy ON "spans"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN SELECT DISTINCT date_trunc('month', "startTs") AS m FROM "spans_legacy" LOOP
    PERFORM create_monthly_partition('spans', rec.m);
  END LOOP;
END
$$;

SELECT create_monthly_partition('spans', NOW() - INTERVAL '1 month');
SELECT create_monthly_partition('spans', NOW());
SELECT create_monthly_partition('spans', NOW() + INTERVAL '1 month');
SELECT create_monthly_partition('spans', NOW() + INTERVAL '2 month');

INSERT INTO "spans" SELECT * FROM "spans_legacy";
DROP TABLE "spans_legacy";

-- ============================================================================
-- 5. Ownership & Grants for Partitioned Tables and Functions
-- ============================================================================
DO $$
DECLARE
  rec RECORD;
BEGIN
  IF (SELECT usesuper FROM pg_user WHERE usename = current_user) THEN
    ALTER FUNCTION create_monthly_partition(TEXT, TIMESTAMPTZ) OWNER TO apiwatch_migrator;
    ALTER FUNCTION create_check_results_monthly_partition(TIMESTAMPTZ) OWNER TO apiwatch_migrator;
    ALTER FUNCTION drop_expired_monthly_partitions(TEXT, INT) OWNER TO apiwatch_migrator;
    ALTER FUNCTION drop_expired_check_results_partitions(INT) OWNER TO apiwatch_migrator;

    FOR rec IN
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public'
        AND (tablename IN ('check_results', 'logs', 'spans')
             OR tablename ~ '^(check_results|logs|spans)_y[0-9]{4}m[0-9]{2}$')
    LOOP
      EXECUTE format('ALTER TABLE public.%I OWNER TO apiwatch_migrator;', rec.tablename);
    END LOOP;
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO apiwatch_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO apiwatch_readonly;
GRANT EXECUTE ON FUNCTION create_monthly_partition(TEXT, TIMESTAMPTZ) TO apiwatch_app;
GRANT EXECUTE ON FUNCTION create_check_results_monthly_partition(TIMESTAMPTZ) TO apiwatch_app;
GRANT EXECUTE ON FUNCTION drop_expired_monthly_partitions(TEXT, INT) TO apiwatch_app;
GRANT EXECUTE ON FUNCTION drop_expired_check_results_partitions(INT) TO apiwatch_app;
