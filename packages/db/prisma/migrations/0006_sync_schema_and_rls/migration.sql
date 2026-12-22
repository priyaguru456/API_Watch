-- APIWatch - Sync Missing Schema Models, Foreign Keys, Indexes & RLS Policies
-- Aligns migration history with packages/db/prisma/schema.prisma and enables/forces
-- Row-Level Security on metrics, metric_rollups, hosts, host_service_mappings, and all new tenant tables.

-- ============================================================================
-- 1. Enums
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RunbookStatus') THEN
    CREATE TYPE "RunbookStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RunbookStepType') THEN
    CREATE TYPE "RunbookStepType" AS ENUM ('MANUAL', 'LINK', 'QUERY', 'ACTION', 'DECISION');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RunbookSessionStatus') THEN
    CREATE TYPE "RunbookSessionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'ABANDONED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RunbookOutcome') THEN
    CREATE TYPE "RunbookOutcome" AS ENUM ('MITIGATED', 'ESCALATED', 'NO_EFFECT', 'RESOLVED', 'ABANDONED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RunbookApprovalStatus') THEN
    CREATE TYPE "RunbookApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXECUTED', 'FAILED');
  END IF;
END
$$;

ALTER TYPE "AlertChannelType" ADD VALUE IF NOT EXISTS 'PUSH';

-- ============================================================================
-- 2. Alter Existing Tables
-- ============================================================================
ALTER TABLE "organizations"
  ADD COLUMN IF NOT EXISTS "allowSuppressCriticalSev1" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "correlationMode" TEXT NOT NULL DEFAULT 'SUPPRESS',
  ADD COLUMN IF NOT EXISTS "correlationWindowMinutes" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "downstreamEscalationMinutes" INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS "raiseSeverityForTopTierCustomers" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "runbookActionsEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "topTierCustomerTiers" JSONB;

ALTER TABLE "incidents"
  ADD COLUMN IF NOT EXISTS "affectedCustomerCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "affectedCustomers" JSONB,
  ADD COLUMN IF NOT EXISTS "browserMonitorId" TEXT,
  ADD COLUMN IF NOT EXISTS "correlationDecisions" JSONB,
  ADD COLUMN IF NOT EXISTS "impactScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "suppressedAlertCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "suppressedServices" JSONB;

ALTER TABLE "status_page_announcements"
  ADD COLUMN IF NOT EXISTS "incidentId" TEXT;

ALTER TABLE "deployments"
  ADD COLUMN IF NOT EXISTS "gateProof" JSONB;

ALTER TABLE "plans"
  ADD COLUMN IF NOT EXISTS "browserRunsPerMonth" INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS "maxBrowserMonitors" INTEGER NOT NULL DEFAULT 2;

ALTER TABLE "usage_daily"
  ADD COLUMN IF NOT EXISTS "browserRuns" BIGINT NOT NULL DEFAULT 0;

-- Align updatedAt defaults with Prisma @updatedAt on tables created in 0005_metrics_partitioning
ALTER TABLE "metric_rollups" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "hosts" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "host_service_mappings" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- Normalize metric_rollups index names to match Prisma 63-char identifiers
DROP INDEX IF EXISTS "metric_rollups_organizationId_metricName_bucketResolution_bucke";
DROP INDEX IF EXISTS "metric_rollups_organizationId_host_bucketResolution_bucketStart";
DROP INDEX IF EXISTS "metric_rollups_organizationId_serviceName_bucketResolution_buck";
DROP INDEX IF EXISTS "metric_rollups_organizationId_seriesHash_bucketResolution_bucke";

CREATE INDEX IF NOT EXISTS "metric_rollups_organizationId_metricName_bucketResolution_b_idx"
  ON "metric_rollups"("organizationId", "metricName", "bucketResolution", "bucketStart" DESC);
CREATE INDEX IF NOT EXISTS "metric_rollups_organizationId_host_bucketResolution_bucketS_idx"
  ON "metric_rollups"("organizationId", "host", "bucketResolution", "bucketStart" DESC);
