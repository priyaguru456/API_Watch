-- APIWatch - PostgreSQL Row-Level Security (RLS) & Database Roles
-- GENERATED FILE: Do not edit manually. Run `npm run db:rls:generate` to regenerate.
-- Covers all 114 tenant-scoped models with an organizationId column.

-- ============================================================================
-- 1. Database Roles (apiwatch_migrator, apiwatch_app, apiwatch_readonly)
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_migrator') THEN
    CREATE ROLE apiwatch_migrator WITH LOGIN PASSWORD 'apiwatch_migrator_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_app') THEN
    CREATE ROLE apiwatch_app WITH LOGIN PASSWORD 'apiwatch_app_secure_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_readonly') THEN
    CREATE ROLE apiwatch_readonly WITH LOGIN PASSWORD 'apiwatch_readonly_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

DO $$
BEGIN
  IF (SELECT usesuper FROM pg_user WHERE usename = current_user) THEN
    ALTER ROLE apiwatch_migrator NOSUPERUSER NOCREATEDB NOCREATEROLE;
    ALTER ROLE apiwatch_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
    ALTER ROLE apiwatch_readonly NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Grant database & schema privileges dynamically for the current database
DO $$
DECLARE
  db_name TEXT := current_database();
  rec RECORD;
BEGIN
  EXECUTE format('GRANT ALL PRIVILEGES ON DATABASE %I TO apiwatch_migrator;', db_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO apiwatch_app;', db_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO apiwatch_readonly;', db_name);

  -- Transfer ownership of schema objects to apiwatch_migrator when run by a superuser/owner
  IF (SELECT usesuper FROM pg_user WHERE usename = current_user) THEN
    ALTER SCHEMA public OWNER TO apiwatch_migrator;
    FOR rec IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
      EXECUTE format('ALTER TABLE public.%I OWNER TO apiwatch_migrator;', rec.tablename);
    END LOOP;
    FOR rec IN SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public' LOOP
      EXECUTE format('ALTER SEQUENCE public.%I OWNER TO apiwatch_migrator;', rec.sequence_name);
    END LOOP;
  END IF;
END
$$;

-- Minimal privileges: apiwatch_app has NO DDL (no CREATE on schema public)
GRANT USAGE, CREATE ON SCHEMA public TO apiwatch_migrator;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO apiwatch_migrator;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO apiwatch_migrator;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO apiwatch_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO apiwatch_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO apiwatch_app;

GRANT USAGE ON SCHEMA public TO apiwatch_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO apiwatch_readonly;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO apiwatch_readonly;

-- Default privileges for future tables/sequences created by apiwatch_migrator or current role
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO apiwatch_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO apiwatch_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO apiwatch_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO apiwatch_readonly;
ALTER DEFAULT PRIVILEGES FOR ROLE apiwatch_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO apiwatch_app;
ALTER DEFAULT PRIVILEGES FOR ROLE apiwatch_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO apiwatch_app;
ALTER DEFAULT PRIVILEGES FOR ROLE apiwatch_migrator IN SCHEMA public GRANT SELECT ON TABLES TO apiwatch_readonly;
ALTER DEFAULT PRIVILEGES FOR ROLE apiwatch_migrator IN SCHEMA public GRANT SELECT ON SEQUENCES TO apiwatch_readonly;

-- ============================================================================
-- 2. Tenant Context Helper Function
-- ============================================================================
CREATE OR REPLACE FUNCTION current_tenant_org_id() RETURNS text AS $$
BEGIN
  RETURN NULLIF(current_setting('app.org_id', true), '');
END;
$$ LANGUAGE plpgsql STABLE;

GRANT EXECUTE ON FUNCTION current_tenant_org_id() TO apiwatch_app;
GRANT EXECUTE ON FUNCTION current_tenant_org_id() TO apiwatch_readonly;

-- ============================================================================
-- 3. Enable & Force RLS on All 114 Tenant Tables
-- ============================================================================

-- CustomRole (custom_roles)
DO $$
BEGIN
  IF to_regclass('public."custom_roles"') IS NOT NULL THEN
    ALTER TABLE "custom_roles" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "custom_roles" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "custom_roles";
    CREATE POLICY tenant_isolation_policy ON "custom_roles"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Membership (memberships)
DO $$
BEGIN
  IF to_regclass('public."memberships"') IS NOT NULL THEN
    ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "memberships" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "memberships";
    CREATE POLICY tenant_isolation_policy ON "memberships"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Invitation (invitations)
DO $$
BEGIN
  IF to_regclass('public."invitations"') IS NOT NULL THEN
    ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "invitations" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "invitations";
    CREATE POLICY tenant_isolation_policy ON "invitations"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ApiKey (api_keys)
DO $$
BEGIN
  IF to_regclass('public."api_keys"') IS NOT NULL THEN
    ALTER TABLE "api_keys" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "api_keys" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "api_keys";
    CREATE POLICY tenant_isolation_policy ON "api_keys"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Monitor (monitors)
