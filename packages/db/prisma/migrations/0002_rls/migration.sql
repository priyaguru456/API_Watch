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
ALTER TABLE "custom_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "custom_roles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "custom_roles";
CREATE POLICY tenant_isolation_policy ON "custom_roles"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Membership (memberships)
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "memberships" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "memberships";
CREATE POLICY tenant_isolation_policy ON "memberships"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Invitation (invitations)
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "invitations";
CREATE POLICY tenant_isolation_policy ON "invitations"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ApiKey (api_keys)
ALTER TABLE "api_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "api_keys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "api_keys";
CREATE POLICY tenant_isolation_policy ON "api_keys"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Monitor (monitors)
ALTER TABLE "monitors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "monitors" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "monitors";
CREATE POLICY tenant_isolation_policy ON "monitors"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ServiceGroup (service_groups)
ALTER TABLE "service_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_groups" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "service_groups";
CREATE POLICY tenant_isolation_policy ON "service_groups"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Service (services)
ALTER TABLE "services" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "services" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "services";
CREATE POLICY tenant_isolation_policy ON "services"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- CheckResult (check_results)
ALTER TABLE "check_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "check_results" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "check_results";
CREATE POLICY tenant_isolation_policy ON "check_results"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Incident (incidents)
ALTER TABLE "incidents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incidents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incidents";
CREATE POLICY tenant_isolation_policy ON "incidents"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- IncidentEvent (incident_events)
ALTER TABLE "incident_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_events";
CREATE POLICY tenant_isolation_policy ON "incident_events"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- IncidentComment (incident_comments)
ALTER TABLE "incident_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_comments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_comments";
CREATE POLICY tenant_isolation_policy ON "incident_comments"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- IncidentLink (incident_links)
ALTER TABLE "incident_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_links" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_links";
CREATE POLICY tenant_isolation_policy ON "incident_links"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AuditLog (audit_logs)
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "audit_logs";
CREATE POLICY tenant_isolation_policy ON "audit_logs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- OrganizationKey (organization_keys)
ALTER TABLE "organization_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_keys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "organization_keys";
CREATE POLICY tenant_isolation_policy ON "organization_keys"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AlertChannel (alert_channels)
ALTER TABLE "alert_channels" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "alert_channels" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "alert_channels";
CREATE POLICY tenant_isolation_policy ON "alert_channels"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AlertRule (alert_rules)
ALTER TABLE "alert_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "alert_rules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "alert_rules";
CREATE POLICY tenant_isolation_policy ON "alert_rules"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- EscalationPolicy (escalation_policies)
ALTER TABLE "escalation_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "escalation_policies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "escalation_policies";
CREATE POLICY tenant_isolation_policy ON "escalation_policies"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- OnCallSchedule (on_call_schedules)
ALTER TABLE "on_call_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "on_call_schedules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "on_call_schedules";
CREATE POLICY tenant_isolation_policy ON "on_call_schedules"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- MaintenanceWindow (maintenance_windows)
ALTER TABLE "maintenance_windows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maintenance_windows" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "maintenance_windows";
CREATE POLICY tenant_isolation_policy ON "maintenance_windows"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- NotificationDelivery (notification_deliveries)
ALTER TABLE "notification_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_deliveries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "notification_deliveries";
CREATE POLICY tenant_isolation_policy ON "notification_deliveries"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- MetricAggregate (metric_aggregates)
ALTER TABLE "metric_aggregates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "metric_aggregates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "metric_aggregates";
CREATE POLICY tenant_isolation_policy ON "metric_aggregates"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DomainVerification (domain_verifications)
ALTER TABLE "domain_verifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "domain_verifications" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "domain_verifications";
CREATE POLICY tenant_isolation_policy ON "domain_verifications"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- SecurityEvent (security_events)
ALTER TABLE "security_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "security_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "security_events";
CREATE POLICY tenant_isolation_policy ON "security_events"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Workflow (workflows)
ALTER TABLE "workflows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflows" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "workflows";
CREATE POLICY tenant_isolation_policy ON "workflows"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- WorkflowRun (workflow_runs)
ALTER TABLE "workflow_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflow_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "workflow_runs";
CREATE POLICY tenant_isolation_policy ON "workflow_runs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StepResult (step_results)
ALTER TABLE "step_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "step_results" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "step_results";
CREATE POLICY tenant_isolation_policy ON "step_results"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StudioCollection (studio_collections)
ALTER TABLE "studio_collections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_collections" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_collections";
CREATE POLICY tenant_isolation_policy ON "studio_collections"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StudioRequest (studio_requests)
ALTER TABLE "studio_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_requests";
CREATE POLICY tenant_isolation_policy ON "studio_requests"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StudioEnvironment (studio_environments)
ALTER TABLE "studio_environments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_environments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_environments";
CREATE POLICY tenant_isolation_policy ON "studio_environments"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StudioHistory (studio_history)
ALTER TABLE "studio_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_history" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_history";
CREATE POLICY tenant_isolation_policy ON "studio_history"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Slo (slos)
ALTER TABLE "slos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "slos" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "slos";
CREATE POLICY tenant_isolation_policy ON "slos"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- SloBurnAlert (slo_burn_alerts)
ALTER TABLE "slo_burn_alerts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "slo_burn_alerts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "slo_burn_alerts";
CREATE POLICY tenant_isolation_policy ON "slo_burn_alerts"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- SlaReport (sla_reports)
ALTER TABLE "sla_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sla_reports" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "sla_reports";
CREATE POLICY tenant_isolation_policy ON "sla_reports"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AnomalyEvent (anomaly_events)
ALTER TABLE "anomaly_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "anomaly_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "anomaly_events";
CREATE POLICY tenant_isolation_policy ON "anomaly_events"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AnomalySettings (anomaly_settings)
ALTER TABLE "anomaly_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "anomaly_settings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "anomaly_settings";
CREATE POLICY tenant_isolation_policy ON "anomaly_settings"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StatusPage (status_pages)
ALTER TABLE "status_pages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_pages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_pages";
CREATE POLICY tenant_isolation_policy ON "status_pages"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StatusPageComponentGroup (status_page_component_groups)
ALTER TABLE "status_page_component_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_component_groups" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_component_groups";
CREATE POLICY tenant_isolation_policy ON "status_page_component_groups"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StatusPageComponent (status_page_components)
ALTER TABLE "status_page_components" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_components" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_components";
CREATE POLICY tenant_isolation_policy ON "status_page_components"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StatusPageAnnouncement (status_page_announcements)
ALTER TABLE "status_page_announcements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_announcements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_announcements";
CREATE POLICY tenant_isolation_policy ON "status_page_announcements"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StatusPageAnnouncementUpdate (status_page_announcement_updates)
ALTER TABLE "status_page_announcement_updates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_announcement_updates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_announcement_updates";
CREATE POLICY tenant_isolation_policy ON "status_page_announcement_updates"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- StatusPageSubscriber (status_page_subscribers)
ALTER TABLE "status_page_subscribers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_subscribers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_subscribers";
CREATE POLICY tenant_isolation_policy ON "status_page_subscribers"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- UptimeDaily (uptime_daily)
ALTER TABLE "uptime_daily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "uptime_daily" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "uptime_daily";
CREATE POLICY tenant_isolation_policy ON "uptime_daily"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ServiceDependency (service_dependencies)
ALTER TABLE "service_dependencies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_dependencies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "service_dependencies";
CREATE POLICY tenant_isolation_policy ON "service_dependencies"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ServiceStatusHistory (service_status_history)
ALTER TABLE "service_status_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_status_history" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "service_status_history";
CREATE POLICY tenant_isolation_policy ON "service_status_history"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Deployment (deployments)
ALTER TABLE "deployments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deployments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "deployments";
CREATE POLICY tenant_isolation_policy ON "deployments"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DeploymentMapping (deployment_mappings)
ALTER TABLE "deployment_mappings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deployment_mappings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "deployment_mappings";
CREATE POLICY tenant_isolation_policy ON "deployment_mappings"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DeliveryKey (delivery_keys)
ALTER TABLE "delivery_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "delivery_keys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "delivery_keys";
CREATE POLICY tenant_isolation_policy ON "delivery_keys"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DeploymentFreeze (deployment_freezes)
ALTER TABLE "deployment_freezes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deployment_freezes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "deployment_freezes";
CREATE POLICY tenant_isolation_policy ON "deployment_freezes"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- IngestApiKey (ingest_api_keys)
ALTER TABLE "ingest_api_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ingest_api_keys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "ingest_api_keys";
CREATE POLICY tenant_isolation_policy ON "ingest_api_keys"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- TelemetryQuotaUsage (telemetry_quota_usage)
ALTER TABLE "telemetry_quota_usage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "telemetry_quota_usage" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "telemetry_quota_usage";
CREATE POLICY tenant_isolation_policy ON "telemetry_quota_usage"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- LogEntry (logs)
ALTER TABLE "logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "logs";
CREATE POLICY tenant_isolation_policy ON "logs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- TraceSpan (spans)
ALTER TABLE "spans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spans" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "spans";
CREATE POLICY tenant_isolation_policy ON "spans"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- MetricPoint (metrics)
ALTER TABLE "metrics" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "metrics" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "metrics";
CREATE POLICY tenant_isolation_policy ON "metrics"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- MetricRollup (metric_rollups)
ALTER TABLE "metric_rollups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "metric_rollups" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "metric_rollups";
CREATE POLICY tenant_isolation_policy ON "metric_rollups"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Host (hosts)
ALTER TABLE "hosts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hosts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "hosts";
CREATE POLICY tenant_isolation_policy ON "hosts"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- HostServiceMapping (host_service_mappings)
ALTER TABLE "host_service_mappings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "host_service_mappings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "host_service_mappings";
CREATE POLICY tenant_isolation_policy ON "host_service_mappings"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- SavedTelemetrySearch (saved_telemetry_searches)
ALTER TABLE "saved_telemetry_searches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_telemetry_searches" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "saved_telemetry_searches";
CREATE POLICY tenant_isolation_policy ON "saved_telemetry_searches"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ScrubbingRule (scrubbing_rules)
ALTER TABLE "scrubbing_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "scrubbing_rules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "scrubbing_rules";
CREATE POLICY tenant_isolation_policy ON "scrubbing_rules"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AiUsageLog (ai_usage_logs)
ALTER TABLE "ai_usage_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_usage_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "ai_usage_logs";
CREATE POLICY tenant_isolation_policy ON "ai_usage_logs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AiCacheEntry (ai_cache_entries)
ALTER TABLE "ai_cache_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_cache_entries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "ai_cache_entries";
CREATE POLICY tenant_isolation_policy ON "ai_cache_entries"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AiToolAuditLog (ai_tool_audit_logs)
ALTER TABLE "ai_tool_audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_tool_audit_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "ai_tool_audit_logs";
CREATE POLICY tenant_isolation_policy ON "ai_tool_audit_logs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AiActionApproval (ai_action_approvals)
ALTER TABLE "ai_action_approvals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_action_approvals" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "ai_action_approvals";
CREATE POLICY tenant_isolation_policy ON "ai_action_approvals"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DomainOutboxEvent (domain_outbox_events)
ALTER TABLE "domain_outbox_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "domain_outbox_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "domain_outbox_events";
CREATE POLICY tenant_isolation_policy ON "domain_outbox_events"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Automation (automations)
ALTER TABLE "automations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "automations";
CREATE POLICY tenant_isolation_policy ON "automations"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AutomationVersion (automation_versions)
ALTER TABLE "automation_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automation_versions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "automation_versions";
CREATE POLICY tenant_isolation_policy ON "automation_versions"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AutomationExecution (automation_executions)
ALTER TABLE "automation_executions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automation_executions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "automation_executions";
CREATE POLICY tenant_isolation_policy ON "automation_executions"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ActionLog (action_logs)
ALTER TABLE "action_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "action_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "action_logs";
CREATE POLICY tenant_isolation_policy ON "action_logs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- AutomationApproval (automation_approvals)
ALTER TABLE "automation_approvals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automation_approvals" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "automation_approvals";
CREATE POLICY tenant_isolation_policy ON "automation_approvals"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- IdempotencyRecord (idempotency_records)
ALTER TABLE "idempotency_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idempotency_records" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "idempotency_records";
CREATE POLICY tenant_isolation_policy ON "idempotency_records"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- WebhookEndpoint (webhook_endpoints)
ALTER TABLE "webhook_endpoints" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhook_endpoints" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "webhook_endpoints";
CREATE POLICY tenant_isolation_policy ON "webhook_endpoints"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- WebhookDelivery (webhook_deliveries)
ALTER TABLE "webhook_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhook_deliveries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "webhook_deliveries";
CREATE POLICY tenant_isolation_policy ON "webhook_deliveries"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Integration (integrations)
ALTER TABLE "integrations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integrations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "integrations";
CREATE POLICY tenant_isolation_policy ON "integrations"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ReportSchedule (report_schedules)
ALTER TABLE "report_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_schedules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "report_schedules";
CREATE POLICY tenant_isolation_policy ON "report_schedules"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ReportRun (report_runs)
ALTER TABLE "report_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "report_runs";
CREATE POLICY tenant_isolation_policy ON "report_runs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- OrgSecret (org_secrets)
ALTER TABLE "org_secrets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "org_secrets" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "org_secrets";
CREATE POLICY tenant_isolation_policy ON "org_secrets"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Dashboard (dashboards)
ALTER TABLE "dashboards" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dashboards" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "dashboards";
CREATE POLICY tenant_isolation_policy ON "dashboards"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DashboardVersion (dashboard_versions)
ALTER TABLE "dashboard_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dashboard_versions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "dashboard_versions";
CREATE POLICY tenant_isolation_policy ON "dashboard_versions"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DashboardShareToken (dashboard_share_tokens)
ALTER TABLE "dashboard_share_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dashboard_share_tokens" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "dashboard_share_tokens";
CREATE POLICY tenant_isolation_policy ON "dashboard_share_tokens"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Notification (notifications)
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "notifications";
CREATE POLICY tenant_isolation_policy ON "notifications"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- NotificationMuteRule (notification_mute_rules)
ALTER TABLE "notification_mute_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_mute_rules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "notification_mute_rules";
CREATE POLICY tenant_isolation_policy ON "notification_mute_rules"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- PushSubscription (push_subscriptions)
ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_subscriptions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "push_subscriptions";
CREATE POLICY tenant_isolation_policy ON "push_subscriptions"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- PushPreference (push_preferences)
ALTER TABLE "push_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_preferences" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "push_preferences";
CREATE POLICY tenant_isolation_policy ON "push_preferences"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- SlackUserMapping (slack_user_mappings)
ALTER TABLE "slack_user_mappings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "slack_user_mappings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "slack_user_mappings";
CREATE POLICY tenant_isolation_policy ON "slack_user_mappings"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- IncidentSlackThread (incident_slack_threads)
ALTER TABLE "incident_slack_threads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_slack_threads" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_slack_threads";
CREATE POLICY tenant_isolation_policy ON "incident_slack_threads"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Postmortem (postmortems)
ALTER TABLE "postmortems" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortems" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortems";
CREATE POLICY tenant_isolation_policy ON "postmortems"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- PostmortemIncident (postmortem_incidents)
ALTER TABLE "postmortem_incidents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortem_incidents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_incidents";
CREATE POLICY tenant_isolation_policy ON "postmortem_incidents"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- PostmortemActionItem (postmortem_action_items)
ALTER TABLE "postmortem_action_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortem_action_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_action_items";
CREATE POLICY tenant_isolation_policy ON "postmortem_action_items"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- PostmortemReviewer (postmortem_reviewers)
ALTER TABLE "postmortem_reviewers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortem_reviewers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_reviewers";
CREATE POLICY tenant_isolation_policy ON "postmortem_reviewers"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- PostmortemComment (postmortem_comments)
ALTER TABLE "postmortem_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortem_comments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_comments";
CREATE POLICY tenant_isolation_policy ON "postmortem_comments"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ServiceReliabilitySnapshot (service_reliability_snapshots)
ALTER TABLE "service_reliability_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_reliability_snapshots" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "service_reliability_snapshots";
CREATE POLICY tenant_isolation_policy ON "service_reliability_snapshots"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- WeeklyDigestRun (weekly_digest_runs)
ALTER TABLE "weekly_digest_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "weekly_digest_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "weekly_digest_runs";
CREATE POLICY tenant_isolation_policy ON "weekly_digest_runs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- OrgEntitlementOverride (org_entitlement_overrides)
ALTER TABLE "org_entitlement_overrides" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "org_entitlement_overrides" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "org_entitlement_overrides";
CREATE POLICY tenant_isolation_policy ON "org_entitlement_overrides"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- UsageDaily (usage_daily)
ALTER TABLE "usage_daily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "usage_daily" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "usage_daily";
CREATE POLICY tenant_isolation_policy ON "usage_daily"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- UsageFlushLedger (usage_flush_ledger)
ALTER TABLE "usage_flush_ledger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "usage_flush_ledger" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "usage_flush_ledger";
CREATE POLICY tenant_isolation_policy ON "usage_flush_ledger"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- FeatureFlagOverride (feature_flag_overrides)
ALTER TABLE "feature_flag_overrides" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "feature_flag_overrides" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "feature_flag_overrides";
CREATE POLICY tenant_isolation_policy ON "feature_flag_overrides"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- OrgExportJob (org_export_jobs)
ALTER TABLE "org_export_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "org_export_jobs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "org_export_jobs";
CREATE POLICY tenant_isolation_policy ON "org_export_jobs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- OrgDeletionRequest (org_deletion_requests)
ALTER TABLE "org_deletion_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "org_deletion_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "org_deletion_requests";
CREATE POLICY tenant_isolation_policy ON "org_deletion_requests"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- RetentionPolicy (retention_policies)
ALTER TABLE "retention_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "retention_policies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "retention_policies";
CREATE POLICY tenant_isolation_policy ON "retention_policies"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- RetentionRun (retention_runs)
ALTER TABLE "retention_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "retention_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "retention_runs";
CREATE POLICY tenant_isolation_policy ON "retention_runs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DeployGatePolicy (deploy_gate_policies)
ALTER TABLE "deploy_gate_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deploy_gate_policies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "deploy_gate_policies";
CREATE POLICY tenant_isolation_policy ON "deploy_gate_policies"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DeployGateOverride (deploy_gate_overrides)
ALTER TABLE "deploy_gate_overrides" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deploy_gate_overrides" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "deploy_gate_overrides";
CREATE POLICY tenant_isolation_policy ON "deploy_gate_overrides"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- DeployGateDecision (deploy_gate_decisions)
ALTER TABLE "deploy_gate_decisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deploy_gate_decisions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "deploy_gate_decisions";
CREATE POLICY tenant_isolation_policy ON "deploy_gate_decisions"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Customer (customers)
ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "customers";
CREATE POLICY tenant_isolation_policy ON "customers"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- CustomerService (customer_services)
ALTER TABLE "customer_services" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_services" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "customer_services";
CREATE POLICY tenant_isolation_policy ON "customer_services"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- IncidentCustomerImpact (incident_customer_impacts)
ALTER TABLE "incident_customer_impacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_customer_impacts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_customer_impacts";
CREATE POLICY tenant_isolation_policy ON "incident_customer_impacts"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- Runbook (runbooks)
ALTER TABLE "runbooks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "runbooks" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "runbooks";
CREATE POLICY tenant_isolation_policy ON "runbooks"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- RunbookStep (runbook_steps)
ALTER TABLE "runbook_steps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "runbook_steps" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "runbook_steps";
CREATE POLICY tenant_isolation_policy ON "runbook_steps"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- RunbookVersion (runbook_versions)
ALTER TABLE "runbook_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "runbook_versions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "runbook_versions";
CREATE POLICY tenant_isolation_policy ON "runbook_versions"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- RunbookSession (runbook_sessions)
ALTER TABLE "runbook_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "runbook_sessions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "runbook_sessions";
CREATE POLICY tenant_isolation_policy ON "runbook_sessions"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- RunbookActionApproval (runbook_action_approvals)
ALTER TABLE "runbook_action_approvals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "runbook_action_approvals" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "runbook_action_approvals";
CREATE POLICY tenant_isolation_policy ON "runbook_action_approvals"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- BrowserMonitor (browser_monitors)
ALTER TABLE "browser_monitors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "browser_monitors" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "browser_monitors";
CREATE POLICY tenant_isolation_policy ON "browser_monitors"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- BrowserRun (browser_runs)
ALTER TABLE "browser_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "browser_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "browser_runs";
CREATE POLICY tenant_isolation_policy ON "browser_runs"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- BrowserStepResult (browser_step_results)
ALTER TABLE "browser_step_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "browser_step_results" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "browser_step_results";
CREATE POLICY tenant_isolation_policy ON "browser_step_results"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- BrowserArtifact (browser_artifacts)
ALTER TABLE "browser_artifacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "browser_artifacts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "browser_artifacts";
CREATE POLICY tenant_isolation_policy ON "browser_artifacts"
  FOR ALL
  USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());

-- ============================================================================
-- 4. Additional Performance Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS "idx_services_tags_gin" ON "services" USING GIN ("tags");