CREATE INDEX IF NOT EXISTS "metric_rollups_organizationId_serviceName_bucketResolution__idx"
  ON "metric_rollups"("organizationId", "serviceName", "bucketResolution", "bucketStart" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "metric_rollups_organizationId_seriesHash_bucketResolution_b_key"
  ON "metric_rollups"("organizationId", "seriesHash", "bucketResolution", "bucketStart");

-- ============================================================================
-- 3. Create Missing Tables
-- ============================================================================
CREATE TABLE IF NOT EXISTS "push_subscriptions" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "deviceLabel" TEXT,
    "userAgent" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "push_preferences" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "severities" "IncidentSeverity"[] DEFAULT ARRAY['SEV1', 'SEV2']::"IncidentSeverity"[],
    "quietHours" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "push_preferences_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "deploy_gate_policies" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "serviceGroupId" TEXT,
    "environment" "Environment",
    "name" TEXT NOT NULL DEFAULT 'Default Deploy Gate Policy',
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "minErrorBudgetPercent" DOUBLE PRECISION NOT NULL DEFAULT 10.0,
    "maxBurnRate" DOUBLE PRECISION NOT NULL DEFAULT 6.0,
    "maxChangeFailureRatePercent" DOUBLE PRECISION NOT NULL DEFAULT 25.0,
    "cfrWindowDays" INTEGER NOT NULL DEFAULT 14,
    "cfrMinDeployments" INTEGER NOT NULL DEFAULT 1,
    "reasonActions" JSONB NOT NULL DEFAULT '{}',
    "overrideRoles" TEXT[] DEFAULT ARRAY['OWNER', 'ADMIN']::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deploy_gate_policies_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "deploy_gate_overrides" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "environment" "Environment" NOT NULL DEFAULT 'prod',
    "reason" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdByEmail" TEXT,
    "createdByRole" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deploy_gate_overrides_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "deploy_gate_decisions" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "serviceName" TEXT NOT NULL,
    "environment" "Environment" NOT NULL DEFAULT 'prod',
    "decision" TEXT NOT NULL,
    "rawDecision" TEXT NOT NULL,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "overridden" BOOLEAN NOT NULL DEFAULT false,
    "overrideId" TEXT,
    "policyId" TEXT,
    "reasons" JSONB NOT NULL DEFAULT '[]',
    "metrics" JSONB,
    "signature" TEXT NOT NULL,
    "signatureExpiresAt" TIMESTAMP(3) NOT NULL,
    "proofPayload" JSONB NOT NULL,
    "actorType" TEXT NOT NULL DEFAULT 'API',
    "actorId" TEXT,
    "deploymentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deploy_gate_decisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "customers" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'STANDARD',
    "externalId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "customer_services" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "incident_customer_impacts" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerTier" TEXT NOT NULL,
    "impactScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "matchedServices" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "durationMinutes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incident_customer_impacts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "runbooks" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "markdownBody" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "serviceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "serviceGroupIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "alertRuleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "errorSignatures" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ownerId" TEXT,
    "status" "RunbookStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "templateCategory" TEXT,
    "aiDrafted" BOOLEAN NOT NULL DEFAULT false,
    "aiReviewed" BOOLEAN NOT NULL DEFAULT false,
    "aiDraftSourcePostmortemIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "publishedBy" TEXT,
    "publishedAt" TIMESTAMP(3),
    "lastVerifiedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "staleAfterDays" INTEGER NOT NULL DEFAULT 90,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "runbooks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "runbook_steps" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "runbookId" TEXT NOT NULL,
    "stepKey" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" "RunbookStepType" NOT NULL DEFAULT 'MANUAL',
    "config" JSONB NOT NULL DEFAULT '{}',
    "required" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "runbook_steps_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "runbook_versions" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "runbookId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "markdownBody" TEXT NOT NULL DEFAULT '',
    "stepsSnapshot" JSONB NOT NULL DEFAULT '[]',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "serviceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "serviceGroupIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "alertRuleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "errorSignatures" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "RunbookStatus" NOT NULL DEFAULT 'DRAFT',
    "changedBy" TEXT,
    "changeNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "runbook_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "runbook_sessions" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "runbookId" TEXT NOT NULL,
    "runbookVersion" INTEGER NOT NULL DEFAULT 1,
    "incidentId" TEXT NOT NULL,
    "responderId" TEXT,
    "status" "RunbookSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "stepStates" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "outcome" "RunbookOutcome",
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "durationSeconds" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "runbook_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "runbook_action_approvals" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "runbookId" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "status" "RunbookApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "requestedBy" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestReason" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "result" JSONB,
    "executedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "runbook_action_approvals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "browser_monitors" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "targetUrl" TEXT NOT NULL,
    "status" "ServiceStatus" NOT NULL DEFAULT 'ACTIVE',
    "interval" INTEGER NOT NULL DEFAULT 300,
    "timeout" INTEGER NOT NULL DEFAULT 45000,
    "regions" JSONB NOT NULL DEFAULT '["us-east-1"]',
    "quorumCount" INTEGER NOT NULL DEFAULT 1,
    "failureThreshold" INTEGER NOT NULL DEFAULT 3,
    "successThreshold" INTEGER NOT NULL DEFAULT 2,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "consecutiveSuccesses" INTEGER NOT NULL DEFAULT 0,
    "criticality" TEXT NOT NULL DEFAULT 'HIGH',
    "steps" JSONB NOT NULL,
    "variables" JSONB,
    "secretRefs" JSONB,
    "limits" JSONB,
    "webVitalsBudget" JSONB,
    "screenshotOnSuccess" BOOLEAN NOT NULL DEFAULT false,
    "viewport" JSONB,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "browser_monitors_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "browser_runs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "browserMonitorId" TEXT NOT NULL,
    "region" TEXT NOT NULL DEFAULT 'us-east-1',
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "failingStep" INTEGER,
    "failingStepName" TEXT,
    "errorMessage" TEXT,
    "totalDurationMs" INTEGER NOT NULL DEFAULT 0,
    "navigationsCount" INTEGER NOT NULL DEFAULT 0,
    "requestsCount" INTEGER NOT NULL DEFAULT 0,
    "webVitals" JSONB,
    "consoleErrors" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "browser_runs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "browser_step_results" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "stepIndex" INTEGER NOT NULL,
    "stepName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "selector" TEXT,
    "expectedText" TEXT,
    "actualText" TEXT,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "isSuccess" BOOLEAN NOT NULL DEFAULT true,
    "errorMessage" TEXT,
    "screenshotArtifactId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "browser_step_results_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "browser_artifacts" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "browserMonitorId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "stepIndex" INTEGER,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "sha256" TEXT,
    "containsSensitiveWarning" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "browser_artifacts_pkey" PRIMARY KEY ("id")
);