DO $$
BEGIN
  IF to_regclass('public."monitors"') IS NOT NULL THEN
    ALTER TABLE "monitors" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "monitors" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "monitors";
    CREATE POLICY tenant_isolation_policy ON "monitors"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ServiceGroup (service_groups)
DO $$
BEGIN
  IF to_regclass('public."service_groups"') IS NOT NULL THEN
    ALTER TABLE "service_groups" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "service_groups" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "service_groups";
    CREATE POLICY tenant_isolation_policy ON "service_groups"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Service (services)
DO $$
BEGIN
  IF to_regclass('public."services"') IS NOT NULL THEN
    ALTER TABLE "services" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "services" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "services";
    CREATE POLICY tenant_isolation_policy ON "services"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- CheckResult (check_results)
DO $$
BEGIN
  IF to_regclass('public."check_results"') IS NOT NULL THEN
    ALTER TABLE "check_results" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "check_results" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "check_results";
    CREATE POLICY tenant_isolation_policy ON "check_results"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Incident (incidents)
DO $$
BEGIN
  IF to_regclass('public."incidents"') IS NOT NULL THEN
    ALTER TABLE "incidents" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "incidents" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "incidents";
    CREATE POLICY tenant_isolation_policy ON "incidents"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- IncidentEvent (incident_events)
DO $$
BEGIN
  IF to_regclass('public."incident_events"') IS NOT NULL THEN
    ALTER TABLE "incident_events" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "incident_events" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_events";
    CREATE POLICY tenant_isolation_policy ON "incident_events"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- IncidentComment (incident_comments)
DO $$
BEGIN
  IF to_regclass('public."incident_comments"') IS NOT NULL THEN
    ALTER TABLE "incident_comments" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "incident_comments" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_comments";
    CREATE POLICY tenant_isolation_policy ON "incident_comments"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- IncidentLink (incident_links)
DO $$
BEGIN
  IF to_regclass('public."incident_links"') IS NOT NULL THEN
    ALTER TABLE "incident_links" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "incident_links" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_links";
    CREATE POLICY tenant_isolation_policy ON "incident_links"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AuditLog (audit_logs)
DO $$
BEGIN
  IF to_regclass('public."audit_logs"') IS NOT NULL THEN
    ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "audit_logs";
    CREATE POLICY tenant_isolation_policy ON "audit_logs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- OrganizationKey (organization_keys)
DO $$
BEGIN
  IF to_regclass('public."organization_keys"') IS NOT NULL THEN
    ALTER TABLE "organization_keys" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "organization_keys" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "organization_keys";
    CREATE POLICY tenant_isolation_policy ON "organization_keys"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AlertChannel (alert_channels)
DO $$
BEGIN
  IF to_regclass('public."alert_channels"') IS NOT NULL THEN
    ALTER TABLE "alert_channels" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "alert_channels" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "alert_channels";
    CREATE POLICY tenant_isolation_policy ON "alert_channels"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AlertRule (alert_rules)
DO $$
BEGIN
  IF to_regclass('public."alert_rules"') IS NOT NULL THEN
    ALTER TABLE "alert_rules" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "alert_rules" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "alert_rules";
    CREATE POLICY tenant_isolation_policy ON "alert_rules"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- EscalationPolicy (escalation_policies)
DO $$
BEGIN
  IF to_regclass('public."escalation_policies"') IS NOT NULL THEN
    ALTER TABLE "escalation_policies" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "escalation_policies" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "escalation_policies";
    CREATE POLICY tenant_isolation_policy ON "escalation_policies"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- OnCallSchedule (on_call_schedules)
DO $$
BEGIN
  IF to_regclass('public."on_call_schedules"') IS NOT NULL THEN
    ALTER TABLE "on_call_schedules" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "on_call_schedules" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "on_call_schedules";
    CREATE POLICY tenant_isolation_policy ON "on_call_schedules"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- MaintenanceWindow (maintenance_windows)
DO $$
BEGIN
  IF to_regclass('public."maintenance_windows"') IS NOT NULL THEN
    ALTER TABLE "maintenance_windows" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "maintenance_windows" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "maintenance_windows";
    CREATE POLICY tenant_isolation_policy ON "maintenance_windows"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- NotificationDelivery (notification_deliveries)
DO $$
BEGIN
  IF to_regclass('public."notification_deliveries"') IS NOT NULL THEN
    ALTER TABLE "notification_deliveries" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "notification_deliveries" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "notification_deliveries";
    CREATE POLICY tenant_isolation_policy ON "notification_deliveries"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- MetricAggregate (metric_aggregates)
DO $$
BEGIN
  IF to_regclass('public."metric_aggregates"') IS NOT NULL THEN
    ALTER TABLE "metric_aggregates" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "metric_aggregates" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "metric_aggregates";
    CREATE POLICY tenant_isolation_policy ON "metric_aggregates"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DomainVerification (domain_verifications)
