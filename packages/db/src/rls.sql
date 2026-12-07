-- APIWatch - PostgreSQL 16 Row-Level Security (RLS) & Least-Privilege App Role
-- Enforces multi-tenant data isolation at the storage layer via current_setting('app.org_id')

-- 1. Create Least-Privilege Application Role (no BYPASSRLS, no SUPERUSER)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_app') THEN
    CREATE ROLE apiwatch_app WITH LOGIN PASSWORD 'apiwatch_app_secure_password';
  END IF;
END
$$;

ALTER ROLE apiwatch_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;

GRANT CONNECT ON DATABASE apiwatch TO apiwatch_app;
GRANT USAGE ON SCHEMA public TO apiwatch_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO apiwatch_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO apiwatch_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO apiwatch_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO apiwatch_app;

-- 2. Helper function to safely read current tenant context
CREATE OR REPLACE FUNCTION current_tenant_org_id() RETURNS text AS $$
BEGIN
  RETURN NULLIF(current_setting('app.org_id', true), '');
END;
$$ LANGUAGE plpgsql STABLE;

-- 3. Enable and Force RLS on all tenant-scoped tables

-- Memberships
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "memberships" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "memberships";
CREATE POLICY tenant_isolation_policy ON "memberships"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Custom Roles
ALTER TABLE "custom_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "custom_roles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "custom_roles";
CREATE POLICY tenant_isolation_policy ON "custom_roles"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Invitations
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "invitations";
CREATE POLICY tenant_isolation_policy ON "invitations"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- API Keys
ALTER TABLE "api_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "api_keys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "api_keys";
CREATE POLICY tenant_isolation_policy ON "api_keys"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Monitors
ALTER TABLE "monitors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "monitors" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "monitors";
CREATE POLICY tenant_isolation_policy ON "monitors"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Check Results
ALTER TABLE "check_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "check_results" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "check_results";
CREATE POLICY tenant_isolation_policy ON "check_results"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Incidents
ALTER TABLE "incidents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incidents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incidents";
CREATE POLICY tenant_isolation_policy ON "incidents"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Audit Logs
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "audit_logs";
CREATE POLICY tenant_isolation_policy ON "audit_logs"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Organization Keys (Vault)
ALTER TABLE "organization_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_keys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "organization_keys";
CREATE POLICY tenant_isolation_policy ON "organization_keys"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Service Groups
ALTER TABLE "service_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_groups" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "service_groups";
CREATE POLICY tenant_isolation_policy ON "service_groups"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Services
ALTER TABLE "services" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "services" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "services";
CREATE POLICY tenant_isolation_policy ON "services"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Incident Events
ALTER TABLE "incident_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_events";
CREATE POLICY tenant_isolation_policy ON "incident_events"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Incident Comments
ALTER TABLE "incident_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_comments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_comments";
CREATE POLICY tenant_isolation_policy ON "incident_comments"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Incident Links
ALTER TABLE "incident_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_links" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "incident_links";
CREATE POLICY tenant_isolation_policy ON "incident_links"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Alert Channels
ALTER TABLE "alert_channels" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "alert_channels" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "alert_channels";
CREATE POLICY tenant_isolation_policy ON "alert_channels"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Alert Rules
ALTER TABLE "alert_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "alert_rules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "alert_rules";
CREATE POLICY tenant_isolation_policy ON "alert_rules"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Escalation Policies
ALTER TABLE "escalation_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "escalation_policies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "escalation_policies";
CREATE POLICY tenant_isolation_policy ON "escalation_policies"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- On-Call Schedules
ALTER TABLE "on_call_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "on_call_schedules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "on_call_schedules";
CREATE POLICY tenant_isolation_policy ON "on_call_schedules"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Maintenance Windows
ALTER TABLE "maintenance_windows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maintenance_windows" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "maintenance_windows";
CREATE POLICY tenant_isolation_policy ON "maintenance_windows"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Notification Deliveries
ALTER TABLE "notification_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_deliveries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "notification_deliveries";
CREATE POLICY tenant_isolation_policy ON "notification_deliveries"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Metric Aggregates
ALTER TABLE "metric_aggregates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "metric_aggregates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "metric_aggregates";
CREATE POLICY tenant_isolation_policy ON "metric_aggregates"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Domain Verifications
ALTER TABLE "domain_verifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "domain_verifications" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "domain_verifications";
CREATE POLICY tenant_isolation_policy ON "domain_verifications"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Security Events
ALTER TABLE "security_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "security_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "security_events";
CREATE POLICY tenant_isolation_policy ON "security_events"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Workflows
ALTER TABLE "workflows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflows" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "workflows";
CREATE POLICY tenant_isolation_policy ON "workflows"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Workflow Runs
ALTER TABLE "workflow_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflow_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "workflow_runs";
CREATE POLICY tenant_isolation_policy ON "workflow_runs"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Step Results
ALTER TABLE "step_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "step_results" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "step_results";
CREATE POLICY tenant_isolation_policy ON "step_results"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Studio Collections
ALTER TABLE "studio_collections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_collections" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_collections";
CREATE POLICY tenant_isolation_policy ON "studio_collections"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Studio Requests
ALTER TABLE "studio_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_requests";
CREATE POLICY tenant_isolation_policy ON "studio_requests"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Studio Environments
ALTER TABLE "studio_environments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_environments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_environments";
CREATE POLICY tenant_isolation_policy ON "studio_environments"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Studio History
ALTER TABLE "studio_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "studio_history" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "studio_history";
CREATE POLICY tenant_isolation_policy ON "studio_history"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- SLOs
ALTER TABLE "slos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "slos" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "slos";
CREATE POLICY tenant_isolation_policy ON "slos"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- SLO Burn Alerts
ALTER TABLE "slo_burn_alerts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "slo_burn_alerts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "slo_burn_alerts";
CREATE POLICY tenant_isolation_policy ON "slo_burn_alerts"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- SLA Reports
ALTER TABLE "sla_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sla_reports" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "sla_reports";
CREATE POLICY tenant_isolation_policy ON "sla_reports"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Anomaly Events
ALTER TABLE "anomaly_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "anomaly_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "anomaly_events";
CREATE POLICY tenant_isolation_policy ON "anomaly_events"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Anomaly Settings
ALTER TABLE "anomaly_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "anomaly_settings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "anomaly_settings";
CREATE POLICY tenant_isolation_policy ON "anomaly_settings"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Status Pages
ALTER TABLE "status_pages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_pages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_pages";
CREATE POLICY tenant_isolation_policy ON "status_pages"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Status Page Component Groups
ALTER TABLE "status_page_component_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_component_groups" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_component_groups";
CREATE POLICY tenant_isolation_policy ON "status_page_component_groups"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Status Page Components
ALTER TABLE "status_page_components" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_components" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_components";
CREATE POLICY tenant_isolation_policy ON "status_page_components"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Status Page Announcements
ALTER TABLE "status_page_announcements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_announcements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_announcements";
CREATE POLICY tenant_isolation_policy ON "status_page_announcements"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Status Page Announcement Updates
ALTER TABLE "status_page_announcement_updates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_announcement_updates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_announcement_updates";
CREATE POLICY tenant_isolation_policy ON "status_page_announcement_updates"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Status Page Subscribers
ALTER TABLE "status_page_subscribers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_page_subscribers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "status_page_subscribers";
CREATE POLICY tenant_isolation_policy ON "status_page_subscribers"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Service Dependencies
ALTER TABLE "service_dependencies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_dependencies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "service_dependencies";
CREATE POLICY tenant_isolation_policy ON "service_dependencies"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Service Status History
ALTER TABLE "service_status_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_status_history" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "service_status_history";
CREATE POLICY tenant_isolation_policy ON "service_status_history"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