-- ============================================================================
-- 4. Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS "push_subscriptions_organizationId_userId_isActive_idx" ON "push_subscriptions"("organizationId", "userId", "isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "push_subscriptions_organizationId_userId_endpoint_key" ON "push_subscriptions"("organizationId", "userId", "endpoint");

CREATE INDEX IF NOT EXISTS "push_preferences_organizationId_idx" ON "push_preferences"("organizationId");
CREATE UNIQUE INDEX IF NOT EXISTS "push_preferences_organizationId_userId_key" ON "push_preferences"("organizationId", "userId");

CREATE INDEX IF NOT EXISTS "deploy_gate_policies_organizationId_idx" ON "deploy_gate_policies"("organizationId");
CREATE INDEX IF NOT EXISTS "deploy_gate_policies_organizationId_serviceId_idx" ON "deploy_gate_policies"("organizationId", "serviceId");
CREATE INDEX IF NOT EXISTS "deploy_gate_policies_organizationId_serviceGroupId_idx" ON "deploy_gate_policies"("organizationId", "serviceGroupId");

CREATE INDEX IF NOT EXISTS "deploy_gate_overrides_organizationId_serviceId_environment_idx" ON "deploy_gate_overrides"("organizationId", "serviceId", "environment");
CREATE INDEX IF NOT EXISTS "deploy_gate_overrides_organizationId_expiresAt_idx" ON "deploy_gate_overrides"("organizationId", "expiresAt");

CREATE INDEX IF NOT EXISTS "deploy_gate_decisions_organizationId_createdAt_idx" ON "deploy_gate_decisions"("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "deploy_gate_decisions_organizationId_serviceId_environment_idx" ON "deploy_gate_decisions"("organizationId", "serviceId", "environment");
CREATE INDEX IF NOT EXISTS "deploy_gate_decisions_deploymentId_idx" ON "deploy_gate_decisions"("deploymentId");

CREATE INDEX IF NOT EXISTS "customers_organizationId_idx" ON "customers"("organizationId");
CREATE INDEX IF NOT EXISTS "customers_organizationId_tier_idx" ON "customers"("organizationId", "tier");
CREATE UNIQUE INDEX IF NOT EXISTS "customers_organizationId_externalId_key" ON "customers"("organizationId", "externalId");

CREATE INDEX IF NOT EXISTS "customer_services_organizationId_idx" ON "customer_services"("organizationId");
CREATE INDEX IF NOT EXISTS "customer_services_customerId_idx" ON "customer_services"("customerId");
CREATE INDEX IF NOT EXISTS "customer_services_serviceId_idx" ON "customer_services"("serviceId");
CREATE UNIQUE INDEX IF NOT EXISTS "customer_services_customerId_serviceId_key" ON "customer_services"("customerId", "serviceId");

CREATE INDEX IF NOT EXISTS "incident_customer_impacts_organizationId_startedAt_idx" ON "incident_customer_impacts"("organizationId", "startedAt");
CREATE INDEX IF NOT EXISTS "incident_customer_impacts_organizationId_customerId_idx" ON "incident_customer_impacts"("organizationId", "customerId");
CREATE INDEX IF NOT EXISTS "incident_customer_impacts_incidentId_idx" ON "incident_customer_impacts"("incidentId");
CREATE UNIQUE INDEX IF NOT EXISTS "incident_customer_impacts_incidentId_customerId_key" ON "incident_customer_impacts"("incidentId", "customerId");

CREATE INDEX IF NOT EXISTS "runbooks_organizationId_status_idx" ON "runbooks"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "runbooks_organizationId_isTemplate_idx" ON "runbooks"("organizationId", "isTemplate");

CREATE INDEX IF NOT EXISTS "runbook_steps_organizationId_idx" ON "runbook_steps"("organizationId");
CREATE INDEX IF NOT EXISTS "runbook_steps_runbookId_orderIndex_idx" ON "runbook_steps"("runbookId", "orderIndex");
CREATE UNIQUE INDEX IF NOT EXISTS "runbook_steps_runbookId_stepKey_key" ON "runbook_steps"("runbookId", "stepKey");

CREATE INDEX IF NOT EXISTS "runbook_versions_organizationId_runbookId_idx" ON "runbook_versions"("organizationId", "runbookId");
CREATE UNIQUE INDEX IF NOT EXISTS "runbook_versions_runbookId_version_key" ON "runbook_versions"("runbookId", "version");

CREATE INDEX IF NOT EXISTS "runbook_sessions_organizationId_incidentId_idx" ON "runbook_sessions"("organizationId", "incidentId");
CREATE INDEX IF NOT EXISTS "runbook_sessions_organizationId_runbookId_idx" ON "runbook_sessions"("organizationId", "runbookId");
CREATE INDEX IF NOT EXISTS "runbook_sessions_organizationId_status_idx" ON "runbook_sessions"("organizationId", "status");

CREATE INDEX IF NOT EXISTS "runbook_action_approvals_organizationId_sessionId_idx" ON "runbook_action_approvals"("organizationId", "sessionId");
CREATE INDEX IF NOT EXISTS "runbook_action_approvals_organizationId_status_idx" ON "runbook_action_approvals"("organizationId", "status");

CREATE INDEX IF NOT EXISTS "browser_monitors_organizationId_idx" ON "browser_monitors"("organizationId");
CREATE INDEX IF NOT EXISTS "browser_monitors_organizationId_status_idx" ON "browser_monitors"("organizationId", "status");

CREATE INDEX IF NOT EXISTS "browser_runs_organizationId_idx" ON "browser_runs"("organizationId");
CREATE INDEX IF NOT EXISTS "browser_runs_browserMonitorId_createdAt_idx" ON "browser_runs"("browserMonitorId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "browser_runs_organizationId_status_idx" ON "browser_runs"("organizationId", "status");

CREATE INDEX IF NOT EXISTS "browser_step_results_organizationId_idx" ON "browser_step_results"("organizationId");
CREATE INDEX IF NOT EXISTS "browser_step_results_runId_stepIndex_idx" ON "browser_step_results"("runId", "stepIndex");

CREATE INDEX IF NOT EXISTS "browser_artifacts_organizationId_idx" ON "browser_artifacts"("organizationId");
CREATE INDEX IF NOT EXISTS "browser_artifacts_runId_idx" ON "browser_artifacts"("runId");
CREATE INDEX IF NOT EXISTS "browser_artifacts_expiresAt_idx" ON "browser_artifacts"("expiresAt");

CREATE INDEX IF NOT EXISTS "incidents_browserMonitorId_idx" ON "incidents"("browserMonitorId");
CREATE INDEX IF NOT EXISTS "status_page_announcements_incidentId_idx" ON "status_page_announcements"("incidentId");

-- ============================================================================
-- 5. Foreign Keys
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'incidents_browserMonitorId_fkey') THEN
    ALTER TABLE "incidents" ADD CONSTRAINT "incidents_browserMonitorId_fkey"
      FOREIGN KEY ("browserMonitorId") REFERENCES "browser_monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'metric_rollups_organizationId_fkey') THEN
    ALTER TABLE "metric_rollups" ADD CONSTRAINT "metric_rollups_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'hosts_organizationId_fkey') THEN
    ALTER TABLE "hosts" ADD CONSTRAINT "hosts_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'host_service_mappings_organizationId_fkey') THEN
    ALTER TABLE "host_service_mappings" ADD CONSTRAINT "host_service_mappings_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'host_service_mappings_hostId_fkey') THEN
    ALTER TABLE "host_service_mappings" ADD CONSTRAINT "host_service_mappings_hostId_fkey"
      FOREIGN KEY ("hostId") REFERENCES "hosts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'host_service_mappings_serviceId_fkey') THEN
    ALTER TABLE "host_service_mappings" ADD CONSTRAINT "host_service_mappings_serviceId_fkey"
      FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_subscriptions_organizationId_fkey') THEN
    ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_subscriptions_userId_fkey') THEN
    ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_preferences_organizationId_fkey') THEN
    ALTER TABLE "push_preferences" ADD CONSTRAINT "push_preferences_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_preferences_userId_fkey') THEN
    ALTER TABLE "push_preferences" ADD CONSTRAINT "push_preferences_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deploy_gate_policies_organizationId_fkey') THEN
    ALTER TABLE "deploy_gate_policies" ADD CONSTRAINT "deploy_gate_policies_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deploy_gate_policies_serviceId_fkey') THEN
    ALTER TABLE "deploy_gate_policies" ADD CONSTRAINT "deploy_gate_policies_serviceId_fkey"
      FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deploy_gate_policies_serviceGroupId_fkey') THEN
    ALTER TABLE "deploy_gate_policies" ADD CONSTRAINT "deploy_gate_policies_serviceGroupId_fkey"
      FOREIGN KEY ("serviceGroupId") REFERENCES "service_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deploy_gate_overrides_organizationId_fkey') THEN
    ALTER TABLE "deploy_gate_overrides" ADD CONSTRAINT "deploy_gate_overrides_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deploy_gate_overrides_serviceId_fkey') THEN
    ALTER TABLE "deploy_gate_overrides" ADD CONSTRAINT "deploy_gate_overrides_serviceId_fkey"
      FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deploy_gate_decisions_organizationId_fkey') THEN
    ALTER TABLE "deploy_gate_decisions" ADD CONSTRAINT "deploy_gate_decisions_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deploy_gate_decisions_serviceId_fkey') THEN
    ALTER TABLE "deploy_gate_decisions" ADD CONSTRAINT "deploy_gate_decisions_serviceId_fkey"
      FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deploy_gate_decisions_deploymentId_fkey') THEN
    ALTER TABLE "deploy_gate_decisions" ADD CONSTRAINT "deploy_gate_decisions_deploymentId_fkey"
      FOREIGN KEY ("deploymentId") REFERENCES "deployments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customers_organizationId_fkey') THEN
    ALTER TABLE "customers" ADD CONSTRAINT "customers_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_services_organizationId_fkey') THEN
    ALTER TABLE "customer_services" ADD CONSTRAINT "customer_services_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_services_customerId_fkey') THEN
    ALTER TABLE "customer_services" ADD CONSTRAINT "customer_services_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_services_serviceId_fkey') THEN
    ALTER TABLE "customer_services" ADD CONSTRAINT "customer_services_serviceId_fkey"
      FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'incident_customer_impacts_organizationId_fkey') THEN
    ALTER TABLE "incident_customer_impacts" ADD CONSTRAINT "incident_customer_impacts_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'incident_customer_impacts_incidentId_fkey') THEN
    ALTER TABLE "incident_customer_impacts" ADD CONSTRAINT "incident_customer_impacts_incidentId_fkey"
      FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'incident_customer_impacts_customerId_fkey') THEN
    ALTER TABLE "incident_customer_impacts" ADD CONSTRAINT "incident_customer_impacts_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbooks_organizationId_fkey') THEN
    ALTER TABLE "runbooks" ADD CONSTRAINT "runbooks_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_steps_organizationId_fkey') THEN
    ALTER TABLE "runbook_steps" ADD CONSTRAINT "runbook_steps_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_steps_runbookId_fkey') THEN
    ALTER TABLE "runbook_steps" ADD CONSTRAINT "runbook_steps_runbookId_fkey"
      FOREIGN KEY ("runbookId") REFERENCES "runbooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_versions_organizationId_fkey') THEN
    ALTER TABLE "runbook_versions" ADD CONSTRAINT "runbook_versions_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_versions_runbookId_fkey') THEN
    ALTER TABLE "runbook_versions" ADD CONSTRAINT "runbook_versions_runbookId_fkey"
      FOREIGN KEY ("runbookId") REFERENCES "runbooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_sessions_organizationId_fkey') THEN
    ALTER TABLE "runbook_sessions" ADD CONSTRAINT "runbook_sessions_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_sessions_runbookId_fkey') THEN
    ALTER TABLE "runbook_sessions" ADD CONSTRAINT "runbook_sessions_runbookId_fkey"
      FOREIGN KEY ("runbookId") REFERENCES "runbooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_sessions_incidentId_fkey') THEN
    ALTER TABLE "runbook_sessions" ADD CONSTRAINT "runbook_sessions_incidentId_fkey"
      FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_action_approvals_organizationId_fkey') THEN
    ALTER TABLE "runbook_action_approvals" ADD CONSTRAINT "runbook_action_approvals_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_action_approvals_sessionId_fkey') THEN
    ALTER TABLE "runbook_action_approvals" ADD CONSTRAINT "runbook_action_approvals_sessionId_fkey"
      FOREIGN KEY ("sessionId") REFERENCES "runbook_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_action_approvals_runbookId_fkey') THEN
    ALTER TABLE "runbook_action_approvals" ADD CONSTRAINT "runbook_action_approvals_runbookId_fkey"
      FOREIGN KEY ("runbookId") REFERENCES "runbooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runbook_action_approvals_stepId_fkey') THEN
    ALTER TABLE "runbook_action_approvals" ADD CONSTRAINT "runbook_action_approvals_stepId_fkey"
      FOREIGN KEY ("stepId") REFERENCES "runbook_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'browser_monitors_organizationId_fkey') THEN
    ALTER TABLE "browser_monitors" ADD CONSTRAINT "browser_monitors_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'browser_runs_organizationId_fkey') THEN
    ALTER TABLE "browser_runs" ADD CONSTRAINT "browser_runs_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'browser_runs_browserMonitorId_fkey') THEN
    ALTER TABLE "browser_runs" ADD CONSTRAINT "browser_runs_browserMonitorId_fkey"
      FOREIGN KEY ("browserMonitorId") REFERENCES "browser_monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'browser_step_results_organizationId_fkey') THEN
    ALTER TABLE "browser_step_results" ADD CONSTRAINT "browser_step_results_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'browser_step_results_runId_fkey') THEN
    ALTER TABLE "browser_step_results" ADD CONSTRAINT "browser_step_results_runId_fkey"
      FOREIGN KEY ("runId") REFERENCES "browser_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'browser_artifacts_organizationId_fkey') THEN
    ALTER TABLE "browser_artifacts" ADD CONSTRAINT "browser_artifacts_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'browser_artifacts_browserMonitorId_fkey') THEN
    ALTER TABLE "browser_artifacts" ADD CONSTRAINT "browser_artifacts_browserMonitorId_fkey"
      FOREIGN KEY ("browserMonitorId") REFERENCES "browser_monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'browser_artifacts_runId_fkey') THEN
    ALTER TABLE "browser_artifacts" ADD CONSTRAINT "browser_artifacts_runId_fkey"
      FOREIGN KEY ("runId") REFERENCES "browser_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- ============================================================================