DO $$
BEGIN
  IF to_regclass('public."domain_verifications"') IS NOT NULL THEN
    ALTER TABLE "domain_verifications" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "domain_verifications" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "domain_verifications";
    CREATE POLICY tenant_isolation_policy ON "domain_verifications"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- SecurityEvent (security_events)
DO $$
BEGIN
  IF to_regclass('public."security_events"') IS NOT NULL THEN
    ALTER TABLE "security_events" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "security_events" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "security_events";
    CREATE POLICY tenant_isolation_policy ON "security_events"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Workflow (workflows)
DO $$
BEGIN
  IF to_regclass('public."workflows"') IS NOT NULL THEN
    ALTER TABLE "workflows" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "workflows" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "workflows";
    CREATE POLICY tenant_isolation_policy ON "workflows"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- WorkflowRun (workflow_runs)
DO $$
BEGIN
  IF to_regclass('public."workflow_runs"') IS NOT NULL THEN
    ALTER TABLE "workflow_runs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "workflow_runs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "workflow_runs";
    CREATE POLICY tenant_isolation_policy ON "workflow_runs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StepResult (step_results)
DO $$
BEGIN
  IF to_regclass('public."step_results"') IS NOT NULL THEN
    ALTER TABLE "step_results" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "step_results" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "step_results";
    CREATE POLICY tenant_isolation_policy ON "step_results"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StudioCollection (studio_collections)
DO $$
BEGIN
  IF to_regclass('public."studio_collections"') IS NOT NULL THEN
    ALTER TABLE "studio_collections" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "studio_collections" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_collections";
    CREATE POLICY tenant_isolation_policy ON "studio_collections"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StudioRequest (studio_requests)
DO $$
BEGIN
  IF to_regclass('public."studio_requests"') IS NOT NULL THEN
    ALTER TABLE "studio_requests" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "studio_requests" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_requests";
    CREATE POLICY tenant_isolation_policy ON "studio_requests"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StudioEnvironment (studio_environments)
DO $$
BEGIN
  IF to_regclass('public."studio_environments"') IS NOT NULL THEN
    ALTER TABLE "studio_environments" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "studio_environments" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_environments";
    CREATE POLICY tenant_isolation_policy ON "studio_environments"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StudioHistory (studio_history)
DO $$
BEGIN
  IF to_regclass('public."studio_history"') IS NOT NULL THEN
    ALTER TABLE "studio_history" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "studio_history" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_history";
    CREATE POLICY tenant_isolation_policy ON "studio_history"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Slo (slos)
DO $$
BEGIN
  IF to_regclass('public."slos"') IS NOT NULL THEN
    ALTER TABLE "slos" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "slos" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "slos";
    CREATE POLICY tenant_isolation_policy ON "slos"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- SloBurnAlert (slo_burn_alerts)
DO $$
BEGIN
  IF to_regclass('public."slo_burn_alerts"') IS NOT NULL THEN
    ALTER TABLE "slo_burn_alerts" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "slo_burn_alerts" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "slo_burn_alerts";
    CREATE POLICY tenant_isolation_policy ON "slo_burn_alerts"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- SlaReport (sla_reports)
DO $$
BEGIN
  IF to_regclass('public."sla_reports"') IS NOT NULL THEN
    ALTER TABLE "sla_reports" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "sla_reports" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "sla_reports";
    CREATE POLICY tenant_isolation_policy ON "sla_reports"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AnomalyEvent (anomaly_events)
DO $$
BEGIN
  IF to_regclass('public."anomaly_events"') IS NOT NULL THEN
    ALTER TABLE "anomaly_events" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "anomaly_events" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "anomaly_events";
    CREATE POLICY tenant_isolation_policy ON "anomaly_events"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AnomalySettings (anomaly_settings)
DO $$
BEGIN
  IF to_regclass('public."anomaly_settings"') IS NOT NULL THEN
    ALTER TABLE "anomaly_settings" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "anomaly_settings" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "anomaly_settings";
    CREATE POLICY tenant_isolation_policy ON "anomaly_settings"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StatusPage (status_pages)
DO $$
BEGIN
  IF to_regclass('public."status_pages"') IS NOT NULL THEN
    ALTER TABLE "status_pages" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "status_pages" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "status_pages";
    CREATE POLICY tenant_isolation_policy ON "status_pages"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StatusPageComponentGroup (status_page_component_groups)
DO $$
BEGIN
  IF to_regclass('public."status_page_component_groups"') IS NOT NULL THEN
    ALTER TABLE "status_page_component_groups" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "status_page_component_groups" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_component_groups";
    CREATE POLICY tenant_isolation_policy ON "status_page_component_groups"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StatusPageComponent (status_page_components)
DO $$
BEGIN
  IF to_regclass('public."status_page_components"') IS NOT NULL THEN
    ALTER TABLE "status_page_components" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "status_page_components" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_components";
    CREATE POLICY tenant_isolation_policy ON "status_page_components"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StatusPageAnnouncement (status_page_announcements)
