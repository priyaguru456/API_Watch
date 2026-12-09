-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'ADMIN', 'ENGINEER', 'VIEWER');

-- CreateEnum
CREATE TYPE "MonitorType" AS ENUM ('HTTP', 'HTTPS', 'TCP', 'PING', 'DNS');

-- CreateEnum
CREATE TYPE "MonitorStatus" AS ENUM ('ACTIVE', 'PAUSED', 'DEGRADED', 'DOWN');

-- CreateEnum
CREATE TYPE "HttpMethod" AS ENUM ('GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS');

-- CreateEnum
CREATE TYPE "AlertChannelType" AS ENUM ('EMAIL', 'SLACK', 'DISCORD', 'TEAMS', 'WEBHOOK');

-- CreateEnum
CREATE TYPE "EscalationTargetType" AS ENUM ('USER', 'SCHEDULE', 'CHANNEL');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED', 'SUPPRESSED');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'DETECTED', 'ACKNOWLEDGED', 'INVESTIGATING', 'IDENTIFIED', 'MITIGATING', 'MONITORING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "IncidentSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'SEV1', 'SEV2', 'SEV3', 'SEV4');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "Environment" AS ENUM ('dev', 'test', 'staging', 'prod', 'preview');

-- CreateEnum
CREATE TYPE "AuthType" AS ENUM ('none', 'apiKey', 'bearer', 'basic', 'oauth2', 'custom');

-- CreateEnum
CREATE TYPE "Criticality" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ServiceStatus" AS ENUM ('ACTIVE', 'OPERATIONAL', 'PAUSED', 'DEGRADED', 'DOWN');

-- CreateEnum
CREATE TYPE "DeploymentStatus" AS ENUM ('STARTED', 'SUCCEEDED', 'FAILED', 'ROLLED_BACK');

-- CreateEnum
CREATE TYPE "DeploymentSource" AS ENUM ('GITHUB', 'GITLAB', 'JENKINS', 'VERCEL', 'MANUAL', 'API');

-- CreateEnum
CREATE TYPE "DependencyType" AS ENUM ('SYNC', 'ASYNC', 'DATABASE', 'EXTERNAL');

-- CreateEnum
CREATE TYPE "DependencyStrength" AS ENUM ('HARD', 'SOFT');

-- CreateEnum
CREATE TYPE "DependencySource" AS ENUM ('MANUAL', 'IMPORT', 'TRACE');

-- CreateEnum
CREATE TYPE "ManagedBy" AS ENUM ('UI', 'CODE');

-- CreateEnum
CREATE TYPE "DashboardVisibility" AS ENUM ('PRIVATE', 'TEAM', 'ORG');

-- CreateEnum
CREATE TYPE "PostmortemStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ActionItemPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ActionItemStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'WONT_DO');

-- CreateEnum
CREATE TYPE "ReviewerStatus" AS ENUM ('PENDING', 'APPROVED', 'CHANGES_REQUESTED');

-- CreateTable
CREATE TABLE "organizations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "aiOptIn" BOOLEAN NOT NULL DEFAULT false,
    "aiMonthlyTokenBudget" INTEGER NOT NULL DEFAULT 500000,
    "plan" TEXT NOT NULL DEFAULT 'free',
    "planCode" TEXT NOT NULL DEFAULT 'FREE',
    "trialPlanCode" TEXT,
    "trialEndsAt" TIMESTAMP(3),
    "gracePeriodEndsAt" TIMESTAMP(3),
    "suspendedAt" TIMESTAMP(3),
    "suspendedReason" TEXT,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "legalHoldReason" TEXT,
    "legalHoldSetAt" TIMESTAMP(3),
    "legalHoldSetBy" TEXT,
    "require2FA" BOOLEAN NOT NULL DEFAULT false,
    "ipAllowlist" JSONB,
    "enforceIpAllowlistForWeb" BOOLEAN NOT NULL DEFAULT true,
    "enforceIpAllowlistForApiKeys" BOOLEAN NOT NULL DEFAULT true,
    "passwordMinLength" INTEGER NOT NULL DEFAULT 12,
    "apiKeyMaxAgeDays" INTEGER,
    "apiKeyRotationReminderDays" INTEGER NOT NULL DEFAULT 14,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "emailVerifyToken" TEXT,
    "emailVerifyExpiresAt" TIMESTAMP(3),
    "passwordResetToken" TEXT,
    "passwordResetExpiresAt" TIMESTAMP(3),
    "totpSecret" TEXT,
    "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "isPlatformAdmin" BOOLEAN NOT NULL DEFAULT false,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "pseudonymousId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_roles" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "permissions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "custom_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "MembershipRole" NOT NULL DEFAULT 'VIEWER',
    "customRoleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "MembershipRole" NOT NULL DEFAULT 'VIEWER',
    "customRoleId" TEXT,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "invitedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "scopes" JSONB NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monitors" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "type" "MonitorType" NOT NULL DEFAULT 'HTTP',
    "method" "HttpMethod" NOT NULL DEFAULT 'GET',
    "intervalSeconds" INTEGER NOT NULL DEFAULT 60,
    "timeoutSeconds" INTEGER NOT NULL DEFAULT 30,
    "headers" JSONB,
    "body" JSONB,
    "assertionConfig" JSONB,
    "status" "MonitorStatus" NOT NULL DEFAULT 'ACTIVE',
    "encryptedAuth" TEXT,
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_groups" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "managedBy" "ManagedBy" NOT NULL DEFAULT 'UI',
    "syncKey" TEXT,
    "sourceRepo" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "syncHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceGroupId" TEXT,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "method" "HttpMethod" NOT NULL DEFAULT 'GET',
    "headers" JSONB,
    "query" JSONB,
    "body" JSONB,
    "authType" "AuthType" NOT NULL DEFAULT 'none',
    "encryptedCredentials" TEXT,
    "expectedStatus" INTEGER NOT NULL DEFAULT 200,
    "timeout" INTEGER NOT NULL DEFAULT 30,
    "interval" INTEGER NOT NULL DEFAULT 60,
    "retries" INTEGER NOT NULL DEFAULT 0,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "owner" TEXT,
    "team" TEXT,
    "criticality" "Criticality" NOT NULL DEFAULT 'MEDIUM',
    "environment" "Environment" NOT NULL DEFAULT 'prod',
    "regions" TEXT[] DEFAULT ARRAY['us-east-1']::TEXT[],
    "status" "ServiceStatus" NOT NULL DEFAULT 'OPERATIONAL',
    "effectiveStatus" "ServiceStatus" NOT NULL DEFAULT 'OPERATIONAL',
    "propagationReason" JSONB,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "consecutiveSuccesses" INTEGER NOT NULL DEFAULT 0,
    "failureThreshold" INTEGER NOT NULL DEFAULT 3,
    "successThreshold" INTEGER NOT NULL DEFAULT 2,
    "quorumCount" INTEGER NOT NULL DEFAULT 1,
    "assertions" JSONB,
    "managedBy" "ManagedBy" NOT NULL DEFAULT 'UI',
    "syncKey" TEXT,
    "sourceRepo" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "syncHash" TEXT,
    "secretRefs" JSONB,
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

    CONSTRAINT "check_results_pkey" PRIMARY KEY ("id","checkedAt")
);

