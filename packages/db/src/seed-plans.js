/**
 * Default seed data for data-driven Plans (FREE, PRO, TEAM, ENTERPRISE) and FeatureFlags.
 * Plans are stored in the database `plans` table and queried dynamically so changing a plan
 * in the database immediately updates tenant entitlements.
 */

export const DEFAULT_PLANS = [
  {
    code: 'FREE',
    name: 'Free',
    description: 'For side projects and personal API monitoring',
    isActive: true,
    maxServices: 10,
    minIntervalSeconds: 60,
    maxRegions: 2,
    maxWorkflows: 2,
    maxBrowserMonitors: 2,
    browserRunsPerMonth: 500,
    maxStatusPages: 1,
    maxMembers: 3,
    retentionDays: { checks: 7, logs: 3, traces: 3, metrics: 14, audit: 14, browserArtifacts: 7 },
    ingestBytesPerMonth: 1073741824, // 1 GB
    aiTokensPerMonth: 50000,
    apiRateLimitPerMin: 60,
    customDomains: false,
    maxCustomDomains: 0,
    ssoEnabled: false,
  },
  {
    code: 'PRO',
    name: 'Pro',
    description: 'For growing engineering teams needing faster checks and multi-region coverage',
    isActive: true,
    maxServices: 50,
    minIntervalSeconds: 30,
    maxRegions: 4,
    maxWorkflows: 15,
    maxBrowserMonitors: 10,
    browserRunsPerMonth: 10000,
    maxStatusPages: 3,
    maxMembers: 15,
    retentionDays: {
      checks: 30,
      logs: 14,
      traces: 14,
      metrics: 90,
      audit: 90,
      browserArtifacts: 30,
    },
    ingestBytesPerMonth: 10737418240, // 10 GB
    aiTokensPerMonth: 500000,
    apiRateLimitPerMin: 300,
    customDomains: true,
    maxCustomDomains: 2,
    ssoEnabled: false,
  },
  {
    code: 'TEAM',
    name: 'Team',
    description:
      'For scaling organizations with high-frequency checks, workflows, and custom domains',
    isActive: true,
    maxServices: 200,
    minIntervalSeconds: 10,
    maxRegions: 7,
    maxWorkflows: 50,
    maxBrowserMonitors: 30,
    browserRunsPerMonth: 50000,
    maxStatusPages: 10,
    maxMembers: 50,
    retentionDays: {
      checks: 90,
      logs: 30,
      traces: 30,
      metrics: 180,
      audit: 365,
      browserArtifacts: 90,
    },
    ingestBytesPerMonth: 53687091200, // 50 GB
    aiTokensPerMonth: 2000000,
    apiRateLimitPerMin: 1200,
    customDomains: true,
    maxCustomDomains: 10,
    ssoEnabled: false,
  },
  {
    code: 'ENTERPRISE',
    name: 'Enterprise',
    description: 'Dedicated scale, 1-second checks, SAML SSO, and custom retention policies',
    isActive: true,
    maxServices: 10000,
    minIntervalSeconds: 1,
    maxRegions: 7,
    maxWorkflows: 500,
    maxBrowserMonitors: 250,
    browserRunsPerMonth: 500000,
    maxStatusPages: 100,
    maxMembers: 1000,
    retentionDays: {
      checks: 365,
      logs: 90,
      traces: 90,
      metrics: 730,
      audit: 730,
      browserArtifacts: 365,
    },
    ingestBytesPerMonth: 536870912000, // 500 GB
    aiTokensPerMonth: 20000000,
    apiRateLimitPerMin: 6000,
    customDomains: true,
    maxCustomDomains: 100,
    ssoEnabled: true,
  },
];

export const DEFAULT_FEATURE_FLAGS = [
  {
    key: 'ai_postmortem_drafts',
    name: 'AI Postmortem Drafts',
    description: 'Enable AI-assisted postmortem generation and blameless review suggestions',
    enabled: true,
    rolloutPercentage: 100,
  },
  {
    key: 'advanced_anomaly_clustering',
    name: 'Advanced Anomaly Clustering',
    description: 'Multi-signal incident and anomaly clustering (gradual rollout)',
    enabled: true,
    rolloutPercentage: 50,
  },
  {
    key: 'billing_portal_v2',
    name: 'Billing Portal V2',
    description: 'Self-serve billing portal (gated until payment provider integration)',
    enabled: false,
    rolloutPercentage: 0,
  },
  {
    key: 'custom_sso_saml',
    name: 'Custom SAML SSO Configuration',
    description: 'Self-service SAML 2.0 / OIDC identity provider setup UI',
    enabled: false,
    rolloutPercentage: 0,
  },
];

/**
 * Upserts default plans and feature flags into a Prisma client instance.
 * Safe to run idempotently on startup or migration.
 *
 * @param {import('@prisma/client').PrismaClient} db
 */
export async function seedPlansAndFlags(db) {
  if (!db?.plan?.upsert) return;
  for (const plan of DEFAULT_PLANS) {
    await db.plan.upsert({
      where: { code: plan.code },
      create: plan,
      update: {},
    });
  }
  if (db?.featureFlag?.upsert) {
    for (const flag of DEFAULT_FEATURE_FLAGS) {
      await db.featureFlag.upsert({
        where: { key: flag.key },
        create: flag,
        update: {},
      });
    }
  }
}