DO $$
BEGIN
  IF to_regclass('public."status_page_announcements"') IS NOT NULL THEN
    ALTER TABLE "status_page_announcements" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "status_page_announcements" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_announcements";
    CREATE POLICY tenant_isolation_policy ON "status_page_announcements"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StatusPageAnnouncementUpdate (status_page_announcement_updates)
DO $$
BEGIN
  IF to_regclass('public."status_page_announcement_updates"') IS NOT NULL THEN
    ALTER TABLE "status_page_announcement_updates" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "status_page_announcement_updates" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_announcement_updates";
    CREATE POLICY tenant_isolation_policy ON "status_page_announcement_updates"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- StatusPageSubscriber (status_page_subscribers)
DO $$
BEGIN
  IF to_regclass('public."status_page_subscribers"') IS NOT NULL THEN
    ALTER TABLE "status_page_subscribers" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "status_page_subscribers" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_subscribers";
    CREATE POLICY tenant_isolation_policy ON "status_page_subscribers"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- UptimeDaily (uptime_daily)
DO $$
BEGIN
  IF to_regclass('public."uptime_daily"') IS NOT NULL THEN
    ALTER TABLE "uptime_daily" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "uptime_daily" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "uptime_daily";
    CREATE POLICY tenant_isolation_policy ON "uptime_daily"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ServiceDependency (service_dependencies)
DO $$
BEGIN
  IF to_regclass('public."service_dependencies"') IS NOT NULL THEN
    ALTER TABLE "service_dependencies" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "service_dependencies" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "service_dependencies";
    CREATE POLICY tenant_isolation_policy ON "service_dependencies"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ServiceStatusHistory (service_status_history)
DO $$
BEGIN
  IF to_regclass('public."service_status_history"') IS NOT NULL THEN
    ALTER TABLE "service_status_history" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "service_status_history" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "service_status_history";
    CREATE POLICY tenant_isolation_policy ON "service_status_history"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Deployment (deployments)
DO $$
BEGIN
  IF to_regclass('public."deployments"') IS NOT NULL THEN
    ALTER TABLE "deployments" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "deployments" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "deployments";
    CREATE POLICY tenant_isolation_policy ON "deployments"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DeploymentMapping (deployment_mappings)
DO $$
BEGIN
  IF to_regclass('public."deployment_mappings"') IS NOT NULL THEN
    ALTER TABLE "deployment_mappings" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "deployment_mappings" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "deployment_mappings";
    CREATE POLICY tenant_isolation_policy ON "deployment_mappings"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DeliveryKey (delivery_keys)
DO $$
BEGIN
  IF to_regclass('public."delivery_keys"') IS NOT NULL THEN
    ALTER TABLE "delivery_keys" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "delivery_keys" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "delivery_keys";
    CREATE POLICY tenant_isolation_policy ON "delivery_keys"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DeploymentFreeze (deployment_freezes)
DO $$
BEGIN
  IF to_regclass('public."deployment_freezes"') IS NOT NULL THEN
    ALTER TABLE "deployment_freezes" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "deployment_freezes" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "deployment_freezes";
    CREATE POLICY tenant_isolation_policy ON "deployment_freezes"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- IngestApiKey (ingest_api_keys)
DO $$
BEGIN
  IF to_regclass('public."ingest_api_keys"') IS NOT NULL THEN
    ALTER TABLE "ingest_api_keys" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "ingest_api_keys" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "ingest_api_keys";
    CREATE POLICY tenant_isolation_policy ON "ingest_api_keys"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- TelemetryQuotaUsage (telemetry_quota_usage)
DO $$
BEGIN
  IF to_regclass('public."telemetry_quota_usage"') IS NOT NULL THEN
    ALTER TABLE "telemetry_quota_usage" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "telemetry_quota_usage" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "telemetry_quota_usage";
    CREATE POLICY tenant_isolation_policy ON "telemetry_quota_usage"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- LogEntry (logs)
DO $$
BEGIN
  IF to_regclass('public."logs"') IS NOT NULL THEN
    ALTER TABLE "logs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "logs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "logs";
    CREATE POLICY tenant_isolation_policy ON "logs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- TraceSpan (spans)
DO $$
BEGIN
  IF to_regclass('public."spans"') IS NOT NULL THEN
    ALTER TABLE "spans" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "spans" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "spans";
    CREATE POLICY tenant_isolation_policy ON "spans"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- MetricPoint (metrics)
DO $$
BEGIN
  IF to_regclass('public."metrics"') IS NOT NULL THEN
    ALTER TABLE "metrics" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "metrics" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "metrics";
    CREATE POLICY tenant_isolation_policy ON "metrics"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- MetricRollup (metric_rollups)