-- Indexes for performance & reliability
-- 1. GIN index on Service tags array
CREATE INDEX IF NOT EXISTS idx_services_tags_gin ON "services" USING GIN ("tags");

-- 2. Time-series index on check results by service (service_id, checked_at DESC)
CREATE INDEX IF NOT EXISTS idx_check_results_service_checked ON "check_results" ("serviceId", "checkedAt" DESC);

-- 3. Partial index on check failures for fast alerting & degradation queries
CREATE INDEX IF NOT EXISTS idx_check_results_failures ON "check_results" ("serviceId", "checkedAt" DESC) WHERE "isSuccess" = false;

-- 4. Rollup & analytics indexes on metric aggregates
CREATE INDEX IF NOT EXISTS idx_metric_aggregates_query ON "metric_aggregates" ("organizationId", "serviceId", "bucketResolution", "bucketStart" DESC);
CREATE INDEX IF NOT EXISTS idx_metric_aggregates_resolution ON "metric_aggregates" ("organizationId", "bucketResolution", "bucketStart" DESC);


-- Telemetry Tables Row-Level Security
ALTER TABLE "ingest_api_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ingest_api_keys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "ingest_api_keys";
CREATE POLICY tenant_isolation_policy ON "ingest_api_keys"
  FOR ALL
  USING ("organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId"::text = current_tenant_org_id());

ALTER TABLE "telemetry_quota_usage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "telemetry_quota_usage" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "telemetry_quota_usage";
CREATE POLICY tenant_isolation_policy ON "telemetry_quota_usage"
  FOR ALL
  USING ("organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId"::text = current_tenant_org_id());

ALTER TABLE "saved_telemetry_searches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_telemetry_searches" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "saved_telemetry_searches";
CREATE POLICY tenant_isolation_policy ON "saved_telemetry_searches"
  FOR ALL
  USING ("organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId"::text = current_tenant_org_id());

ALTER TABLE "scrubbing_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "scrubbing_rules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "scrubbing_rules";
CREATE POLICY tenant_isolation_policy ON "scrubbing_rules"
  FOR ALL
  USING ("organizationId"::text = current_tenant_org_id())
  WITH CHECK ("organizationId"::text = current_tenant_org_id());

-- Postmortems, Action Items & Reliability Insights RLS
ALTER TABLE "postmortems" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortems" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortems";
CREATE POLICY tenant_isolation_policy ON "postmortems"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

ALTER TABLE "postmortem_incidents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortem_incidents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_incidents";
CREATE POLICY tenant_isolation_policy ON "postmortem_incidents"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

ALTER TABLE "postmortem_action_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortem_action_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_action_items";
CREATE POLICY tenant_isolation_policy ON "postmortem_action_items"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

ALTER TABLE "postmortem_reviewers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortem_reviewers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_reviewers";
CREATE POLICY tenant_isolation_policy ON "postmortem_reviewers"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

ALTER TABLE "postmortem_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postmortem_comments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "postmortem_comments";
CREATE POLICY tenant_isolation_policy ON "postmortem_comments"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

ALTER TABLE "service_reliability_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_reliability_snapshots" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "service_reliability_snapshots";
CREATE POLICY tenant_isolation_policy ON "service_reliability_snapshots"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());

ALTER TABLE "weekly_digest_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "weekly_digest_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "weekly_digest_runs";
CREATE POLICY tenant_isolation_policy ON "weekly_digest_runs"
  FOR ALL
  USING ("organizationId" = current_tenant_org_id())
  WITH CHECK ("organizationId" = current_tenant_org_id());