-- CreateTable
CREATE TABLE "incidents" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "monitorId" TEXT,
    "workflowId" TEXT,
    "status" "IncidentStatus" NOT NULL DEFAULT 'DETECTED',
    "severity" "IncidentSeverity" NOT NULL DEFAULT 'SEV2',
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "rootCause" TEXT,
    "assignedTo" TEXT,
    "mergedIntoId" TEXT,
    "metadata" JSONB,
    "impactedServices" JSONB,
    "impactCount" INTEGER NOT NULL DEFAULT 0,
    "probableOriginId" TEXT,
    "probableOriginReason" JSONB,
    "escalationPolicyId" TEXT,
    "incidentNumber" INTEGER,
    "currentEscalationStep" INTEGER NOT NULL DEFAULT 0,
    "lastEscalatedAt" TIMESTAMP(3),
    "ackToken" TEXT,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "mttdSeconds" INTEGER,
    "mttrSeconds" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_events" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "description" TEXT NOT NULL,
    "actorId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_comments" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "userId" TEXT,
    "content" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'WEB',
    "externalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incident_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_links" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "targetIncidentId" TEXT,
    "deploymentId" TEXT,
    "url" TEXT,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'RELATED',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "before" JSONB,
    "after" JSONB,
    "details" JSONB,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "prevHash" TEXT,
    "hash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_keys" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "encryptedKey" TEXT NOT NULL,
    "masterKeyId" TEXT NOT NULL DEFAULT 'v1',
    "algorithm" TEXT NOT NULL DEFAULT 'aes-256-gcm',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rotatedAt" TIMESTAMP(3),

    CONSTRAINT "organization_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_channels" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AlertChannelType" NOT NULL,
    "config" JSONB NOT NULL,
    "encryptedSecret" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alert_channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_rules" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "serviceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "environments" "Environment"[] DEFAULT ARRAY[]::"Environment"[],
    "severities" "IncidentSeverity"[] DEFAULT ARRAY[]::"IncidentSeverity"[],
    "team" TEXT,
    "channelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "escalationPolicyId" TEXT,
    "quietHours" JSONB,
    "warRoomEnabled" BOOLEAN NOT NULL DEFAULT false,
    "managedBy" "ManagedBy" NOT NULL DEFAULT 'UI',
    "syncKey" TEXT,
    "sourceRepo" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "syncHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escalation_policies" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "repeatCount" INTEGER NOT NULL DEFAULT 0,
    "managedBy" "ManagedBy" NOT NULL DEFAULT 'UI',
    "syncKey" TEXT,
    "sourceRepo" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "syncHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "escalation_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escalation_steps" (
    "id" TEXT NOT NULL,
    "escalationPolicyId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL DEFAULT 1,
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "targetType" "EscalationTargetType" NOT NULL DEFAULT 'CHANNEL',
    "targetId" TEXT NOT NULL,

    CONSTRAINT "escalation_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "on_call_schedules" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "rotations" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "on_call_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "on_call_overrides" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "on_call_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_windows" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "serviceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "suppressAlerts" BOOLEAN NOT NULL DEFAULT true,
    "repeatCron" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "maintenance_windows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_deliveries" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "channelId" TEXT,
    "channelType" "AlertChannelType" NOT NULL,
    "recipient" TEXT NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "errorDetails" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metric_aggregates" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "bucketResolution" TEXT NOT NULL,
    "bucketStart" TIMESTAMP(3) NOT NULL,
    "bucketEnd" TIMESTAMP(3) NOT NULL,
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
    "regions" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "metric_aggregates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "probe_regions" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "country" TEXT,
    "city" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "probe_regions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "probes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "regionCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ONLINE',
    "version" TEXT,
    "lastHeartbeat" TIMESTAMP(3),
    "metadata" JSONB,
    "tokenHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "probes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domain_verifications" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "serviceId" TEXT,
    "verificationMethod" TEXT NOT NULL DEFAULT 'DNS_TXT',
    "verificationToken" TEXT NOT NULL,
    "dnsTxtRecord" TEXT NOT NULL,
    "fileTokenPath" TEXT NOT NULL DEFAULT '/.well-known/apiwatch-token.txt',
    "fileTokenContent" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "verifiedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "domain_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_events" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "eventType" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "details" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "acknowledgedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflows" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceGroupId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "ServiceStatus" NOT NULL DEFAULT 'ACTIVE',
    "interval" INTEGER NOT NULL DEFAULT 300,
    "timeout" INTEGER NOT NULL DEFAULT 60000,
    "regions" JSONB,
    "steps" JSONB NOT NULL,
    "authConfig" JSONB,
    "variables" JSONB,
    "failureThreshold" INTEGER NOT NULL DEFAULT 3,
    "successThreshold" INTEGER NOT NULL DEFAULT 2,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "consecutiveSuccesses" INTEGER NOT NULL DEFAULT 0,
    "managedBy" "ManagedBy" NOT NULL DEFAULT 'UI',
    "syncKey" TEXT,
    "sourceRepo" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "syncHash" TEXT,
    "secretRefs" JSONB,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_runs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "region" TEXT NOT NULL DEFAULT 'us-east-1',
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "failingStep" INTEGER,
    "failingStepName" TEXT,
    "errorMessage" TEXT,
    "totalDurationMs" INTEGER NOT NULL DEFAULT 0,
    "extractedVariables" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "step_results" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "stepIndex" INTEGER NOT NULL,
    "stepName" TEXT NOT NULL,
    "httpMethod" TEXT NOT NULL DEFAULT 'GET',
    "url" TEXT NOT NULL,
    "statusCode" INTEGER,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "isSuccess" BOOLEAN NOT NULL DEFAULT true,
    "skipped" BOOLEAN NOT NULL DEFAULT false,
    "attemptCount" INTEGER NOT NULL DEFAULT 1,
    "assertionResults" JSONB,
    "extractedVariables" JSONB,
    "errorMessage" TEXT,
    "requestHeaders" JSONB,
    "responseHeaders" JSONB,
    "responseBody" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "step_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_collections" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "variables" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "studio_collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_requests" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "collectionId" TEXT,
    "name" TEXT NOT NULL,
    "method" "HttpMethod" NOT NULL DEFAULT 'GET',
    "url" TEXT NOT NULL,
    "headers" JSONB,
    "params" JSONB,
    "body" JSONB,
    "bodyType" TEXT NOT NULL DEFAULT 'none',
    "auth" JSONB,
    "assertions" JSONB,
    "variables" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "studio_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_environments" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "variables" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "studio_environments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_history" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requestId" TEXT,
    "method" "HttpMethod" NOT NULL DEFAULT 'GET',
    "url" TEXT NOT NULL,
    "headers" JSONB,
    "body" TEXT,
    "statusCode" INTEGER NOT NULL,
    "statusText" TEXT,
    "responseTimeMs" INTEGER NOT NULL,
    "responseSizeBytes" INTEGER NOT NULL DEFAULT 0,
    "responseHeaders" JSONB,
    "responseBody" TEXT,
    "assertionResults" JSONB,
    "isSuccess" BOOLEAN NOT NULL DEFAULT true,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "studio_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slos" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sliType" TEXT NOT NULL DEFAULT 'availability',
    "target" DOUBLE PRECISION NOT NULL DEFAULT 99.0,
    "latencyThresholdMs" INTEGER,
    "windowType" TEXT NOT NULL DEFAULT 'rolling',
    "windowDays" INTEGER NOT NULL DEFAULT 30,
    "managedBy" "ManagedBy" NOT NULL DEFAULT 'UI',
    "syncKey" TEXT,
    "sourceRepo" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "syncHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "slos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slo_burn_alerts" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sloId" TEXT NOT NULL,
    "burnRate" DOUBLE PRECISION NOT NULL,
    "longWindowMinutes" INTEGER NOT NULL,
    "shortWindowMinutes" INTEGER NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'FIRING',
    "errorBudgetConsumedPercent" DOUBLE PRECISION NOT NULL,
    "projectedBreachAt" TIMESTAMP(3),
    "details" JSONB,
    "firedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "slo_burn_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sla_reports" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "sloId" TEXT,
    "title" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "target" DOUBLE PRECISION NOT NULL,
    "attainedSli" DOUBLE PRECISION NOT NULL,
    "errorBudgetSpent" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL,
    "summary" JSONB,
    "evidenceHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sla_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "anomaly_events" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "metricName" TEXT NOT NULL DEFAULT 'latency',
    "hourOfWeek" INTEGER NOT NULL,
    "baselineValue" DOUBLE PRECISION NOT NULL,
    "observedValue" DOUBLE PRECISION NOT NULL,
    "percentageChange" DOUBLE PRECISION NOT NULL,
    "zScore" DOUBLE PRECISION NOT NULL,
    "deviationType" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
    "sampleSize" INTEGER NOT NULL,
    "sustainedPeriods" INTEGER NOT NULL DEFAULT 1,
    "evidence" JSONB NOT NULL,
    "feedback" TEXT,
    "feedbackAt" TIMESTAMP(3),
    "feedbackBy" TEXT,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "anomaly_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "anomaly_settings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sensitivity" TEXT NOT NULL DEFAULT 'medium',
    "minSampleSize" INTEGER NOT NULL DEFAULT 5,
    "sustainedPeriods" INTEGER NOT NULL DEFAULT 2,
    "zScoreThreshold" DOUBLE PRECISION NOT NULL DEFAULT 3.0,
    "latencyThresholdPercent" DOUBLE PRECISION NOT NULL DEFAULT 50.0,
    "ewmaAlpha" DOUBLE PRECISION NOT NULL DEFAULT 0.3,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "anomaly_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_pages" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "passwordHash" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "customDomain" TEXT,
    "domainVerified" BOOLEAN NOT NULL DEFAULT false,
    "domainVerifiedAt" TIMESTAMP(3),
    "domainVerificationToken" TEXT,
    "branding" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "status_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_page_component_groups" (
    "id" TEXT NOT NULL,
    "statusPageId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "status_page_component_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_page_components" (
    "id" TEXT NOT NULL,
    "statusPageId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "groupId" TEXT,
    "serviceId" TEXT,
    "workflowId" TEXT,
    "serviceGroupId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPERATIONAL',
    "isManual" BOOLEAN NOT NULL DEFAULT false,
    "showUptime" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "managedBy" "ManagedBy" NOT NULL DEFAULT 'UI',
    "syncKey" TEXT,
    "sourceRepo" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "syncHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "status_page_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_page_announcements" (
    "id" TEXT NOT NULL,
    "statusPageId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'INCIDENT',
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'INVESTIGATING',
    "severity" TEXT NOT NULL DEFAULT 'MINOR',
    "scheduledStart" TIMESTAMP(3),
    "scheduledEnd" TIMESTAMP(3),
    "affectedComponentIds" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "status_page_announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_page_announcement_updates" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "status_page_announcement_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_page_subscribers" (
    "id" TEXT NOT NULL,
    "statusPageId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'EMAIL',
    "destination" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verificationToken" TEXT NOT NULL,
    "unsubscribeToken" TEXT,
    "webhookSecret" TEXT,
    "componentIds" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "status_page_subscribers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "uptime_daily" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "workflowId" TEXT,
    "serviceGroupId" TEXT,
    "date" TEXT NOT NULL,
    "totalChecks" INTEGER NOT NULL DEFAULT 0,
    "failedChecks" INTEGER NOT NULL DEFAULT 0,
    "uptimePercentage" DOUBLE PRECISION NOT NULL DEFAULT 100.0,
    "downtimeMinutes" INTEGER NOT NULL DEFAULT 0,
    "incidentCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "uptime_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_dependencies" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fromServiceId" TEXT NOT NULL,
    "toServiceId" TEXT NOT NULL,
    "type" "DependencyType" NOT NULL DEFAULT 'SYNC',
    "strength" "DependencyStrength" NOT NULL DEFAULT 'HARD',
    "source" "DependencySource" NOT NULL DEFAULT 'MANUAL',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_dependencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_status_history" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "ownStatus" "ServiceStatus" NOT NULL,
    "effectiveStatus" "ServiceStatus" NOT NULL,
    "propagationReason" JSONB,
    "incidentId" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deployments" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "environment" "Environment" NOT NULL DEFAULT 'prod',
    "version" TEXT NOT NULL,
    "commitSha" TEXT,
    "branch" TEXT,
    "author" TEXT,
    "status" "DeploymentStatus" NOT NULL DEFAULT 'STARTED',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "commitTimestamp" TIMESTAMP(3),
    "source" "DeploymentSource" NOT NULL DEFAULT 'API',
    "url" TEXT,
    "project" TEXT,
    "deliveryId" TEXT,
    "isRollback" BOOLEAN NOT NULL DEFAULT false,
    "rollbackReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deployments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deployment_mappings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "source" "DeploymentSource",
    "pattern" TEXT NOT NULL,
    "serviceId" TEXT,
    "serviceGroupId" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "environment" "Environment",
    "priority" INTEGER NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deployment_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_keys" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" "DeploymentSource" NOT NULL,
    "encryptedSecret" TEXT NOT NULL,
    "secretPrefix" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deployment_freezes" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "environment" "Environment",
    "serviceId" TEXT,
    "isFrozen" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdBy" TEXT,
    "expiresAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deployment_freezes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingest_api_keys" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "environment" "Environment" NOT NULL DEFAULT 'prod',
    "scopes" JSONB NOT NULL DEFAULT '["logs:write", "traces:write"]',
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ingest_api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telemetry_quota_usage" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "eventsCount" INTEGER NOT NULL DEFAULT 0,
    "bytesCount" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "telemetry_quota_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

    CONSTRAINT "logs_pkey" PRIMARY KEY ("id","ts")
);

-- CreateTable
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

    CONSTRAINT "spans_pkey" PRIMARY KEY ("id","startTs")
);