DO $$
BEGIN
  IF to_regclass('public."metric_rollups"') IS NOT NULL THEN
    ALTER TABLE "metric_rollups" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "metric_rollups" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "metric_rollups";
    CREATE POLICY tenant_isolation_policy ON "metric_rollups"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Host (hosts)
DO $$
BEGIN
  IF to_regclass('public."hosts"') IS NOT NULL THEN
    ALTER TABLE "hosts" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "hosts" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "hosts";
    CREATE POLICY tenant_isolation_policy ON "hosts"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- HostServiceMapping (host_service_mappings)
DO $$
BEGIN
  IF to_regclass('public."host_service_mappings"') IS NOT NULL THEN
    ALTER TABLE "host_service_mappings" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "host_service_mappings" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "host_service_mappings";
    CREATE POLICY tenant_isolation_policy ON "host_service_mappings"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- SavedTelemetrySearch (saved_telemetry_searches)
DO $$
BEGIN
  IF to_regclass('public."saved_telemetry_searches"') IS NOT NULL THEN
    ALTER TABLE "saved_telemetry_searches" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "saved_telemetry_searches" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "saved_telemetry_searches";
    CREATE POLICY tenant_isolation_policy ON "saved_telemetry_searches"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ScrubbingRule (scrubbing_rules)
DO $$
BEGIN
  IF to_regclass('public."scrubbing_rules"') IS NOT NULL THEN
    ALTER TABLE "scrubbing_rules" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "scrubbing_rules" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "scrubbing_rules";
    CREATE POLICY tenant_isolation_policy ON "scrubbing_rules"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AiUsageLog (ai_usage_logs)
DO $$
BEGIN
  IF to_regclass('public."ai_usage_logs"') IS NOT NULL THEN
    ALTER TABLE "ai_usage_logs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "ai_usage_logs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "ai_usage_logs";
    CREATE POLICY tenant_isolation_policy ON "ai_usage_logs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AiCacheEntry (ai_cache_entries)
DO $$
BEGIN
  IF to_regclass('public."ai_cache_entries"') IS NOT NULL THEN
    ALTER TABLE "ai_cache_entries" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "ai_cache_entries" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "ai_cache_entries";
    CREATE POLICY tenant_isolation_policy ON "ai_cache_entries"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AiToolAuditLog (ai_tool_audit_logs)
DO $$
BEGIN
  IF to_regclass('public."ai_tool_audit_logs"') IS NOT NULL THEN
    ALTER TABLE "ai_tool_audit_logs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "ai_tool_audit_logs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "ai_tool_audit_logs";
    CREATE POLICY tenant_isolation_policy ON "ai_tool_audit_logs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AiActionApproval (ai_action_approvals)
DO $$
BEGIN
  IF to_regclass('public."ai_action_approvals"') IS NOT NULL THEN
    ALTER TABLE "ai_action_approvals" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "ai_action_approvals" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "ai_action_approvals";
    CREATE POLICY tenant_isolation_policy ON "ai_action_approvals"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DomainOutboxEvent (domain_outbox_events)
DO $$
BEGIN
  IF to_regclass('public."domain_outbox_events"') IS NOT NULL THEN
    ALTER TABLE "domain_outbox_events" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "domain_outbox_events" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "domain_outbox_events";
    CREATE POLICY tenant_isolation_policy ON "domain_outbox_events"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Automation (automations)
DO $$
BEGIN
  IF to_regclass('public."automations"') IS NOT NULL THEN
    ALTER TABLE "automations" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "automations" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "automations";
    CREATE POLICY tenant_isolation_policy ON "automations"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AutomationVersion (automation_versions)
DO $$
BEGIN
  IF to_regclass('public."automation_versions"') IS NOT NULL THEN
    ALTER TABLE "automation_versions" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "automation_versions" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "automation_versions";
    CREATE POLICY tenant_isolation_policy ON "automation_versions"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AutomationExecution (automation_executions)
DO $$
BEGIN
  IF to_regclass('public."automation_executions"') IS NOT NULL THEN
    ALTER TABLE "automation_executions" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "automation_executions" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "automation_executions";
    CREATE POLICY tenant_isolation_policy ON "automation_executions"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ActionLog (action_logs)
DO $$
BEGIN
  IF to_regclass('public."action_logs"') IS NOT NULL THEN
    ALTER TABLE "action_logs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "action_logs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "action_logs";
    CREATE POLICY tenant_isolation_policy ON "action_logs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- AutomationApproval (automation_approvals)
DO $$
BEGIN
  IF to_regclass('public."automation_approvals"') IS NOT NULL THEN
    ALTER TABLE "automation_approvals" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "automation_approvals" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "automation_approvals";
    CREATE POLICY tenant_isolation_policy ON "automation_approvals"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- IdempotencyRecord (idempotency_records)
DO $$
BEGIN
  IF to_regclass('public."idempotency_records"') IS NOT NULL THEN
    ALTER TABLE "idempotency_records" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "idempotency_records" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "idempotency_records";
    CREATE POLICY tenant_isolation_policy ON "idempotency_records"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- WebhookEndpoint (webhook_endpoints)