-- 6. Enable & Force RLS on 0005 + 0006 Tenant Tables and Transfer Ownership
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'metrics',
    'metric_rollups',
    'hosts',
    'host_service_mappings',
    'push_subscriptions',
    'push_preferences',
    'deploy_gate_policies',
    'deploy_gate_overrides',
    'deploy_gate_decisions',
    'customers',
    'customer_services',
    'incident_customer_impacts',
    'runbooks',
    'runbook_steps',
    'runbook_versions',
    'runbook_sessions',
    'runbook_action_approvals',
    'browser_monitors',
    'browser_runs',
    'browser_step_results',
    'browser_artifacts'
  ];
  rec RECORD;
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I FOR ALL USING ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id()) WITH CHECK ("organizationId" IS NOT NULL AND "organizationId"::text = current_tenant_org_id());',
      tbl
    );
  END LOOP;

  IF (SELECT usesuper FROM pg_user WHERE usename = current_user) THEN
    ALTER FUNCTION create_monthly_partition(TEXT, TIMESTAMPTZ) OWNER TO apiwatch_migrator;
    ALTER FUNCTION drop_expired_monthly_partitions(TEXT, INT) OWNER TO apiwatch_migrator;

    FOR rec IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
      EXECUTE format('ALTER TABLE public.%I OWNER TO apiwatch_migrator;', rec.tablename);
    END LOOP;
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO apiwatch_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO apiwatch_readonly;
GRANT EXECUTE ON FUNCTION create_monthly_partition(TEXT, TIMESTAMPTZ) TO apiwatch_app;
GRANT EXECUTE ON FUNCTION drop_expired_monthly_partitions(TEXT, INT) TO apiwatch_app;