-- CreateTable
CREATE TABLE "saved_telemetry_searches" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'logs',
    "query" TEXT NOT NULL,
    "filters" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saved_telemetry_searches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scrubbing_rules" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pattern" TEXT NOT NULL,
    "replacement" TEXT NOT NULL DEFAULT '[REDACTED]',
    "target" TEXT NOT NULL DEFAULT 'all',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scrubbing_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_logs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "incidentId" TEXT,
    "feature" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "estimatedCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cached" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_cache_entries" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "incidentId" TEXT,
    "feature" TEXT NOT NULL,
    "evidenceHash" TEXT NOT NULL,
    "responseJson" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_cache_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_tool_audit_logs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "incidentId" TEXT,
    "toolName" TEXT NOT NULL,
    "argsSummary" JSONB,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_tool_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_action_approvals" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "actionText" TEXT NOT NULL,
    "rationale" TEXT,
    "risk" TEXT NOT NULL DEFAULT 'HIGH',
    "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "requestedBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "executed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_action_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domain_outbox_events" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "causeChainId" TEXT,
    "causeDepth" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "domain_outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "trigger" JSONB NOT NULL,
    "conditions" JSONB,
    "actions" JSONB NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "ownerId" TEXT NOT NULL,
    "recipeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "automations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_versions" (
    "id" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "trigger" JSONB NOT NULL,
    "conditions" JSONB,
    "actions" JSONB NOT NULL,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "changedBy" TEXT NOT NULL,
    "changeNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_executions" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "automationVersion" INTEGER NOT NULL DEFAULT 1,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "eventPayload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "isDryRun" BOOLEAN NOT NULL DEFAULT false,
    "causeChainId" TEXT,
    "causeDepth" INTEGER NOT NULL DEFAULT 0,
    "parentExecutionId" TEXT,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_executions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_logs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "actionIndex" INTEGER NOT NULL,
    "actionId" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "input" JSONB,
    "output" JSONB,
    "error" TEXT,
    "explanation" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "action_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_approvals" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "actionLogId" TEXT,
    "actionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "prompt" TEXT NOT NULL,
    "fallbackAction" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "automation_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "responseHeaders" JSONB,
    "responseBody" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_endpoints" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "description" TEXT,
    "eventTypes" JSONB NOT NULL,
    "primarySecret" TEXT NOT NULL,
    "secondarySecret" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "disabledReason" TEXT,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastSuccessAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "webhook_endpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "endpointId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextRetryAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "responseStatus" INTEGER,
    "requestSummary" JSONB,
    "responseSummary" JSONB,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CONNECTED',
    "config" JSONB NOT NULL DEFAULT '{}',
    "encryptedTokens" TEXT,
    "lastEventAt" TIMESTAMP(3),
    "lastHealthCheckAt" TIMESTAMP(3),
    "healthStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "healthMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_schedules" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "scopeType" TEXT NOT NULL DEFAULT 'ORG',
    "scopeId" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "recipients" JSONB NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'PDF',
    "retentionDays" INTEGER NOT NULL DEFAULT 90,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "nextRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "report_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_runs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scheduleId" TEXT,
    "reportType" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "scopeType" TEXT NOT NULL,
    "scopeId" TEXT,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'JSON',
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "data" JSONB NOT NULL,
    "htmlContent" TEXT,
    "deliveredTo" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_secrets" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "encryptedValue" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "org_secrets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboards" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "ownerId" TEXT NOT NULL,
    "team" TEXT,
    "visibility" "DashboardVisibility" NOT NULL DEFAULT 'PRIVATE',
    "layout" JSONB NOT NULL DEFAULT '[]',
    "variables" JSONB NOT NULL DEFAULT '{}',
    "timeRange" TEXT NOT NULL DEFAULT '24h',
    "refreshInterval" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dashboards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboard_versions" (
    "id" TEXT NOT NULL,
    "dashboardId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    "variables" JSONB NOT NULL,
    "timeRange" TEXT NOT NULL,
    "createdById" TEXT,
    "changeNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dashboard_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboard_share_tokens" (
    "id" TEXT NOT NULL,
    "dashboardId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "label" TEXT,
    "createdById" TEXT,
    "allowedScopes" JSONB NOT NULL DEFAULT '["monitors:read","services:read","incidents:read","deployments:read"]',
    "expiresAt" TIMESTAMP(3),
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "lastAccessedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dashboard_share_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'SYSTEM',
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "link" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_mute_rules" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT,
    "serviceId" TEXT,
    "severity" TEXT,
    "mutedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_mute_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_preferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'dark',
    "density" TEXT NOT NULL DEFAULT 'comfortable',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "defaultTimeRange" TEXT NOT NULL DEFAULT '24h',
    "reducedMotion" TEXT NOT NULL DEFAULT 'system',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slack_user_mappings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "slackTeamId" TEXT NOT NULL,
    "slackUserId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "slack_user_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_slack_threads" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "integrationId" TEXT,
    "channelId" TEXT NOT NULL,
    "messageTs" TEXT NOT NULL,
    "threadTs" TEXT NOT NULL,
    "warRoomChannelId" TEXT,
    "warRoomArchived" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incident_slack_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postmortems" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT,
    "title" TEXT NOT NULL,
    "status" "PostmortemStatus" NOT NULL DEFAULT 'DRAFT',
    "severity" TEXT,
    "summary" TEXT NOT NULL DEFAULT '',
    "impact" TEXT NOT NULL DEFAULT '',
    "timeline" JSONB NOT NULL DEFAULT '[]',
    "rootCauseFiveWhys" JSONB NOT NULL DEFAULT '[]',
    "contributingFactors" JSONB NOT NULL DEFAULT '[]',
    "detectionAnalysis" TEXT NOT NULL DEFAULT '',
    "whatWentWell" JSONB NOT NULL DEFAULT '[]',
    "whatWentPoorly" JSONB NOT NULL DEFAULT '[]',
    "lessons" JSONB NOT NULL DEFAULT '[]',
    "aiDrafted" BOOLEAN NOT NULL DEFAULT false,
    "aiDraftNotice" TEXT,
    "aiEvidenceRefs" JSONB NOT NULL DEFAULT '[]',
    "publicEnabled" BOOLEAN NOT NULL DEFAULT false,
    "publicApproved" BOOLEAN NOT NULL DEFAULT false,
    "publicApprovedBy" TEXT,
    "publicApprovedAt" TIMESTAMP(3),
    "statusPageId" TEXT,
    "publicTitle" TEXT,
    "publicSummary" TEXT,
    "publicImpact" TEXT,
    "publicTimeline" JSONB,
    "publicLessons" JSONB,
    "publishedAt" TIMESTAMP(3),
    "publishedBy" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "postmortems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postmortem_incidents" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postmortemId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "postmortem_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postmortem_action_items" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postmortemId" TEXT,
    "serviceId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "ownerId" TEXT,
    "ownerName" TEXT,
    "ownerEmail" TEXT,
    "team" TEXT NOT NULL DEFAULT 'platform',
    "dueDate" TIMESTAMP(3),
    "priority" "ActionItemPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "ActionItemStatus" NOT NULL DEFAULT 'OPEN',
    "externalTicketLink" TEXT,
    "notifiedAt" TIMESTAMP(3),
    "lastReminderAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "postmortem_action_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postmortem_reviewers" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postmortemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userName" TEXT,
    "userEmail" TEXT,
    "status" "ReviewerStatus" NOT NULL DEFAULT 'PENDING',
    "decisionNote" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "postmortem_reviewers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postmortem_comments" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postmortemId" TEXT NOT NULL,
    "authorId" TEXT,
    "authorName" TEXT,
    "section" TEXT NOT NULL DEFAULT 'general',
    "body" TEXT NOT NULL,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "postmortem_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_reliability_snapshots" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "grade" TEXT NOT NULL,
    "sloComplianceScore" DOUBLE PRECISION NOT NULL,
    "incidentFrequencyScore" DOUBLE PRECISION NOT NULL,
    "mttrScore" DOUBLE PRECISION NOT NULL,
    "errorBudgetBurnScore" DOUBLE PRECISION NOT NULL,
    "openCriticalActionsScore" DOUBLE PRECISION NOT NULL,
    "factors" JSONB NOT NULL DEFAULT '{}',
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_reliability_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_digest_runs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "improvements" JSONB NOT NULL DEFAULT '[]',
    "regressions" JSONB NOT NULL DEFAULT '[]',
    "focusAreas" JSONB NOT NULL DEFAULT '[]',
    "emailSentCount" INTEGER NOT NULL DEFAULT 0,
    "slackSentCount" INTEGER NOT NULL DEFAULT 0,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weekly_digest_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "maxServices" INTEGER NOT NULL DEFAULT 10,
    "minIntervalSeconds" INTEGER NOT NULL DEFAULT 60,
    "maxRegions" INTEGER NOT NULL DEFAULT 2,
    "maxWorkflows" INTEGER NOT NULL DEFAULT 2,
    "maxStatusPages" INTEGER NOT NULL DEFAULT 1,
    "maxMembers" INTEGER NOT NULL DEFAULT 3,
    "retentionDays" JSONB NOT NULL DEFAULT '{"checks":7,"logs":7,"traces":7,"metrics":30,"audit":30}',
    "ingestBytesPerMonth" BIGINT NOT NULL DEFAULT 1073741824,
    "aiTokensPerMonth" INTEGER NOT NULL DEFAULT 100000,
    "apiRateLimitPerMin" INTEGER NOT NULL DEFAULT 60,
    "customDomains" BOOLEAN NOT NULL DEFAULT false,
    "maxCustomDomains" INTEGER NOT NULL DEFAULT 0,
    "ssoEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_entitlement_overrides" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "entitlementKey" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "reason" TEXT,
    "createdBy" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "org_entitlement_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_daily" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "checksExecuted" BIGINT NOT NULL DEFAULT 0,
    "notificationsSent" BIGINT NOT NULL DEFAULT 0,
    "ingestBytes" BIGINT NOT NULL DEFAULT 0,
    "aiTokens" BIGINT NOT NULL DEFAULT 0,
    "apiCalls" BIGINT NOT NULL DEFAULT 0,
    "reportGenerations" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usage_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_flush_ledger" (
    "id" TEXT NOT NULL,
    "flushKey" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "deltas" JSONB NOT NULL DEFAULT '{}',
    "flushedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usage_flush_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flags" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "rolloutPercentage" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flag_overrides" (
    "id" TEXT NOT NULL,
    "flagId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feature_flag_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_export_jobs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requestedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "format" TEXT NOT NULL DEFAULT 'zip',
    "fileName" TEXT,
    "sizeBytes" INTEGER,
    "downloadToken" TEXT,
    "expiresAt" TIMESTAMP(3),
    "downloadedAt" TIMESTAMP(3),
    "error" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "org_export_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_deletion_requests" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requestedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "confirmationTokenHash" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "graceEndsAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "purgedAt" TIMESTAMP(3),
    "noticesSent" JSONB NOT NULL DEFAULT '[]',
    "verificationReport" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "org_deletion_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retention_policies" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "checkResultsDays" INTEGER NOT NULL DEFAULT 7,
    "logsDays" INTEGER NOT NULL DEFAULT 7,
    "spansDays" INTEGER NOT NULL DEFAULT 3,
    "notificationsDays" INTEGER NOT NULL DEFAULT 14,
    "auditDays" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "retention_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retention_runs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "deletedCounts" JSONB NOT NULL DEFAULT '{}',
    "totalDeleted" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "retention_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_emailVerifyToken_key" ON "users"("emailVerifyToken");

-- CreateIndex
CREATE UNIQUE INDEX "users_passwordResetToken_key" ON "users"("passwordResetToken");

-- CreateIndex
CREATE UNIQUE INDEX "users_pseudonymousId_key" ON "users"("pseudonymousId");

-- CreateIndex
CREATE INDEX "custom_roles_organizationId_idx" ON "custom_roles"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "custom_roles_organizationId_name_key" ON "custom_roles"("organizationId", "name");

-- CreateIndex
CREATE INDEX "memberships_organizationId_idx" ON "memberships"("organizationId");

-- CreateIndex
CREATE INDEX "memberships_userId_idx" ON "memberships"("userId");

-- CreateIndex
CREATE INDEX "memberships_customRoleId_idx" ON "memberships"("customRoleId");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_organizationId_userId_key" ON "memberships"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_idx" ON "refresh_tokens"("family");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_key" ON "invitations"("token");

-- CreateIndex
CREATE INDEX "invitations_organizationId_idx" ON "invitations"("organizationId");

-- CreateIndex
CREATE INDEX "invitations_email_idx" ON "invitations"("email");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_keyHash_key" ON "api_keys"("keyHash");

-- CreateIndex
CREATE INDEX "api_keys_organizationId_idx" ON "api_keys"("organizationId");

-- CreateIndex
CREATE INDEX "api_keys_keyHash_idx" ON "api_keys"("keyHash");

-- CreateIndex
CREATE INDEX "monitors_organizationId_idx" ON "monitors"("organizationId");

-- CreateIndex
CREATE INDEX "monitors_organizationId_status_idx" ON "monitors"("organizationId", "status");

-- CreateIndex
CREATE INDEX "service_groups_organizationId_idx" ON "service_groups"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "service_groups_organizationId_name_key" ON "service_groups"("organizationId", "name");

-- CreateIndex
CREATE INDEX "services_organizationId_idx" ON "services"("organizationId");

-- CreateIndex
CREATE INDEX "services_organizationId_environment_idx" ON "services"("organizationId", "environment");

-- CreateIndex
CREATE INDEX "services_organizationId_status_idx" ON "services"("organizationId", "status");

-- CreateIndex
CREATE INDEX "check_results_organizationId_checkedAt_idx" ON "check_results"("organizationId", "checkedAt");

-- CreateIndex
CREATE INDEX "check_results_monitorId_checkedAt_idx" ON "check_results"("monitorId", "checkedAt");

-- CreateIndex
CREATE INDEX "check_results_serviceId_checkedAt_idx" ON "check_results"("serviceId", "checkedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "incidents_ackToken_key" ON "incidents"("ackToken");

-- CreateIndex
CREATE INDEX "incidents_organizationId_status_idx" ON "incidents"("organizationId", "status");

-- CreateIndex
CREATE INDEX "incidents_organizationId_severity_idx" ON "incidents"("organizationId", "severity");

-- CreateIndex
CREATE INDEX "incidents_serviceId_idx" ON "incidents"("serviceId");

-- CreateIndex
CREATE INDEX "incidents_monitorId_idx" ON "incidents"("monitorId");

-- CreateIndex
CREATE INDEX "incidents_workflowId_idx" ON "incidents"("workflowId");

-- CreateIndex
CREATE INDEX "incident_events_organizationId_idx" ON "incident_events"("organizationId");

-- CreateIndex
CREATE INDEX "incident_events_incidentId_idx" ON "incident_events"("incidentId");

-- CreateIndex
CREATE UNIQUE INDEX "incident_comments_externalId_key" ON "incident_comments"("externalId");

-- CreateIndex
CREATE INDEX "incident_comments_organizationId_idx" ON "incident_comments"("organizationId");

-- CreateIndex
CREATE INDEX "incident_comments_incidentId_idx" ON "incident_comments"("incidentId");

-- CreateIndex
CREATE INDEX "incident_links_organizationId_idx" ON "incident_links"("organizationId");

-- CreateIndex
CREATE INDEX "incident_links_incidentId_idx" ON "incident_links"("incidentId");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_createdAt_idx" ON "audit_logs"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_action_idx" ON "audit_logs"("organizationId", "action");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_entityType_idx" ON "audit_logs"("organizationId", "entityType");

-- CreateIndex
CREATE INDEX "organization_keys_organizationId_idx" ON "organization_keys"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "organization_keys_organizationId_keyVersion_key" ON "organization_keys"("organizationId", "keyVersion");

-- CreateIndex
CREATE INDEX "alert_channels_organizationId_idx" ON "alert_channels"("organizationId");

-- CreateIndex
CREATE INDEX "alert_channels_organizationId_isEnabled_idx" ON "alert_channels"("organizationId", "isEnabled");

-- CreateIndex
CREATE INDEX "alert_rules_organizationId_idx" ON "alert_rules"("organizationId");

-- CreateIndex
CREATE INDEX "alert_rules_organizationId_isEnabled_idx" ON "alert_rules"("organizationId", "isEnabled");

-- CreateIndex
CREATE INDEX "escalation_policies_organizationId_idx" ON "escalation_policies"("organizationId");

-- CreateIndex
CREATE INDEX "escalation_steps_escalationPolicyId_idx" ON "escalation_steps"("escalationPolicyId");

-- CreateIndex
CREATE INDEX "escalation_steps_escalationPolicyId_stepOrder_idx" ON "escalation_steps"("escalationPolicyId", "stepOrder");

-- CreateIndex
CREATE INDEX "on_call_schedules_organizationId_idx" ON "on_call_schedules"("organizationId");

-- CreateIndex
CREATE INDEX "on_call_overrides_scheduleId_idx" ON "on_call_overrides"("scheduleId");

-- CreateIndex
CREATE INDEX "on_call_overrides_scheduleId_startTime_endTime_idx" ON "on_call_overrides"("scheduleId", "startTime", "endTime");

-- CreateIndex
CREATE INDEX "maintenance_windows_organizationId_idx" ON "maintenance_windows"("organizationId");

-- CreateIndex
CREATE INDEX "maintenance_windows_organizationId_startTime_endTime_idx" ON "maintenance_windows"("organizationId", "startTime", "endTime");

-- CreateIndex
CREATE INDEX "notification_deliveries_organizationId_idx" ON "notification_deliveries"("organizationId");

-- CreateIndex
CREATE INDEX "notification_deliveries_incidentId_idx" ON "notification_deliveries"("incidentId");

-- CreateIndex
CREATE INDEX "notification_deliveries_dedupeKey_idx" ON "notification_deliveries"("dedupeKey");

-- CreateIndex
CREATE INDEX "notification_deliveries_organizationId_status_idx" ON "notification_deliveries"("organizationId", "status");

-- CreateIndex
CREATE INDEX "metric_aggregates_organizationId_serviceId_bucketResolution_idx" ON "metric_aggregates"("organizationId", "serviceId", "bucketResolution", "bucketStart");

-- CreateIndex
CREATE INDEX "metric_aggregates_organizationId_bucketResolution_bucketSta_idx" ON "metric_aggregates"("organizationId", "bucketResolution", "bucketStart");

-- CreateIndex
CREATE UNIQUE INDEX "metric_aggregates_organizationId_serviceId_bucketResolution_key" ON "metric_aggregates"("organizationId", "serviceId", "bucketResolution", "bucketStart");

-- CreateIndex
CREATE UNIQUE INDEX "probe_regions_code_key" ON "probe_regions"("code");

-- CreateIndex
CREATE INDEX "probes_regionCode_idx" ON "probes"("regionCode");

-- CreateIndex
CREATE INDEX "probes_status_idx" ON "probes"("status");

-- CreateIndex
CREATE INDEX "domain_verifications_organizationId_idx" ON "domain_verifications"("organizationId");

-- CreateIndex
CREATE INDEX "domain_verifications_domain_idx" ON "domain_verifications"("domain");

-- CreateIndex
CREATE INDEX "domain_verifications_status_idx" ON "domain_verifications"("status");

-- CreateIndex
CREATE UNIQUE INDEX "domain_verifications_organizationId_domain_key" ON "domain_verifications"("organizationId", "domain");

-- CreateIndex
CREATE INDEX "security_events_organizationId_idx" ON "security_events"("organizationId");

-- CreateIndex
CREATE INDEX "security_events_serviceId_idx" ON "security_events"("serviceId");

-- CreateIndex
CREATE INDEX "security_events_organizationId_status_idx" ON "security_events"("organizationId", "status");

-- CreateIndex
CREATE INDEX "security_events_organizationId_eventType_idx" ON "security_events"("organizationId", "eventType");

-- CreateIndex
CREATE INDEX "security_events_organizationId_severity_idx" ON "security_events"("organizationId", "severity");

-- CreateIndex
CREATE INDEX "workflows_organizationId_idx" ON "workflows"("organizationId");

-- CreateIndex
CREATE INDEX "workflows_organizationId_status_idx" ON "workflows"("organizationId", "status");

-- CreateIndex
CREATE INDEX "workflow_runs_organizationId_idx" ON "workflow_runs"("organizationId");

-- CreateIndex
CREATE INDEX "workflow_runs_workflowId_createdAt_idx" ON "workflow_runs"("workflowId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "workflow_runs_organizationId_status_idx" ON "workflow_runs"("organizationId", "status");

-- CreateIndex
CREATE INDEX "step_results_organizationId_idx" ON "step_results"("organizationId");

-- CreateIndex
CREATE INDEX "step_results_runId_stepIndex_idx" ON "step_results"("runId", "stepIndex");

-- CreateIndex
CREATE INDEX "studio_collections_organizationId_idx" ON "studio_collections"("organizationId");

-- CreateIndex
CREATE INDEX "studio_requests_organizationId_idx" ON "studio_requests"("organizationId");

-- CreateIndex
CREATE INDEX "studio_requests_collectionId_idx" ON "studio_requests"("collectionId");

-- CreateIndex
CREATE INDEX "studio_environments_organizationId_idx" ON "studio_environments"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "studio_environments_organizationId_name_key" ON "studio_environments"("organizationId", "name");

-- CreateIndex
CREATE INDEX "studio_history_organizationId_createdAt_idx" ON "studio_history"("organizationId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "slos_organizationId_idx" ON "slos"("organizationId");

-- CreateIndex
CREATE INDEX "slos_serviceId_idx" ON "slos"("serviceId");

-- CreateIndex
CREATE INDEX "slo_burn_alerts_organizationId_idx" ON "slo_burn_alerts"("organizationId");

-- CreateIndex
CREATE INDEX "slo_burn_alerts_sloId_idx" ON "slo_burn_alerts"("sloId");

-- CreateIndex
CREATE INDEX "slo_burn_alerts_organizationId_status_idx" ON "slo_burn_alerts"("organizationId", "status");

-- CreateIndex
CREATE INDEX "sla_reports_organizationId_idx" ON "sla_reports"("organizationId");

-- CreateIndex
CREATE INDEX "sla_reports_serviceId_idx" ON "sla_reports"("serviceId");

-- CreateIndex
CREATE INDEX "sla_reports_sloId_idx" ON "sla_reports"("sloId");

-- CreateIndex
CREATE INDEX "anomaly_events_organizationId_idx" ON "anomaly_events"("organizationId");

-- CreateIndex
CREATE INDEX "anomaly_events_serviceId_idx" ON "anomaly_events"("serviceId");

-- CreateIndex
CREATE INDEX "anomaly_events_detectedAt_idx" ON "anomaly_events"("detectedAt" DESC);

-- CreateIndex
CREATE INDEX "anomaly_events_organizationId_feedback_idx" ON "anomaly_events"("organizationId", "feedback");

-- CreateIndex
CREATE UNIQUE INDEX "anomaly_settings_organizationId_key" ON "anomaly_settings"("organizationId");

-- CreateIndex
CREATE INDEX "anomaly_settings_organizationId_idx" ON "anomaly_settings"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "status_pages_slug_key" ON "status_pages"("slug");

-- CreateIndex
CREATE INDEX "status_pages_organizationId_idx" ON "status_pages"("organizationId");

-- CreateIndex
CREATE INDEX "status_pages_slug_idx" ON "status_pages"("slug");

-- CreateIndex
CREATE INDEX "status_pages_customDomain_idx" ON "status_pages"("customDomain");

-- CreateIndex
CREATE INDEX "status_page_component_groups_statusPageId_idx" ON "status_page_component_groups"("statusPageId");

-- CreateIndex
CREATE INDEX "status_page_component_groups_organizationId_idx" ON "status_page_component_groups"("organizationId");

-- CreateIndex
CREATE INDEX "status_page_components_statusPageId_idx" ON "status_page_components"("statusPageId");

-- CreateIndex
CREATE INDEX "status_page_components_organizationId_idx" ON "status_page_components"("organizationId");

-- CreateIndex
CREATE INDEX "status_page_components_serviceId_idx" ON "status_page_components"("serviceId");

-- CreateIndex
CREATE INDEX "status_page_announcements_statusPageId_idx" ON "status_page_announcements"("statusPageId");

-- CreateIndex
CREATE INDEX "status_page_announcements_organizationId_idx" ON "status_page_announcements"("organizationId");

-- CreateIndex
CREATE INDEX "status_page_announcements_statusPageId_type_idx" ON "status_page_announcements"("statusPageId", "type");

-- CreateIndex
CREATE INDEX "status_page_announcement_updates_announcementId_idx" ON "status_page_announcement_updates"("announcementId");

-- CreateIndex
CREATE INDEX "status_page_announcement_updates_organizationId_idx" ON "status_page_announcement_updates"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "status_page_subscribers_verificationToken_key" ON "status_page_subscribers"("verificationToken");

-- CreateIndex
CREATE UNIQUE INDEX "status_page_subscribers_unsubscribeToken_key" ON "status_page_subscribers"("unsubscribeToken");

-- CreateIndex
CREATE INDEX "status_page_subscribers_statusPageId_idx" ON "status_page_subscribers"("statusPageId");

-- CreateIndex
CREATE INDEX "status_page_subscribers_organizationId_idx" ON "status_page_subscribers"("organizationId");

-- CreateIndex
CREATE INDEX "status_page_subscribers_verificationToken_idx" ON "status_page_subscribers"("verificationToken");

-- CreateIndex
CREATE INDEX "status_page_subscribers_unsubscribeToken_idx" ON "status_page_subscribers"("unsubscribeToken");

-- CreateIndex
CREATE INDEX "uptime_daily_organizationId_date_idx" ON "uptime_daily"("organizationId", "date");

-- CreateIndex
CREATE INDEX "uptime_daily_serviceId_date_idx" ON "uptime_daily"("serviceId", "date");

-- CreateIndex
CREATE INDEX "uptime_daily_workflowId_date_idx" ON "uptime_daily"("workflowId", "date");

-- CreateIndex
CREATE INDEX "uptime_daily_serviceGroupId_date_idx" ON "uptime_daily"("serviceGroupId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "uptime_daily_organizationId_serviceId_date_key" ON "uptime_daily"("organizationId", "serviceId", "date");

-- CreateIndex
CREATE INDEX "service_dependencies_organizationId_idx" ON "service_dependencies"("organizationId");

-- CreateIndex
CREATE INDEX "service_dependencies_fromServiceId_idx" ON "service_dependencies"("fromServiceId");

-- CreateIndex
CREATE INDEX "service_dependencies_toServiceId_idx" ON "service_dependencies"("toServiceId");

-- CreateIndex
CREATE UNIQUE INDEX "service_dependencies_organizationId_fromServiceId_toService_key" ON "service_dependencies"("organizationId", "fromServiceId", "toServiceId");

-- CreateIndex
CREATE INDEX "service_status_history_organizationId_recordedAt_idx" ON "service_status_history"("organizationId", "recordedAt");

-- CreateIndex
CREATE INDEX "service_status_history_serviceId_recordedAt_idx" ON "service_status_history"("serviceId", "recordedAt");

-- CreateIndex
CREATE INDEX "deployments_organizationId_idx" ON "deployments"("organizationId");

-- CreateIndex
CREATE INDEX "deployments_organizationId_environment_idx" ON "deployments"("organizationId", "environment");

-- CreateIndex
CREATE INDEX "deployments_organizationId_startedAt_idx" ON "deployments"("organizationId", "startedAt");

-- CreateIndex
CREATE INDEX "deployments_serviceId_idx" ON "deployments"("serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "deployments_organizationId_source_deliveryId_key" ON "deployments"("organizationId", "source", "deliveryId");

-- CreateIndex
CREATE INDEX "deployment_mappings_organizationId_idx" ON "deployment_mappings"("organizationId");

-- CreateIndex
CREATE INDEX "deployment_mappings_serviceId_idx" ON "deployment_mappings"("serviceId");

-- CreateIndex
CREATE INDEX "deployment_mappings_serviceGroupId_idx" ON "deployment_mappings"("serviceGroupId");

-- CreateIndex
CREATE INDEX "delivery_keys_organizationId_idx" ON "delivery_keys"("organizationId");

-- CreateIndex
CREATE INDEX "delivery_keys_organizationId_source_idx" ON "delivery_keys"("organizationId", "source");

-- CreateIndex
CREATE INDEX "deployment_freezes_organizationId_idx" ON "deployment_freezes"("organizationId");

-- CreateIndex
CREATE INDEX "deployment_freezes_organizationId_isFrozen_idx" ON "deployment_freezes"("organizationId", "isFrozen");

-- CreateIndex
CREATE UNIQUE INDEX "ingest_api_keys_keyHash_key" ON "ingest_api_keys"("keyHash");

-- CreateIndex
CREATE INDEX "ingest_api_keys_organizationId_idx" ON "ingest_api_keys"("organizationId");

-- CreateIndex
CREATE INDEX "ingest_api_keys_keyHash_idx" ON "ingest_api_keys"("keyHash");

-- CreateIndex
CREATE INDEX "telemetry_quota_usage_organizationId_date_idx" ON "telemetry_quota_usage"("organizationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "telemetry_quota_usage_organizationId_date_key" ON "telemetry_quota_usage"("organizationId", "date");

-- CreateIndex
CREATE INDEX "logs_organizationId_serviceName_ts_idx" ON "logs"("organizationId", "serviceName", "ts" DESC);

-- CreateIndex
CREATE INDEX "logs_traceId_idx" ON "logs"("traceId");

-- CreateIndex
CREATE INDEX "logs_organizationId_ts_idx" ON "logs"("organizationId", "ts" DESC);

-- CreateIndex
CREATE INDEX "spans_organizationId_serviceName_startTs_idx" ON "spans"("organizationId", "serviceName", "startTs" DESC);

-- CreateIndex
CREATE INDEX "spans_traceId_idx" ON "spans"("traceId");

-- CreateIndex
CREATE INDEX "spans_organizationId_durationNs_idx" ON "spans"("organizationId", "durationNs" DESC);

-- CreateIndex
CREATE INDEX "saved_telemetry_searches_organizationId_type_idx" ON "saved_telemetry_searches"("organizationId", "type");

-- CreateIndex
CREATE INDEX "scrubbing_rules_organizationId_enabled_idx" ON "scrubbing_rules"("organizationId", "enabled");

-- CreateIndex
CREATE INDEX "ai_usage_logs_organizationId_createdAt_idx" ON "ai_usage_logs"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_cache_entries_organizationId_idx" ON "ai_cache_entries"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "ai_cache_entries_organizationId_evidenceHash_feature_key" ON "ai_cache_entries"("organizationId", "evidenceHash", "feature");

-- CreateIndex
CREATE INDEX "ai_tool_audit_logs_organizationId_createdAt_idx" ON "ai_tool_audit_logs"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_action_approvals_organizationId_incidentId_idx" ON "ai_action_approvals"("organizationId", "incidentId");

-- CreateIndex
CREATE INDEX "domain_outbox_events_status_createdAt_idx" ON "domain_outbox_events"("status", "createdAt");

-- CreateIndex
CREATE INDEX "domain_outbox_events_organizationId_eventType_createdAt_idx" ON "domain_outbox_events"("organizationId", "eventType", "createdAt");

-- CreateIndex
CREATE INDEX "automations_organizationId_enabled_idx" ON "automations"("organizationId", "enabled");

-- CreateIndex
CREATE INDEX "automation_versions_organizationId_automationId_idx" ON "automation_versions"("organizationId", "automationId");

-- CreateIndex
CREATE UNIQUE INDEX "automation_versions_automationId_version_key" ON "automation_versions"("automationId", "version");

-- CreateIndex
CREATE INDEX "automation_executions_organizationId_status_createdAt_idx" ON "automation_executions"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "automation_executions_automationId_createdAt_idx" ON "automation_executions"("automationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "automation_executions_automationId_eventId_key" ON "automation_executions"("automationId", "eventId");

-- CreateIndex
CREATE INDEX "action_logs_executionId_actionIndex_idx" ON "action_logs"("executionId", "actionIndex");

-- CreateIndex
CREATE INDEX "action_logs_organizationId_startedAt_idx" ON "action_logs"("organizationId", "startedAt");

-- CreateIndex
CREATE INDEX "automation_approvals_organizationId_status_expiresAt_idx" ON "automation_approvals"("organizationId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "automation_approvals_executionId_idx" ON "automation_approvals"("executionId");

-- CreateIndex
CREATE INDEX "idempotency_records_expiresAt_idx" ON "idempotency_records"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_organizationId_idempotencyKey_key" ON "idempotency_records"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "webhook_endpoints_organizationId_isActive_idx" ON "webhook_endpoints"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "webhook_deliveries_organizationId_endpointId_createdAt_idx" ON "webhook_deliveries"("organizationId", "endpointId", "createdAt");

-- CreateIndex
CREATE INDEX "webhook_deliveries_status_nextRetryAt_idx" ON "webhook_deliveries"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "integrations_organizationId_provider_idx" ON "integrations"("organizationId", "provider");

-- CreateIndex
CREATE INDEX "report_schedules_organizationId_isEnabled_idx" ON "report_schedules"("organizationId", "isEnabled");

-- CreateIndex
CREATE INDEX "report_schedules_isEnabled_nextRunAt_idx" ON "report_schedules"("isEnabled", "nextRunAt");

-- CreateIndex
CREATE INDEX "report_runs_organizationId_createdAt_idx" ON "report_runs"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "report_runs_expiresAt_idx" ON "report_runs"("expiresAt");

-- CreateIndex
CREATE INDEX "org_secrets_organizationId_idx" ON "org_secrets"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "org_secrets_organizationId_name_key" ON "org_secrets"("organizationId", "name");

-- CreateIndex
CREATE INDEX "dashboards_organizationId_visibility_idx" ON "dashboards"("organizationId", "visibility");

-- CreateIndex
CREATE INDEX "dashboards_organizationId_ownerId_idx" ON "dashboards"("organizationId", "ownerId");

-- CreateIndex
CREATE INDEX "dashboard_versions_organizationId_dashboardId_idx" ON "dashboard_versions"("organizationId", "dashboardId");

-- CreateIndex
CREATE UNIQUE INDEX "dashboard_versions_dashboardId_version_key" ON "dashboard_versions"("dashboardId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "dashboard_share_tokens_tokenHash_key" ON "dashboard_share_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "dashboard_share_tokens_organizationId_dashboardId_idx" ON "dashboard_share_tokens"("organizationId", "dashboardId");

-- CreateIndex
CREATE INDEX "dashboard_share_tokens_tokenHash_idx" ON "dashboard_share_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "notifications_organizationId_userId_isRead_idx" ON "notifications"("organizationId", "userId", "isRead");

-- CreateIndex
CREATE INDEX "notifications_organizationId_createdAt_idx" ON "notifications"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "notification_mute_rules_organizationId_userId_idx" ON "notification_mute_rules"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "user_preferences_userId_key" ON "user_preferences"("userId");

-- CreateIndex
CREATE INDEX "slack_user_mappings_organizationId_userId_idx" ON "slack_user_mappings"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "slack_user_mappings_slackTeamId_slackUserId_key" ON "slack_user_mappings"("slackTeamId", "slackUserId");

-- CreateIndex
CREATE UNIQUE INDEX "incident_slack_threads_incidentId_key" ON "incident_slack_threads"("incidentId");

-- CreateIndex
CREATE INDEX "incident_slack_threads_organizationId_idx" ON "incident_slack_threads"("organizationId");

-- CreateIndex
CREATE INDEX "incident_slack_threads_channelId_threadTs_idx" ON "incident_slack_threads"("channelId", "threadTs");

-- CreateIndex
CREATE INDEX "postmortems_organizationId_status_idx" ON "postmortems"("organizationId", "status");

-- CreateIndex
CREATE INDEX "postmortems_organizationId_serviceId_idx" ON "postmortems"("organizationId", "serviceId");

-- CreateIndex
CREATE INDEX "postmortem_incidents_organizationId_incidentId_idx" ON "postmortem_incidents"("organizationId", "incidentId");

-- CreateIndex
CREATE UNIQUE INDEX "postmortem_incidents_postmortemId_incidentId_key" ON "postmortem_incidents"("postmortemId", "incidentId");

-- CreateIndex
CREATE INDEX "postmortem_action_items_organizationId_status_idx" ON "postmortem_action_items"("organizationId", "status");

-- CreateIndex
CREATE INDEX "postmortem_action_items_organizationId_team_idx" ON "postmortem_action_items"("organizationId", "team");

-- CreateIndex
CREATE INDEX "postmortem_action_items_organizationId_dueDate_idx" ON "postmortem_action_items"("organizationId", "dueDate");

-- CreateIndex
CREATE INDEX "postmortem_reviewers_organizationId_postmortemId_idx" ON "postmortem_reviewers"("organizationId", "postmortemId");

-- CreateIndex
CREATE UNIQUE INDEX "postmortem_reviewers_postmortemId_userId_key" ON "postmortem_reviewers"("postmortemId", "userId");

-- CreateIndex
CREATE INDEX "postmortem_comments_organizationId_postmortemId_idx" ON "postmortem_comments"("organizationId", "postmortemId");

-- CreateIndex
CREATE INDEX "service_reliability_snapshots_organizationId_serviceId_comp_idx" ON "service_reliability_snapshots"("organizationId", "serviceId", "computedAt");

-- CreateIndex
CREATE INDEX "weekly_digest_runs_organizationId_createdAt_idx" ON "weekly_digest_runs"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "plans_code_key" ON "plans"("code");

-- CreateIndex
CREATE INDEX "org_entitlement_overrides_organizationId_idx" ON "org_entitlement_overrides"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "org_entitlement_overrides_organizationId_entitlementKey_key" ON "org_entitlement_overrides"("organizationId", "entitlementKey");

-- CreateIndex
CREATE INDEX "usage_daily_organizationId_date_idx" ON "usage_daily"("organizationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "usage_daily_organizationId_date_key" ON "usage_daily"("organizationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "usage_flush_ledger_flushKey_key" ON "usage_flush_ledger"("flushKey");

-- CreateIndex
CREATE INDEX "usage_flush_ledger_organizationId_date_idx" ON "usage_flush_ledger"("organizationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "feature_flags_key_key" ON "feature_flags"("key");

-- CreateIndex
CREATE INDEX "feature_flag_overrides_organizationId_idx" ON "feature_flag_overrides"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "feature_flag_overrides_flagId_organizationId_key" ON "feature_flag_overrides"("flagId", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "org_export_jobs_downloadToken_key" ON "org_export_jobs"("downloadToken");

-- CreateIndex
CREATE INDEX "org_export_jobs_organizationId_createdAt_idx" ON "org_export_jobs"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "org_deletion_requests_organizationId_status_idx" ON "org_deletion_requests"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "retention_policies_organizationId_key" ON "retention_policies"("organizationId");

-- CreateIndex
CREATE INDEX "retention_runs_organizationId_startedAt_idx" ON "retention_runs"("organizationId", "startedAt");

-- AddForeignKey
ALTER TABLE "custom_roles" ADD CONSTRAINT "custom_roles_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_customRoleId_fkey" FOREIGN KEY ("customRoleId") REFERENCES "custom_roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_groups" ADD CONSTRAINT "service_groups_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_serviceGroupId_fkey" FOREIGN KEY ("serviceGroupId") REFERENCES "service_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_results" ADD CONSTRAINT "check_results_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_results" ADD CONSTRAINT "check_results_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_results" ADD CONSTRAINT "check_results_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "incidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_escalationPolicyId_fkey" FOREIGN KEY ("escalationPolicyId") REFERENCES "escalation_policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_events" ADD CONSTRAINT "incident_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_events" ADD CONSTRAINT "incident_events_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_comments" ADD CONSTRAINT "incident_comments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_comments" ADD CONSTRAINT "incident_comments_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_comments" ADD CONSTRAINT "incident_comments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_links" ADD CONSTRAINT "incident_links_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_links" ADD CONSTRAINT "incident_links_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_keys" ADD CONSTRAINT "organization_keys_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_channels" ADD CONSTRAINT "alert_channels_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_escalationPolicyId_fkey" FOREIGN KEY ("escalationPolicyId") REFERENCES "escalation_policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escalation_policies" ADD CONSTRAINT "escalation_policies_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escalation_steps" ADD CONSTRAINT "escalation_steps_escalationPolicyId_fkey" FOREIGN KEY ("escalationPolicyId") REFERENCES "escalation_policies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "on_call_schedules" ADD CONSTRAINT "on_call_schedules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "on_call_overrides" ADD CONSTRAINT "on_call_overrides_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "on_call_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_windows" ADD CONSTRAINT "maintenance_windows_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "alert_channels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_aggregates" ADD CONSTRAINT "metric_aggregates_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "probes" ADD CONSTRAINT "probes_regionCode_fkey" FOREIGN KEY ("regionCode") REFERENCES "probe_regions"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domain_verifications" ADD CONSTRAINT "domain_verifications_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domain_verifications" ADD CONSTRAINT "domain_verifications_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_serviceGroupId_fkey" FOREIGN KEY ("serviceGroupId") REFERENCES "service_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_results" ADD CONSTRAINT "step_results_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_results" ADD CONSTRAINT "step_results_runId_fkey" FOREIGN KEY ("runId") REFERENCES "workflow_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_collections" ADD CONSTRAINT "studio_collections_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_requests" ADD CONSTRAINT "studio_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_requests" ADD CONSTRAINT "studio_requests_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "studio_collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_environments" ADD CONSTRAINT "studio_environments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_history" ADD CONSTRAINT "studio_history_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slos" ADD CONSTRAINT "slos_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slos" ADD CONSTRAINT "slos_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slo_burn_alerts" ADD CONSTRAINT "slo_burn_alerts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slo_burn_alerts" ADD CONSTRAINT "slo_burn_alerts_sloId_fkey" FOREIGN KEY ("sloId") REFERENCES "slos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sla_reports" ADD CONSTRAINT "sla_reports_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sla_reports" ADD CONSTRAINT "sla_reports_sloId_fkey" FOREIGN KEY ("sloId") REFERENCES "slos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomaly_events" ADD CONSTRAINT "anomaly_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomaly_events" ADD CONSTRAINT "anomaly_events_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomaly_settings" ADD CONSTRAINT "anomaly_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_pages" ADD CONSTRAINT "status_pages_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_component_groups" ADD CONSTRAINT "status_page_component_groups_statusPageId_fkey" FOREIGN KEY ("statusPageId") REFERENCES "status_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_component_groups" ADD CONSTRAINT "status_page_component_groups_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_components" ADD CONSTRAINT "status_page_components_statusPageId_fkey" FOREIGN KEY ("statusPageId") REFERENCES "status_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_components" ADD CONSTRAINT "status_page_components_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_components" ADD CONSTRAINT "status_page_components_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "status_page_component_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_components" ADD CONSTRAINT "status_page_components_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_announcements" ADD CONSTRAINT "status_page_announcements_statusPageId_fkey" FOREIGN KEY ("statusPageId") REFERENCES "status_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_announcements" ADD CONSTRAINT "status_page_announcements_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_announcement_updates" ADD CONSTRAINT "status_page_announcement_updates_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "status_page_announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_announcement_updates" ADD CONSTRAINT "status_page_announcement_updates_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_subscribers" ADD CONSTRAINT "status_page_subscribers_statusPageId_fkey" FOREIGN KEY ("statusPageId") REFERENCES "status_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_page_subscribers" ADD CONSTRAINT "status_page_subscribers_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_dependencies" ADD CONSTRAINT "service_dependencies_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_dependencies" ADD CONSTRAINT "service_dependencies_fromServiceId_fkey" FOREIGN KEY ("fromServiceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_dependencies" ADD CONSTRAINT "service_dependencies_toServiceId_fkey" FOREIGN KEY ("toServiceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_status_history" ADD CONSTRAINT "service_status_history_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_status_history" ADD CONSTRAINT "service_status_history_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployment_mappings" ADD CONSTRAINT "deployment_mappings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployment_mappings" ADD CONSTRAINT "deployment_mappings_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployment_mappings" ADD CONSTRAINT "deployment_mappings_serviceGroupId_fkey" FOREIGN KEY ("serviceGroupId") REFERENCES "service_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_keys" ADD CONSTRAINT "delivery_keys_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployment_freezes" ADD CONSTRAINT "deployment_freezes_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployment_freezes" ADD CONSTRAINT "deployment_freezes_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingest_api_keys" ADD CONSTRAINT "ingest_api_keys_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telemetry_quota_usage" ADD CONSTRAINT "telemetry_quota_usage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "logs" ADD CONSTRAINT "logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spans" ADD CONSTRAINT "spans_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_telemetry_searches" ADD CONSTRAINT "saved_telemetry_searches_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scrubbing_rules" ADD CONSTRAINT "scrubbing_rules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_cache_entries" ADD CONSTRAINT "ai_cache_entries_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_tool_audit_logs" ADD CONSTRAINT "ai_tool_audit_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_action_approvals" ADD CONSTRAINT "ai_action_approvals_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domain_outbox_events" ADD CONSTRAINT "domain_outbox_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_versions" ADD CONSTRAINT "automation_versions_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_versions" ADD CONSTRAINT "automation_versions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_logs" ADD CONSTRAINT "action_logs_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "automation_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_logs" ADD CONSTRAINT "action_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_approvals" ADD CONSTRAINT "automation_approvals_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "automation_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_approvals" ADD CONSTRAINT "automation_approvals_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_endpointId_fkey" FOREIGN KEY ("endpointId") REFERENCES "webhook_endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_runs" ADD CONSTRAINT "report_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_runs" ADD CONSTRAINT "report_runs_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "report_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_secrets" ADD CONSTRAINT "org_secrets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_versions" ADD CONSTRAINT "dashboard_versions_dashboardId_fkey" FOREIGN KEY ("dashboardId") REFERENCES "dashboards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_versions" ADD CONSTRAINT "dashboard_versions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_share_tokens" ADD CONSTRAINT "dashboard_share_tokens_dashboardId_fkey" FOREIGN KEY ("dashboardId") REFERENCES "dashboards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_share_tokens" ADD CONSTRAINT "dashboard_share_tokens_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_mute_rules" ADD CONSTRAINT "notification_mute_rules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_mute_rules" ADD CONSTRAINT "notification_mute_rules_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortems" ADD CONSTRAINT "postmortems_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortem_incidents" ADD CONSTRAINT "postmortem_incidents_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortem_incidents" ADD CONSTRAINT "postmortem_incidents_postmortemId_fkey" FOREIGN KEY ("postmortemId") REFERENCES "postmortems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortem_action_items" ADD CONSTRAINT "postmortem_action_items_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortem_action_items" ADD CONSTRAINT "postmortem_action_items_postmortemId_fkey" FOREIGN KEY ("postmortemId") REFERENCES "postmortems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortem_reviewers" ADD CONSTRAINT "postmortem_reviewers_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortem_reviewers" ADD CONSTRAINT "postmortem_reviewers_postmortemId_fkey" FOREIGN KEY ("postmortemId") REFERENCES "postmortems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortem_comments" ADD CONSTRAINT "postmortem_comments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postmortem_comments" ADD CONSTRAINT "postmortem_comments_postmortemId_fkey" FOREIGN KEY ("postmortemId") REFERENCES "postmortems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_reliability_snapshots" ADD CONSTRAINT "service_reliability_snapshots_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_digest_runs" ADD CONSTRAINT "weekly_digest_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_entitlement_overrides" ADD CONSTRAINT "org_entitlement_overrides_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_daily" ADD CONSTRAINT "usage_daily_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_flush_ledger" ADD CONSTRAINT "usage_flush_ledger_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_flag_overrides" ADD CONSTRAINT "feature_flag_overrides_flagId_fkey" FOREIGN KEY ("flagId") REFERENCES "feature_flags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_flag_overrides" ADD CONSTRAINT "feature_flag_overrides_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_export_jobs" ADD CONSTRAINT "org_export_jobs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_deletion_requests" ADD CONSTRAINT "org_deletion_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retention_policies" ADD CONSTRAINT "retention_policies_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retention_runs" ADD CONSTRAINT "retention_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