DO $$
BEGIN
  IF to_regclass('public."webhook_endpoints"') IS NOT NULL THEN
    ALTER TABLE "webhook_endpoints" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "webhook_endpoints" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "webhook_endpoints";
    CREATE POLICY tenant_isolation_policy ON "webhook_endpoints"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- WebhookDelivery (webhook_deliveries)
DO $$
BEGIN
  IF to_regclass('public."webhook_deliveries"') IS NOT NULL THEN
    ALTER TABLE "webhook_deliveries" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "webhook_deliveries" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "webhook_deliveries";
    CREATE POLICY tenant_isolation_policy ON "webhook_deliveries"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Integration (integrations)
DO $$
BEGIN
  IF to_regclass('public."integrations"') IS NOT NULL THEN
    ALTER TABLE "integrations" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "integrations" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "integrations";
    CREATE POLICY tenant_isolation_policy ON "integrations"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ReportSchedule (report_schedules)
DO $$
BEGIN
  IF to_regclass('public."report_schedules"') IS NOT NULL THEN
    ALTER TABLE "report_schedules" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "report_schedules" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "report_schedules";
    CREATE POLICY tenant_isolation_policy ON "report_schedules"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ReportRun (report_runs)
DO $$
BEGIN
  IF to_regclass('public."report_runs"') IS NOT NULL THEN
    ALTER TABLE "report_runs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "report_runs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "report_runs";
    CREATE POLICY tenant_isolation_policy ON "report_runs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- OrgSecret (org_secrets)
DO $$
BEGIN
  IF to_regclass('public."org_secrets"') IS NOT NULL THEN
    ALTER TABLE "org_secrets" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "org_secrets" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "org_secrets";
    CREATE POLICY tenant_isolation_policy ON "org_secrets"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Dashboard (dashboards)
DO $$
BEGIN
  IF to_regclass('public."dashboards"') IS NOT NULL THEN
    ALTER TABLE "dashboards" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "dashboards" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "dashboards";
    CREATE POLICY tenant_isolation_policy ON "dashboards"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DashboardVersion (dashboard_versions)
DO $$
BEGIN
  IF to_regclass('public."dashboard_versions"') IS NOT NULL THEN
    ALTER TABLE "dashboard_versions" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "dashboard_versions" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "dashboard_versions";
    CREATE POLICY tenant_isolation_policy ON "dashboard_versions"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DashboardShareToken (dashboard_share_tokens)
DO $$
BEGIN
  IF to_regclass('public."dashboard_share_tokens"') IS NOT NULL THEN
    ALTER TABLE "dashboard_share_tokens" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "dashboard_share_tokens" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "dashboard_share_tokens";
    CREATE POLICY tenant_isolation_policy ON "dashboard_share_tokens"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Notification (notifications)
DO $$
BEGIN
  IF to_regclass('public."notifications"') IS NOT NULL THEN
    ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "notifications" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "notifications";
    CREATE POLICY tenant_isolation_policy ON "notifications"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- NotificationMuteRule (notification_mute_rules)
DO $$
BEGIN
  IF to_regclass('public."notification_mute_rules"') IS NOT NULL THEN
    ALTER TABLE "notification_mute_rules" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "notification_mute_rules" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "notification_mute_rules";
    CREATE POLICY tenant_isolation_policy ON "notification_mute_rules"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- PushSubscription (push_subscriptions)
DO $$
BEGIN
  IF to_regclass('public."push_subscriptions"') IS NOT NULL THEN
    ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "push_subscriptions" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "push_subscriptions";
    CREATE POLICY tenant_isolation_policy ON "push_subscriptions"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- PushPreference (push_preferences)
DO $$
BEGIN
  IF to_regclass('public."push_preferences"') IS NOT NULL THEN
    ALTER TABLE "push_preferences" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "push_preferences" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "push_preferences";
    CREATE POLICY tenant_isolation_policy ON "push_preferences"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- SlackUserMapping (slack_user_mappings)
DO $$
BEGIN
  IF to_regclass('public."slack_user_mappings"') IS NOT NULL THEN
    ALTER TABLE "slack_user_mappings" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "slack_user_mappings" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "slack_user_mappings";
    CREATE POLICY tenant_isolation_policy ON "slack_user_mappings"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- IncidentSlackThread (incident_slack_threads)
DO $$
BEGIN
  IF to_regclass('public."incident_slack_threads"') IS NOT NULL THEN
    ALTER TABLE "incident_slack_threads" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "incident_slack_threads" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_slack_threads";
    CREATE POLICY tenant_isolation_policy ON "incident_slack_threads"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Postmortem (postmortems)
DO $$
BEGIN
  IF to_regclass('public."postmortems"') IS NOT NULL THEN
    ALTER TABLE "postmortems" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "postmortems" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortems";
    CREATE POLICY tenant_isolation_policy ON "postmortems"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- PostmortemIncident (postmortem_incidents)
DO $$
BEGIN
  IF to_regclass('public."postmortem_incidents"') IS NOT NULL THEN
    ALTER TABLE "postmortem_incidents" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "postmortem_incidents" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_incidents";
    CREATE POLICY tenant_isolation_policy ON "postmortem_incidents"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- PostmortemActionItem (postmortem_action_items)
DO $$
BEGIN
  IF to_regclass('public."postmortem_action_items"') IS NOT NULL THEN
    ALTER TABLE "postmortem_action_items" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "postmortem_action_items" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_action_items";
    CREATE POLICY tenant_isolation_policy ON "postmortem_action_items"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- PostmortemReviewer (postmortem_reviewers)
DO $$
BEGIN
  IF to_regclass('public."postmortem_reviewers"') IS NOT NULL THEN
    ALTER TABLE "postmortem_reviewers" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "postmortem_reviewers" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_reviewers";
    CREATE POLICY tenant_isolation_policy ON "postmortem_reviewers"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- PostmortemComment (postmortem_comments)
DO $$
BEGIN
  IF to_regclass('public."postmortem_comments"') IS NOT NULL THEN
    ALTER TABLE "postmortem_comments" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "postmortem_comments" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_comments";
    CREATE POLICY tenant_isolation_policy ON "postmortem_comments"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ServiceReliabilitySnapshot (service_reliability_snapshots)
DO $$
BEGIN
  IF to_regclass('public."service_reliability_snapshots"') IS NOT NULL THEN
    ALTER TABLE "service_reliability_snapshots" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "service_reliability_snapshots" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "service_reliability_snapshots";
    CREATE POLICY tenant_isolation_policy ON "service_reliability_snapshots"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- WeeklyDigestRun (weekly_digest_runs)
DO $$
BEGIN
  IF to_regclass('public."weekly_digest_runs"') IS NOT NULL THEN
    ALTER TABLE "weekly_digest_runs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "weekly_digest_runs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "weekly_digest_runs";
    CREATE POLICY tenant_isolation_policy ON "weekly_digest_runs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- OrgEntitlementOverride (org_entitlement_overrides)
DO $$
BEGIN
  IF to_regclass('public."org_entitlement_overrides"') IS NOT NULL THEN
    ALTER TABLE "org_entitlement_overrides" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "org_entitlement_overrides" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "org_entitlement_overrides";
    CREATE POLICY tenant_isolation_policy ON "org_entitlement_overrides"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- UsageDaily (usage_daily)
DO $$
BEGIN
  IF to_regclass('public."usage_daily"') IS NOT NULL THEN
    ALTER TABLE "usage_daily" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "usage_daily" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "usage_daily";
    CREATE POLICY tenant_isolation_policy ON "usage_daily"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- UsageFlushLedger (usage_flush_ledger)
DO $$
BEGIN
  IF to_regclass('public."usage_flush_ledger"') IS NOT NULL THEN
    ALTER TABLE "usage_flush_ledger" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "usage_flush_ledger" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "usage_flush_ledger";
    CREATE POLICY tenant_isolation_policy ON "usage_flush_ledger"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- FeatureFlagOverride (feature_flag_overrides)
DO $$
BEGIN
  IF to_regclass('public."feature_flag_overrides"') IS NOT NULL THEN
    ALTER TABLE "feature_flag_overrides" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "feature_flag_overrides" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "feature_flag_overrides";
    CREATE POLICY tenant_isolation_policy ON "feature_flag_overrides"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- OrgExportJob (org_export_jobs)
DO $$
BEGIN
  IF to_regclass('public."org_export_jobs"') IS NOT NULL THEN
    ALTER TABLE "org_export_jobs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "org_export_jobs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "org_export_jobs";
    CREATE POLICY tenant_isolation_policy ON "org_export_jobs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- OrgDeletionRequest (org_deletion_requests)
DO $$
BEGIN
  IF to_regclass('public."org_deletion_requests"') IS NOT NULL THEN
    ALTER TABLE "org_deletion_requests" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "org_deletion_requests" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "org_deletion_requests";
    CREATE POLICY tenant_isolation_policy ON "org_deletion_requests"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- RetentionPolicy (retention_policies)
DO $$
BEGIN
  IF to_regclass('public."retention_policies"') IS NOT NULL THEN
    ALTER TABLE "retention_policies" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "retention_policies" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "retention_policies";
    CREATE POLICY tenant_isolation_policy ON "retention_policies"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- RetentionRun (retention_runs)
DO $$
BEGIN
  IF to_regclass('public."retention_runs"') IS NOT NULL THEN
    ALTER TABLE "retention_runs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "retention_runs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "retention_runs";
    CREATE POLICY tenant_isolation_policy ON "retention_runs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DeployGatePolicy (deploy_gate_policies)
DO $$
BEGIN
  IF to_regclass('public."deploy_gate_policies"') IS NOT NULL THEN
    ALTER TABLE "deploy_gate_policies" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "deploy_gate_policies" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "deploy_gate_policies";
    CREATE POLICY tenant_isolation_policy ON "deploy_gate_policies"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DeployGateOverride (deploy_gate_overrides)
DO $$
BEGIN
  IF to_regclass('public."deploy_gate_overrides"') IS NOT NULL THEN
    ALTER TABLE "deploy_gate_overrides" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "deploy_gate_overrides" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "deploy_gate_overrides";
    CREATE POLICY tenant_isolation_policy ON "deploy_gate_overrides"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- DeployGateDecision (deploy_gate_decisions)
DO $$
BEGIN
  IF to_regclass('public."deploy_gate_decisions"') IS NOT NULL THEN
    ALTER TABLE "deploy_gate_decisions" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "deploy_gate_decisions" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "deploy_gate_decisions";
    CREATE POLICY tenant_isolation_policy ON "deploy_gate_decisions"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Customer (customers)
DO $$
BEGIN
  IF to_regclass('public."customers"') IS NOT NULL THEN
    ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "customers";
    CREATE POLICY tenant_isolation_policy ON "customers"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- CustomerService (customer_services)
DO $$
BEGIN
  IF to_regclass('public."customer_services"') IS NOT NULL THEN
    ALTER TABLE "customer_services" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "customer_services" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "customer_services";
    CREATE POLICY tenant_isolation_policy ON "customer_services"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- IncidentCustomerImpact (incident_customer_impacts)
DO $$
BEGIN
  IF to_regclass('public."incident_customer_impacts"') IS NOT NULL THEN
    ALTER TABLE "incident_customer_impacts" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "incident_customer_impacts" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_customer_impacts";
    CREATE POLICY tenant_isolation_policy ON "incident_customer_impacts"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- Runbook (runbooks)
DO $$
BEGIN
  IF to_regclass('public."runbooks"') IS NOT NULL THEN
    ALTER TABLE "runbooks" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "runbooks" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "runbooks";
    CREATE POLICY tenant_isolation_policy ON "runbooks"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- RunbookStep (runbook_steps)
DO $$
BEGIN
  IF to_regclass('public."runbook_steps"') IS NOT NULL THEN
    ALTER TABLE "runbook_steps" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "runbook_steps" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "runbook_steps";
    CREATE POLICY tenant_isolation_policy ON "runbook_steps"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- RunbookVersion (runbook_versions)
DO $$
BEGIN
  IF to_regclass('public."runbook_versions"') IS NOT NULL THEN
    ALTER TABLE "runbook_versions" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "runbook_versions" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "runbook_versions";
    CREATE POLICY tenant_isolation_policy ON "runbook_versions"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- RunbookSession (runbook_sessions)
DO $$
BEGIN
  IF to_regclass('public."runbook_sessions"') IS NOT NULL THEN
    ALTER TABLE "runbook_sessions" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "runbook_sessions" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "runbook_sessions";
    CREATE POLICY tenant_isolation_policy ON "runbook_sessions"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- RunbookActionApproval (runbook_action_approvals)
DO $$
BEGIN
  IF to_regclass('public."runbook_action_approvals"') IS NOT NULL THEN
    ALTER TABLE "runbook_action_approvals" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "runbook_action_approvals" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "runbook_action_approvals";
    CREATE POLICY tenant_isolation_policy ON "runbook_action_approvals"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- BrowserMonitor (browser_monitors)
DO $$
BEGIN
  IF to_regclass('public."browser_monitors"') IS NOT NULL THEN
    ALTER TABLE "browser_monitors" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "browser_monitors" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "browser_monitors";
    CREATE POLICY tenant_isolation_policy ON "browser_monitors"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- BrowserRun (browser_runs)
DO $$
BEGIN
  IF to_regclass('public."browser_runs"') IS NOT NULL THEN
    ALTER TABLE "browser_runs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "browser_runs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "browser_runs";
    CREATE POLICY tenant_isolation_policy ON "browser_runs"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- BrowserStepResult (browser_step_results)
DO $$
BEGIN
  IF to_regclass('public."browser_step_results"') IS NOT NULL THEN
    ALTER TABLE "browser_step_results" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "browser_step_results" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "browser_step_results";
    CREATE POLICY tenant_isolation_policy ON "browser_step_results"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- BrowserArtifact (browser_artifacts)
DO $$
BEGIN
  IF to_regclass('public."browser_artifacts"') IS NOT NULL THEN
    ALTER TABLE "browser_artifacts" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "browser_artifacts" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON "browser_artifacts";
    CREATE POLICY tenant_isolation_policy ON "browser_artifacts"
      FOR ALL
      USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
      WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());
  END IF;
END
$$;

-- ============================================================================
-- 4. Additional Performance Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS "idx_services_tags_gin" ON "services" USING GIN ("tags");
