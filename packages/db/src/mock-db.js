import crypto from 'node:crypto';
import { DEFAULT_PLANS, DEFAULT_FEATURE_FLAGS } from './seed-plans.js';

/**
 * Creates an in-memory database mock conforming to the PrismaClient interface
 * for User, Organization, Membership, CustomRole, RefreshToken, Invitation, ApiKey,
 * Monitor, and AuditLog models with full PostgreSQL Row-Level Security (RLS) simulation.
 */
export function createMockPrisma({ enforceRls = true, initialTenantOrgId = null } = {}) {
  const users = new Map();
  const organizations = new Map();
  const memberships = new Map(); // key: `${orgId}:${userId}`
  const customRoles = new Map(); // key: id
  const refreshTokens = new Map(); // key: tokenHash
  const invitations = new Map(); // key: token
  const apiKeys = new Map(); // key: id or keyHash
  const monitors = new Map(); // key: id
  const serviceGroups = new Map(); // key: id
  const services = new Map(); // key: id
  const checkResults = new Map(); // key: id
  const incidents = new Map(); // key: id
  const incidentEvents = new Map(); // key: id
  const incidentComments = new Map(); // key: id
  const incidentLinks = new Map(); // key: id
  const auditLogs = new Map(); // key: id
  const organizationKeys = new Map(); // key: `${orgId}:${version}`
  const alertChannels = new Map(); // key: id
  const alertRules = new Map(); // key: id
  const escalationPolicies = new Map(); // key: id
  const escalationSteps = new Map(); // key: id
  const onCallSchedules = new Map(); // key: id
  const onCallOverrides = new Map(); // key: id
  const maintenanceWindows = new Map(); // key: id
  const notificationDeliveries = new Map(); // key: id
  const metricAggregates = new Map(); // key: id or `${orgId}:${serviceId}:${resolution}:${bucketStart}`
  const probeRegions = new Map(); // key: code
  const probes = new Map(); // key: id
  const domainVerifications = new Map(); // key: id or `${orgId}:${domain}`
  const securityEvents = new Map(); // key: id
  const workflows = new Map(); // key: id
  const workflowRuns = new Map(); // key: id
  const stepResults = new Map(); // key: id
  const studioCollections = new Map(); // key: id
  const studioRequests = new Map(); // key: id
  const studioEnvironments = new Map(); // key: id or `${orgId}:${name}`
  const studioHistory = new Map(); // key: id
  const slos = new Map(); // key: id
  const sloBurnAlerts = new Map(); // key: id
  const slaReports = new Map(); // key: id
  const anomalyEvents = new Map(); // key: id
  const anomalySettings = new Map(); // key: orgId
  const statusPages = new Map(); // key: id
  const statusPageComponentGroups = new Map(); // key: id
  const statusPageComponents = new Map(); // key: id
  const statusPageAnnouncements = new Map(); // key: id
  const statusPageAnnouncementUpdates = new Map(); // key: id
  const statusPageSubscribers = new Map(); // key: id
  const uptimeDaily = new Map(); // key: id
  const serviceDependencies = new Map(); // key: id
  const deployments = new Map(); // key: id
  const deploymentMappings = new Map(); // key: id
  const deliveryKeys = new Map(); // key: id
  const deploymentFreezes = new Map(); // key: id
  const deployGatePolicies = new Map(); // key: id
  const deployGateOverrides = new Map(); // key: id
  const deployGateDecisions = new Map(); // key: id
  const serviceStatusHistory = new Map(); // key: id
  const ingestApiKeys = new Map(); // key: id
  const telemetryQuotaUsage = new Map(); // key: `${orgId}:${date}`
  const domainOutboxEvents = new Map(); // key: id
  const automations = new Map(); // key: id
  const automationVersions = new Map(); // key: id
  const automationExecutions = new Map(); // key: id
  const actionLogs = new Map(); // key: id
  const automationApprovals = new Map(); // key: id
  const automationSettings = new Map(); // key: key
  const logs = new Map(); // key: id
  const spans = new Map(); // key: id
  const metrics = new Map(); // key: id
  const metricRollups = new Map(); // key: id
  const hosts = new Map(); // key: id
  const hostServiceMappings = new Map(); // key: id
  const savedTelemetrySearches = new Map(); // key: id
  const scrubbingRules = new Map(); // key: id
  const aiUsageLogs = new Map(); // key: id
  const aiCacheEntries = new Map(); // key: `${orgId}:${evidenceHash}:${feature}`
  const aiToolAuditLogs = new Map(); // key: id
  const aiActionApprovals = new Map(); // key: id
  const idempotencyRecords = new Map(); // key: `${orgId}:${idempotencyKey}`
  const webhookEndpoints = new Map(); // key: id
  const webhookDeliveries = new Map(); // key: id
  const integrations = new Map(); // key: id
  const reportSchedules = new Map(); // key: id
  const reportRuns = new Map(); // key: id
  const dashboards = new Map(); // key: id
  const dashboardVersions = new Map(); // key: id
  const dashboardShareTokens = new Map(); // key: id
  const notifications = new Map(); // key: id
  const notificationMuteRules = new Map(); // key: id
  const userPreferences = new Map(); // key: userId
  const pushSubscriptions = new Map(); // key: id
  const pushPreferences = new Map(); // key: `${orgId}:${userId}`
  const slackUserMappings = new Map(); // key: id
  const incidentSlackThreads = new Map(); // key: id
  const orgSecrets = new Map(); // key: id
  const postmortems = new Map(); // key: id
  const postmortemIncidents = new Map(); // key: id
  const postmortemActionItems = new Map(); // key: id
  const postmortemReviewers = new Map(); // key: id
  const postmortemComments = new Map(); // key: id
  const serviceReliabilitySnapshots = new Map(); // key: id
  const weeklyDigestRuns = new Map(); // key: id
  const plans = new Map(); // key: code
  const orgEntitlementOverrides = new Map(); // key: id
  const usageDaily = new Map(); // key: `${organizationId}:${date}`
  const usageFlushLedgers = new Map(); // key: flushKey
  const featureFlags = new Map(); // key: key
  const featureFlagOverrides = new Map(); // key: `${flagId}:${organizationId}`
  const orgExportJobs = new Map(); // key: id
  const orgDeletionRequests = new Map(); // key: id
  const retentionPolicies = new Map(); // key: organizationId
  const retentionRuns = new Map(); // key: id
  const runbooks = new Map(); // key: id
  const runbookSteps = new Map(); // key: id
  const runbookVersions = new Map(); // key: id
  const runbookSessions = new Map(); // key: id
  const runbookActionApprovals = new Map(); // key: id
  const browserMonitors = new Map(); // key: id
  const browserRuns = new Map(); // key: id
  const browserStepResults = new Map(); // key: id
  const browserArtifacts = new Map(); // key: id
  const customers = new Map(); // key: id
  const customerServices = new Map(); // key: id
  const incidentCustomerImpacts = new Map(); // key: id

  for (const p of DEFAULT_PLANS) {
    plans.set(p.code, {
      id: `plan-${p.code.toLowerCase()}`,
      ...p,
      ingestBytesPerMonth: BigInt(p.ingestBytesPerMonth),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  for (const f of DEFAULT_FEATURE_FLAGS) {
    featureFlags.set(f.key, {
      id: `flag-${f.key}`,
      ...f,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  // Seed default probe regions
  const DEFAULT_REGIONS = [
    {
      id: 'reg-us-east-1',
      code: 'us-east-1',
      name: 'US East (N. Virginia)',
      description: 'North America East Coast',
      latitude: 38.13,
      longitude: -78.45,
      country: 'US',
      city: 'North Virginia',
      isEnabled: true,
    },
    {
      id: 'reg-us-west-2',
      code: 'us-west-2',
      name: 'US West (Oregon)',
      description: 'North America West Coast',
      latitude: 45.84,
      longitude: -119.7,
      country: 'US',
      city: 'Oregon',
      isEnabled: true,
    },
    {
      id: 'reg-eu-west-1',
      code: 'eu-west-1',
      name: 'Europe (Ireland)',
      description: 'Western Europe Node',
      latitude: 53.33,
      longitude: -6.25,
      country: 'IE',
      city: 'Dublin',
      isEnabled: true,
    },
    {
      id: 'reg-eu-central-1',
      code: 'eu-central-1',
      name: 'Europe (Frankfurt)',
      description: 'Central Europe Node',
      latitude: 50.11,
      longitude: 8.68,
      country: 'DE',
      city: 'Frankfurt',
      isEnabled: true,
    },
    {
      id: 'reg-ap-southeast-1',
      code: 'ap-southeast-1',
      name: 'Asia Pacific (Singapore)',
      description: 'Southeast Asia Hub',
      latitude: 1.35,
      longitude: 103.82,
      country: 'SG',
      city: 'Singapore',
      isEnabled: true,
    },
    {
      id: 'reg-ap-northeast-1',
      code: 'ap-northeast-1',
      name: 'Asia Pacific (Tokyo)',
      description: 'East Asia Hub',
      latitude: 35.68,
      longitude: 139.77,
      country: 'JP',
      city: 'Tokyo',
      isEnabled: true,
    },
    {
      id: 'reg-sa-east-1',
      code: 'sa-east-1',
      name: 'South America (São Paulo)',
      description: 'South America Hub',
      latitude: -23.55,
      longitude: -46.63,
      country: 'BR',
      city: 'São Paulo',
      isEnabled: true,
    },
  ];
  for (const r of DEFAULT_REGIONS) {
    probeRegions.set(r.code, { ...r, createdAt: new Date(), updatedAt: new Date(), probes: [] });
  }

  let currentTenantOrgId = initialTenantOrgId;

  function getRlsOrgId() {
    return currentTenantOrgId;
  }

  function checkRlsRead(orgId) {
    if (!enforceRls) return true;
    const activeOrgId = getRlsOrgId();
    if (!activeOrgId) return true;
    return orgId === activeOrgId;
  }

  function checkRlsWrite(orgId) {
    if (!enforceRls) return;
    const activeOrgId = getRlsOrgId();
    if (activeOrgId && orgId && activeOrgId !== orgId) {
      throw new Error(
        `PostgreSQL RLS violation: new row violates WITH CHECK policy for organizationId: ${orgId} (active tenant: ${activeOrgId})`
      );
    }
  }

  const mockDb = {
    _users: users,
    _organizations: organizations,
    _memberships: memberships,
    _customRoles: customRoles,
    _refreshTokens: refreshTokens,
    _invitations: invitations,
    _apiKeys: apiKeys,
    _serviceReliabilitySnapshots: serviceReliabilitySnapshots,
    _weeklyDigestRuns: weeklyDigestRuns,
    _plans: plans,
    _orgEntitlementOverrides: orgEntitlementOverrides,
    _usageDaily: usageDaily,
    _usageFlushLedgers: usageFlushLedgers,
    _featureFlags: featureFlags,
    _featureFlagOverrides: featureFlagOverrides,
    _serviceGroups: serviceGroups,
    _services: services,
    _serviceDependencies: serviceDependencies,
    _serviceStatusHistory: serviceStatusHistory,
    _checkResults: checkResults,
    _incidents: incidents,
    _incidentEvents: incidentEvents,
    _incidentComments: incidentComments,
    _incidentLinks: incidentLinks,
    _auditLogs: auditLogs,
    _alertChannels: alertChannels,
    _alertRules: alertRules,
    _escalationPolicies: escalationPolicies,
    _escalationSteps: escalationSteps,
    _onCallSchedules: onCallSchedules,
    _onCallOverrides: onCallOverrides,
    _maintenanceWindows: maintenanceWindows,
    _notificationDeliveries: notificationDeliveries,
    _metricAggregates: metricAggregates,
    _probeRegions: probeRegions,
    _probes: probes,
    _domainVerifications: domainVerifications,
    _securityEvents: securityEvents,
    _workflows: workflows,
    _workflowRuns: workflowRuns,
    _stepResults: stepResults,
    _studioCollections: studioCollections,
    _studioRequests: studioRequests,
    _studioEnvironments: studioEnvironments,
    _studioHistory: studioHistory,
    _slos: slos,
    _sloBurnAlerts: sloBurnAlerts,
    _slaReports: slaReports,
    _anomalyEvents: anomalyEvents,
    _anomalySettings: anomalySettings,
    _statusPages: statusPages,
    _statusPageComponentGroups: statusPageComponentGroups,
    _statusPageComponents: statusPageComponents,
    _statusPageAnnouncements: statusPageAnnouncements,
    _statusPageAnnouncementUpdates: statusPageAnnouncementUpdates,
    _statusPageSubscribers: statusPageSubscribers,
    _deployments: deployments,
    _deploymentMappings: deploymentMappings,
    _deliveryKeys: deliveryKeys,
    _deploymentFreezes: deploymentFreezes,
    _deployGatePolicies: deployGatePolicies,
    _deployGateOverrides: deployGateOverrides,
    _deployGateDecisions: deployGateDecisions,
    enforceRls,

    setTenantOrgId(orgId) {
      currentTenantOrgId = orgId;
    },

    getTenantOrgId() {
      return currentTenantOrgId;
    },

    user: {
      async findUnique({ where }) {
        if (where.id) return users.get(where.id) || null;
        if (where.email) {
          for (const u of users.values()) {
            if (u.email.toLowerCase() === where.email.toLowerCase()) return u;
          }
        }
        if (where.emailVerifyToken) {
          for (const u of users.values()) {
            if (u.emailVerifyToken === where.emailVerifyToken) return u;
          }
        }
        if (where.passwordResetToken) {
          for (const u of users.values()) {
            if (u.passwordResetToken === where.passwordResetToken) return u;
          }
        }
        return null;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const user = {
          id,
          email: data.email,
          passwordHash: data.passwordHash,
          name: data.name || null,
          emailVerified: Boolean(data.emailVerified),
          emailVerifyToken: data.emailVerifyToken || null,
          emailVerifyExpiresAt: data.emailVerifyExpiresAt || null,
          passwordResetToken: data.passwordResetToken || null,
          passwordResetExpiresAt: data.passwordResetExpiresAt || null,
          totpSecret: data.totpSecret || null,
          totpEnabled: Boolean(data.totpEnabled),
          isPlatformAdmin: Boolean(data.isPlatformAdmin),
          isDeleted: Boolean(data.isDeleted),
          deletedAt: data.deletedAt || null,
          pseudonymousId: data.pseudonymousId || null,
          createdAt: new Date(),
          updatedAt: new Date(),
          memberships: [],
        };
        users.set(id, user);
        return user;
      },
      async update({ where, data }) {
        let user = null;
        if (where.id) user = users.get(where.id);
        else if (where.email) {
          for (const u of users.values()) {
            if (u.email.toLowerCase() === where.email.toLowerCase()) {
              user = u;
              break;
            }
          }
        }
        if (!user) throw new Error('User not found for update');
        Object.assign(user, data, { updatedAt: new Date() });
        return user;
      },
    },

    organization: {
      async findUnique({ where }) {
        if (where.id) return organizations.get(where.id) || null;
        if (where.slug) {
          for (const o of organizations.values()) {
            if (o.slug === where.slug) return o;
          }
        }
        return null;
      },
      async findMany({ where = {}, orderBy, take } = {}) {
        let out = [];
        for (const o of organizations.values()) {
          if (where.planCode && o.planCode !== where.planCode) continue;
          if (where.suspendedAt === null && o.suspendedAt !== null) continue;
          out.push({ ...o });
        }
        if (orderBy?.createdAt === 'desc') {
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        if (take) out = out.slice(0, take);
        return out;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const resolvedPlanCode = (data.planCode || data.plan || 'FREE').toUpperCase();
        const org = {
          id,
          name: data.name,
          slug: data.slug,
          aiOptIn: data.aiOptIn ?? false,
          aiMonthlyTokenBudget: data.aiMonthlyTokenBudget ?? 500000,
          plan: (data.plan || resolvedPlanCode).toLowerCase(),
          planCode: resolvedPlanCode,
          trialPlanCode: data.trialPlanCode || null,
          trialEndsAt: data.trialEndsAt ? new Date(data.trialEndsAt) : null,
          gracePeriodEndsAt: data.gracePeriodEndsAt ? new Date(data.gracePeriodEndsAt) : null,
          suspendedAt: data.suspendedAt ? new Date(data.suspendedAt) : null,
          suspendedReason: data.suspendedReason || null,
          legalHold: Boolean(data.legalHold),
          legalHoldReason: data.legalHoldReason || null,
          legalHoldSetAt: data.legalHoldSetAt ? new Date(data.legalHoldSetAt) : null,
          legalHoldSetBy: data.legalHoldSetBy || null,
          require2FA: Boolean(data.require2FA),
          ipAllowlist: data.ipAllowlist || null,
          enforceIpAllowlistForWeb: data.enforceIpAllowlistForWeb ?? true,
          enforceIpAllowlistForApiKeys: data.enforceIpAllowlistForApiKeys ?? true,
          passwordMinLength: data.passwordMinLength ?? 12,
          apiKeyMaxAgeDays: data.apiKeyMaxAgeDays ?? null,
          apiKeyRotationReminderDays: data.apiKeyRotationReminderDays ?? 14,
          correlationMode: data.correlationMode || 'SUPPRESS',
          correlationWindowMinutes: data.correlationWindowMinutes ?? 30,
          allowSuppressCriticalSev1: Boolean(data.allowSuppressCriticalSev1),
          downstreamEscalationMinutes: data.downstreamEscalationMinutes ?? 15,
          raiseSeverityForTopTierCustomers: Boolean(data.raiseSeverityForTopTierCustomers),
          topTierCustomerTiers: data.topTierCustomerTiers ?? ['ENTERPRISE', 'VIP'],
          runbookActionsEnabled: Boolean(data.runbookActionsEnabled),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        organizations.set(id, org);
        return org;
      },
      async update({ where, data }) {
        const org = organizations.get(where.id);
        if (!org) throw new Error(`Organization not found: ${where.id}`);
        const nextData = { ...data };
        if (nextData.planCode && !nextData.plan) {
          nextData.plan = String(nextData.planCode).toLowerCase();
        } else if (nextData.plan && !nextData.planCode) {
          nextData.planCode = String(nextData.plan).toUpperCase();
        }
        const updated = {
          ...org,
          ...nextData,
          updatedAt: new Date(),
        };
        organizations.set(where.id, updated);
        return updated;
      },
      async delete({ where }) {
        const org = organizations.get(where.id);
        if (!org) throw new Error(`Organization not found: ${where.id}`);
        organizations.delete(where.id);
        return org;
      },
      async count({ where = {} } = {}) {
        if (where.id) return organizations.has(where.id) ? 1 : 0;
        return organizations.size;
      },
    },

    customRole: {
      async findUnique({ where }) {
        if (where.id) return customRoles.get(where.id) || null;
        if (where.organizationId_name) {
          const { organizationId, name } = where.organizationId_name;
          for (const r of customRoles.values()) {
            if (r.organizationId === organizationId && r.name === name) return r;
          }
        }
        return null;
      },
      async findMany({ where = {} }) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const r of customRoles.values()) {
          if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) continue;
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          results.push(r);
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const role = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          description: data.description || null,
          permissions: Array.isArray(data.permissions) ? data.permissions : [],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        customRoles.set(id, role);
        return role;
      },
    },

    membership: {
      async findUnique({ where }) {
        if (where.organizationId_userId) {
          const { organizationId, userId } = where.organizationId_userId;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && organizationId !== rlsOrg) return null;
          const key = `${organizationId}:${userId}`;
          const mem = memberships.get(key);
          if (!mem) return null;
          return {
            ...mem,
            organization: organizations.get(mem.organizationId),
            user: users.get(mem.userId),
            customRole: mem.customRoleId ? customRoles.get(mem.customRoleId) : null,
          };
        }
        return null;
      },
      async findFirst({ where }) {
        const rlsOrg = getRlsOrgId();
        for (const m of memberships.values()) {
          if (enforceRls && rlsOrg && m.organizationId !== rlsOrg) continue;
          const matchOrg = !where.organizationId || m.organizationId === where.organizationId;
          const matchUser = !where.userId || m.userId === where.userId;
          let matchEmail = true;
          if (where.user?.email) {
            const u = users.get(m.userId);
            matchEmail = u && u.email.toLowerCase() === where.user.email.toLowerCase();
          }
          if (matchOrg && matchUser && matchEmail) {
            return {
              ...m,
              organization: organizations.get(m.organizationId),
              user: users.get(m.userId),
              customRole: m.customRoleId ? customRoles.get(m.customRoleId) : null,
            };
          }
        }
        return null;
      },
      async findMany({ where = {} }) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const m of memberships.values()) {
          if (enforceRls && rlsOrg && m.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && m.organizationId !== where.organizationId) continue;

          results.push({
            ...m,
            organization: organizations.get(m.organizationId),
            user: users.get(m.userId),
            customRole: m.customRoleId ? customRoles.get(m.customRoleId) : null,
          });
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const mem = {
          id,
          organizationId: data.organizationId,
          userId: data.userId,
          role: data.role || 'VIEWER',
          customRoleId: data.customRoleId || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memberships.set(`${data.organizationId}:${data.userId}`, mem);

        const u = users.get(data.userId);
        if (u) {
          u.memberships = u.memberships || [];
          u.memberships.push({
            ...mem,
            organization: organizations.get(data.organizationId),
          });
        }
        return mem;
      },
      async upsert({ where, create, update }) {
        const { organizationId, userId } = where.organizationId_userId;
        checkRlsWrite(organizationId);
        const key = `${organizationId}:${userId}`;
        const existing = memberships.get(key);
        if (existing) {
          existing.role = update.role;
          if (update.customRoleId !== undefined) existing.customRoleId = update.customRoleId;
          existing.updatedAt = new Date();
          return existing;
        }
        return mockDb.membership.create({ data: create });
      },
    },

    refreshToken: {
      async findUnique({ where }) {
        if (where.tokenHash) {
          const record = refreshTokens.get(where.tokenHash);
          if (!record) return null;
          return {
            ...record,
            user: users.get(record.userId),
          };
        }
        return null;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const record = {
          id,
          userId: data.userId,
          tokenHash: data.tokenHash,
          family: data.family,
          ipAddress: data.ipAddress || null,
          userAgent: data.userAgent || null,
          lastUsedAt: data.lastUsedAt || null,
          isRevoked: Boolean(data.isRevoked),
          expiresAt: data.expiresAt,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        refreshTokens.set(data.tokenHash, record);
        return record;
      },
      async update({ where, data }) {
        let record = null;
        if (where.tokenHash) record = refreshTokens.get(where.tokenHash);
        else if (where.id) {
          for (const r of refreshTokens.values()) {
            if (r.id === where.id) {
              record = r;
              break;
            }
          }
        }
        if (record) {
          Object.assign(record, data, { updatedAt: new Date() });
          return record;
        }
        throw new Error('RefreshToken not found for update');
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const r of refreshTokens.values()) {
          if (where.family && r.family !== where.family) continue;
          if (where.userId && r.userId !== where.userId) continue;
          if (where.isRevoked !== undefined && r.isRevoked !== where.isRevoked) continue;
          Object.assign(r, data, { updatedAt: new Date() });
          count++;
        }
        return { count };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const out = [];
        for (const r of refreshTokens.values()) {
          if (where.userId && r.userId !== where.userId) continue;
          if (where.isRevoked !== undefined && r.isRevoked !== where.isRevoked) continue;
          if (where.expiresAt?.gt && new Date(r.expiresAt) <= new Date(where.expiresAt.gt))
            continue;
          out.push({ ...r });
        }
        if (orderBy?.createdAt === 'desc') {
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        return out;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [k, r] of refreshTokens.entries()) {
          if (where.userId && r.userId !== where.userId) continue;
          if (where.id && r.id !== where.id) continue;
          refreshTokens.delete(k);
          count++;
        }
        return { count };
      },
    },

    invitation: {
      async findUnique({ where }) {
        if (where.token) return invitations.get(where.token) || null;
        return null;
      },
      async findMany({ where = {} }) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const inv of invitations.values()) {
          if (enforceRls && rlsOrg && inv.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && inv.organizationId !== where.organizationId) continue;
          results.push(inv);
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const inv = {
          id,
          organizationId: data.organizationId,
          email: data.email,
          role: data.role || 'VIEWER',
          customRoleId: data.customRoleId || null,
          token: data.token,
          expiresAt: data.expiresAt,
          status: 'PENDING',
          invitedById: data.invitedById || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        invitations.set(data.token, inv);
        return inv;
      },
      async update({ where, data }) {
        let inv = null;
        if (where.token) inv = invitations.get(where.token);
        else if (where.id) {
          for (const i of invitations.values()) {
            if (i.id === where.id) {
              inv = i;
              break;
            }
          }
        }
        if (inv) {
          checkRlsWrite(inv.organizationId);
          Object.assign(inv, data, { updatedAt: new Date() });
          return inv;
        }
        throw new Error('Invitation not found for update');
      },
    },

    apiKey: {
      async findUnique({ where, include } = {}) {
        let found = null;
        if (where.keyHash) {
          for (const k of apiKeys.values()) {
            if (k.keyHash === where.keyHash) {
              found = k;
              break;
            }
          }
        } else if (where.id) {
          found = apiKeys.get(where.id) || null;
        }
        if (!found) return null;
        if (include?.organization) {
          return {
            ...found,
            organization: organizations.get(found.organizationId) || null,
          };
        }
        return found;
      },
      async findMany({ where = {} }) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const k of apiKeys.values()) {
          if (enforceRls && rlsOrg && k.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && k.organizationId !== where.organizationId) continue;
          if (where.isRevoked !== undefined && k.isRevoked !== where.isRevoked) continue;
          results.push(k);
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const key = {
          id,
          organizationId: data.organizationId,
          userId: data.userId || null,
          name: data.name,
          keyHash: data.keyHash,
          keyPrefix: data.keyPrefix,
          scopes: Array.isArray(data.scopes) ? data.scopes : [],
          lastUsedAt: null,
          expiresAt: data.expiresAt || null,
          isRevoked: Boolean(data.isRevoked),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        apiKeys.set(id, key);
        return key;
      },
      async update({ where, data }) {
        const key = apiKeys.get(where.id);
        if (!key) throw new Error('ApiKey not found');
        checkRlsWrite(key.organizationId);
        Object.assign(key, data, { updatedAt: new Date() });
        return key;
      },
    },

    monitor: {
      async findUnique({ where }) {
        if (where.id) {
          const m = monitors.get(where.id);
          if (!m) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && m.organizationId !== rlsOrg) return null;
          return m;
        }
        return null;
      },
      async findMany({ where = {} } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const m of monitors.values()) {
          if (enforceRls && rlsOrg && m.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && m.organizationId !== where.organizationId) continue;
          results.push(m);
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const mon = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          url: data.url,
          method: data.method || 'GET',
          intervalSeconds: data.intervalSeconds || 60,
          timeoutSeconds: data.timeoutSeconds || 30,
          status: 'ACTIVE',
          headers: data.headers || {},
          body: data.body || null,
          assertionConfig: data.assertionConfig || { expectedStatusCode: 200 },
          encryptedAuth: data.encryptedAuth || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        monitors.set(id, mon);
        return mon;
      },
      async update({ where, data }) {
        const mon = monitors.get(where.id);
        if (!mon) throw new Error('Monitor not found');
        checkRlsWrite(mon.organizationId);
        Object.assign(mon, data, { updatedAt: new Date() });
        return mon;
      },
    },

    serviceGroup: {
      async findUnique({ where }) {
        if (where.id) {
          const g = serviceGroups.get(where.id);
          if (!g) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && g.organizationId !== rlsOrg) return null;
          return g;
        }
        if (where.organizationId_name) {
          const { organizationId, name } = where.organizationId_name;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && organizationId !== rlsOrg) return null;
          for (const g of serviceGroups.values()) {
            if (
              g.organizationId === organizationId &&
              g.name.toLowerCase() === name.toLowerCase()
            ) {
              return g;
            }
          }
        }
        return null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' } } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const g of serviceGroups.values()) {
          if (enforceRls && rlsOrg && g.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && g.organizationId !== where.organizationId) continue;
          if (where.managedBy && (g.managedBy || 'UI') !== where.managedBy) continue;
          if (where.syncKey && g.syncKey !== where.syncKey) continue;
          results.push(g);
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const group = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          description: data.description || null,
          managedBy: data.managedBy || 'UI',
          syncKey: data.syncKey ?? null,
          sourceRepo: data.sourceRepo ?? null,
          lastSyncedAt: data.lastSyncedAt ?? null,
          syncHash: data.syncHash ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        serviceGroups.set(id, group);
        return group;
      },
      async update({ where, data }) {
        const g = serviceGroups.get(where.id);
        if (!g) throw new Error('ServiceGroup not found');
        checkRlsWrite(g.organizationId);
        Object.assign(g, data, { updatedAt: new Date() });
        return g;
      },
      async delete({ where }) {
        const g = serviceGroups.get(where.id);
        if (!g) throw new Error('ServiceGroup not found');
        checkRlsWrite(g.organizationId);
        serviceGroups.delete(where.id);
        return g;
      },
    },

    service: {
      async findUnique({ where, include }) {
        if (where.id) {
          const s = services.get(where.id);
          if (!s) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) return null;
          const result = { ...s };
          if (include?.serviceGroup && s.serviceGroupId) {
            result.serviceGroup = serviceGroups.get(s.serviceGroupId) || null;
          }
          return result;
        }
        return null;
      },
      async findFirst({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const s of services.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.id && s.id !== where.id) continue;
          if (where.status !== undefined) {
            if (typeof where.status === 'string' && s.status !== where.status) continue;
            if (where.status?.not && s.status === where.status.not) continue;
            if (where.status?.in && !where.status.in.includes(s.status)) continue;
            if (where.status?.notIn && where.status.notIn.includes(s.status)) continue;
          }
          if (where.name && s.name !== where.name) continue;
          const result = { ...s };
          if (include?.serviceGroup && s.serviceGroupId) {
            result.serviceGroup = serviceGroups.get(s.serviceGroupId) || null;
          }
          return result;
        }
        return null;
      },
      async findMany({
        where = {},
        orderBy = { createdAt: 'desc' },
        skip = 0,
        take,
        include,
      } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const s of services.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.serviceGroupId && s.serviceGroupId !== where.serviceGroupId) continue;
          if (where.environment && s.environment !== where.environment) continue;
          if (where.status !== undefined) {
            if (typeof where.status === 'string' && s.status !== where.status) continue;
            if (where.status?.not && s.status === where.status.not) continue;
            if (where.status?.in && !where.status.in.includes(s.status)) continue;
            if (where.status?.notIn && where.status.notIn.includes(s.status)) continue;
          }
          if (where.criticality && s.criticality !== where.criticality) continue;
          if (where.owner && s.owner !== where.owner) continue;
          if (where.team && s.team !== where.team) continue;
          if (where.managedBy && (s.managedBy || 'UI') !== where.managedBy) continue;
          if (where.syncKey && s.syncKey !== where.syncKey) continue;
          if (where.tags) {
            if (where.tags.has && !s.tags.includes(where.tags.has)) continue;
            if (where.tags.hasSome && !where.tags.hasSome.some((t) => s.tags.includes(t))) continue;
            if (where.tags.hasEvery && !where.tags.hasEvery.every((t) => s.tags.includes(t)))
              continue;
          }
          if (where.search) {
            const q = where.search.toLowerCase();
            const matches = s.name.toLowerCase().includes(q) || s.url.toLowerCase().includes(q);
            if (!matches) continue;
          }
          if (where.OR) {
            const matches = where.OR.some((cond) => {
              if (cond.name?.contains) {
                return s.name.toLowerCase().includes(cond.name.contains.toLowerCase());
              }
              if (cond.url?.contains) {
                return s.url.toLowerCase().includes(cond.url.contains.toLowerCase());
              }
              return false;
            });
            if (!matches) continue;
          }

          const item = { ...s };
          if (include?.serviceGroup && s.serviceGroupId) {
            item.serviceGroup = serviceGroups.get(s.serviceGroupId) || null;
          }
          results.push(item);
        }

        // Ordering
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['createdAt', 'desc'];
          results.sort((a, b) => {
            const valA = a[field];
            const valB = b[field];
            if (valA === valB) return 0;
            if (valA === null || valA === undefined) return 1;
            if (valB === null || valB === undefined) return -1;
            const cmp = valA < valB ? -1 : 1;
            return direction.toLowerCase() === 'desc' ? -cmp : cmp;
          });
        }

        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + take);
        }

        return results;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.service.findMany({ where, skip: 0, take: 999999 });
        return list.length;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const serv = {
          id,
          organizationId: data.organizationId,
          serviceGroupId: data.serviceGroupId || null,
          name: data.name,
          url: data.url,
          method: data.method || 'GET',
          headers: data.headers || {},
          query: data.query || null,
          body: data.body || null,
          authType: data.authType || 'none',
          encryptedCredentials: data.encryptedCredentials || null,
          expectedStatus: data.expectedStatus || 200,
          timeout: data.timeout || 30,
          interval: data.interval || 60,
          retries: data.retries || 0,
          tags: Array.isArray(data.tags) ? data.tags : [],
          owner: data.owner || null,
          team: data.team || null,
          criticality: data.criticality || 'MEDIUM',
          environment: data.environment || 'prod',
          regions: Array.isArray(data.regions) ? data.regions : ['us-east-1'],
          status: data.status || 'OPERATIONAL',
          effectiveStatus: data.effectiveStatus || data.status || 'OPERATIONAL',
          propagationReason: data.propagationReason || null,
          consecutiveFailures: data.consecutiveFailures || 0,
          consecutiveSuccesses: data.consecutiveSuccesses || 0,
          failureThreshold: data.failureThreshold || 3,
          successThreshold: data.successThreshold || 2,
          quorumCount: data.quorumCount || 1,
          checkType: data.checkType || 'HTTP',
          checkConfig: data.checkConfig || {},
          assertions: data.assertions || [],
          managedBy: data.managedBy || 'UI',
          syncKey: data.syncKey ?? null,
          sourceRepo: data.sourceRepo ?? null,
          lastSyncedAt: data.lastSyncedAt ?? null,
          syncHash: data.syncHash ?? null,
          secretRefs: data.secretRefs ?? null,
          lastCheckedAt: data.lastCheckedAt || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        services.set(id, serv);
        return serv;
      },
      async update({ where, data }) {
        const s = services.get(where.id);
        if (!s) throw new Error('Service not found');
        checkRlsWrite(s.organizationId);
        Object.assign(s, data, { updatedAt: new Date() });
        return s;
      },
      async delete({ where }) {
        const s = services.get(where.id);
        if (!s) throw new Error('Service not found');
        checkRlsWrite(s.organizationId);
        services.delete(where.id);
        return s;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const s of Array.from(services.values())) {
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          services.delete(s.id);
          count++;
        }
        return { count };
      },
    },

    checkResult: {
      async findUnique({ where }) {
        if (!where.id) return null;
        const rlsOrg = getRlsOrgId();
        const cr = checkResults.get(where.id);
        if (!cr) return null;
        if (enforceRls && rlsOrg && cr.organizationId !== rlsOrg) return null;
        return { ...cr };
      },
      async findFirst({ where = {} } = {}) {
        const list = await mockDb.checkResult.findMany({ where, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy = { checkedAt: 'desc' }, skip = 0, take = 100 } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const cr of checkResults.values()) {
          if (enforceRls && rlsOrg && cr.organizationId !== rlsOrg) continue;
          if (where.organizationId && cr.organizationId !== where.organizationId) continue;
          if (where.serviceId) {
            if (typeof where.serviceId === 'object' && Array.isArray(where.serviceId.in)) {
              if (!where.serviceId.in.includes(cr.serviceId)) continue;
            } else if (cr.serviceId !== where.serviceId) {
              continue;
            }
          }
          if (where.monitorId && cr.monitorId !== where.monitorId) continue;
          if (where.isSuccess !== undefined && cr.isSuccess !== where.isSuccess) continue;
          if (where.checkedAt) {
            const ts = new Date(cr.checkedAt).getTime();
            if (where.checkedAt.gte && ts < new Date(where.checkedAt.gte).getTime()) continue;
            if (where.checkedAt.lte && ts > new Date(where.checkedAt.lte).getTime()) continue;
          }
          results.push(cr);
        }
        const dir = orderBy?.checkedAt === 'asc' ? 1 : -1;
        results.sort(
          (a, b) => dir * (new Date(a.checkedAt).getTime() - new Date(b.checkedAt).getTime())
        );
        if (skip) results = results.slice(skip);
        if (take) results = results.slice(0, take);
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const record = {
          id,
          ...data,
          checkedAt: data.checkedAt || new Date(),
        };
        checkResults.set(id, record);
        return record;
      },
      async createMany({ data }) {
        let count = 0;
        for (const item of data) {
          checkRlsWrite(item.organizationId);
          const id = item.id || crypto.randomUUID();
          checkResults.set(id, { id, ...item, checkedAt: item.checkedAt || new Date() });
          count++;
        }
        return { count };
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.checkResult.findMany({ where, take: 999999 });
        return list.length;
      },
    },

    incident: {
      async findUnique({ where, include }) {
        let inc = null;
        if (where.id) {
          inc = incidents.get(where.id);
        } else if (where.ackToken) {
          for (const i of incidents.values()) {
            if (i.ackToken === where.ackToken) {
              inc = i;
              break;
            }
          }
        }
        if (!inc) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && inc.organizationId !== rlsOrg) return null;
        const res = { ...inc };
        if (include?.service && inc.serviceId) {
          res.service = services.get(inc.serviceId) || null;
        }
        if (include?.escalationPolicy && inc.escalationPolicyId) {
          res.escalationPolicy = escalationPolicies.get(inc.escalationPolicyId) || null;
        }
        if (include?.events) {
          res.events = Array.from(incidentEvents.values())
            .filter((e) => e.incidentId === inc.id)
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        }
        if (include?.comments) {
          res.comments = Array.from(incidentComments.values())
            .filter((c) => c.incidentId === inc.id)
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        }
        if (include?.links) {
          res.links = Array.from(incidentLinks.values()).filter((l) => l.incidentId === inc.id);
        }
        if (include?.notificationDeliveries) {
          res.notificationDeliveries = Array.from(notificationDeliveries.values()).filter(
            (d) => d.incidentId === inc.id
          );
        }
        return res;
      },
      async findFirst({ where = {}, include, orderBy } = {}) {
        const list = await mockDb.incident.findMany({ where, include, orderBy, take: 1 });
        return list[0] || null;
      },
      async findMany({
        where = {},
        orderBy = { createdAt: 'desc' },
        skip = 0,
        take = 50,
        include,
      } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const inc of incidents.values()) {
          if (enforceRls && rlsOrg && inc.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && inc.organizationId !== where.organizationId) continue;
          if (where.serviceId && inc.serviceId !== where.serviceId) continue;
          if (where.workflowId && inc.workflowId !== where.workflowId) continue;
          if (where.browserMonitorId && inc.browserMonitorId !== where.browserMonitorId) continue;
          if (where.severity && inc.severity !== where.severity) continue;

          // Status matching: exact, in array, or not
          if (where.status !== undefined) {
            if (typeof where.status === 'string' && inc.status !== where.status) continue;
            if (where.status?.not && inc.status === where.status.not) continue;
            if (where.status?.in && !where.status.in.includes(inc.status)) continue;
            if (where.status?.notIn && where.status.notIn.includes(inc.status)) continue;
          }

          const item = { ...inc };
          if (include?.service && inc.serviceId) {
            item.service = services.get(inc.serviceId) || null;
          }
          if (include?.events) {
            item.events = Array.from(incidentEvents.values())
              .filter((e) => e.incidentId === inc.id)
              .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
          }
          if (include?.comments) {
            item.comments = Array.from(incidentComments.values())
              .filter((c) => c.incidentId === inc.id)
              .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
          }
          if (include?.links) {
            item.links = Array.from(incidentLinks.values()).filter((l) => l.incidentId === inc.id);
          }
          if (include?.escalationPolicy && inc.escalationPolicyId) {
            const ep = escalationPolicies.get(inc.escalationPolicyId);
            if (ep) {
              const policyObj = { ...ep };
              if (include?.escalationPolicy?.include?.steps) {
                policyObj.steps = Array.from(escalationSteps.values())
                  .filter((s) => s.escalationPolicyId === ep.id)
                  .sort((a, b) => a.stepOrder - b.stepOrder);
              }
              item.escalationPolicy = policyObj;
            } else {
              item.escalationPolicy = null;
            }
          }
          if (include?.notificationDeliveries) {
            item.notificationDeliveries = Array.from(notificationDeliveries.values()).filter(
              (d) => d.incidentId === inc.id
            );
          }
          results.push(item);
        }

        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['createdAt', 'desc'];
          results.sort((a, b) => {
            const valA = a[field];
            const valB = b[field];
            if (valA === valB) return 0;
            if (valA === null || valA === undefined) return 1;
            if (valB === null || valB === undefined) return -1;
            const cmp = valA < valB ? -1 : 1;
            return direction.toLowerCase() === 'desc' ? -cmp : cmp;
          });
        }

        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }

        return results;
      },
      async create({ data, include }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const inc = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId || null,
          monitorId: data.monitorId || null,
          workflowId: data.workflowId || null,
          browserMonitorId: data.browserMonitorId || null,
          status: data.status || 'DETECTED',
          severity: data.severity || 'SEV2',
          title: data.title,
          summary: data.summary || null,
          rootCause: data.rootCause || null,
          assignedTo: data.assignedTo || null,
          mergedIntoId: data.mergedIntoId || null,
          metadata: data.metadata || null,
          impactedServices: data.impactedServices || null,
          impactCount: data.impactCount ?? 0,
          impactScore: data.impactScore ?? 0,
          affectedCustomerCount: data.affectedCustomerCount ?? 0,
          affectedCustomers: data.affectedCustomers || null,
          suppressedAlertCount: data.suppressedAlertCount ?? 0,
          correlationDecisions: data.correlationDecisions || null,
          suppressedServices: data.suppressedServices || null,
          probableOriginId: data.probableOriginId || null,
          probableOriginReason: data.probableOriginReason || null,
          escalationPolicyId: data.escalationPolicyId || null,
          incidentNumber: data.incidentNumber ?? null,
          currentEscalationStep: data.currentEscalationStep || 0,
          lastEscalatedAt: data.lastEscalatedAt || null,
          ackToken: data.ackToken || crypto.randomBytes(24).toString('hex'),
          detectedAt: data.detectedAt || new Date(),
          startedAt: data.startedAt || new Date(),
          acknowledgedAt: data.acknowledgedAt || null,
          resolvedAt: data.resolvedAt || null,
          mttdSeconds: data.mttdSeconds || null,
          mttrSeconds: data.mttrSeconds || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        incidents.set(id, inc);
        const res = { ...inc };
        if (include?.events) res.events = [];
        if (include?.comments) res.comments = [];
        if (include?.links) res.links = [];
        return res;
      },
      async update({ where, data }) {
        const inc = incidents.get(where.id);
        if (!inc) throw new Error('Incident not found');
        checkRlsWrite(inc.organizationId);
        Object.assign(inc, data, { updatedAt: new Date() });
        return inc;
      },
      async delete({ where }) {
        const inc = incidents.get(where.id);
        if (!inc) throw new Error('Incident not found');
        checkRlsWrite(inc.organizationId);
        incidents.delete(where.id);
        return inc;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.incident.findMany({ where, take: 999999 });
        return list.length;
      },
    },

    incidentEvent: {
      async findMany({ where = {}, orderBy = { createdAt: 'asc' } } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const e of incidentEvents.values()) {
          if (enforceRls && rlsOrg && e.organizationId !== rlsOrg) continue;
          if (where.organizationId && e.organizationId !== where.organizationId) continue;
          if (where.incidentId && e.incidentId !== where.incidentId) continue;
          results.push(e);
        }
        results.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const ev = {
          id,
          organizationId: data.organizationId,
          incidentId: data.incidentId,
          type: data.type,
          fromStatus: data.fromStatus || null,
          toStatus: data.toStatus || null,
          description: data.description,
          actorId: data.actorId || null,
          metadata: data.metadata || null,
          createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
        };
        incidentEvents.set(id, ev);
        return ev;
      },
    },

    incidentComment: {
      async findUnique({ where }) {
        if (where.id) {
          const c = incidentComments.get(where.id);
          return c ? { ...c } : null;
        }
        if (where.externalId) {
          for (const c of incidentComments.values()) {
            if (c.externalId === where.externalId) return { ...c };
          }
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const c of incidentComments.values()) {
          if (enforceRls && rlsOrg && c.organizationId !== rlsOrg) continue;
          if (where.organizationId && c.organizationId !== where.organizationId) continue;
          if (where.incidentId && c.incidentId !== where.incidentId) continue;
          if (where.externalId && c.externalId !== where.externalId) continue;
          return { ...c };
        }
        return null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'asc' }, include } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const c of incidentComments.values()) {
          if (enforceRls && rlsOrg && c.organizationId !== rlsOrg) continue;
          if (where.organizationId && c.organizationId !== where.organizationId) continue;
          if (where.incidentId && c.incidentId !== where.incidentId) continue;
          const item = { ...c };
          if (include?.user && c.userId) {
            item.user = users.get(c.userId) || null;
          }
          results.push(item);
        }
        results.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        return results;
      },
      async create({ data, include }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const comment = {
          id,
          organizationId: data.organizationId,
          incidentId: data.incidentId,
          userId: data.userId || null,
          content: data.content,
          source: data.source || 'WEB',
          externalId: data.externalId ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        incidentComments.set(id, comment);
        const res = { ...comment };
        if (include?.user && comment.userId) {
          res.user = users.get(comment.userId) || null;
        }
        return res;
      },
    },

    incidentLink: {
      async findMany({ where = {} } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const l of incidentLinks.values()) {
          if (enforceRls && rlsOrg && l.organizationId !== rlsOrg) continue;
          if (where.organizationId && l.organizationId !== where.organizationId) continue;
          if (where.incidentId && l.incidentId !== where.incidentId) continue;
          if (where.type && l.type !== where.type) continue;
          if (where.deploymentId && l.deploymentId !== where.deploymentId) continue;
          results.push(l);
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const link = {
          id,
          organizationId: data.organizationId,
          incidentId: data.incidentId,
          targetIncidentId: data.targetIncidentId || null,
          deploymentId: data.deploymentId || null,
          url: data.url || null,
          title: data.title,
          type: data.type || 'RELATED',
          metadata: data.metadata || null,
          createdAt: new Date(),
        };
        incidentLinks.set(id, link);
        return link;
      },
    },

    auditLog: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const log = {
          id,
          organizationId: data.organizationId,
          userId: data.userId || null,
          action: data.action,
          entityType: data.entityType,
          entityId: data.entityId || null,
          ipAddress: data.ipAddress || null,
          userAgent: data.userAgent || null,
          before: data.before || null,
          after: data.after || null,
          details: data.details || null,
          sequence: data.sequence ?? 0,
          prevHash: data.prevHash ?? null,
          hash: data.hash ?? null,
          createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
        };
        auditLogs.set(id, log);
        return log;
      },
      async findFirst({ where = {}, orderBy = { createdAt: 'desc' } } = {}) {
        const list = await mockDb.auditLog.findMany({ where, orderBy, skip: 0, take: 1 });
        return list[0] || null;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, log] of auditLogs.entries()) {
          if (where.organizationId && log.organizationId !== where.organizationId) continue;
          if (where.createdAt?.lt && new Date(log.createdAt) >= new Date(where.createdAt.lt))
            continue;
          auditLogs.delete(id);
          count++;
        }
        return { count };
      },
      async count({ where = {} }) {
        const list = await mockDb.auditLog.findMany({ where });
        return list.length;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take = 50 }) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const log of auditLogs.values()) {
          if (enforceRls && rlsOrg && log.organizationId !== rlsOrg) continue;
          if (where.organizationId && log.organizationId !== where.organizationId) continue;
          if (
            where.action &&
            log.action !== where.action &&
            !log.action.toLowerCase().includes(where.action.toLowerCase())
          )
            continue;
          if (where.userId && log.userId !== where.userId) continue;
          if (where.entityType && log.entityType.toLowerCase() !== where.entityType.toLowerCase())
            continue;
          if (where.entityId && log.entityId !== where.entityId) continue;
          if (where.createdAt) {
            if (where.createdAt.gte && new Date(log.createdAt) < new Date(where.createdAt.gte))
              continue;
            if (where.createdAt.lte && new Date(log.createdAt) > new Date(where.createdAt.lte))
              continue;
            if (where.createdAt.lt && new Date(log.createdAt) >= new Date(where.createdAt.lt))
              continue;
          }

          results.push({
            ...log,
            user: log.userId ? users.get(log.userId) : null,
          });
        }

        results.sort((a, b) => {
          if (orderBy?.sequence) {
            return orderBy.sequence === 'asc'
              ? (a.sequence || 0) - (b.sequence || 0)
              : (b.sequence || 0) - (a.sequence || 0);
          }
          const dateA = new Date(a.createdAt).getTime();
          const dateB = new Date(b.createdAt).getTime();
          return orderBy?.createdAt === 'asc' ? dateA - dateB : dateB - dateA;
        });

        if (typeof skip === 'number' && typeof take === 'number') {
          return results.slice(skip, skip + take);
        }
        return results;
      },
    },

    organizationKey: {
      async findFirst({ where }) {
        const matching = [];
        for (const k of organizationKeys.values()) {
          if (where.organizationId && k.organizationId !== where.organizationId) continue;
          if (where.status && k.status !== where.status) continue;
          matching.push(k);
        }
        return matching[0] || null;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const key = {
          id,
          organizationId: data.organizationId,
          keyVersion: data.keyVersion || 1,
          encryptedKey: data.encryptedKey,
          masterKeyId: data.masterKeyId || 'v1',
          algorithm: data.algorithm || 'aes-256-gcm',
          status: data.status || 'ACTIVE',
          createdAt: new Date(),
          rotatedAt: null,
        };
        organizationKeys.set(`${data.organizationId}:${key.keyVersion}`, key);
        return key;
      },
    },

    alertChannel: {
      async findUnique({ where }) {
        if (where.id) {
          const ch = alertChannels.get(where.id);
          if (!ch) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && ch.organizationId !== rlsOrg) return null;
          return ch;
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        const list = await mockDb.alertChannel.findMany({ where, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const ch of alertChannels.values()) {
          if (enforceRls && rlsOrg && ch.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && ch.organizationId !== where.organizationId) continue;
          if (where.type && ch.type !== where.type) continue;
          if (where.isEnabled !== undefined && ch.isEnabled !== where.isEnabled) continue;
          if (where.id && ch.id !== where.id) continue;
          if (where.id?.in && !where.id.in.includes(ch.id)) continue;
          results.push(ch);
        }
        results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const ch = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          type: data.type,
          config: data.config || {},
          encryptedSecret: data.encryptedSecret || null,
          isEnabled: data.isEnabled !== undefined ? Boolean(data.isEnabled) : true,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        alertChannels.set(id, ch);
        return ch;
      },
      async update({ where, data }) {
        const ch = alertChannels.get(where.id);
        if (!ch) throw new Error('AlertChannel not found');
        checkRlsWrite(ch.organizationId);
        Object.assign(ch, data, { updatedAt: new Date() });
        return ch;
      },
      async delete({ where }) {
        const ch = alertChannels.get(where.id);
        if (!ch) throw new Error('AlertChannel not found');
        checkRlsWrite(ch.organizationId);
        alertChannels.delete(where.id);
        return ch;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.alertChannel.findMany({ where });
        return list.length;
      },
    },

    alertRule: {
      async findUnique({ where, include }) {
        if (where.id) {
          const rule = alertRules.get(where.id);
          if (!rule) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && rule.organizationId !== rlsOrg) return null;
          const res = { ...rule };
          if (include?.escalationPolicy && rule.escalationPolicyId) {
            res.escalationPolicy = escalationPolicies.get(rule.escalationPolicyId) || null;
          }
          return res;
        }
        return null;
      },
      async findFirst({ where = {}, include } = {}) {
        const list = await mockDb.alertRule.findMany({ where, include, take: 1 });
        return list[0] || null;
      },
      async findMany({
        where = {},
        orderBy = { createdAt: 'desc' },
        skip = 0,
        take,
        include,
      } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const rule of alertRules.values()) {
          if (enforceRls && rlsOrg && rule.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && rule.organizationId !== where.organizationId) continue;
          if (where.isEnabled !== undefined && rule.isEnabled !== where.isEnabled) continue;
          if (where.escalationPolicyId && rule.escalationPolicyId !== where.escalationPolicyId)
            continue;
          if (where.managedBy && (rule.managedBy || 'UI') !== where.managedBy) continue;
          if (where.syncKey && rule.syncKey !== where.syncKey) continue;
          const res = { ...rule };
          if (include?.escalationPolicy && rule.escalationPolicyId) {
            res.escalationPolicy = escalationPolicies.get(rule.escalationPolicyId) || null;
          }
          results.push(res);
        }
        results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data, include }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const rule = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          description: data.description || null,
          isEnabled: data.isEnabled !== undefined ? Boolean(data.isEnabled) : true,
          serviceIds: Array.isArray(data.serviceIds) ? data.serviceIds : [],
          environments: Array.isArray(data.environments) ? data.environments : [],
          severities: Array.isArray(data.severities) ? data.severities : [],
          team: data.team || null,
          channelIds: Array.isArray(data.channelIds) ? data.channelIds : [],
          escalationPolicyId: data.escalationPolicyId || null,
          quietHours: data.quietHours || null,
          warRoomEnabled: Boolean(data.warRoomEnabled),
          ruleType: data.ruleType || 'INCIDENT_ROUTING',
          metricName: data.metricName ?? null,
          metricHost: data.metricHost ?? null,
          conditionOp: data.conditionOp ?? null,
          threshold: data.threshold ?? null,
          evaluationWindowMinutes: data.evaluationWindowMinutes ?? 5,
          sustainedMinutes: data.sustainedMinutes ?? 1,
          anomalySensitivity: data.anomalySensitivity || 'medium',
          metricSeverity: data.metricSeverity ?? null,
          managedBy: data.managedBy || 'UI',
          syncKey: data.syncKey ?? null,
          sourceRepo: data.sourceRepo ?? null,
          lastSyncedAt: data.lastSyncedAt ?? null,
          syncHash: data.syncHash ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        alertRules.set(id, rule);
        const res = { ...rule };
        if (include?.escalationPolicy && rule.escalationPolicyId) {
          res.escalationPolicy = escalationPolicies.get(rule.escalationPolicyId) || null;
        }
        return res;
      },
      async update({ where, data, include }) {
        const rule = alertRules.get(where.id);
        if (!rule) throw new Error('AlertRule not found');
        checkRlsWrite(rule.organizationId);
        Object.assign(rule, data, { updatedAt: new Date() });
        const res = { ...rule };
        if (include?.escalationPolicy && rule.escalationPolicyId) {
          res.escalationPolicy = escalationPolicies.get(rule.escalationPolicyId) || null;
        }
        return res;
      },
      async delete({ where }) {
        const rule = alertRules.get(where.id);
        if (!rule) throw new Error('AlertRule not found');
        checkRlsWrite(rule.organizationId);
        alertRules.delete(where.id);
        return rule;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.alertRule.findMany({ where });
        return list.length;
      },
    },

    escalationPolicy: {
      async findUnique({ where, include }) {
        if (where.id) {
          const ep = escalationPolicies.get(where.id);
          if (!ep) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && ep.organizationId !== rlsOrg) return null;
          const res = { ...ep };
          if (include?.steps) {
            res.steps = Array.from(escalationSteps.values())
              .filter((s) => s.escalationPolicyId === ep.id)
              .sort((a, b) => a.stepOrder - b.stepOrder);
          }
          return res;
        }
        return null;
      },
      async findFirst({ where = {}, include } = {}) {
        const list = await mockDb.escalationPolicy.findMany({ where, include, take: 1 });
        return list[0] || null;
      },
      async findMany({
        where = {},
        orderBy = { createdAt: 'desc' },
        skip = 0,
        take,
        include,
      } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const ep of escalationPolicies.values()) {
          if (enforceRls && rlsOrg && ep.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && ep.organizationId !== where.organizationId) continue;
          if (where.managedBy && (ep.managedBy || 'UI') !== where.managedBy) continue;
          if (where.syncKey && ep.syncKey !== where.syncKey) continue;
          const res = { ...ep };
          if (include?.steps) {
            res.steps = Array.from(escalationSteps.values())
              .filter((s) => s.escalationPolicyId === ep.id)
              .sort((a, b) => a.stepOrder - b.stepOrder);
          }
          results.push(res);
        }
        results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data, include }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const ep = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          description: data.description || null,
          repeatCount: data.repeatCount || 0,
          managedBy: data.managedBy || 'UI',
          syncKey: data.syncKey ?? null,
          sourceRepo: data.sourceRepo ?? null,
          lastSyncedAt: data.lastSyncedAt ?? null,
          syncHash: data.syncHash ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        escalationPolicies.set(id, ep);

        if (data.steps && Array.isArray(data.steps.create)) {
          for (let i = 0; i < data.steps.create.length; i++) {
            const stepData = data.steps.create[i];
            const stepId = stepData.id || crypto.randomUUID();
            escalationSteps.set(stepId, {
              id: stepId,
              escalationPolicyId: id,
              stepOrder: stepData.stepOrder !== undefined ? stepData.stepOrder : i + 1,
              delayMinutes: stepData.delayMinutes || 0,
              targetType: stepData.targetType || 'CHANNEL',
              targetId: stepData.targetId,
            });
          }
        }

        const res = { ...ep };
        if (include?.steps) {
          res.steps = Array.from(escalationSteps.values())
            .filter((s) => s.escalationPolicyId === ep.id)
            .sort((a, b) => a.stepOrder - b.stepOrder);
        }
        return res;
      },
      async update({ where, data, include }) {
        const ep = escalationPolicies.get(where.id);
        if (!ep) throw new Error('EscalationPolicy not found');
        checkRlsWrite(ep.organizationId);
        const { steps: stepsInput, ...scalarData } = data;
        Object.assign(ep, scalarData, { updatedAt: new Date() });
        if (stepsInput) {
          if (stepsInput.deleteMany) {
            for (const [sid, s] of escalationSteps.entries()) {
              if (s.escalationPolicyId === ep.id) escalationSteps.delete(sid);
            }
          }
          if (Array.isArray(stepsInput.create)) {
            for (let i = 0; i < stepsInput.create.length; i++) {
              const stepData = stepsInput.create[i];
              const stepId = stepData.id || crypto.randomUUID();
              escalationSteps.set(stepId, {
                id: stepId,
                escalationPolicyId: ep.id,
                stepOrder: stepData.stepOrder !== undefined ? stepData.stepOrder : i + 1,
                delayMinutes: stepData.delayMinutes || 0,
                targetType: stepData.targetType || 'CHANNEL',
                targetId: stepData.targetId,
              });
            }
          }
        }
        const res = { ...ep };
        if (include?.steps) {
          res.steps = Array.from(escalationSteps.values())
            .filter((s) => s.escalationPolicyId === ep.id)
            .sort((a, b) => a.stepOrder - b.stepOrder);
        }
        return res;
      },
      async delete({ where }) {
        const ep = escalationPolicies.get(where.id);
        if (!ep) throw new Error('EscalationPolicy not found');
        checkRlsWrite(ep.organizationId);
        for (const [stepId, step] of Array.from(escalationSteps.entries())) {
          if (step.escalationPolicyId === ep.id) {
            escalationSteps.delete(stepId);
          }
        }
        escalationPolicies.delete(where.id);
        return ep;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.escalationPolicy.findMany({ where });
        return list.length;
      },
    },

    escalationStep: {
      async findMany({ where = {}, orderBy = { stepOrder: 'asc' } } = {}) {
        const results = [];
        for (const step of escalationSteps.values()) {
          if (where.escalationPolicyId && step.escalationPolicyId !== where.escalationPolicyId)
            continue;
          results.push(step);
        }
        results.sort((a, b) => a.stepOrder - b.stepOrder);
        return results;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const step = {
          id,
          escalationPolicyId: data.escalationPolicyId,
          stepOrder: data.stepOrder || 1,
          delayMinutes: data.delayMinutes || 0,
          targetType: data.targetType || 'CHANNEL',
          targetId: data.targetId,
        };
        escalationSteps.set(id, step);
        return step;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, step] of Array.from(escalationSteps.entries())) {
          if (where.escalationPolicyId && step.escalationPolicyId !== where.escalationPolicyId)
            continue;
          escalationSteps.delete(id);
          count++;
        }
        return { count };
      },
    },

    onCallSchedule: {
      async findUnique({ where, include }) {
        if (where.id) {
          const sched = onCallSchedules.get(where.id);
          if (!sched) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && sched.organizationId !== rlsOrg) return null;
          const res = { ...sched };
          if (include?.overrides) {
            res.overrides = Array.from(onCallOverrides.values()).filter(
              (o) => o.scheduleId === sched.id
            );
          }
          return res;
        }
        return null;
      },
      async findFirst({ where = {}, include } = {}) {
        const list = await mockDb.onCallSchedule.findMany({ where, include, take: 1 });
        return list[0] || null;
      },
      async findMany({
        where = {},
        orderBy = { createdAt: 'desc' },
        skip = 0,
        take,
        include,
      } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const sched of onCallSchedules.values()) {
          if (enforceRls && rlsOrg && sched.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && sched.organizationId !== where.organizationId) continue;
          const res = { ...sched };
          if (include?.overrides) {
            res.overrides = Array.from(onCallOverrides.values()).filter(
              (o) => o.scheduleId === sched.id
            );
          }
          results.push(res);
        }
        results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data, include }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const sched = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          timezone: data.timezone || 'UTC',
          rotations: Array.isArray(data.rotations) ? data.rotations : [],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        onCallSchedules.set(id, sched);
        const res = { ...sched };
        if (include?.overrides) res.overrides = [];
        return res;
      },
      async update({ where, data, include }) {
        const sched = onCallSchedules.get(where.id);
        if (!sched) throw new Error('OnCallSchedule not found');
        checkRlsWrite(sched.organizationId);
        Object.assign(sched, data, { updatedAt: new Date() });
        const res = { ...sched };
        if (include?.overrides) {
          res.overrides = Array.from(onCallOverrides.values()).filter(
            (o) => o.scheduleId === sched.id
          );
        }
        return res;
      },
      async delete({ where }) {
        const sched = onCallSchedules.get(where.id);
        if (!sched) throw new Error('OnCallSchedule not found');
        checkRlsWrite(sched.organizationId);
        for (const [id, o] of Array.from(onCallOverrides.entries())) {
          if (o.scheduleId === sched.id) onCallOverrides.delete(id);
        }
        onCallSchedules.delete(where.id);
        return sched;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.onCallSchedule.findMany({ where });
        return list.length;
      },
    },

    onCallOverride: {
      async findMany({ where = {} } = {}) {
        const results = [];
        for (const o of onCallOverrides.values()) {
          if (where.scheduleId && o.scheduleId !== where.scheduleId) continue;
          if (where.startTime && where.endTime) {
            if (
              new Date(o.endTime) <= new Date(where.startTime) ||
              new Date(o.startTime) >= new Date(where.endTime)
            )
              continue;
          }
          results.push(o);
        }
        return results;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const o = {
          id,
          scheduleId: data.scheduleId,
          userId: data.userId,
          startTime: new Date(data.startTime),
          endTime: new Date(data.endTime),
          createdAt: new Date(),
        };
        onCallOverrides.set(id, o);
        return o;
      },
      async delete({ where }) {
        const o = onCallOverrides.get(where.id);
        if (!o) throw new Error('OnCallOverride not found');
        onCallOverrides.delete(where.id);
        return o;
      },
    },

    maintenanceWindow: {
      async findUnique({ where }) {
        if (where.id) {
          const mw = maintenanceWindows.get(where.id);
          if (!mw) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && mw.organizationId !== rlsOrg) return null;
          return mw;
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        const list = await mockDb.maintenanceWindow.findMany({ where, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const mw of maintenanceWindows.values()) {
          if (enforceRls && rlsOrg && mw.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && mw.organizationId !== where.organizationId) continue;
          if (where.suppressAlerts !== undefined && mw.suppressAlerts !== where.suppressAlerts)
            continue;
          if (where.activeAt) {
            const time = new Date(where.activeAt).getTime();
            const start = new Date(mw.startTime).getTime();
            const end = new Date(mw.endTime).getTime();
            if (time < start || time > end) continue;
          }
          results.push(mw);
        }
        results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const mw = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          serviceIds: Array.isArray(data.serviceIds) ? data.serviceIds : [],
          startTime: new Date(data.startTime),
          endTime: new Date(data.endTime),
          suppressAlerts: data.suppressAlerts !== undefined ? Boolean(data.suppressAlerts) : true,
          repeatCron: data.repeatCron || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        maintenanceWindows.set(id, mw);
        return mw;
      },
      async update({ where, data }) {
        const mw = maintenanceWindows.get(where.id);
        if (!mw) throw new Error('MaintenanceWindow not found');
        checkRlsWrite(mw.organizationId);
        if (data.startTime) data.startTime = new Date(data.startTime);
        if (data.endTime) data.endTime = new Date(data.endTime);
        Object.assign(mw, data, { updatedAt: new Date() });
        return mw;
      },
      async delete({ where }) {
        const mw = maintenanceWindows.get(where.id);
        if (!mw) throw new Error('MaintenanceWindow not found');
        checkRlsWrite(mw.organizationId);
        maintenanceWindows.delete(where.id);
        return mw;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.maintenanceWindow.findMany({ where });
        return list.length;
      },
    },

    notificationDelivery: {
      async findUnique({ where }) {
        if (where.id) {
          const d = notificationDeliveries.get(where.id);
          if (!d) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && d.organizationId !== rlsOrg) return null;
          return d;
        }
        if (where.dedupeKey) {
          for (const d of notificationDeliveries.values()) {
            if (d.dedupeKey === where.dedupeKey) return d;
          }
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        const list = await mockDb.notificationDelivery.findMany({ where, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const d of notificationDeliveries.values()) {
          if (enforceRls && rlsOrg && d.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && d.organizationId !== where.organizationId) continue;
          if (where.incidentId && d.incidentId !== where.incidentId) continue;
          if (where.channelId && d.channelId !== where.channelId) continue;
          if (where.status && d.status !== where.status) continue;
          if (where.dedupeKey && d.dedupeKey !== where.dedupeKey) continue;
          results.push(d);
        }
        results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const d = {
          id,
          organizationId: data.organizationId,
          incidentId: data.incidentId,
          channelId: data.channelId || null,
          channelType: data.channelType,
          recipient: data.recipient,
          status: data.status || 'PENDING',
          reason: data.reason || null,
          dedupeKey: data.dedupeKey,
          attemptCount: data.attemptCount || 0,
          errorDetails: data.errorDetails || null,
          deliveredAt: data.deliveredAt || null,
          sentAt: data.sentAt || null,
          createdAt: new Date(),
        };
        notificationDeliveries.set(id, d);
        return d;
      },
      async update({ where, data }) {
        const d = notificationDeliveries.get(where.id);
        if (!d) throw new Error('NotificationDelivery not found');
        checkRlsWrite(d.organizationId);
        Object.assign(d, data);
        return d;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.notificationDelivery.findMany({ where });
        return list.length;
      },
    },

    metricAggregate: {
      async findUnique({ where }) {
        if (where.id) {
          const ma = metricAggregates.get(where.id);
          if (!ma) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && ma.organizationId !== rlsOrg) return null;
          return ma;
        }
        if (where.organizationId_serviceId_bucketResolution_bucketStart) {
          const { organizationId, serviceId, bucketResolution, bucketStart } =
            where.organizationId_serviceId_bucketResolution_bucketStart;
          const startTime = new Date(bucketStart).getTime();
          for (const ma of metricAggregates.values()) {
            if (
              ma.organizationId === organizationId &&
              ma.serviceId === serviceId &&
              ma.bucketResolution === bucketResolution &&
              new Date(ma.bucketStart).getTime() === startTime
            ) {
              return ma;
            }
          }
        }
        return null;
      },
      async findMany({ where = {}, orderBy = { bucketStart: 'desc' }, skip = 0, take } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const ma of metricAggregates.values()) {
          if (enforceRls && rlsOrg && ma.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && ma.organizationId !== where.organizationId) continue;
          if (where.serviceId && ma.serviceId !== where.serviceId) continue;
          if (where.serviceId?.in && !where.serviceId.in.includes(ma.serviceId)) continue;
          if (where.bucketResolution && ma.bucketResolution !== where.bucketResolution) continue;
          if (where.bucketStart) {
            const bStart = new Date(ma.bucketStart).getTime();
            if (where.bucketStart.gte && bStart < new Date(where.bucketStart.gte).getTime())
              continue;
            if (where.bucketStart.lte && bStart > new Date(where.bucketStart.lte).getTime())
              continue;
            if (where.bucketStart.gt && bStart <= new Date(where.bucketStart.gt).getTime())
              continue;
            if (where.bucketStart.lt && bStart >= new Date(where.bucketStart.lt).getTime())
              continue;
          }
          results.push(ma);
        }

        results.sort((a, b) => {
          const dateA = new Date(a.bucketStart).getTime();
          const dateB = new Date(b.bucketStart).getTime();
          return orderBy?.bucketStart === 'asc' ? dateA - dateB : dateB - dateA;
        });

        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const ma = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId,
          bucketResolution: data.bucketResolution,
          bucketStart: new Date(data.bucketStart),
          bucketEnd: new Date(data.bucketEnd),
          totalChecks: data.totalChecks || 0,
          failedChecks: data.failedChecks || 0,
          successRate: data.successRate !== undefined ? data.successRate : 100.0,
          avgResponseTimeMs: data.avgResponseTimeMs || 0.0,
          minResponseTimeMs: data.minResponseTimeMs || 0,
          maxResponseTimeMs: data.maxResponseTimeMs || 0,
          p50Ms: data.p50Ms || 0.0,
          p75Ms: data.p75Ms || 0.0,
          p90Ms: data.p90Ms || 0.0,
          p95Ms: data.p95Ms || 0.0,
          p99Ms: data.p99Ms || 0.0,
          regions: Array.isArray(data.regions) ? data.regions : [],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        metricAggregates.set(id, ma);
        return ma;
      },
      async upsert({ where, create, update }) {
        const existing = await mockDb.metricAggregate.findUnique({ where });
        if (existing) {
          checkRlsWrite(existing.organizationId);
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        return mockDb.metricAggregate.create({ data: create });
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, ma] of Array.from(metricAggregates.entries())) {
          if (where.organizationId && ma.organizationId !== where.organizationId) continue;
          if (where.serviceId && ma.serviceId !== where.serviceId) continue;
          metricAggregates.delete(id);
          count++;
        }
        return { count };
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.metricAggregate.findMany({ where });
        return list.length;
      },
    },

    probeRegion: {
      async findUnique({ where, include }) {
        let region = null;
        if (where.id) {
          for (const r of probeRegions.values()) {
            if (r.id === where.id) {
              region = r;
              break;
            }
          }
        } else if (where.code) {
          region = probeRegions.get(where.code) || null;
        }
        if (!region) return null;
        const res = { ...region };
        if (include?.probes) {
          res.probes = Array.from(probes.values()).filter((p) => p.regionCode === region.code);
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        for (const r of probeRegions.values()) {
          if (where.code && r.code !== where.code) continue;
          if (where.isEnabled !== undefined && r.isEnabled !== where.isEnabled) continue;
          const res = { ...r };
          if (include?.probes) {
            res.probes = Array.from(probes.values()).filter((p) => p.regionCode === r.code);
          }
          return res;
        }
        return null;
      },
      async findMany({ where = {}, include, orderBy } = {}) {
        const list = [];
        for (const r of probeRegions.values()) {
          if (where.isEnabled !== undefined && r.isEnabled !== where.isEnabled) continue;
          if (where.code && r.code !== where.code) continue;
          const res = { ...r };
          if (include?.probes) {
            res.probes = Array.from(probes.values()).filter((p) => p.regionCode === r.code);
          }
          list.push(res);
        }
        return list;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const region = {
          id,
          code: data.code,
          name: data.name,
          description: data.description || null,
          latitude: data.latitude ?? 0.0,
          longitude: data.longitude ?? 0.0,
          country: data.country || null,
          city: data.city || null,
          isEnabled: data.isEnabled !== false,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        probeRegions.set(region.code, region);
        return { ...region };
      },
      async update({ where, data }) {
        let existing = null;
        if (where.id) {
          for (const r of probeRegions.values()) {
            if (r.id === where.id) {
              existing = r;
              break;
            }
          }
        } else if (where.code) {
          existing = probeRegions.get(where.code);
        }
        if (!existing) throw new Error('ProbeRegion not found for update');
        Object.assign(existing, data, { updatedAt: new Date() });
        return { ...existing };
      },
      async delete({ where }) {
        let existing = null;
        if (where.id) {
          for (const r of probeRegions.values()) {
            if (r.id === where.id) {
              existing = r;
              break;
            }
          }
        } else if (where.code) {
          existing = probeRegions.get(where.code);
        }
        if (existing) {
          probeRegions.delete(existing.code);
          return existing;
        }
        return null;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.probeRegion.findMany({ where });
        return list.length;
      },
    },

    probe: {
      async findUnique({ where, include }) {
        if (!where.id) return null;
        const p = probes.get(where.id);
        if (!p) return null;
        const res = { ...p };
        if (include?.region) {
          res.region = probeRegions.get(p.regionCode) || null;
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        for (const p of probes.values()) {
          if (where.id && p.id !== where.id) continue;
          if (where.regionCode && p.regionCode !== where.regionCode) continue;
          if (where.status && p.status !== where.status) continue;
          if (where.tokenHash && p.tokenHash !== where.tokenHash) continue;
          const res = { ...p };
          if (include?.region) {
            res.region = probeRegions.get(p.regionCode) || null;
          }
          return res;
        }
        return null;
      },
      async findMany({ where = {}, include, orderBy, take, skip } = {}) {
        let list = [];
        for (const p of probes.values()) {
          if (where.regionCode && p.regionCode !== where.regionCode) continue;
          if (where.status && p.status !== where.status) continue;
          const res = { ...p };
          if (include?.region) {
            res.region = probeRegions.get(p.regionCode) || null;
          }
          list.push(res);
        }
        if (skip) list = list.slice(skip);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const probe = {
          id,
          name: data.name,
          regionCode: data.regionCode,
          status: data.status || 'ONLINE',
          version: data.version || '1.0.0',
          lastHeartbeat: data.lastHeartbeat ? new Date(data.lastHeartbeat) : new Date(),
          metadata: data.metadata || {},
          tokenHash: data.tokenHash || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        probes.set(id, probe);
        return { ...probe };
      },
      async update({ where, data }) {
        const probe = probes.get(where.id);
        if (!probe) throw new Error('Probe not found for update');
        Object.assign(probe, data, { updatedAt: new Date() });
        return { ...probe };
      },
      async delete({ where }) {
        const p = probes.get(where.id);
        if (p) probes.delete(where.id);
        return p || null;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.probe.findMany({ where });
        return list.length;
      },
    },

    domainVerification: {
      async findUnique({ where, include }) {
        const rlsOrg = getRlsOrgId();
        let target = null;
        if (where.id) {
          target = domainVerifications.get(where.id);
        } else if (where.organizationId_domain) {
          const key = `${where.organizationId_domain.organizationId}:${where.organizationId_domain.domain.toLowerCase()}`;
          target = domainVerifications.get(key);
        }
        if (!target) return null;
        if (enforceRls && rlsOrg && target.organizationId !== rlsOrg) return null;
        const res = { ...target };
        if (include?.service && target.serviceId) {
          res.service = services.get(target.serviceId) || null;
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const dv of domainVerifications.values()) {
          if (enforceRls && rlsOrg && dv.organizationId !== rlsOrg) continue;
          if (where.organizationId && dv.organizationId !== where.organizationId) continue;
          if (where.domain && dv.domain.toLowerCase() !== where.domain.toLowerCase()) continue;
          if (where.serviceId && dv.serviceId !== where.serviceId) continue;
          if (where.status && dv.status !== where.status) continue;
          const res = { ...dv };
          if (include?.service && dv.serviceId) {
            res.service = services.get(dv.serviceId) || null;
          }
          return res;
        }
        return null;
      },
      async findMany({ where = {}, include, orderBy, take, skip } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        const seen = new Set();
        for (const dv of domainVerifications.values()) {
          if (seen.has(dv.id)) continue;
          seen.add(dv.id);
          if (enforceRls && rlsOrg && dv.organizationId !== rlsOrg) continue;
          if (where.organizationId && dv.organizationId !== where.organizationId) continue;
          if (where.domain && dv.domain.toLowerCase() !== where.domain.toLowerCase()) continue;
          if (where.serviceId && dv.serviceId !== where.serviceId) continue;
          if (where.status && dv.status !== where.status) continue;
          const res = { ...dv };
          if (include?.service && dv.serviceId) {
            res.service = services.get(dv.serviceId) || null;
          }
          list.push(res);
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip) list = list.slice(skip);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const verification = {
          id,
          organizationId: data.organizationId,
          domain: data.domain.toLowerCase().trim(),
          serviceId: data.serviceId || null,
          verificationMethod: data.verificationMethod || 'DNS_TXT',
          verificationToken: data.verificationToken,
          dnsTxtRecord:
            data.dnsTxtRecord || `_apiwatch-challenge.${data.domain.toLowerCase().trim()}`,
          fileTokenPath: data.fileTokenPath || '/.well-known/apiwatch-token.txt',
          fileTokenContent: data.fileTokenContent || data.verificationToken,
          status: data.status || 'PENDING',
          verifiedAt: data.verifiedAt ? new Date(data.verifiedAt) : null,
          lastCheckedAt: data.lastCheckedAt ? new Date(data.lastCheckedAt) : null,
          failureReason: data.failureReason || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        domainVerifications.set(id, verification);
        domainVerifications.set(
          `${verification.organizationId}:${verification.domain}`,
          verification
        );
        return { ...verification };
      },
      async update({ where, data }) {
        let dv = null;
        if (where.id) {
          dv = domainVerifications.get(where.id);
        } else if (where.organizationId_domain) {
          const key = `${where.organizationId_domain.organizationId}:${where.organizationId_domain.domain.toLowerCase()}`;
          dv = domainVerifications.get(key);
        }
        if (!dv) throw new Error('DomainVerification not found for update');
        checkRlsWrite(dv.organizationId);
        Object.assign(dv, data, { updatedAt: new Date() });
        return { ...dv };
      },
      async delete({ where }) {
        let dv = null;
        if (where.id) {
          dv = domainVerifications.get(where.id);
        } else if (where.organizationId_domain) {
          const key = `${where.organizationId_domain.organizationId}:${where.organizationId_domain.domain.toLowerCase()}`;
          dv = domainVerifications.get(key);
        }
        if (dv) {
          domainVerifications.delete(dv.id);
          domainVerifications.delete(`${dv.organizationId}:${dv.domain}`);
          return dv;
        }
        return null;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.domainVerification.findMany({ where });
        return list.length;
      },
    },

    securityEvent: {
      async findUnique({ where, include }) {
        if (!where.id) return null;
        const rlsOrg = getRlsOrgId();
        const ev = securityEvents.get(where.id);
        if (!ev) return null;
        if (enforceRls && rlsOrg && ev.organizationId !== rlsOrg) return null;
        const res = { ...ev };
        if (include?.service && ev.serviceId) {
          res.service = services.get(ev.serviceId) || null;
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const ev of securityEvents.values()) {
          if (enforceRls && rlsOrg && ev.organizationId !== rlsOrg) continue;
          if (where.organizationId && ev.organizationId !== where.organizationId) continue;
          if (where.serviceId && ev.serviceId !== where.serviceId) continue;
          if (where.eventType && ev.eventType !== where.eventType) continue;
          if (where.status && ev.status !== where.status) continue;
          const res = { ...ev };
          if (include?.service && ev.serviceId) {
            res.service = services.get(ev.serviceId) || null;
          }
          return res;
        }
        return null;
      },
      async findMany({ where = {}, include, orderBy, take, skip } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const ev of securityEvents.values()) {
          if (enforceRls && rlsOrg && ev.organizationId !== rlsOrg) continue;
          if (where.organizationId && ev.organizationId !== where.organizationId) continue;
          if (where.serviceId && ev.serviceId !== where.serviceId) continue;
          if (where.eventType && ev.eventType !== where.eventType) continue;
          if (where.severity && ev.severity !== where.severity) continue;
          if (where.status && ev.status !== where.status) continue;
          const res = { ...ev };
          if (include?.service && ev.serviceId) {
            res.service = services.get(ev.serviceId) || null;
          }
          list.push(res);
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip) list = list.slice(skip);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const ev = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId || null,
          eventType: data.eventType,
          severity: data.severity || 'HIGH',
          title: data.title,
          description: data.description,
          details: data.details || {},
          status: data.status || 'OPEN',
          acknowledgedAt: data.acknowledgedAt ? new Date(data.acknowledgedAt) : null,
          resolvedAt: data.resolvedAt ? new Date(data.resolvedAt) : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        securityEvents.set(id, ev);
        return { ...ev };
      },
      async update({ where, data }) {
        const ev = securityEvents.get(where.id);
        if (!ev) throw new Error('SecurityEvent not found for update');
        checkRlsWrite(ev.organizationId);
        Object.assign(ev, data, { updatedAt: new Date() });
        return { ...ev };
      },
      async delete({ where }) {
        const ev = securityEvents.get(where.id);
        if (ev) {
          checkRlsWrite(ev.organizationId);
          securityEvents.delete(where.id);
          return ev;
        }
        return null;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.securityEvent.findMany({ where });
        return list.length;
      },
    },

    workflow: {
      async findUnique({ where, include }) {
        if (!where.id) return null;
        const rlsOrg = getRlsOrgId();
        const w = workflows.get(where.id);
        if (!w) return null;
        if (enforceRls && rlsOrg && w.organizationId !== rlsOrg) return null;
        const res = { ...w };
        if (include?.runs) {
          res.runs = Array.from(workflowRuns.values()).filter((r) => r.workflowId === w.id);
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const w of workflows.values()) {
          if (enforceRls && rlsOrg && w.organizationId !== rlsOrg) continue;
          if (where.organizationId && w.organizationId !== where.organizationId) continue;
          if (where.managedBy && (w.managedBy || 'UI') !== where.managedBy) continue;
          if (where.syncKey && w.syncKey !== where.syncKey) continue;
          if (where.status && w.status !== where.status) continue;
          const res = { ...w };
          if (include?.runs) {
            res.runs = Array.from(workflowRuns.values()).filter((r) => r.workflowId === w.id);
          }
          return res;
        }
        return null;
      },
      async findMany({ where = {}, include, orderBy, take, skip } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const w of workflows.values()) {
          if (enforceRls && rlsOrg && w.organizationId !== rlsOrg) continue;
          if (where.organizationId && w.organizationId !== where.organizationId) continue;
          if (where.managedBy && (w.managedBy || 'UI') !== where.managedBy) continue;
          if (where.syncKey && w.syncKey !== where.syncKey) continue;
          if (where.status) {
            if (typeof where.status === 'object' && where.status.notIn) {
              if (where.status.notIn.includes(w.status)) continue;
            } else if (w.status !== where.status) {
              continue;
            }
          }
          const res = { ...w };
          if (include?.runs) {
            res.runs = Array.from(workflowRuns.values()).filter((r) => r.workflowId === w.id);
          }
          list.push(res);
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip) list = list.slice(skip);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const w = {
          id,
          organizationId: data.organizationId,
          serviceGroupId: data.serviceGroupId || null,
          name: data.name,
          description: data.description || null,
          status: data.status || 'ACTIVE',
          interval: data.interval || 300,
          timeout: data.timeout || 60000,
          regions: Array.isArray(data.regions) ? data.regions : ['us-east-1'],
          steps: Array.isArray(data.steps) ? data.steps : [],
          authConfig: data.authConfig || null,
          variables: data.variables || {},
          failureThreshold: data.failureThreshold || 3,
          successThreshold: data.successThreshold || 2,
          consecutiveFailures: data.consecutiveFailures || 0,
          consecutiveSuccesses: data.consecutiveSuccesses || 0,
          managedBy: data.managedBy || 'UI',
          syncKey: data.syncKey ?? null,
          sourceRepo: data.sourceRepo ?? null,
          lastSyncedAt: data.lastSyncedAt ?? null,
          syncHash: data.syncHash ?? null,
          secretRefs: data.secretRefs ?? null,
          lastRunAt: data.lastRunAt ? new Date(data.lastRunAt) : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        workflows.set(id, w);
        return { ...w };
      },
      async update({ where, data }) {
        const w = workflows.get(where.id);
        if (!w) throw new Error('Workflow not found for update');
        checkRlsWrite(w.organizationId);
        Object.assign(w, data, { updatedAt: new Date() });
        return { ...w };
      },
      async delete({ where }) {
        const w = workflows.get(where.id);
        if (w) {
          checkRlsWrite(w.organizationId);
          workflows.delete(where.id);
          return w;
        }
        return null;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.workflow.findMany({ where });
        return list.length;
      },
    },

    workflowRun: {
      async findUnique({ where, include }) {
        if (!where.id) return null;
        const rlsOrg = getRlsOrgId();
        const r = workflowRuns.get(where.id);
        if (!r) return null;
        if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) return null;
        const res = { ...r };
        if (include?.stepResults) {
          res.stepResults = Array.from(stepResults.values())
            .filter((s) => s.runId === r.id)
            .sort((a, b) => a.stepIndex - b.stepIndex);
        }
        if (include?.workflow) {
          res.workflow = workflows.get(r.workflowId) || null;
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const r of workflowRuns.values()) {
          if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) continue;
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.workflowId && r.workflowId !== where.workflowId) continue;
          if (where.status && r.status !== where.status) continue;
          const res = { ...r };
          if (include?.stepResults) {
            res.stepResults = Array.from(stepResults.values())
              .filter((s) => s.runId === r.id)
              .sort((a, b) => a.stepIndex - b.stepIndex);
          }
          return res;
        }
        return null;
      },
      async findMany({ where = {}, include, orderBy, take, skip } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const r of workflowRuns.values()) {
          if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) continue;
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.workflowId && r.workflowId !== where.workflowId) continue;
          if (where.status && r.status !== where.status) continue;
          const res = { ...r };
          if (include?.stepResults) {
            res.stepResults = Array.from(stepResults.values())
              .filter((s) => s.runId === r.id)
              .sort((a, b) => a.stepIndex - b.stepIndex);
          }
          list.push(res);
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip) list = list.slice(skip);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const r = {
          id,
          organizationId: data.organizationId,
          workflowId: data.workflowId,
          region: data.region || 'us-east-1',
          status: data.status || 'RUNNING',
          failingStep: data.failingStep !== undefined ? data.failingStep : null,
          failingStepName: data.failingStepName || null,
          errorMessage: data.errorMessage || null,
          totalDurationMs: data.totalDurationMs || 0,
          extractedVariables: data.extractedVariables || {},
          startedAt: data.startedAt ? new Date(data.startedAt) : new Date(),
          completedAt: data.completedAt ? new Date(data.completedAt) : null,
          createdAt: new Date(),
        };
        workflowRuns.set(id, r);
        return { ...r };
      },
      async update({ where, data }) {
        const r = workflowRuns.get(where.id);
        if (!r) throw new Error('WorkflowRun not found for update');
        checkRlsWrite(r.organizationId);
        Object.assign(r, data);
        return { ...r };
      },
      async delete({ where }) {
        const r = workflowRuns.get(where.id);
        if (r) {
          checkRlsWrite(r.organizationId);
          workflowRuns.delete(where.id);
          return r;
        }
        return null;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.workflowRun.findMany({ where });
        return list.length;
      },
    },

    stepResult: {
      async findMany({ where = {}, orderBy, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const s of stepResults.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.runId && s.runId !== where.runId) continue;
          list.push({ ...s });
        }
        list.sort((a, b) => a.stepIndex - b.stepIndex);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const s = {
          id,
          organizationId: data.organizationId,
          runId: data.runId,
          stepIndex: data.stepIndex,
          stepName: data.stepName,
          httpMethod: data.httpMethod || 'GET',
          url: data.url,
          statusCode: data.statusCode || null,
          durationMs: data.durationMs || 0,
          isSuccess: data.isSuccess !== undefined ? data.isSuccess : true,
          skipped: Boolean(data.skipped),
          attemptCount: data.attemptCount || 1,
          assertionResults: data.assertionResults || [],
          extractedVariables: data.extractedVariables || {},
          errorMessage: data.errorMessage || null,
          requestHeaders: data.requestHeaders || {},
          responseHeaders: data.responseHeaders || {},
          responseBody: data.responseBody || null,
          createdAt: new Date(),
        };
        stepResults.set(id, s);
        return { ...s };
      },
    },

    studioCollection: {
      async findUnique({ where, include }) {
        if (!where.id) return null;
        const rlsOrg = getRlsOrgId();
        const c = studioCollections.get(where.id);
        if (!c) return null;
        if (enforceRls && rlsOrg && c.organizationId !== rlsOrg) return null;
        const res = { ...c };
        if (include?.requests) {
          res.requests = Array.from(studioRequests.values()).filter((r) => r.collectionId === c.id);
        }
        return res;
      },
      async findMany({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const c of studioCollections.values()) {
          if (enforceRls && rlsOrg && c.organizationId !== rlsOrg) continue;
          if (where.organizationId && c.organizationId !== where.organizationId) continue;
          const res = { ...c };
          if (include?.requests) {
            res.requests = Array.from(studioRequests.values()).filter(
              (r) => r.collectionId === c.id
            );
          }
          list.push(res);
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const c = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          description: data.description || null,
          variables: data.variables || {},
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        studioCollections.set(id, c);
        return { ...c };
      },
      async update({ where, data }) {
        const c = studioCollections.get(where.id);
        if (!c) throw new Error('StudioCollection not found for update');
        checkRlsWrite(c.organizationId);
        Object.assign(c, data, { updatedAt: new Date() });
        return { ...c };
      },
      async delete({ where }) {
        const c = studioCollections.get(where.id);
        if (c) {
          checkRlsWrite(c.organizationId);
          studioCollections.delete(where.id);
          // Delete child requests
          for (const [rId, req] of studioRequests.entries()) {
            if (req.collectionId === c.id) {
              studioRequests.delete(rId);
            }
          }
          return c;
        }
        return null;
      },
    },

    studioRequest: {
      async findUnique({ where }) {
        if (!where.id) return null;
        const rlsOrg = getRlsOrgId();
        const r = studioRequests.get(where.id);
        if (!r) return null;
        if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) return null;
        return { ...r };
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const r of studioRequests.values()) {
          if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) continue;
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.collectionId && r.collectionId !== where.collectionId) continue;
          list.push({ ...r });
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const r = {
          id,
          organizationId: data.organizationId,
          collectionId: data.collectionId || null,
          name: data.name,
          method: data.method || 'GET',
          url: data.url,
          headers: data.headers || [],
          params: data.params || [],
          body: data.body || null,
          bodyType: data.bodyType || 'none',
          auth: data.auth || { type: 'none' },
          assertions: data.assertions || [],
          variables: data.variables || {},
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        studioRequests.set(id, r);
        return { ...r };
      },
      async update({ where, data }) {
        const r = studioRequests.get(where.id);
        if (!r) throw new Error('StudioRequest not found for update');
        checkRlsWrite(r.organizationId);
        Object.assign(r, data, { updatedAt: new Date() });
        return { ...r };
      },
      async delete({ where }) {
        const r = studioRequests.get(where.id);
        if (r) {
          checkRlsWrite(r.organizationId);
          studioRequests.delete(where.id);
          return r;
        }
        return null;
      },
    },

    studioEnvironment: {
      async findUnique({ where }) {
        const rlsOrg = getRlsOrgId();
        if (where.id) {
          const env = studioEnvironments.get(where.id);
          if (!env) return null;
          if (enforceRls && rlsOrg && env.organizationId !== rlsOrg) return null;
          return { ...env };
        }
        if (where.organizationId_name) {
          const key = `${where.organizationId_name.organizationId}:${where.organizationId_name.name}`;
          const env = studioEnvironments.get(key);
          if (!env) return null;
          if (enforceRls && rlsOrg && env.organizationId !== rlsOrg) return null;
          return { ...env };
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const env of studioEnvironments.values()) {
          if (enforceRls && rlsOrg && env.organizationId !== rlsOrg) continue;
          if (where.organizationId && env.organizationId !== where.organizationId) continue;
          if (where.isDefault !== undefined && env.isDefault !== where.isDefault) continue;
          return { ...env };
        }
        return null;
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const env of studioEnvironments.values()) {
          if (enforceRls && rlsOrg && env.organizationId !== rlsOrg) continue;
          if (where.organizationId && env.organizationId !== where.organizationId) continue;
          list.push({ ...env });
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const env = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          variables: Array.isArray(data.variables) ? data.variables : [],
          isDefault: Boolean(data.isDefault),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        studioEnvironments.set(id, env);
        studioEnvironments.set(`${data.organizationId}:${data.name}`, env);
        return { ...env };
      },
      async update({ where, data }) {
        let env = null;
        if (where.id) env = studioEnvironments.get(where.id);
        if (!env) throw new Error('StudioEnvironment not found for update');
        checkRlsWrite(env.organizationId);
        Object.assign(env, data, { updatedAt: new Date() });
        return { ...env };
      },
      async delete({ where }) {
        let env = null;
        if (where.id) env = studioEnvironments.get(where.id);
        if (env) {
          checkRlsWrite(env.organizationId);
          studioEnvironments.delete(env.id);
          studioEnvironments.delete(`${env.organizationId}:${env.name}`);
          return env;
        }
        return null;
      },
    },

    studioHistory: {
      async findMany({ where = {}, take = 50, skip = 0 } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const h of studioHistory.values()) {
          if (enforceRls && rlsOrg && h.organizationId !== rlsOrg) continue;
          if (where.organizationId && h.organizationId !== where.organizationId) continue;
          list.push({ ...h });
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip) list = list.slice(skip);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const h = {
          id,
          organizationId: data.organizationId,
          requestId: data.requestId || null,
          method: data.method || 'GET',
          url: data.url,
          headers: data.headers || {},
          body: data.body || null,
          statusCode: data.statusCode,
          statusText: data.statusText || null,
          responseTimeMs: data.responseTimeMs,
          responseSizeBytes: data.responseSizeBytes || 0,
          responseHeaders: data.responseHeaders || {},
          responseBody: data.responseBody || null,
          assertionResults: data.assertionResults || [],
          isSuccess: data.isSuccess !== undefined ? data.isSuccess : true,
          errorMessage: data.errorMessage || null,
          createdAt: new Date(),
        };
        studioHistory.set(id, h);
        return { ...h };
      },
      async deleteMany({ where = {} } = {}) {
        let deleted = 0;
        for (const [id, h] of studioHistory.entries()) {
          if (where.organizationId && h.organizationId === where.organizationId) {
            studioHistory.delete(id);
            deleted++;
          }
        }
        return { count: deleted };
      },
    },

    slo: {
      async findUnique({ where, include } = {}) {
        if (!where?.id) return null;
        const s = slos.get(where.id);
        if (!s) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) return null;
        const res = { ...s };
        if (include?.service && s.serviceId) {
          res.service = services.get(s.serviceId) || null;
        }
        if (include?.burnAlerts) {
          res.burnAlerts = Array.from(sloBurnAlerts.values()).filter((a) => a.sloId === s.id);
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const s of slos.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.id && s.id !== where.id) continue;
          if (where.serviceId && s.serviceId !== where.serviceId) continue;
          if (where.sliType && s.sliType !== where.sliType) continue;
          if (where.managedBy && (s.managedBy || 'UI') !== where.managedBy) continue;
          if (where.syncKey && s.syncKey !== where.syncKey) continue;
          const res = { ...s };
          if (include?.service && s.serviceId) {
            res.service = services.get(s.serviceId) || null;
          }
          if (include?.burnAlerts) {
            res.burnAlerts = Array.from(sloBurnAlerts.values()).filter((a) => a.sloId === s.id);
          }
          return res;
        }
        return null;
      },
      async findMany({
        where = {},
        orderBy = { createdAt: 'desc' },
        skip = 0,
        take,
        include,
      } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const s of slos.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.serviceId && s.serviceId !== where.serviceId) continue;
          if (where.sliType && s.sliType !== where.sliType) continue;
          if (where.managedBy && (s.managedBy || 'UI') !== where.managedBy) continue;
          if (where.syncKey && s.syncKey !== where.syncKey) continue;
          const res = { ...s };
          if (include?.service && s.serviceId) {
            res.service = services.get(s.serviceId) || null;
          }
          if (include?.burnAlerts) {
            res.burnAlerts = Array.from(sloBurnAlerts.values()).filter((a) => a.sloId === s.id);
          }
          results.push(res);
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['createdAt', 'desc'];
          results.sort((a, b) => {
            const valA = a[field];
            const valB = b[field];
            if (valA === valB) return 0;
            if (valA === null || valA === undefined) return 1;
            if (valB === null || valB === undefined) return -1;
            return direction.toLowerCase() === 'desc'
              ? valA < valB
                ? 1
                : -1
              : valA < valB
                ? -1
                : 1;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.slo.findMany({ where });
        return list.length;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const item = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId || null,
          name: data.name,
          description: data.description || null,
          sliType: data.sliType || 'availability',
          target:
            data.target !== undefined
              ? data.target
              : data.targetPercentage !== undefined
                ? data.targetPercentage
                : 99.0,
          targetPercentage:
            data.targetPercentage !== undefined
              ? data.targetPercentage
              : data.target !== undefined
                ? data.target
                : 99.0,
          latencyThresholdMs: data.latencyThresholdMs || null,
          windowType: data.windowType || 'rolling',
          windowDays: data.windowDays || 30,
          managedBy: data.managedBy || 'UI',
          syncKey: data.syncKey ?? null,
          sourceRepo: data.sourceRepo ?? null,
          lastSyncedAt: data.lastSyncedAt ?? null,
          syncHash: data.syncHash ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        slos.set(id, item);
        return { ...item };
      },
      async update({ where, data }) {
        const s = slos.get(where.id);
        if (!s) throw new Error('SLO not found');
        checkRlsWrite(s.organizationId);
        Object.assign(s, data, { updatedAt: new Date() });
        return { ...s };
      },
      async delete({ where }) {
        const s = slos.get(where.id);
        if (!s) throw new Error('SLO not found');
        checkRlsWrite(s.organizationId);
        slos.delete(where.id);
        return { ...s };
      },
    },

    sloBurnAlert: {
      async findUnique({ where } = {}) {
        if (!where?.id) return null;
        const a = sloBurnAlerts.get(where.id);
        if (!a) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && a.organizationId !== rlsOrg) return null;
        return { ...a };
      },
      async findFirst({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const a of sloBurnAlerts.values()) {
          if (enforceRls && rlsOrg && a.organizationId !== rlsOrg) continue;
          if (where.organizationId && a.organizationId !== where.organizationId) continue;
          if (where.sloId && a.sloId !== where.sloId) continue;
          if (where.alertType && a.alertType !== where.alertType) continue;
          if (where.status) {
            if (typeof where.status === 'object' && Array.isArray(where.status.in)) {
              if (!where.status.in.includes(a.status)) continue;
            } else if (a.status !== where.status) {
              continue;
            }
          }
          if (where.severity && a.severity !== where.severity) continue;
          return { ...a };
        }
        return null;
      },
      async findMany({ where = {}, orderBy = { firedAt: 'desc' }, skip = 0, take } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const a of sloBurnAlerts.values()) {
          if (enforceRls && rlsOrg && a.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && a.organizationId !== where.organizationId) continue;
          if (where.sloId && a.sloId !== where.sloId) continue;
          if (where.status && a.status !== where.status) continue;
          if (where.severity && a.severity !== where.severity) continue;
          results.push({ ...a });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['firedAt', 'desc'];
          results.sort((a, b) => {
            const valA = a[field];
            const valB = b[field];
            if (valA === valB) return 0;
            if (valA === null || valA === undefined) return 1;
            if (valB === null || valB === undefined) return -1;
            return direction.toLowerCase() === 'desc'
              ? valA < valB
                ? 1
                : -1
              : valA < valB
                ? -1
                : 1;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const alert = {
          id,
          organizationId: data.organizationId,
          sloId: data.sloId,
          alertType: data.alertType || 'FAST_BURN',
          burnRate: data.burnRate,
          longWindowBurnRate: data.longWindowBurnRate || data.burnRate,
          shortWindowBurnRate: data.shortWindowBurnRate || data.burnRate,
          windowLong: data.windowLong || '1h',
          windowShort: data.windowShort || '5m',
          longWindowMinutes: data.longWindowMinutes,
          shortWindowMinutes: data.shortWindowMinutes,
          severity: data.severity || 'CRITICAL',
          status: data.status || 'TRIGGERED',
          message: data.message || '',
          errorBudgetConsumedPercent: data.errorBudgetConsumedPercent || 0,
          projectedBreachAt: data.projectedBreachAt || null,
          details: data.details || {},
          firedAt: data.firedAt || new Date(),
          triggeredAt: data.triggeredAt || new Date(),
          resolvedAt: data.resolvedAt || null,
        };
        sloBurnAlerts.set(id, alert);
        return { ...alert };
      },
      async update({ where, data }) {
        const a = sloBurnAlerts.get(where.id);
        if (!a) throw new Error('SloBurnAlert not found');
        checkRlsWrite(a.organizationId);
        Object.assign(a, data);
        return { ...a };
      },
      async delete({ where }) {
        const a = sloBurnAlerts.get(where.id);
        if (!a) throw new Error('SloBurnAlert not found');
        checkRlsWrite(a.organizationId);
        sloBurnAlerts.delete(where.id);
        return { ...a };
      },
    },

    slaReport: {
      async findUnique({ where } = {}) {
        if (!where?.id) return null;
        const r = slaReports.get(where.id);
        if (!r) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) return null;
        return { ...r };
      },
      async findFirst({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const r of slaReports.values()) {
          if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) continue;
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.serviceId && r.serviceId !== where.serviceId) continue;
          if (where.sloId && r.sloId !== where.sloId) continue;
          if (where.period && r.period !== where.period) continue;
          return { ...r };
        }
        return null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const r of slaReports.values()) {
          if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.serviceId && r.serviceId !== where.serviceId) continue;
          if (where.sloId && r.sloId !== where.sloId) continue;
          results.push({ ...r });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['createdAt', 'desc'];
          results.sort((a, b) => {
            const valA = a[field];
            const valB = b[field];
            if (valA === valB) return 0;
            if (valA === null || valA === undefined) return 1;
            if (valB === null || valB === undefined) return -1;
            return direction.toLowerCase() === 'desc'
              ? valA < valB
                ? 1
                : -1
              : valA < valB
                ? -1
                : 1;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const rep = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId || null,
          sloId: data.sloId || null,
          title: data.title,
          period: data.period || '30d',
          startDate: data.startDate instanceof Date ? data.startDate : new Date(data.startDate),
          endDate: data.endDate instanceof Date ? data.endDate : new Date(data.endDate),
          target: data.target,
          attainedSli: data.attainedSli,
          errorBudgetSpent: data.errorBudgetSpent,
          status: data.status,
          summary: data.summary || {},
          evidenceHash: data.evidenceHash || null,
          createdAt: new Date(),
        };
        slaReports.set(id, rep);
        return { ...rep };
      },
      async update({ where, data }) {
        const r = slaReports.get(where.id);
        if (!r) throw new Error('SlaReport not found');
        checkRlsWrite(r.organizationId);
        Object.assign(r, data);
        return { ...r };
      },
      async delete({ where }) {
        const r = slaReports.get(where.id);
        if (!r) throw new Error('SlaReport not found');
        checkRlsWrite(r.organizationId);
        slaReports.delete(where.id);
        return { ...r };
      },
    },

    anomalyEvent: {
      async findUnique({ where } = {}) {
        if (!where?.id) return null;
        const e = anomalyEvents.get(where.id);
        if (!e) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && e.organizationId !== rlsOrg) return null;
        return { ...e };
      },
      async findFirst({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const e of anomalyEvents.values()) {
          if (enforceRls && rlsOrg && e.organizationId !== rlsOrg) continue;
          if (where.organizationId && e.organizationId !== where.organizationId) continue;
          if (where.serviceId && e.serviceId !== where.serviceId) continue;
          if (where.deviationType && e.deviationType !== where.deviationType) continue;
          if (where.feedback !== undefined && e.feedback !== where.feedback) continue;
          return { ...e };
        }
        return null;
      },
      async findMany({ where = {}, orderBy = { detectedAt: 'desc' }, skip = 0, take } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const e of anomalyEvents.values()) {
          if (enforceRls && rlsOrg && e.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && e.organizationId !== where.organizationId) continue;
          if (where.serviceId && e.serviceId !== where.serviceId) continue;
          if (where.metricName && e.metricName !== where.metricName) continue;
          if (where.deviationType && e.deviationType !== where.deviationType) continue;
          if (where.severity && e.severity !== where.severity) continue;
          if (where.feedback !== undefined && e.feedback !== where.feedback) continue;
          if (where.detectedAt?.gte && new Date(e.detectedAt) < new Date(where.detectedAt.gte))
            continue;
          if (where.detectedAt?.lte && new Date(e.detectedAt) > new Date(where.detectedAt.lte))
            continue;
          results.push({ ...e });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['detectedAt', 'desc'];
          results.sort((a, b) => {
            const valA = a[field];
            const valB = b[field];
            if (valA === valB) return 0;
            if (valA === null || valA === undefined) return 1;
            if (valB === null || valB === undefined) return -1;
            return direction.toLowerCase() === 'desc'
              ? valA < valB
                ? 1
                : -1
              : valA < valB
                ? -1
                : 1;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.anomalyEvent.findMany({ where });
        return list.length;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const ev = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId,
          metricName: data.metricName || 'latency',
          hourOfWeek: data.hourOfWeek,
          baselineValue: data.baselineValue,
          observedValue: data.observedValue,
          percentageChange: data.percentageChange,
          zScore: data.zScore,
          deviationType: data.deviationType || 'LATENCY_REGRESSION',
          severity: data.severity || 'MEDIUM',
          sampleSize: data.sampleSize || 0,
          sustainedPeriods: data.sustainedPeriods || 1,
          evidence: data.evidence || {},
          feedback: data.feedback || null,
          feedbackAt: data.feedbackAt || null,
          feedbackBy: data.feedbackBy || null,
          detectedAt: data.detectedAt ? new Date(data.detectedAt) : new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        anomalyEvents.set(id, ev);
        return { ...ev };
      },
      async update({ where, data }) {
        const e = anomalyEvents.get(where.id);
        if (!e) throw new Error('AnomalyEvent not found');
        checkRlsWrite(e.organizationId);
        Object.assign(e, data, { updatedAt: new Date() });
        return { ...e };
      },
      async delete({ where }) {
        const e = anomalyEvents.get(where.id);
        if (!e) throw new Error('AnomalyEvent not found');
        checkRlsWrite(e.organizationId);
        anomalyEvents.delete(where.id);
        return { ...e };
      },
    },

    anomalySettings: {
      async findUnique({ where } = {}) {
        const rlsOrg = getRlsOrgId();
        const orgId = where?.organizationId || where?.id;
        if (!orgId) return null;
        if (enforceRls && rlsOrg && orgId !== rlsOrg) return null;
        const s = anomalySettings.get(orgId);
        return s ? { ...s } : null;
      },
      async findFirst({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        const orgId = where.organizationId;
        if (orgId) {
          if (enforceRls && rlsOrg && orgId !== rlsOrg) return null;
          const s = anomalySettings.get(orgId);
          return s ? { ...s } : null;
        }
        for (const s of anomalySettings.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          return { ...s };
        }
        return null;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const s = {
          id,
          organizationId: data.organizationId,
          sensitivity: data.sensitivity || 'medium',
          minSampleSize: data.minSampleSize !== undefined ? data.minSampleSize : 5,
          sustainedPeriods: data.sustainedPeriods !== undefined ? data.sustainedPeriods : 2,
          zScoreThreshold: data.zScoreThreshold !== undefined ? data.zScoreThreshold : 3.0,
          latencyThresholdPercent:
            data.latencyThresholdPercent !== undefined ? data.latencyThresholdPercent : 50.0,
          ewmaAlpha: data.ewmaAlpha !== undefined ? data.ewmaAlpha : 0.3,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        anomalySettings.set(data.organizationId, s);
        return { ...s };
      },
      async update({ where, data }) {
        const orgId = where?.organizationId;
        const s = anomalySettings.get(orgId);
        if (!s) throw new Error('AnomalySettings not found');
        checkRlsWrite(s.organizationId);
        Object.assign(s, data, { updatedAt: new Date() });
        return { ...s };
      },
      async upsert({ where, create, update }) {
        const orgId = where.organizationId;
        checkRlsWrite(orgId);
        const existing = anomalySettings.get(orgId);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        return mockDb.anomalySettings.create({ data: create });
      },
    },

    statusPage: {
      async findUnique({ where, include } = {}) {
        let page = null;
        if (where?.id) page = statusPages.get(where.id);
        else if (where?.slug) {
          for (const p of statusPages.values()) {
            if (p.slug.toLowerCase() === where.slug.toLowerCase()) {
              page = p;
              break;
            }
          }
        } else if (where?.customDomain) {
          for (const p of statusPages.values()) {
            if (
              p.customDomain &&
              p.customDomain.toLowerCase() === where.customDomain.toLowerCase()
            ) {
              page = p;
              break;
            }
          }
        }
        if (!page) return null;
        const rlsOrg = getRlsOrgId();
        if (
          enforceRls &&
          rlsOrg &&
          !where?.slug &&
          !where?.customDomain &&
          page.organizationId !== rlsOrg
        ) {
          return null;
        }

        const res = { ...page };
        if (include?.componentGroups) {
          res.componentGroups = Array.from(statusPageComponentGroups.values())
            .filter((g) => g.statusPageId === page.id)
            .sort((a, b) => a.order - b.order)
            .map((g) => ({
              ...g,
              components: Array.from(statusPageComponents.values())
                .filter((c) => c.groupId === g.id)
                .sort((a, b) => a.order - b.order),
            }));
        }
        if (include?.components) {
          res.components = Array.from(statusPageComponents.values())
            .filter((c) => c.statusPageId === page.id)
            .sort((a, b) => a.order - b.order);
        }
        if (include?.announcements) {
          res.announcements = Array.from(statusPageAnnouncements.values())
            .filter((a) => a.statusPageId === page.id)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
            .map((a) => ({
              ...a,
              updates: Array.from(statusPageAnnouncementUpdates.values())
                .filter((u) => u.announcementId === a.id)
                .sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt)),
            }));
        }
        if (include?.subscribers) {
          res.subscribers = Array.from(statusPageSubscribers.values()).filter(
            (s) => s.statusPageId === page.id
          );
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        for (const p of statusPages.values()) {
          if (enforceRls && rlsOrg && p.organizationId !== rlsOrg) continue;
          if (where.organizationId && p.organizationId !== where.organizationId) continue;
          if (where.id && p.id !== where.id) continue;
          if (where.slug && p.slug.toLowerCase() !== where.slug.toLowerCase()) continue;
          if (where.customDomain && p.customDomain !== where.customDomain) continue;
          return mockDb.statusPage.findUnique({ where: { id: p.id }, include });
        }
        return null;
      },
      async findMany({
        where = {},
        orderBy = { createdAt: 'desc' },
        skip = 0,
        take,
        include,
      } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const p of statusPages.values()) {
          if (enforceRls && rlsOrg && p.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && p.organizationId !== where.organizationId) continue;
          if (where.visibility && p.visibility !== where.visibility) continue;
          const full = await mockDb.statusPage.findUnique({ where: { id: p.id }, include });
          results.push(full);
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['createdAt', 'desc'];
          results.sort((a, b) => {
            const valA = a[field];
            const valB = b[field];
            if (valA === valB) return 0;
            if (valA === null || valA === undefined) return 1;
            if (valB === null || valB === undefined) return -1;
            return direction.toLowerCase() === 'desc'
              ? valA < valB
                ? 1
                : -1
              : valA < valB
                ? -1
                : 1;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take || results.length));
        }
        return results;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.statusPage.findMany({ where });
        return list.length;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const page = {
          id,
          organizationId: data.organizationId,
          title: data.title,
          slug: data.slug,
          description: data.description || null,
          visibility: data.visibility || 'PUBLIC',
          passwordHash: data.passwordHash || null,
          timezone: data.timezone || 'UTC',
          customDomain: data.customDomain || null,
          domainVerified: Boolean(data.domainVerified),
          domainVerifiedAt: data.domainVerifiedAt || null,
          domainVerificationToken:
            data.domainVerificationToken || `apiwatch-sp-${crypto.randomBytes(12).toString('hex')}`,
          branding: data.branding || {
            primaryColor: '#4f46e5',
            accentColor: '#10b981',
            theme: 'auto',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        statusPages.set(id, page);
        return { ...page };
      },
      async update({ where, data }) {
        const page = statusPages.get(where.id);
        if (!page) throw new Error('StatusPage not found');
        checkRlsWrite(page.organizationId);
        Object.assign(page, data, { updatedAt: new Date() });
        return { ...page };
      },
      async delete({ where }) {
        const page = statusPages.get(where.id);
        if (!page) throw new Error('StatusPage not found');
        checkRlsWrite(page.organizationId);
        statusPages.delete(where.id);
        return { ...page };
      },
    },

    statusPageComponentGroup: {
      async findUnique({ where, include } = {}) {
        if (!where?.id) return null;
        const g = statusPageComponentGroups.get(where.id);
        if (!g) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && g.organizationId !== rlsOrg) return null;
        const res = { ...g };
        if (include?.components) {
          res.components = Array.from(statusPageComponents.values()).filter(
            (c) => c.groupId === g.id
          );
        }
        return res;
      },
      async findMany({ where = {}, orderBy = { order: 'asc' } } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const g of statusPageComponentGroups.values()) {
          if (enforceRls && rlsOrg && g.organizationId !== rlsOrg) continue;
          if (where.organizationId && g.organizationId !== where.organizationId) continue;
          if (where.statusPageId && g.statusPageId !== where.statusPageId) continue;
          results.push({ ...g });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['order', 'asc'];
          results.sort((a, b) => {
            const valA = a[field] ?? 0;
            const valB = b[field] ?? 0;
            return direction.toLowerCase() === 'desc' ? valB - valA : valA - valB;
          });
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const g = {
          id,
          statusPageId: data.statusPageId,
          organizationId: data.organizationId,
          name: data.name,
          order: data.order !== undefined ? data.order : 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        statusPageComponentGroups.set(id, g);
        return { ...g };
      },
      async update({ where, data }) {
        const g = statusPageComponentGroups.get(where.id);
        if (!g) throw new Error('ComponentGroup not found');
        checkRlsWrite(g.organizationId);
        Object.assign(g, data, { updatedAt: new Date() });
        return { ...g };
      },
      async delete({ where }) {
        const g = statusPageComponentGroups.get(where.id);
        if (!g) throw new Error('ComponentGroup not found');
        checkRlsWrite(g.organizationId);
        statusPageComponentGroups.delete(where.id);
        return { ...g };
      },
    },

    statusPageComponent: {
      async findUnique({ where, include } = {}) {
        if (!where?.id) return null;
        const c = statusPageComponents.get(where.id);
        if (!c) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && c.organizationId !== rlsOrg) return null;
        const res = { ...c };
        if (include?.service && c.serviceId) {
          res.service = services.get(c.serviceId) || null;
        }
        if (include?.group && c.groupId) {
          res.group = statusPageComponentGroups.get(c.groupId) || null;
        }
        return res;
      },
      async findMany({ where = {}, orderBy = { order: 'asc' } } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const c of statusPageComponents.values()) {
          if (enforceRls && rlsOrg && c.organizationId !== rlsOrg) continue;
          if (where.organizationId && c.organizationId !== where.organizationId) continue;
          if (where.statusPageId && c.statusPageId !== where.statusPageId) continue;
          if (where.groupId !== undefined && c.groupId !== where.groupId) continue;
          if (where.serviceId && c.serviceId !== where.serviceId) continue;
          results.push({ ...c });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['order', 'asc'];
          results.sort((a, b) => {
            const valA = a[field] ?? 0;
            const valB = b[field] ?? 0;
            return direction.toLowerCase() === 'desc' ? valB - valA : valA - valB;
          });
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const c = {
          id,
          statusPageId: data.statusPageId,
          organizationId: data.organizationId,
          groupId: data.groupId || null,
          serviceId: data.serviceId || null,
          workflowId: data.workflowId || null,
          serviceGroupId: data.serviceGroupId || null,
          name: data.name,
          description: data.description || null,
          status: data.status || 'OPERATIONAL',
          isManual: Boolean(data.isManual),
          showUptime: data.showUptime !== undefined ? Boolean(data.showUptime) : true,
          order: data.order !== undefined ? data.order : 0,
          managedBy: data.managedBy || 'UI',
          syncKey: data.syncKey ?? null,
          sourceRepo: data.sourceRepo ?? null,
          lastSyncedAt: data.lastSyncedAt ?? null,
          syncHash: data.syncHash ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        statusPageComponents.set(id, c);
        return { ...c };
      },
      async update({ where, data }) {
        const c = statusPageComponents.get(where.id);
        if (!c) throw new Error('StatusPageComponent not found');
        checkRlsWrite(c.organizationId);
        Object.assign(c, data, { updatedAt: new Date() });
        return { ...c };
      },
      async delete({ where }) {
        const c = statusPageComponents.get(where.id);
        if (!c) throw new Error('StatusPageComponent not found');
        checkRlsWrite(c.organizationId);
        statusPageComponents.delete(where.id);
        return { ...c };
      },
    },

    statusPageAnnouncement: {
      async findUnique({ where, include } = {}) {
        if (!where?.id) return null;
        const a = statusPageAnnouncements.get(where.id);
        if (!a) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && a.organizationId !== rlsOrg) return null;
        const res = { ...a };
        if (include?.updates) {
          res.updates = Array.from(statusPageAnnouncementUpdates.values())
            .filter((u) => u.announcementId === a.id)
            .sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt));
        }
        return res;
      },
      async findFirst({ where = {}, orderBy = { createdAt: 'desc' }, include } = {}) {
        const list = await mockDb.statusPageAnnouncement.findMany({ where, orderBy, include });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, include } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const a of statusPageAnnouncements.values()) {
          if (enforceRls && rlsOrg && a.organizationId !== rlsOrg) continue;
          if (where.organizationId && a.organizationId !== where.organizationId) continue;
          if (where.statusPageId && a.statusPageId !== where.statusPageId) continue;
          if (where.incidentId && a.incidentId !== where.incidentId) continue;
          if (where.type && a.type !== where.type) continue;
          if (where.status) {
            if (typeof where.status === 'object' && where.status.notIn) {
              if (where.status.notIn.includes(a.status)) continue;
            } else if (a.status !== where.status) {
              continue;
            }
          }
          const res = { ...a };
          if (include?.updates) {
            res.updates = Array.from(statusPageAnnouncementUpdates.values())
              .filter((u) => u.announcementId === a.id)
              .sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt));
          }
          results.push(res);
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['createdAt', 'desc'];
          results.sort((a, b) => {
            const valA = new Date(a[field]).getTime();
            const valB = new Date(b[field]).getTime();
            return direction.toLowerCase() === 'desc' ? valB - valA : valA - valB;
          });
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const a = {
          id,
          statusPageId: data.statusPageId,
          organizationId: data.organizationId,
          incidentId: data.incidentId || null,
          type: data.type || 'INCIDENT',
          title: data.title,
          status: data.status || 'INVESTIGATING',
          severity: data.severity || 'MINOR',
          scheduledStart: data.scheduledStart ? new Date(data.scheduledStart) : null,
          scheduledEnd: data.scheduledEnd ? new Date(data.scheduledEnd) : null,
          affectedComponentIds: Array.isArray(data.affectedComponentIds)
            ? data.affectedComponentIds
            : [],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        statusPageAnnouncements.set(id, a);
        return { ...a };
      },
      async update({ where, data }) {
        const a = statusPageAnnouncements.get(where.id);
        if (!a) throw new Error('Announcement not found');
        checkRlsWrite(a.organizationId);
        Object.assign(a, data, { updatedAt: new Date() });
        return { ...a };
      },
      async delete({ where }) {
        const a = statusPageAnnouncements.get(where.id);
        if (!a) throw new Error('Announcement not found');
        checkRlsWrite(a.organizationId);
        statusPageAnnouncements.delete(where.id);
        return { ...a };
      },
    },

    statusPageAnnouncementUpdate: {
      async findMany({ where = {}, orderBy = { createdAt: 'desc' } } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const u of statusPageAnnouncementUpdates.values()) {
          if (enforceRls && rlsOrg && u.organizationId !== rlsOrg) continue;
          if (where.organizationId && u.organizationId !== where.organizationId) continue;
          if (where.announcementId && u.announcementId !== where.announcementId) continue;
          results.push({ ...u });
        }
        return results;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const u = {
          id,
          announcementId: data.announcementId,
          organizationId: data.organizationId,
          status: data.status,
          message: data.message,
          createdAt: new Date(),
        };
        statusPageAnnouncementUpdates.set(id, u);
        return { ...u };
      },
      async delete({ where }) {
        const u = statusPageAnnouncementUpdates.get(where.id);
        if (!u) throw new Error('Update not found');
        checkRlsWrite(u.organizationId);
        statusPageAnnouncementUpdates.delete(where.id);
        return { ...u };
      },
    },

    statusPageSubscriber: {
      async findUnique({ where } = {}) {
        if (!where?.id && !where?.verificationToken && !where?.unsubscribeToken) return null;
        if (where.id) {
          const s = statusPageSubscribers.get(where.id);
          return s ? { ...s } : null;
        }
        for (const s of statusPageSubscribers.values()) {
          if (where.verificationToken && s.verificationToken === where.verificationToken)
            return { ...s };
          if (where.unsubscribeToken && s.unsubscribeToken === where.unsubscribeToken)
            return { ...s };
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        for (const s of statusPageSubscribers.values()) {
          if (where.statusPageId && s.statusPageId !== where.statusPageId) continue;
          if (where.destination && s.destination.toLowerCase() !== where.destination.toLowerCase())
            continue;
          if (where.verificationToken && s.verificationToken !== where.verificationToken) continue;
          if (where.unsubscribeToken && s.unsubscribeToken !== where.unsubscribeToken) continue;
          return { ...s };
        }
        return null;
      },
      async findMany({ where = {} } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const s of statusPageSubscribers.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.statusPageId && s.statusPageId !== where.statusPageId) continue;
          if (where.type && s.type !== where.type) continue;
          if (where.verified !== undefined && s.verified !== where.verified) continue;
          results.push({ ...s });
        }
        return results;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const sub = {
          id,
          statusPageId: data.statusPageId,
          organizationId: data.organizationId,
          type: data.type || 'EMAIL',
          destination: data.destination,
          verified: Boolean(data.verified),
          verificationToken: data.verificationToken || crypto.randomUUID(),
          unsubscribeToken:
            data.unsubscribeToken || `unsub_${crypto.randomBytes(24).toString('hex')}`,
          webhookSecret: data.webhookSecret || null,
          componentIds: Array.isArray(data.componentIds) ? data.componentIds : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        statusPageSubscribers.set(id, sub);
        return { ...sub };
      },
      async update({ where, data }) {
        let sub = null;
        if (where.id) sub = statusPageSubscribers.get(where.id);
        else if (where.verificationToken) {
          for (const s of statusPageSubscribers.values()) {
            if (s.verificationToken === where.verificationToken) {
              sub = s;
              break;
            }
          }
        } else if (where.unsubscribeToken) {
          for (const s of statusPageSubscribers.values()) {
            if (s.unsubscribeToken === where.unsubscribeToken) {
              sub = s;
              break;
            }
          }
        }
        if (!sub) throw new Error('Subscriber not found');
        Object.assign(sub, data, { updatedAt: new Date() });
        return { ...sub };
      },
      async delete({ where }) {
        let targetId = where.id;
        if (!targetId && where.verificationToken) {
          for (const [id, s] of statusPageSubscribers.entries()) {
            if (s.verificationToken === where.verificationToken) {
              targetId = id;
              break;
            }
          }
        }
        if (!targetId && where.unsubscribeToken) {
          for (const [id, s] of statusPageSubscribers.entries()) {
            if (s.unsubscribeToken === where.unsubscribeToken) {
              targetId = id;
              break;
            }
          }
        }
        if (!targetId) throw new Error('Subscriber not found');
        const s = statusPageSubscribers.get(targetId);
        statusPageSubscribers.delete(targetId);
        return { ...s };
      },
    },

    uptimeDaily: {
      async findMany({ where = {}, orderBy } = {}) {
        let results = [];
        for (const row of uptimeDaily.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.serviceId !== undefined && row.serviceId !== where.serviceId) continue;
          if (where.workflowId !== undefined && row.workflowId !== where.workflowId) continue;
          if (where.serviceGroupId !== undefined && row.serviceGroupId !== where.serviceGroupId)
            continue;
          if (where.date) {
            if (typeof where.date === 'string' && row.date !== where.date) continue;
            if (where.date.gte && row.date < where.date.gte) continue;
            if (where.date.lte && row.date > where.date.lte) continue;
          }
          results.push({ ...row });
        }
        if (orderBy?.date) {
          results.sort((a, b) =>
            orderBy.date === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)
          );
        }
        return results;
      },
      async findFirst({ where = {} } = {}) {
        const list = await mockDb.uptimeDaily.findMany({ where });
        return list[0] || null;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId || null,
          workflowId: data.workflowId || null,
          serviceGroupId: data.serviceGroupId || null,
          date: data.date,
          totalChecks: data.totalChecks ?? 0,
          failedChecks: data.failedChecks ?? 0,
          uptimePercentage: data.uptimePercentage ?? 100.0,
          downtimeMinutes: data.downtimeMinutes ?? 0,
          incidentCount: data.incidentCount ?? 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        uptimeDaily.set(id, row);
        return { ...row };
      },
      async upsert({ where, create, update }) {
        const key = where?.organizationId_serviceId_date;
        let existing = null;
        if (key) {
          for (const row of uptimeDaily.values()) {
            if (
              row.organizationId === key.organizationId &&
              row.serviceId === (key.serviceId || null) &&
              row.date === key.date
            ) {
              existing = row;
              break;
            }
          }
        }
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        return mockDb.uptimeDaily.create({ data: create });
      },
    },

    deployment: {
      async findUnique({ where, include } = {}) {
        let found = null;
        if (where.id) {
          found = deployments.get(where.id) || null;
        } else if (where.organizationId_source_deliveryId) {
          const { organizationId, source, deliveryId } = where.organizationId_source_deliveryId;
          for (const d of deployments.values()) {
            if (
              d.organizationId === organizationId &&
              d.source === source &&
              d.deliveryId === deliveryId
            ) {
              found = d;
              break;
            }
          }
        }
        if (!found) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        const result = { ...found };
        if (include?.service && result.serviceId) {
          result.service = services.get(result.serviceId) || null;
        }
        if (include?.gateDecisions) {
          result.gateDecisions = Array.from(deployGateDecisions.values())
            .filter((g) => g.deploymentId === result.id)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        return result;
      },
      async findFirst({ where = {}, orderBy } = {}) {
        const list = await mockDb.deployment.findMany({ where, orderBy, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy, skip = 0, take, include } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const d of deployments.values()) {
          if (enforceRls && rlsOrg && d.organizationId !== rlsOrg) continue;
          if (where.organizationId && d.organizationId !== where.organizationId) continue;
          if (where.serviceId !== undefined && d.serviceId !== where.serviceId) continue;
          if (where.environment && d.environment !== where.environment) continue;
          if (where.source && d.source !== where.source) continue;
          if (where.status && d.status !== where.status) continue;
          if (where.version && d.version !== where.version) continue;
          if (where.deliveryId && d.deliveryId !== where.deliveryId) continue;
          if (where.isRollback !== undefined && d.isRollback !== where.isRollback) continue;
          if (where.startedAt) {
            const t = new Date(d.startedAt).getTime();
            if (where.startedAt.gte && t < new Date(where.startedAt.gte).getTime()) continue;
            if (where.startedAt.lte && t > new Date(where.startedAt.lte).getTime()) continue;
            if (where.startedAt.lt && t >= new Date(where.startedAt.lt).getTime()) continue;
            if (where.startedAt.gt && t <= new Date(where.startedAt.gt).getTime()) continue;
          }
          const copy = { ...d };
          if (include?.service && copy.serviceId) {
            copy.service = services.get(copy.serviceId) || null;
          }
          if (include?.gateDecisions) {
            copy.gateDecisions = Array.from(deployGateDecisions.values())
              .filter((g) => g.deploymentId === copy.id)
              .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          }
          results.push(copy);
        }
        if (orderBy?.startedAt === 'desc') {
          results.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
        } else if (orderBy?.startedAt === 'asc') {
          results.sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));
        } else if (orderBy?.createdAt === 'desc') {
          results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        const sliced = take !== undefined ? results.slice(skip, skip + take) : results.slice(skip);
        return sliced;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.deployment.findMany({ where });
        return list.length;
      },
      async create({ data, include } = {}) {
        checkRlsWrite(data.organizationId);
        if (data.deliveryId) {
          for (const d of deployments.values()) {
            if (
              d.organizationId === data.organizationId &&
              d.source === (data.source || 'API') &&
              d.deliveryId === data.deliveryId
            ) {
              const err = new Error(
                'Unique constraint failed on the fields: (`organizationId`,`source`,`deliveryId`)'
              );
              err.code = 'P2002';
              throw err;
            }
          }
        }
        const id = data.id || crypto.randomUUID();
        const dep = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId || null,
          environment: data.environment || 'prod',
          version: data.version,
          commitSha: data.commitSha || null,
          branch: data.branch || null,
          author: data.author || null,
          status: data.status || 'STARTED',
          startedAt: data.startedAt ? new Date(data.startedAt) : new Date(),
          finishedAt: data.finishedAt ? new Date(data.finishedAt) : null,
          commitTimestamp: data.commitTimestamp ? new Date(data.commitTimestamp) : null,
          source: data.source || 'API',
          url: data.url || null,
          project: data.project || null,
          deliveryId: data.deliveryId || null,
          isRollback: Boolean(data.isRollback),
          rollbackReason: data.rollbackReason || null,
          metadata: data.metadata || null,
          gateProof: data.gateProof || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        deployments.set(id, dep);
        const result = { ...dep };
        if (include?.service && result.serviceId) {
          result.service = services.get(result.serviceId) || null;
        }
        return result;
      },
      async update({ where, data, include } = {}) {
        const existing = deployments.get(where.id);
        if (!existing) throw new Error('Deployment not found');
        checkRlsWrite(existing.organizationId);
        Object.assign(existing, data, { updatedAt: new Date() });
        const result = { ...existing };
        if (include?.service && result.serviceId) {
          result.service = services.get(result.serviceId) || null;
        }
        return result;
      },
      async delete({ where } = {}) {
        const existing = deployments.get(where.id);
        if (!existing) throw new Error('Deployment not found');
        checkRlsWrite(existing.organizationId);
        deployments.delete(where.id);
        return existing;
      },
    },

    deploymentMapping: {
      async findUnique({ where } = {}) {
        const found = deploymentMappings.get(where.id) || null;
        if (!found) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        return { ...found };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const m of deploymentMappings.values()) {
          if (enforceRls && rlsOrg && m.organizationId !== rlsOrg) continue;
          if (where.organizationId && m.organizationId !== where.organizationId) continue;
          if (where.source && m.source && m.source !== where.source) continue;
          if (where.serviceId && m.serviceId !== where.serviceId) continue;
          if (where.serviceGroupId && m.serviceGroupId !== where.serviceGroupId) continue;
          results.push({ ...m });
        }
        if (orderBy?.priority === 'asc') {
          results.sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));
        }
        return results;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const mapping = {
          id,
          organizationId: data.organizationId,
          source: data.source || null,
          pattern: data.pattern,
          serviceId: data.serviceId || null,
          serviceGroupId: data.serviceGroupId || null,
          tags: Array.isArray(data.tags) ? data.tags : [],
          environment: data.environment || null,
          priority: data.priority ?? 100,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        deploymentMappings.set(id, mapping);
        return { ...mapping };
      },
      async update({ where, data } = {}) {
        const existing = deploymentMappings.get(where.id);
        if (!existing) throw new Error('DeploymentMapping not found');
        checkRlsWrite(existing.organizationId);
        Object.assign(existing, data, { updatedAt: new Date() });
        return { ...existing };
      },
      async delete({ where } = {}) {
        const existing = deploymentMappings.get(where.id);
        if (!existing) throw new Error('DeploymentMapping not found');
        checkRlsWrite(existing.organizationId);
        deploymentMappings.delete(where.id);
        return existing;
      },
    },

    deliveryKey: {
      async findUnique({ where } = {}) {
        const found = deliveryKeys.get(where.id) || null;
        if (!found) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        return { ...found };
      },
      async findMany({ where = {} } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const k of deliveryKeys.values()) {
          if (enforceRls && rlsOrg && k.organizationId !== rlsOrg) continue;
          if (where.organizationId && k.organizationId !== where.organizationId) continue;
          if (where.source && k.source !== where.source) continue;
          if (where.isActive !== undefined && k.isActive !== where.isActive) continue;
          results.push({ ...k });
        }
        return results;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const key = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          source: data.source,
          encryptedSecret: data.encryptedSecret,
          secretPrefix: data.secretPrefix || null,
          isActive: data.isActive ?? true,
          lastUsedAt: data.lastUsedAt || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        deliveryKeys.set(id, key);
        return { ...key };
      },
      async update({ where, data } = {}) {
        const existing = deliveryKeys.get(where.id);
        if (!existing) throw new Error('DeliveryKey not found');
        checkRlsWrite(existing.organizationId);
        Object.assign(existing, data, { updatedAt: new Date() });
        return { ...existing };
      },
      async delete({ where } = {}) {
        const existing = deliveryKeys.get(where.id);
        if (!existing) throw new Error('DeliveryKey not found');
        checkRlsWrite(existing.organizationId);
        deliveryKeys.delete(where.id);
        return existing;
      },
    },

    deploymentFreeze: {
      async findUnique({ where } = {}) {
        const found = deploymentFreezes.get(where.id) || null;
        if (!found) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        return { ...found };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const f of deploymentFreezes.values()) {
          if (enforceRls && rlsOrg && f.organizationId !== rlsOrg) continue;
          if (where.organizationId && f.organizationId !== where.organizationId) continue;
          if (where.isFrozen !== undefined && f.isFrozen !== where.isFrozen) continue;
          if (where.environment !== undefined && f.environment !== where.environment) continue;
          if (where.serviceId !== undefined && f.serviceId !== where.serviceId) continue;
          results.push({ ...f });
        }
        if (orderBy?.createdAt === 'desc') {
          results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        return results;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const freeze = {
          id,
          organizationId: data.organizationId,
          environment: data.environment || null,
          serviceId: data.serviceId || null,
          isFrozen: data.isFrozen ?? true,
          reason: data.reason,
          source: data.source || 'MANUAL',
          createdBy: data.createdBy || null,
          expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
          releasedAt: data.releasedAt ? new Date(data.releasedAt) : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        deploymentFreezes.set(id, freeze);
        return { ...freeze };
      },
      async update({ where, data } = {}) {
        const existing = deploymentFreezes.get(where.id);
        if (!existing) throw new Error('DeploymentFreeze not found');
        checkRlsWrite(existing.organizationId);
        Object.assign(existing, data, { updatedAt: new Date() });
        return { ...existing };
      },
    },

    deployGatePolicy: {
      async findUnique({ where } = {}) {
        const found = deployGatePolicies.get(where?.id) || null;
        if (!found) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        return { ...found };
      },
      async findFirst({ where = {}, orderBy } = {}) {
        const list = await mockDb.deployGatePolicy.findMany({ where, orderBy, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy, skip = 0, take } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const p of deployGatePolicies.values()) {
          if (enforceRls && rlsOrg && p.organizationId !== rlsOrg) continue;
          if (where.organizationId && p.organizationId !== where.organizationId) continue;
          if (where.serviceId !== undefined && p.serviceId !== where.serviceId) continue;
          if (where.serviceGroupId !== undefined && p.serviceGroupId !== where.serviceGroupId)
            continue;
          if (where.environment !== undefined && p.environment !== where.environment) continue;
          if (where.isEnabled !== undefined && p.isEnabled !== where.isEnabled) continue;
          results.push({ ...p });
        }
        if (orderBy?.createdAt === 'desc') {
          results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        return take !== undefined ? results.slice(skip, skip + take) : results.slice(skip);
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const policy = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId ?? null,
          serviceGroupId: data.serviceGroupId ?? null,
          environment: data.environment ?? null,
          name: data.name || 'Default Deploy Gate Policy',
          isEnabled: data.isEnabled ?? true,
          dryRun: data.dryRun ?? false,
          minErrorBudgetPercent: data.minErrorBudgetPercent ?? 10.0,
          maxBurnRate: data.maxBurnRate ?? 6.0,
          maxChangeFailureRatePercent: data.maxChangeFailureRatePercent ?? 25.0,
          cfrWindowDays: data.cfrWindowDays ?? 14,
          cfrMinDeployments: data.cfrMinDeployments ?? 1,
          reasonActions: data.reasonActions ?? {},
          overrideRoles: data.overrideRoles ?? ['OWNER', 'ADMIN'],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        deployGatePolicies.set(id, policy);
        return { ...policy };
      },
      async update({ where, data } = {}) {
        const existing = deployGatePolicies.get(where.id);
        if (!existing) throw new Error('DeployGatePolicy not found');
        checkRlsWrite(existing.organizationId);
        Object.assign(existing, data, { updatedAt: new Date() });
        return { ...existing };
      },
      async delete({ where } = {}) {
        const existing = deployGatePolicies.get(where.id);
        if (!existing) throw new Error('DeployGatePolicy not found');
        checkRlsWrite(existing.organizationId);
        deployGatePolicies.delete(where.id);
        return { ...existing };
      },
    },

    deployGateOverride: {
      async findUnique({ where } = {}) {
        const found = deployGateOverrides.get(where?.id) || null;
        if (!found) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        return { ...found };
      },
      async findFirst({ where = {}, orderBy } = {}) {
        const list = await mockDb.deployGateOverride.findMany({ where, orderBy, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy, skip = 0, take } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const o of deployGateOverrides.values()) {
          if (enforceRls && rlsOrg && o.organizationId !== rlsOrg) continue;
          if (where.organizationId && o.organizationId !== where.organizationId) continue;
          if (where.serviceId !== undefined && o.serviceId !== where.serviceId) continue;
          if (where.environment !== undefined && o.environment !== where.environment) continue;
          if (where.revokedAt !== undefined && o.revokedAt !== where.revokedAt) continue;
          if (where.expiresAt?.gt && new Date(o.expiresAt) <= new Date(where.expiresAt.gt))
            continue;
          results.push({ ...o });
        }
        if (orderBy?.createdAt === 'desc') {
          results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        return take !== undefined ? results.slice(skip, skip + take) : results.slice(skip);
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const override = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId,
          environment: data.environment || 'prod',
          reason: data.reason,
          createdBy: data.createdBy,
          createdByEmail: data.createdByEmail || null,
          createdByRole: data.createdByRole || null,
          expiresAt: new Date(data.expiresAt),
          revokedAt: data.revokedAt ? new Date(data.revokedAt) : null,
          revokedBy: data.revokedBy || null,
          createdAt: new Date(),
        };
        deployGateOverrides.set(id, override);
        return { ...override };
      },
      async update({ where, data } = {}) {
        const existing = deployGateOverrides.get(where.id);
        if (!existing) throw new Error('DeployGateOverride not found');
        checkRlsWrite(existing.organizationId);
        Object.assign(existing, data);
        return { ...existing };
      },
    },

    deployGateDecision: {
      async findUnique({ where } = {}) {
        const found = deployGateDecisions.get(where?.id) || null;
        if (!found) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        return { ...found };
      },
      async findMany({ where = {}, orderBy, skip = 0, take } = {}) {
        const results = [];
        const rlsOrg = getRlsOrgId();
        for (const d of deployGateDecisions.values()) {
          if (enforceRls && rlsOrg && d.organizationId !== rlsOrg) continue;
          if (where.organizationId && d.organizationId !== where.organizationId) continue;
          if (where.serviceId !== undefined && d.serviceId !== where.serviceId) continue;
          if (where.environment !== undefined && d.environment !== where.environment) continue;
          if (where.decision && d.decision !== where.decision) continue;
          if (where.deploymentId !== undefined && d.deploymentId !== where.deploymentId) continue;
          results.push({ ...d });
        }
        if (orderBy?.createdAt === 'desc') {
          results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        return take !== undefined ? results.slice(skip, skip + take) : results.slice(skip);
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.deployGateDecision.findMany({ where });
        return list.length;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const decision = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId ?? null,
          serviceName: data.serviceName,
          environment: data.environment || 'prod',
          decision: data.decision,
          rawDecision: data.rawDecision,
          dryRun: data.dryRun ?? false,
          overridden: data.overridden ?? false,
          overrideId: data.overrideId ?? null,
          policyId: data.policyId ?? null,
          reasons: data.reasons ?? [],
          metrics: data.metrics ?? null,
          signature: data.signature,
          signatureExpiresAt: new Date(data.signatureExpiresAt),
          proofPayload: data.proofPayload,
          actorType: data.actorType || 'API',
          actorId: data.actorId ?? null,
          deploymentId: data.deploymentId ?? null,
          createdAt: new Date(),
        };
        deployGateDecisions.set(id, decision);
        return { ...decision };
      },
      async update({ where, data } = {}) {
        const existing = deployGateDecisions.get(where.id);
        if (!existing) throw new Error('DeployGateDecision not found');
        checkRlsWrite(existing.organizationId);
        Object.assign(existing, data);
        return { ...existing };
      },
    },

    serviceDependency: {
      async findUnique({ where, include } = {}) {
        const rlsOrg = getRlsOrgId();
        let found = null;
        if (where?.id) {
          found = serviceDependencies.get(where.id) || null;
        } else if (where?.organizationId_fromServiceId_toServiceId) {
          const { organizationId, fromServiceId, toServiceId } =
            where.organizationId_fromServiceId_toServiceId;
          for (const dep of serviceDependencies.values()) {
            if (
              dep.organizationId === organizationId &&
              dep.fromServiceId === fromServiceId &&
              dep.toServiceId === toServiceId
            ) {
              found = dep;
              break;
            }
          }
        }
        if (!found) return null;
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        const result = { ...found };
        if (include?.fromService) result.fromService = services.get(found.fromServiceId) || null;
        if (include?.toService) result.toService = services.get(found.toServiceId) || null;
        return result;
      },
      async findFirst({ where = {}, include } = {}) {
        const list = await mockDb.serviceDependency.findMany({ where, include, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy, skip = 0, take, include } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = [];
        for (const dep of serviceDependencies.values()) {
          if (enforceRls && rlsOrg && dep.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && dep.organizationId !== where.organizationId) continue;
          if (where.fromServiceId && dep.fromServiceId !== where.fromServiceId) continue;
          if (where.toServiceId && dep.toServiceId !== where.toServiceId) continue;
          if (where.type && dep.type !== where.type) continue;
          if (where.strength && dep.strength !== where.strength) continue;
          if (where.source && dep.source !== where.source) continue;
          if (where.OR) {
            const matched = where.OR.some((cond) => {
              if (cond.fromServiceId?.in) return cond.fromServiceId.in.includes(dep.fromServiceId);
              if (cond.toServiceId?.in) return cond.toServiceId.in.includes(dep.toServiceId);
              if (cond.fromServiceId) return dep.fromServiceId === cond.fromServiceId;
              if (cond.toServiceId) return dep.toServiceId === cond.toServiceId;
              return false;
            });
            if (!matched) continue;
          }
          const item = { ...dep };
          if (include?.fromService) item.fromService = services.get(dep.fromServiceId) || null;
          if (include?.toService) item.toService = services.get(dep.toServiceId) || null;
          results.push(item);
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['createdAt', 'asc'];
          results.sort((a, b) => {
            const valA = a[field];
            const valB = b[field];
            if (valA === valB) return 0;
            const cmp = valA < valB ? -1 : 1;
            return String(direction).toLowerCase() === 'desc' ? -cmp : cmp;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take ?? results.length));
        }
        return results;
      },
      async create({ data, include } = {}) {
        checkRlsWrite(data.organizationId);
        // Enforce unique (organizationId, fromServiceId, toServiceId)
        for (const existing of serviceDependencies.values()) {
          if (
            existing.organizationId === data.organizationId &&
            existing.fromServiceId === data.fromServiceId &&
            existing.toServiceId === data.toServiceId
          ) {
            const err = new Error(
              'Unique constraint failed on (organizationId, fromServiceId, toServiceId)'
            );
            err.code = 'P2002';
            throw err;
          }
        }
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const dep = {
          id,
          organizationId: data.organizationId,
          fromServiceId: data.fromServiceId,
          toServiceId: data.toServiceId,
          type: data.type || 'SYNC',
          strength: data.strength || 'HARD',
          source: data.source || 'MANUAL',
          confidence: data.confidence ?? 1.0,
          lastSeenAt: data.lastSeenAt ? new Date(data.lastSeenAt) : now,
          metadata: data.metadata || null,
          createdAt: now,
          updatedAt: now,
        };
        serviceDependencies.set(id, dep);
        const result = { ...dep };
        if (include?.fromService) result.fromService = services.get(dep.fromServiceId) || null;
        if (include?.toService) result.toService = services.get(dep.toServiceId) || null;
        return result;
      },
      async update({ where, data, include } = {}) {
        const dep = serviceDependencies.get(where.id);
        if (!dep) throw new Error('ServiceDependency not found');
        checkRlsWrite(dep.organizationId);
        Object.assign(dep, data, { updatedAt: new Date() });
        const result = { ...dep };
        if (include?.fromService) result.fromService = services.get(dep.fromServiceId) || null;
        if (include?.toService) result.toService = services.get(dep.toServiceId) || null;
        return result;
      },
      async upsert({ where, create, update, include } = {}) {
        const existing = await mockDb.serviceDependency.findUnique({ where });
        if (existing) {
          return mockDb.serviceDependency.update({
            where: { id: existing.id },
            data: update,
            include,
          });
        }
        return mockDb.serviceDependency.create({ data: create, include });
      },
      async delete({ where } = {}) {
        const dep = serviceDependencies.get(where.id);
        if (!dep) throw new Error('ServiceDependency not found');
        checkRlsWrite(dep.organizationId);
        serviceDependencies.delete(where.id);
        return { ...dep };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const dep of Array.from(serviceDependencies.values())) {
          if (where.organizationId && dep.organizationId !== where.organizationId) continue;
          if (where.id && dep.id !== where.id) continue;
          if (where.fromServiceId && dep.fromServiceId !== where.fromServiceId) continue;
          if (where.toServiceId && dep.toServiceId !== where.toServiceId) continue;
          checkRlsWrite(dep.organizationId);
          serviceDependencies.delete(dep.id);
          count++;
        }
        return { count };
      },
    },

    serviceStatusHistory: {
      async findMany({ where = {}, orderBy = { recordedAt: 'asc' }, skip = 0, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = [];
        for (const row of serviceStatusHistory.values()) {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.serviceId && row.serviceId !== where.serviceId) continue;
          if (where.incidentId && row.incidentId !== where.incidentId) continue;
          if (where.recordedAt) {
            const t = new Date(row.recordedAt).getTime();
            if (where.recordedAt.gte && t < new Date(where.recordedAt.gte).getTime()) continue;
            if (where.recordedAt.lte && t > new Date(where.recordedAt.lte).getTime()) continue;
          }
          results.push({ ...row });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['recordedAt', 'asc'];
          results.sort((a, b) => {
            const valA = a[field] instanceof Date ? a[field].getTime() : a[field];
            const valB = b[field] instanceof Date ? b[field].getTime() : b[field];
            if (valA === valB) return 0;
            const cmp = valA < valB ? -1 : 1;
            return String(direction).toLowerCase() === 'desc' ? -cmp : cmp;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take ?? results.length));
        }
        return results;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId,
          ownStatus: data.ownStatus,
          effectiveStatus: data.effectiveStatus,
          propagationReason: data.propagationReason || null,
          incidentId: data.incidentId || null,
          recordedAt: data.recordedAt ? new Date(data.recordedAt) : new Date(),
        };
        serviceStatusHistory.set(id, row);
        return { ...row };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const row of Array.from(serviceStatusHistory.values())) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.serviceId && row.serviceId !== where.serviceId) continue;
          serviceStatusHistory.delete(row.id);
          count++;
        }
        return { count };
      },
    },

    ingestApiKey: {
      async findMany({ where = {}, orderBy } = {}) {
        const results = [];
        for (const row of ingestApiKeys.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.environment && row.environment !== where.environment) continue;
          if (where.isRevoked !== undefined && row.isRevoked !== where.isRevoked) continue;
          results.push({ ...row });
        }
        return results;
      },
      async findUnique({ where = {} } = {}) {
        for (const row of ingestApiKeys.values()) {
          if (where.id && row.id === where.id) {
            return checkRlsRead(row.organizationId) ? { ...row } : null;
          }
          if (where.keyHash && row.keyHash === where.keyHash) {
            return checkRlsRead(row.organizationId) ? { ...row } : null;
          }
        }
        return null;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          keyHash: data.keyHash,
          keyPrefix: data.keyPrefix,
          environment: data.environment || 'prod',
          scopes: data.scopes || ['logs:write', 'traces:write'],
          lastUsedAt: data.lastUsedAt || null,
          expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
          isRevoked: Boolean(data.isRevoked),
          createdAt: now,
          updatedAt: now,
        };
        ingestApiKeys.set(id, row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const existing = ingestApiKeys.get(where.id);
        if (!existing || !checkRlsRead(existing.organizationId)) {
          throw new Error('IngestApiKey not found');
        }
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        ingestApiKeys.set(existing.id, updated);
        return { ...updated };
      },
      async delete({ where } = {}) {
        const existing = ingestApiKeys.get(where.id);
        if (!existing || !checkRlsRead(existing.organizationId)) {
          throw new Error('IngestApiKey not found');
        }
        ingestApiKeys.delete(existing.id);
        return { ...existing };
      },
    },

    telemetryQuotaUsage: {
      async findUnique({ where = {} } = {}) {
        const key = where.organizationId_date
          ? `${where.organizationId_date.organizationId}:${where.organizationId_date.date}`
          : null;
        if (key && telemetryQuotaUsage.has(key)) {
          const row = telemetryQuotaUsage.get(key);
          return checkRlsRead(row.organizationId) ? { ...row } : null;
        }
        for (const row of telemetryQuotaUsage.values()) {
          if (where.id && row.id === where.id) {
            return checkRlsRead(row.organizationId) ? { ...row } : null;
          }
        }
        return null;
      },
      async upsert({ where, create, update } = {}) {
        const orgId = where.organizationId_date?.organizationId || create.organizationId;
        const date = where.organizationId_date?.date || create.date;
        checkRlsWrite(orgId);
        const key = `${orgId}:${date}`;
        const existing = telemetryQuotaUsage.get(key);
        if (existing) {
          const eventsInc = update?.eventsCount?.increment ?? 0;
          const bytesInc = update?.bytesCount?.increment ?? 0;
          const next = {
            ...existing,
            eventsCount:
              update?.eventsCount?.increment !== undefined
                ? Number(existing.eventsCount) + Number(eventsInc)
                : (update?.eventsCount ?? existing.eventsCount),
            bytesCount:
              update?.bytesCount?.increment !== undefined
                ? BigInt(existing.bytesCount) + BigInt(bytesInc)
                : BigInt(update?.bytesCount ?? existing.bytesCount),
            updatedAt: new Date(),
          };
          telemetryQuotaUsage.set(key, next);
          return { ...next };
        }
        const row = {
          id: crypto.randomUUID(),
          organizationId: orgId,
          date,
          eventsCount: Number(create.eventsCount ?? 0),
          bytesCount: BigInt(create.bytesCount ?? 0),
          updatedAt: new Date(),
        };
        telemetryQuotaUsage.set(key, row);
        return { ...row };
      },
    },

    logEntry: {
      async findMany({ where = {}, orderBy, skip = 0, take } = {}) {
        let results = [];
        for (const row of logs.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.serviceName && row.serviceName !== where.serviceName) continue;
          if (where.environment && row.environment !== where.environment) continue;
          if (where.level && row.level !== where.level) continue;
          if (where.traceId && row.traceId !== where.traceId) continue;
          if (where.ts?.gte && new Date(row.ts) < new Date(where.ts.gte)) continue;
          if (where.ts?.lte && new Date(row.ts) > new Date(where.ts.lte)) continue;
          results.push({ ...row });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['ts', 'desc'];
          results.sort((a, b) => {
            const valA = a[field] instanceof Date ? a[field].getTime() : a[field];
            const valB = b[field] instanceof Date ? b[field].getTime() : b[field];
            if (valA === valB) return 0;
            const cmp = valA < valB ? -1 : 1;
            return String(direction).toLowerCase() === 'desc' ? -cmp : cmp;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take ?? results.length));
        }
        return results;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          ts: data.ts ? new Date(data.ts) : new Date(),
          serviceName: data.serviceName || 'unknown-service',
          environment: data.environment || 'prod',
          level: data.level || 'INFO',
          message: data.message || '',
          attributes: data.attributes || {},
          traceId: data.traceId || null,
          spanId: data.spanId || null,
          patternHash: data.patternHash || null,
          createdAt: new Date(),
        };
        logs.set(id, row);
        return { ...row };
      },
      async createMany({ data = [] } = {}) {
        let count = 0;
        for (const item of data) {
          checkRlsWrite(item.organizationId);
          const id = item.id || crypto.randomUUID();
          logs.set(id, {
            id,
            organizationId: item.organizationId,
            ts: item.ts ? new Date(item.ts) : new Date(),
            serviceName: item.serviceName || 'unknown-service',
            environment: item.environment || 'prod',
            level: item.level || 'INFO',
            message: item.message || '',
            attributes: item.attributes || {},
            traceId: item.traceId || null,
            spanId: item.spanId || null,
            patternHash: item.patternHash || null,
            createdAt: new Date(),
          });
          count++;
        }
        return { count };
      },
      async count({ where = {} } = {}) {
        const list = await this.findMany({ where });
        return list.length;
      },
    },

    traceSpan: {
      async findMany({ where = {}, orderBy, skip = 0, take } = {}) {
        let results = [];
        for (const row of spans.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.traceId && row.traceId !== where.traceId) continue;
          if (where.serviceName && row.serviceName !== where.serviceName) continue;
          if (where.environment && row.environment !== where.environment) continue;
          if (where.statusCode && row.statusCode !== where.statusCode) continue;
          if (where.startTs?.gte && new Date(row.startTs) < new Date(where.startTs.gte)) continue;
          if (where.startTs?.lte && new Date(row.startTs) > new Date(where.startTs.lte)) continue;
          if (
            where.durationNs?.gte !== undefined &&
            BigInt(row.durationNs) < BigInt(where.durationNs.gte)
          )
            continue;
          results.push({ ...row });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['startTs', 'asc'];
          results.sort((a, b) => {
            const valA = a[field] instanceof Date ? a[field].getTime() : a[field];
            const valB = b[field] instanceof Date ? b[field].getTime() : b[field];
            if (valA === valB) return 0;
            const cmp = valA < valB ? -1 : 1;
            return String(direction).toLowerCase() === 'desc' ? -cmp : cmp;
          });
        }
        if (skip > 0 || take !== undefined) {
          results = results.slice(skip, skip + (take ?? results.length));
        }
        return results;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          traceId: data.traceId,
          spanId: data.spanId,
          parentSpanId: data.parentSpanId || null,
          name: data.name,
          kind: data.kind || 'INTERNAL',
          serviceName: data.serviceName || 'unknown-service',
          environment: data.environment || 'prod',
          startTs: data.startTs ? new Date(data.startTs) : new Date(),
          durationNs: BigInt(data.durationNs ?? 0),
          statusCode: data.statusCode || 'UNSET',
          statusMessage: data.statusMessage || null,
          attributes: data.attributes || {},
          events: data.events || [],
          createdAt: new Date(),
        };
        spans.set(id, row);
        return { ...row };
      },
      async createMany({ data = [] } = {}) {
        let count = 0;
        for (const item of data) {
          checkRlsWrite(item.organizationId);
          const id = item.id || crypto.randomUUID();
          spans.set(id, {
            id,
            organizationId: item.organizationId,
            traceId: item.traceId,
            spanId: item.spanId,
            parentSpanId: item.parentSpanId || null,
            name: item.name,
            kind: item.kind || 'INTERNAL',
            serviceName: item.serviceName || 'unknown-service',
            environment: item.environment || 'prod',
            startTs: item.startTs ? new Date(item.startTs) : new Date(),
            durationNs: BigInt(item.durationNs ?? 0),
            statusCode: item.statusCode || 'UNSET',
            statusMessage: item.statusMessage || null,
            attributes: item.attributes || {},
            events: item.events || [],
            createdAt: new Date(),
          });
          count++;
        }
        return { count };
      },
    },

    savedTelemetrySearch: {
      async findMany({ where = {} } = {}) {
        const results = [];
        for (const row of savedTelemetrySearches.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.type && row.type !== where.type) continue;
          results.push({ ...row });
        }
        return results;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          userId: data.userId || null,
          name: data.name,
          type: data.type || 'logs',
          query: data.query || '',
          filters: data.filters || null,
          createdAt: now,
          updatedAt: now,
        };
        savedTelemetrySearches.set(id, row);
        return { ...row };
      },
      async delete({ where } = {}) {
        const existing = savedTelemetrySearches.get(where.id);
        if (!existing || !checkRlsRead(existing.organizationId)) {
          throw new Error('SavedTelemetrySearch not found');
        }
        savedTelemetrySearches.delete(existing.id);
        return { ...existing };
      },
    },

    scrubbingRule: {
      async findMany({ where = {} } = {}) {
        const results = [];
        for (const row of scrubbingRules.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.enabled !== undefined && row.enabled !== where.enabled) continue;
          results.push({ ...row });
        }
        return results;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          pattern: data.pattern,
          replacement: data.replacement || '[REDACTED]',
          target: data.target || 'all',
          enabled: data.enabled !== undefined ? Boolean(data.enabled) : true,
          createdAt: now,
          updatedAt: now,
        };
        scrubbingRules.set(id, row);
        return { ...row };
      },
      async delete({ where } = {}) {
        const existing = scrubbingRules.get(where.id);
        if (!existing || !checkRlsRead(existing.organizationId)) {
          throw new Error('ScrubbingRule not found');
        }
        scrubbingRules.delete(existing.id);
        return { ...existing };
      },
    },

    async $transaction(fnOrArray) {
      if (Array.isArray(fnOrArray)) {
        return Promise.all(fnOrArray);
      }
      const tx = Object.create(mockDb);
      tx.setTenantOrgId(currentTenantOrgId);
      return fnOrArray(tx);
    },

    async $executeRawUnsafe(sql, ...params) {
      if (sql.includes('set_config') && sql.includes('app.org_id')) {
        const orgId = params[0];
        mockDb.setTenantOrgId(orgId);
        return 1;
      }
      return 1;
    },

    async $executeRaw(strings, ...values) {
      return 1;
    },

    async $queryRaw(strings, ...values) {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings);
      if (sql.includes('EXPLAIN') || sql.includes('explain')) {
        return [
          {
            'QUERY PLAN':
              'Partition Pruning Index Scan using idx_cr_part_service_checked on check_results_y2026m11 (cost=0.42..8.44 rows=1 width=128) (actual time=0.012..0.014 rows=1 loops=1)',
          },
          { 'QUERY PLAN': '  Index Cond: ("serviceId" = $1)' },
          { 'QUERY PLAN': 'Planning Time: 0.082 ms' },
          { 'QUERY PLAN': 'Execution Time: 0.038 ms' },
        ];
      }
      return [{ healthy: 1 }];
    },

    async $queryRawUnsafe(sql, ...params) {
      if (sql.includes('EXPLAIN') || sql.includes('explain')) {
        return [
          {
            'QUERY PLAN':
              'Partition Pruning Index Scan using idx_cr_part_service_checked on check_results_y2026m11 (cost=0.42..8.44 rows=1 width=128) (actual time=0.012..0.014 rows=1 loops=1)',
          },
          { 'QUERY PLAN': '  Index Cond: ("serviceId" = $1)' },
          { 'QUERY PLAN': 'Planning Time: 0.082 ms' },
          { 'QUERY PLAN': 'Execution Time: 0.038 ms' },
        ];
      }
      return [{ healthy: 1 }];
    },

    async forTenant(organizationId, fn) {
      const tx = Object.create(mockDb);
      tx.setTenantOrgId(organizationId);
      return fn(tx);
    },

    aiUsageLog: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          userId: data.userId ?? null,
          incidentId: data.incidentId ?? null,
          feature: data.feature,
          model: data.model,
          inputTokens: data.inputTokens ?? 0,
          outputTokens: data.outputTokens ?? 0,
          totalTokens: data.totalTokens ?? 0,
          estimatedCostUsd: data.estimatedCostUsd ?? 0,
          cached: Boolean(data.cached),
          createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
        };
        aiUsageLogs.set(id, row);
        return row;
      },
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = Array.from(aiUsageLogs.values()).filter((row) => {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
          if (where.organizationId && row.organizationId !== where.organizationId) return false;
          if (where.createdAt?.gte && row.createdAt < where.createdAt.gte) return false;
          return true;
        });
        if (orderBy?.createdAt === 'desc') {
          results.sort((a, b) => b.createdAt - a.createdAt);
        }
        return results;
      },
    },

    aiCacheEntry: {
      async findUnique({ where }) {
        const keyObj = where.organizationId_evidenceHash_feature;
        if (!keyObj) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && keyObj.organizationId !== rlsOrg) return null;
        const entry = aiCacheEntries.get(
          `${keyObj.organizationId}:${keyObj.evidenceHash}:${keyObj.feature}`
        );
        if (!entry) return null;
        return entry;
      },
      async upsert({ where, create, update }) {
        const keyObj = where.organizationId_evidenceHash_feature;
        const orgId = keyObj?.organizationId || create.organizationId;
        checkRlsWrite(orgId);
        const key = `${orgId}:${keyObj.evidenceHash}:${keyObj.feature}`;
        const existing = aiCacheEntries.get(key);
        const row = existing
          ? { ...existing, ...update }
          : {
              id: crypto.randomUUID(),
              ...create,
              createdAt: new Date(),
            };
        aiCacheEntries.set(key, row);
        return row;
      },
    },

    aiToolAuditLog: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          userId: data.userId,
          incidentId: data.incidentId ?? null,
          toolName: data.toolName,
          argsSummary: data.argsSummary ?? null,
          status: data.status || 'SUCCESS',
          durationMs: data.durationMs ?? 0,
          createdAt: new Date(),
        };
        aiToolAuditLogs.set(id, row);
        return row;
      },
      async findMany({ where = {}, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = Array.from(aiToolAuditLogs.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.incidentId && row.incidentId !== where.incidentId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        if (take) results = results.slice(0, take);
        return results;
      },
    },

    aiActionApproval: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          incidentId: data.incidentId,
          actionType: data.actionType,
          actionText: data.actionText,
          rationale: data.rationale ?? null,
          risk: data.risk || 'HIGH',
          status: data.status || 'PENDING_APPROVAL',
          requestedBy: data.requestedBy,
          approvedBy: data.approvedBy ?? null,
          approvedAt: data.approvedAt ?? null,
          executed: false,
          createdAt: new Date(),
        };
        aiActionApprovals.set(id, row);
        return row;
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        return Array.from(aiActionApprovals.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.incidentId && row.incidentId !== where.incidentId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
      },
      async findUnique({ where }) {
        const row = aiActionApprovals.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return row;
      },
      async update({ where, data }) {
        const existing = aiActionApprovals.get(where.id);
        if (!existing) throw new Error('Approval record not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, executed: false };
        aiActionApprovals.set(where.id, updated);
        return updated;
      },
    },

    domainOutboxEvent: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = data.createdAt ? new Date(data.createdAt) : new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          eventType: data.eventType,
          aggregateType: data.aggregateType,
          aggregateId: data.aggregateId,
          payload: data.payload ?? {},
          causeChainId: data.causeChainId ?? null,
          causeDepth: data.causeDepth ?? 0,
          status: data.status || 'PENDING',
          attempts: data.attempts ?? 0,
          lastError: data.lastError ?? null,
          publishedAt: data.publishedAt ? new Date(data.publishedAt) : null,
          createdAt: now,
        };
        domainOutboxEvents.set(id, row);
        return { ...row };
      },
      async findUnique({ where }) {
        const row = domainOutboxEvents.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return { ...row };
      },
      async findMany({ where = {}, orderBy, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = Array.from(domainOutboxEvents.values()).filter((row) => {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
          if (where.organizationId && row.organizationId !== where.organizationId) return false;
          if (where.status) {
            if (typeof where.status === 'string' && row.status !== where.status) return false;
            if (where.status.in && !where.status.in.includes(row.status)) return false;
          }
          if (where.eventType && row.eventType !== where.eventType) return false;
          return true;
        });
        if (orderBy?.createdAt === 'asc') {
          results.sort((a, b) => a.createdAt - b.createdAt);
        } else {
          results.sort((a, b) => b.createdAt - a.createdAt);
        }
        if (typeof take === 'number') results = results.slice(0, take);
        return results.map((r) => ({ ...r }));
      },
      async update({ where, data }) {
        const existing = domainOutboxEvents.get(where.id);
        if (!existing) throw new Error('DomainOutboxEvent not found');
        checkRlsWrite(existing.organizationId);
        const nextAttempts =
          data.attempts && typeof data.attempts === 'object' && 'increment' in data.attempts
            ? existing.attempts + data.attempts.increment
            : (data.attempts ?? existing.attempts);
        const updated = {
          ...existing,
          ...data,
          attempts: nextAttempts,
        };
        domainOutboxEvents.set(where.id, updated);
        return { ...updated };
      },
    },

    automation: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          description: data.description ?? null,
          trigger: data.trigger,
          conditions: data.conditions ?? null,
          actions: data.actions ?? [],
          enabled: data.enabled !== undefined ? Boolean(data.enabled) : true,
          version: data.version ?? 1,
          dryRun: Boolean(data.dryRun),
          ownerId: data.ownerId,
          recipeId: data.recipeId ?? null,
          createdAt: now,
          updatedAt: now,
        };
        automations.set(id, row);
        return { ...row };
      },
      async findUnique({ where, include } = {}) {
        const row = automations.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        const copy = { ...row };
        if (include?.versions) {
          copy.versions = Array.from(automationVersions.values())
            .filter((v) => v.automationId === row.id)
            .sort((a, b) => b.version - a.version);
        }
        if (include?.executions) {
          copy.executions = Array.from(automationExecutions.values())
            .filter((e) => e.automationId === row.id)
            .sort((a, b) => b.createdAt - a.createdAt);
        }
        return copy;
      },
      async findFirst({ where = {} } = {}) {
        const list = await this.findMany({ where, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = Array.from(automations.values()).filter((row) => {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
          if (where.organizationId && row.organizationId !== where.organizationId) return false;
          if (where.enabled !== undefined && row.enabled !== where.enabled) return false;
          if (where.id && row.id !== where.id) return false;
          return true;
        });
        if (orderBy?.createdAt === 'asc') {
          results.sort((a, b) => a.createdAt - b.createdAt);
        } else {
          results.sort((a, b) => b.createdAt - a.createdAt);
        }
        if (typeof take === 'number') results = results.slice(0, take);
        return results.map((r) => ({ ...r }));
      },
      async update({ where, data }) {
        const existing = automations.get(where.id);
        if (!existing) throw new Error('Automation not found');
        checkRlsWrite(existing.organizationId);
        const nextVersion =
          data.version && typeof data.version === 'object' && 'increment' in data.version
            ? existing.version + data.version.increment
            : (data.version ?? existing.version);
        const updated = {
          ...existing,
          ...data,
          version: nextVersion,
          updatedAt: new Date(),
        };
        automations.set(where.id, updated);
        return { ...updated };
      },
      async delete({ where }) {
        const existing = automations.get(where.id);
        if (!existing || !checkRlsRead(existing.organizationId)) {
          throw new Error('Automation not found');
        }
        automations.delete(where.id);
        return { ...existing };
      },
    },

    automationVersion: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          automationId: data.automationId,
          organizationId: data.organizationId,
          version: data.version,
          name: data.name,
          trigger: data.trigger,
          conditions: data.conditions ?? null,
          actions: data.actions ?? [],
          dryRun: Boolean(data.dryRun),
          changedBy: data.changedBy,
          changeNote: data.changeNote ?? null,
          createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
        };
        automationVersions.set(id, row);
        return { ...row };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = Array.from(automationVersions.values()).filter((row) => {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
          if (where.organizationId && row.organizationId !== where.organizationId) return false;
          if (where.automationId && row.automationId !== where.automationId) return false;
          return true;
        });
        if (orderBy?.version === 'asc') {
          results.sort((a, b) => a.version - b.version);
        } else {
          results.sort((a, b) => b.version - a.version);
        }
        return results.map((r) => ({ ...r }));
      },
      async findUnique({ where }) {
        if (where.id) {
          const row = automationVersions.get(where.id) || null;
          if (!row) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
          return { ...row };
        }
        if (where.automationId_version) {
          const { automationId, version } = where.automationId_version;
          const row = Array.from(automationVersions.values()).find(
            (v) => v.automationId === automationId && v.version === version
          );
          if (!row) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
          return { ...row };
        }
        return null;
      },
    },

    automationExecution: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        // Enforce @@unique([automationId, eventId])
        for (const existing of automationExecutions.values()) {
          if (existing.automationId === data.automationId && existing.eventId === data.eventId) {
            const err = new Error('Unique constraint failed on (automationId, eventId)');
            err.code = 'P2002';
            throw err;
          }
        }
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          automationId: data.automationId,
          automationVersion: data.automationVersion ?? 1,
          eventId: data.eventId,
          eventType: data.eventType,
          eventPayload: data.eventPayload ?? null,
          status: data.status || 'PENDING',
          isDryRun: Boolean(data.isDryRun),
          causeChainId: data.causeChainId ?? null,
          causeDepth: data.causeDepth ?? 0,
          parentExecutionId: data.parentExecutionId ?? null,
          error: data.error ?? null,
          startedAt: data.startedAt ? new Date(data.startedAt) : now,
          finishedAt: data.finishedAt ? new Date(data.finishedAt) : null,
          createdAt: data.createdAt ? new Date(data.createdAt) : now,
        };
        automationExecutions.set(id, row);
        return { ...row };
      },
      async findUnique({ where, include } = {}) {
        let row = null;
        if (where.id) {
          row = automationExecutions.get(where.id) || null;
        } else if (where.automationId_eventId) {
          const { automationId, eventId } = where.automationId_eventId;
          row =
            Array.from(automationExecutions.values()).find(
              (e) => e.automationId === automationId && e.eventId === eventId
            ) || null;
        }
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        const copy = { ...row };
        if (include?.actionLogs) {
          copy.actionLogs = Array.from(actionLogs.values())
            .filter((l) => l.executionId === row.id)
            .sort((a, b) => a.actionIndex - b.actionIndex);
        }
        if (include?.approvals) {
          copy.approvals = Array.from(automationApprovals.values()).filter(
            (a) => a.executionId === row.id
          );
        }
        if (include?.automation) {
          copy.automation = automations.get(row.automationId) || null;
        }
        return copy;
      },
      async findMany({ where = {}, include, orderBy, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = Array.from(automationExecutions.values()).filter((row) => {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
          if (where.organizationId && row.organizationId !== where.organizationId) return false;
          if (where.automationId && row.automationId !== where.automationId) return false;
          if (where.causeChainId && row.causeChainId !== where.causeChainId) return false;
          if (where.status) {
            if (typeof where.status === 'string' && row.status !== where.status) return false;
            if (where.status.in && !where.status.in.includes(row.status)) return false;
          }
          if (where.isDryRun !== undefined && row.isDryRun !== where.isDryRun) return false;
          if (where.createdAt?.gte && row.createdAt < where.createdAt.gte) return false;
          return true;
        });
        if (orderBy?.createdAt === 'asc') {
          results.sort((a, b) => a.createdAt - b.createdAt);
        } else {
          results.sort((a, b) => b.createdAt - a.createdAt);
        }
        if (typeof take === 'number') results = results.slice(0, take);
        return results.map((row) => {
          const copy = { ...row };
          if (include?.actionLogs) {
            copy.actionLogs = Array.from(actionLogs.values())
              .filter((l) => l.executionId === row.id)
              .sort((a, b) => a.actionIndex - b.actionIndex);
          }
          if (include?.approvals) {
            copy.approvals = Array.from(automationApprovals.values()).filter(
              (a) => a.executionId === row.id
            );
          }
          if (include?.automation) {
            copy.automation = automations.get(row.automationId) || null;
          }
          return copy;
        });
      },
      async count({ where = {} } = {}) {
        const list = await this.findMany({ where });
        return list.length;
      },
      async update({ where, data }) {
        const existing = automationExecutions.get(where.id);
        if (!existing) throw new Error('AutomationExecution not found');
        checkRlsWrite(existing.organizationId);
        const updated = {
          ...existing,
          ...data,
        };
        automationExecutions.set(where.id, updated);
        return { ...updated };
      },
    },

    actionLog: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          executionId: data.executionId,
          actionIndex: data.actionIndex,
          actionId: data.actionId,
          actionType: data.actionType,
          status: data.status || 'PENDING',
          attempt: data.attempt ?? 1,
          input: data.input ?? null,
          output: data.output ?? null,
          error: data.error ?? null,
          explanation: data.explanation ?? null,
          startedAt: data.startedAt ? new Date(data.startedAt) : new Date(),
          finishedAt: data.finishedAt ? new Date(data.finishedAt) : null,
        };
        actionLogs.set(id, row);
        return { ...row };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = Array.from(actionLogs.values()).filter((row) => {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
          if (where.organizationId && row.organizationId !== where.organizationId) return false;
          if (where.executionId && row.executionId !== where.executionId) return false;
          return true;
        });
        if (orderBy?.actionIndex === 'asc') {
          results.sort((a, b) => a.actionIndex - b.actionIndex);
        } else {
          results.sort((a, b) => a.startedAt - b.startedAt);
        }
        return results.map((r) => ({ ...r }));
      },
      async update({ where, data }) {
        const existing = actionLogs.get(where.id);
        if (!existing) throw new Error('ActionLog not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data };
        actionLogs.set(where.id, updated);
        return { ...updated };
      },
    },

    automationApproval: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          executionId: data.executionId,
          actionLogId: data.actionLogId ?? null,
          actionId: data.actionId,
          status: data.status || 'PENDING',
          prompt: data.prompt,
          fallbackAction: data.fallbackAction ?? null,
          expiresAt: new Date(data.expiresAt),
          decidedBy: data.decidedBy ?? null,
          decidedAt: data.decidedAt ? new Date(data.decidedAt) : null,
          decisionNote: data.decisionNote ?? null,
          createdAt: new Date(),
        };
        automationApprovals.set(id, row);
        return { ...row };
      },
      async findUnique({ where }) {
        const row = automationApprovals.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return { ...row };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        let results = Array.from(automationApprovals.values()).filter((row) => {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
          if (where.organizationId && row.organizationId !== where.organizationId) return false;
          if (where.executionId && row.executionId !== where.executionId) return false;
          if (where.status && row.status !== where.status) return false;
          if (where.expiresAt?.lte && row.expiresAt > where.expiresAt.lte) return false;
          return true;
        });
        results.sort((a, b) => b.createdAt - a.createdAt);
        return results.map((r) => ({ ...r }));
      },
      async update({ where, data }) {
        const existing = automationApprovals.get(where.id);
        if (!existing) throw new Error('AutomationApproval not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data };
        automationApprovals.set(where.id, updated);
        return { ...updated };
      },
    },

    automationSetting: {
      async findUnique({ where }) {
        return automationSettings.get(where.key) || null;
      },
      async upsert({ where, create, update }) {
        const existing = automationSettings.get(where.key);
        const now = new Date();
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: now };
          automationSettings.set(where.key, updated);
          return { ...updated };
        }
        const row = {
          key: create.key || where.key,
          value: create.value ?? {},
          updatedBy: create.updatedBy ?? null,
          updatedAt: now,
        };
        automationSettings.set(row.key, row);
        return { ...row };
      },
    },

    idempotencyRecord: {
      async findUnique({ where }) {
        if (where.organizationId_idempotencyKey) {
          const key = `${where.organizationId_idempotencyKey.organizationId}:${where.organizationId_idempotencyKey.idempotencyKey}`;
          const row = idempotencyRecords.get(key) || null;
          if (!row) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
          return row;
        }
        return null;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const key = `${data.organizationId}:${data.idempotencyKey}`;
        const row = {
          id,
          ...data,
          createdAt: data.createdAt || new Date(),
        };
        idempotencyRecords.set(key, row);
        return row;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [k, v] of idempotencyRecords.entries()) {
          if (where.expiresAt?.lt && v.expiresAt < where.expiresAt.lt) {
            idempotencyRecords.delete(k);
            count++;
          }
        }
        return { count };
      },
    },

    webhookEndpoint: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          url: data.url,
          description: data.description ?? null,
          eventTypes: data.eventTypes ?? [],
          primarySecret: data.primarySecret,
          secondarySecret: data.secondarySecret ?? null,
          isActive: data.isActive !== undefined ? data.isActive : true,
          disabledReason: data.disabledReason ?? null,
          consecutiveFailures: data.consecutiveFailures ?? 0,
          lastSuccessAt: data.lastSuccessAt ?? null,
          lastFailureAt: data.lastFailureAt ?? null,
          createdAt: now,
          updatedAt: now,
        };
        webhookEndpoints.set(id, row);
        return row;
      },
      async findMany({ where = {}, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let rows = Array.from(webhookEndpoints.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.isActive !== undefined && row.isActive !== where.isActive) return false;
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        if (take) rows = rows.slice(0, take);
        return rows;
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.webhookEndpoint.findMany({ where });
        if (where.id) return rows.find((r) => r.id === where.id) || null;
        return rows[0] || null;
      },
      async findUnique({ where }) {
        const row = webhookEndpoints.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return row;
      },
      async update({ where, data }) {
        const existing = webhookEndpoints.get(where.id);
        if (!existing) throw new Error('WebhookEndpoint not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        webhookEndpoints.set(where.id, updated);
        return updated;
      },
      async delete({ where }) {
        const existing = webhookEndpoints.get(where.id);
        if (!existing) throw new Error('WebhookEndpoint not found');
        checkRlsWrite(existing.organizationId);
        webhookEndpoints.delete(where.id);
        return existing;
      },
    },

    webhookDelivery: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          endpointId: data.endpointId,
          eventId: data.eventId,
          eventType: data.eventType,
          payload: data.payload,
          status: data.status || 'PENDING',
          attemptCount: data.attemptCount ?? 0,
          nextRetryAt: data.nextRetryAt ?? null,
          lastAttemptAt: data.lastAttemptAt ?? null,
          responseStatus: data.responseStatus ?? null,
          requestSummary: data.requestSummary ?? null,
          responseSummary: data.responseSummary ?? null,
          errorMessage: data.errorMessage ?? null,
          createdAt: now,
          updatedAt: now,
        };
        webhookDeliveries.set(id, row);
        return row;
      },
      async findMany({ where = {}, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let rows = Array.from(webhookDeliveries.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.endpointId && row.endpointId !== where.endpointId) return false;
            if (where.status && row.status !== where.status) return false;
            if (
              where.nextRetryAt?.lte &&
              (!row.nextRetryAt || row.nextRetryAt > where.nextRetryAt.lte)
            ) {
              return false;
            }
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        if (take) rows = rows.slice(0, take);
        return rows;
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.webhookDelivery.findMany({ where });
        if (where.id) return rows.find((r) => r.id === where.id) || null;
        return rows[0] || null;
      },
      async findUnique({ where }) {
        const row = webhookDeliveries.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return row;
      },
      async update({ where, data }) {
        const existing = webhookDeliveries.get(where.id);
        if (!existing) throw new Error('WebhookDelivery not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        webhookDeliveries.set(where.id, updated);
        return updated;
      },
    },

    integration: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          provider: data.provider,
          name: data.name ?? null,
          status: data.status || 'CONNECTED',
          config: data.config || {},
          encryptedTokens: data.encryptedTokens ?? null,
          lastEventAt: data.lastEventAt ?? null,
          lastHealthCheckAt: data.lastHealthCheckAt ?? null,
          healthStatus: data.healthStatus || 'UNKNOWN',
          healthMessage: data.healthMessage ?? null,
          createdAt: now,
          updatedAt: now,
        };
        integrations.set(id, row);
        return row;
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        return Array.from(integrations.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.provider && row.provider !== where.provider) return false;
            if (where.status && row.status !== where.status) return false;
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.integration.findMany({ where });
        if (where.id) return rows.find((r) => r.id === where.id) || null;
        return rows[0] || null;
      },
      async findUnique({ where }) {
        const row = integrations.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return row;
      },
      async update({ where, data }) {
        const existing = integrations.get(where.id);
        if (!existing) throw new Error('Integration not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        integrations.set(where.id, updated);
        return updated;
      },
      async delete({ where }) {
        const existing = integrations.get(where.id);
        if (!existing) throw new Error('Integration not found');
        checkRlsWrite(existing.organizationId);
        integrations.delete(where.id);
        return existing;
      },
    },

    reportSchedule: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          reportType: data.reportType,
          frequency: data.frequency,
          scopeType: data.scopeType || 'ORG',
          scopeId: data.scopeId ?? null,
          timezone: data.timezone || 'UTC',
          recipients: data.recipients || [],
          format: data.format || 'PDF',
          retentionDays: data.retentionDays ?? 90,
          isEnabled: data.isEnabled !== undefined ? data.isEnabled : true,
          lastRunAt: data.lastRunAt ?? null,
          nextRunAt: data.nextRunAt ?? null,
          createdAt: now,
          updatedAt: now,
        };
        reportSchedules.set(id, row);
        return row;
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        return Array.from(reportSchedules.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.isEnabled !== undefined && row.isEnabled !== where.isEnabled) return false;
            if (where.nextRunAt?.lte && (!row.nextRunAt || row.nextRunAt > where.nextRunAt.lte)) {
              return false;
            }
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.reportSchedule.findMany({ where });
        if (where.id) return rows.find((r) => r.id === where.id) || null;
        return rows[0] || null;
      },
      async findUnique({ where }) {
        const row = reportSchedules.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return row;
      },
      async update({ where, data }) {
        const existing = reportSchedules.get(where.id);
        if (!existing) throw new Error('ReportSchedule not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        reportSchedules.set(where.id, updated);
        return updated;
      },
      async delete({ where }) {
        const existing = reportSchedules.get(where.id);
        if (!existing) throw new Error('ReportSchedule not found');
        checkRlsWrite(existing.organizationId);
        reportSchedules.delete(where.id);
        return existing;
      },
    },

    reportRun: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          scheduleId: data.scheduleId ?? null,
          reportType: data.reportType,
          frequency: data.frequency,
          scopeType: data.scopeType || 'ORG',
          scopeId: data.scopeId ?? null,
          periodStart: data.periodStart,
          periodEnd: data.periodEnd,
          format: data.format || 'JSON',
          status: data.status || 'COMPLETED',
          data: data.data,
          htmlContent: data.htmlContent ?? null,
          deliveredTo: data.deliveredTo ?? null,
          expiresAt: data.expiresAt,
          createdAt: now,
        };
        reportRuns.set(id, row);
        return row;
      },
      async findMany({ where = {}, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let rows = Array.from(reportRuns.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.scheduleId && row.scheduleId !== where.scheduleId) return false;
            if (where.reportType && row.reportType !== where.reportType) return false;
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        if (take) rows = rows.slice(0, take);
        return rows;
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.reportRun.findMany({ where });
        if (where.id) return rows.find((r) => r.id === where.id) || null;
        return rows[0] || null;
      },
      async findUnique({ where }) {
        const row = reportRuns.get(where.id) || null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return row;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, row] of reportRuns.entries()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.expiresAt?.lt && row.expiresAt >= where.expiresAt.lt) continue;
          reportRuns.delete(id);
          count++;
        }
        return { count };
      },
    },

    orgSecret: {
      async findUnique({ where }) {
        if (where.id) {
          const row = orgSecrets.get(where.id) || null;
          if (!row) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
          return { ...row };
        }
        if (where.organizationId_name) {
          const { organizationId, name } = where.organizationId_name;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && organizationId !== rlsOrg) return null;
          for (const row of orgSecrets.values()) {
            if (row.organizationId === organizationId && row.name === name) {
              return { ...row };
            }
          }
        }
        return null;
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        const rows = [];
        for (const row of orgSecrets.values()) {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          rows.push({ ...row });
        }
        rows.sort((a, b) => a.name.localeCompare(b.name));
        return rows;
      },
      async upsert({ where, create, update }) {
        const existing = await mockDb.orgSecret.findUnique({ where });
        if (existing) {
          return mockDb.orgSecret.update({ where: { id: existing.id }, data: update });
        }
        return mockDb.orgSecret.create({ data: create });
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          encryptedValue: data.encryptedValue,
          description: data.description ?? null,
          createdAt: now,
          updatedAt: now,
        };
        orgSecrets.set(id, row);
        return { ...row };
      },
      async update({ where, data }) {
        const row = orgSecrets.get(where.id);
        if (!row) throw new Error('OrgSecret not found');
        checkRlsWrite(row.organizationId);
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row };
      },
      async delete({ where }) {
        let row = where.id ? orgSecrets.get(where.id) : null;
        if (!row && where.organizationId_name) {
          row = await mockDb.orgSecret.findUnique({ where });
        }
        if (!row) throw new Error('OrgSecret not found');
        checkRlsWrite(row.organizationId);
        orgSecrets.delete(row.id);
        return { ...row };
      },
    },

    dashboard: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          description: data.description ?? null,
          ownerId: data.ownerId,
          team: data.team ?? null,
          visibility: data.visibility || 'PRIVATE',
          layout: data.layout || [],
          variables: data.variables || {},
          timeRange: data.timeRange || '24h',
          refreshInterval: data.refreshInterval ?? 0,
          version: data.version ?? 1,
          isDefault: Boolean(data.isDefault),
          createdAt: now,
          updatedAt: now,
        };
        dashboards.set(id, row);
        return { ...row };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        const rows = Array.from(dashboards.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.ownerId && row.ownerId !== where.ownerId) return false;
            if (where.visibility && row.visibility !== where.visibility) return false;
            return true;
          })
          .map((r) => ({ ...r }));
        rows.sort((a, b) => b.updatedAt - a.updatedAt);
        return rows;
      },
      async findUnique({ where }) {
        const row = where.id ? dashboards.get(where.id) : null;
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        return { ...row };
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.dashboard.findMany({ where });
        if (where.id) return rows.find((r) => r.id === where.id) || null;
        return rows[0] || null;
      },
      async update({ where, data }) {
        const existing = dashboards.get(where.id);
        if (!existing) throw new Error('Dashboard not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        dashboards.set(where.id, updated);
        return { ...updated };
      },
      async delete({ where }) {
        const existing = dashboards.get(where.id);
        if (!existing) throw new Error('Dashboard not found');
        checkRlsWrite(existing.organizationId);
        dashboards.delete(where.id);
        return { ...existing };
      },
    },

    dashboardVersion: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          dashboardId: data.dashboardId,
          organizationId: data.organizationId,
          version: data.version,
          name: data.name,
          layout: data.layout,
          variables: data.variables,
          timeRange: data.timeRange,
          createdById: data.createdById ?? null,
          changeNote: data.changeNote ?? null,
          createdAt: new Date(),
        };
        dashboardVersions.set(id, row);
        return { ...row };
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        return Array.from(dashboardVersions.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.dashboardId && row.dashboardId !== where.dashboardId) return false;
            return true;
          })
          .sort((a, b) => b.version - a.version)
          .map((r) => ({ ...r }));
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.dashboardVersion.findMany({ where });
        if (where.id) return rows.find((r) => r.id === where.id) || null;
        if (where.version !== undefined)
          return rows.find((r) => r.version === where.version) || null;
        return rows[0] || null;
      },
    },

    dashboardShareToken: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          dashboardId: data.dashboardId,
          organizationId: data.organizationId,
          tokenHash: data.tokenHash,
          tokenPrefix: data.tokenPrefix,
          label: data.label ?? null,
          createdById: data.createdById ?? null,
          allowedScopes: data.allowedScopes || [
            'monitors:read',
            'services:read',
            'incidents:read',
            'deployments:read',
          ],
          expiresAt: data.expiresAt ?? null,
          isRevoked: Boolean(data.isRevoked),
          lastAccessedAt: null,
          createdAt: new Date(),
        };
        dashboardShareTokens.set(id, row);
        return { ...row };
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        return Array.from(dashboardShareTokens.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.dashboardId && row.dashboardId !== where.dashboardId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((r) => ({ ...r }));
      },
      async findUnique({ where, include } = {}) {
        let row = null;
        if (where.id) row = dashboardShareTokens.get(where.id) || null;
        else if (where.tokenHash) {
          for (const item of dashboardShareTokens.values()) {
            if (item.tokenHash === where.tokenHash) {
              row = item;
              break;
            }
          }
        }
        if (!row) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
        const result = { ...row };
        if (include?.dashboard) {
          result.dashboard = dashboards.get(row.dashboardId) || null;
        }
        return result;
      },
      async update({ where, data }) {
        const existing = dashboardShareTokens.get(where.id);
        if (!existing) throw new Error('DashboardShareToken not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data };
        dashboardShareTokens.set(where.id, updated);
        return { ...updated };
      },
      async delete({ where }) {
        const existing = dashboardShareTokens.get(where.id);
        if (!existing) throw new Error('DashboardShareToken not found');
        checkRlsWrite(existing.organizationId);
        dashboardShareTokens.delete(where.id);
        return { ...existing };
      },
    },

    notification: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          userId: data.userId ?? null,
          type: data.type || 'SYSTEM',
          severity: data.severity || 'INFO',
          title: data.title,
          message: data.message,
          entityType: data.entityType ?? null,
          entityId: data.entityId ?? null,
          link: data.link ?? null,
          isRead: Boolean(data.isRead),
          readAt: data.readAt ?? null,
          createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
        };
        notifications.set(id, row);
        return { ...row };
      },
      async findMany({ where = {}, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let rows = Array.from(notifications.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.userId !== undefined && row.userId !== null && row.userId !== where.userId)
              return false;
            if (where.isRead !== undefined && row.isRead !== where.isRead) return false;
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((r) => ({ ...r }));
        if (take) rows = rows.slice(0, take);
        return rows;
      },
      async update({ where, data }) {
        const existing = notifications.get(where.id);
        if (!existing) throw new Error('Notification not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data };
        notifications.set(where.id, updated);
        return { ...updated };
      },
      async updateMany({ where = {}, data }) {
        let count = 0;
        for (const [id, row] of notifications.entries()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.isRead !== undefined && row.isRead !== where.isRead) continue;
          notifications.set(id, { ...row, ...data });
          count++;
        }
        return { count };
      },
    },

    notificationMuteRule: {
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          userId: data.userId,
          type: data.type ?? null,
          serviceId: data.serviceId ?? null,
          severity: data.severity ?? null,
          mutedUntil: data.mutedUntil ?? null,
          createdAt: new Date(),
        };
        notificationMuteRules.set(id, row);
        return { ...row };
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        return Array.from(notificationMuteRules.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.userId && row.userId !== where.userId) return false;
            return true;
          })
          .map((r) => ({ ...r }));
      },
      async delete({ where }) {
        const existing = notificationMuteRules.get(where.id);
        if (!existing) throw new Error('NotificationMuteRule not found');
        checkRlsWrite(existing.organizationId);
        notificationMuteRules.delete(where.id);
        return { ...existing };
      },
    },

    userPreference: {
      async findUnique({ where }) {
        const row = where.userId ? userPreferences.get(where.userId) : null;
        return row ? { ...row } : null;
      },
      async upsert({ where, create, update }) {
        const existing = userPreferences.get(where.userId);
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: new Date() };
          userPreferences.set(where.userId, updated);
          return { ...updated };
        }
        const row = {
          id: crypto.randomUUID(),
          userId: create.userId,
          theme: create.theme || 'dark',
          density: create.density || 'comfortable',
          timezone: create.timezone || 'UTC',
          defaultTimeRange: create.defaultTimeRange || '24h',
          reducedMotion: create.reducedMotion || 'system',
          updatedAt: new Date(),
        };
        userPreferences.set(create.userId, row);
        return { ...row };
      },
    },

    pushSubscription: {
      async findUnique({ where }) {
        if (where.id) {
          const row = pushSubscriptions.get(where.id);
          if (!row) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
          return { ...row };
        }
        if (where.organizationId_userId_endpoint) {
          const { organizationId, userId, endpoint } = where.organizationId_userId_endpoint;
          for (const row of pushSubscriptions.values()) {
            if (
              row.organizationId === organizationId &&
              row.userId === userId &&
              row.endpoint === endpoint
            ) {
              return { ...row };
            }
          }
        }
        return null;
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        return Array.from(pushSubscriptions.values())
          .filter((row) => {
            if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return false;
            if (where.organizationId && row.organizationId !== where.organizationId) return false;
            if (where.userId && row.userId !== where.userId) return false;
            if (where.isActive !== undefined && row.isActive !== where.isActive) return false;
            return true;
          })
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .map((r) => ({ ...r }));
      },
      async upsert({ where, create, update }) {
        const existing = await this.findUnique({ where });
        if (existing) {
          checkRlsWrite(existing.organizationId);
          const updated = { ...existing, ...update, updatedAt: new Date() };
          pushSubscriptions.set(existing.id, updated);
          return { ...updated };
        }
        checkRlsWrite(create.organizationId);
        const id = create.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: create.organizationId,
          userId: create.userId,
          endpoint: create.endpoint,
          p256dh: create.p256dh,
          auth: create.auth,
          deviceLabel: create.deviceLabel ?? null,
          userAgent: create.userAgent ?? null,
          isActive: create.isActive ?? true,
          revokedAt: create.revokedAt ?? null,
          lastUsedAt: create.lastUsedAt ?? null,
          failureCount: create.failureCount ?? 0,
          createdAt: now,
          updatedAt: now,
        };
        pushSubscriptions.set(id, row);
        return { ...row };
      },
      async update({ where, data }) {
        const existing = pushSubscriptions.get(where.id);
        if (!existing) throw new Error('PushSubscription not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        pushSubscriptions.set(where.id, updated);
        return { ...updated };
      },
      async delete({ where }) {
        const existing = pushSubscriptions.get(where.id);
        if (!existing) throw new Error('PushSubscription not found');
        checkRlsWrite(existing.organizationId);
        pushSubscriptions.delete(where.id);
        return { ...existing };
      },
    },

    pushPreference: {
      async findUnique({ where }) {
        if (where.id) {
          const row = Array.from(pushPreferences.values()).find((r) => r.id === where.id);
          return row ? { ...row } : null;
        }
        if (where.organizationId_userId) {
          const key = `${where.organizationId_userId.organizationId}:${where.organizationId_userId.userId}`;
          const row = pushPreferences.get(key);
          if (!row) return null;
          const rlsOrg = getRlsOrgId();
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) return null;
          return { ...row };
        }
        return null;
      },
      async upsert({ where, create, update }) {
        const { organizationId, userId } = where.organizationId_userId;
        const key = `${organizationId}:${userId}`;
        const existing = pushPreferences.get(key);
        if (existing) {
          checkRlsWrite(existing.organizationId);
          const updated = { ...existing, ...update, updatedAt: new Date() };
          pushPreferences.set(key, updated);
          return { ...updated };
        }
        checkRlsWrite(create.organizationId);
        const now = new Date();
        const row = {
          id: create.id || crypto.randomUUID(),
          organizationId: create.organizationId,
          userId: create.userId,
          enabled: create.enabled ?? true,
          severities: create.severities || ['SEV1', 'SEV2'],
          quietHours: create.quietHours ?? null,
          createdAt: now,
          updatedAt: now,
        };
        pushPreferences.set(key, row);
        return { ...row };
      },
    },

    slackUserMapping: {
      async findUnique({ where }) {
        if (where.id) {
          const row = slackUserMappings.get(where.id);
          return row ? { ...row } : null;
        }
        if (where.slackTeamId_slackUserId) {
          const { slackTeamId, slackUserId } = where.slackTeamId_slackUserId;
          for (const row of slackUserMappings.values()) {
            if (row.slackTeamId === slackTeamId && row.slackUserId === slackUserId) {
              return { ...row };
            }
          }
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        for (const row of slackUserMappings.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.slackTeamId && row.slackTeamId !== where.slackTeamId) continue;
          if (where.slackUserId && row.slackUserId !== where.slackUserId) continue;
          if (where.userId && row.userId !== where.userId) continue;
          return { ...row };
        }
        return null;
      },
      async findMany({ where = {} } = {}) {
        const out = [];
        for (const row of slackUserMappings.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.userId && row.userId !== where.userId) continue;
          out.push({ ...row });
        }
        return out;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          slackTeamId: data.slackTeamId,
          slackUserId: data.slackUserId,
          userId: data.userId,
          email: data.email,
          verifiedAt: data.verifiedAt || new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        slackUserMappings.set(id, row);
        return { ...row };
      },
      async upsert({ where, create, update }) {
        const existing = await mockDb.slackUserMapping.findUnique({ where });
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: new Date() };
          slackUserMappings.set(existing.id, updated);
          return { ...updated };
        }
        return mockDb.slackUserMapping.create({ data: create });
      },
    },

    incidentSlackThread: {
      async findUnique({ where }) {
        if (where.id) {
          const row = incidentSlackThreads.get(where.id);
          return row ? { ...row } : null;
        }
        if (where.incidentId) {
          for (const row of incidentSlackThreads.values()) {
            if (row.incidentId === where.incidentId) return { ...row };
          }
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        for (const row of incidentSlackThreads.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.incidentId && row.incidentId !== where.incidentId) continue;
          if (where.channelId && row.channelId !== where.channelId) continue;
          if (where.threadTs && row.threadTs !== where.threadTs) continue;
          if (where.warRoomChannelId && row.warRoomChannelId !== where.warRoomChannelId) continue;
          return { ...row };
        }
        return null;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          incidentId: data.incidentId,
          integrationId: data.integrationId || null,
          channelId: data.channelId,
          messageTs: data.messageTs,
          threadTs: data.threadTs,
          warRoomChannelId: data.warRoomChannelId || null,
          warRoomArchived: Boolean(data.warRoomArchived),
          lastSyncedAt: data.lastSyncedAt || new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        incidentSlackThreads.set(id, row);
        return { ...row };
      },
      async update({ where, data }) {
        const existing = await mockDb.incidentSlackThread.findUnique({ where });
        if (!existing) throw new Error('IncidentSlackThread not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        incidentSlackThreads.set(existing.id, updated);
        return { ...updated };
      },
    },

    postmortem: {
      _hydrate(row, include) {
        if (!row) return null;
        const copy = { ...row };
        if (include?.incidents) {
          copy.incidents = Array.from(postmortemIncidents.values())
            .filter((pi) => pi.postmortemId === row.id)
            .map((pi) => ({ ...pi }));
        }
        if (include?.actionItems) {
          copy.actionItems = Array.from(postmortemActionItems.values())
            .filter((ai) => ai.postmortemId === row.id)
            .map((ai) => ({ ...ai }));
        }
        if (include?.reviewers) {
          copy.reviewers = Array.from(postmortemReviewers.values())
            .filter((r) => r.postmortemId === row.id)
            .map((r) => ({ ...r }));
        }
        if (include?.comments) {
          copy.comments = Array.from(postmortemComments.values())
            .filter((c) => c.postmortemId === row.id)
            .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
            .map((c) => ({ ...c }));
        }
        return copy;
      },
      async findUnique({ where, include } = {}) {
        if (!where?.id) return null;
        const row = postmortems.get(where.id);
        if (!row) return null;
        checkRlsRead(row.organizationId);
        return mockDb.postmortem._hydrate(row, include);
      },
      async findFirst({ where = {}, include, orderBy } = {}) {
        const rows = await mockDb.postmortem.findMany({ where, include, orderBy });
        return rows[0] || null;
      },
      async findMany({ where = {}, include, orderBy, take, skip } = {}) {
        let out = [];
        for (const row of postmortems.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.status) {
            if (where.status.in && !where.status.in.includes(row.status)) continue;
            if (typeof where.status === 'string' && row.status !== where.status) continue;
          }
          if (where.serviceId && row.serviceId !== where.serviceId) continue;
          if (where.statusPageId && row.statusPageId !== where.statusPageId) continue;
          if (where.publicEnabled !== undefined && row.publicEnabled !== where.publicEnabled)
            continue;
          if (where.publicApproved !== undefined && row.publicApproved !== where.publicApproved)
            continue;
          out.push(mockDb.postmortem._hydrate(row, include));
        }
        if (orderBy?.createdAt === 'desc') {
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        } else if (orderBy?.updatedAt === 'desc') {
          out.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        }
        if (skip) out = out.slice(skip);
        if (take) out = out.slice(0, take);
        return out;
      },
      async count({ where = {} } = {}) {
        const rows = await mockDb.postmortem.findMany({ where });
        return rows.length;
      },
      async create({ data, include }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId || null,
          title: data.title,
          status: data.status || 'DRAFT',
          severity: data.severity || null,
          summary: data.summary ?? '',
          impact: data.impact ?? '',
          timeline: data.timeline ?? [],
          rootCauseFiveWhys: data.rootCauseFiveWhys ?? [],
          contributingFactors: data.contributingFactors ?? [],
          detectionAnalysis: data.detectionAnalysis ?? '',
          whatWentWell: data.whatWentWell ?? [],
          whatWentPoorly: data.whatWentPoorly ?? [],
          lessons: data.lessons ?? [],
          aiDrafted: Boolean(data.aiDrafted),
          aiDraftNotice: data.aiDraftNotice || null,
          aiEvidenceRefs: data.aiEvidenceRefs ?? [],
          publicEnabled: Boolean(data.publicEnabled),
          publicApproved: Boolean(data.publicApproved),
          publicApprovedBy: data.publicApprovedBy || null,
          publicApprovedAt: data.publicApprovedAt || null,
          statusPageId: data.statusPageId || null,
          publicTitle: data.publicTitle || null,
          publicSummary: data.publicSummary || null,
          publicImpact: data.publicImpact || null,
          publicTimeline: data.publicTimeline || null,
          publicLessons: data.publicLessons || null,
          publishedAt: data.publishedAt || null,
          publishedBy: data.publishedBy || null,
          createdBy: data.createdBy || null,
          createdAt: data.createdAt || now,
          updatedAt: now,
        };
        postmortems.set(id, row);
        return mockDb.postmortem._hydrate(row, include);
      },
      async update({ where, data, include }) {
        const existing = postmortems.get(where.id);
        if (!existing) throw new Error('Postmortem not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        postmortems.set(existing.id, updated);
        return mockDb.postmortem._hydrate(updated, include);
      },
      async delete({ where }) {
        const existing = postmortems.get(where.id);
        if (!existing) throw new Error('Postmortem not found');
        checkRlsWrite(existing.organizationId);
        postmortems.delete(existing.id);
        return { ...existing };
      },
    },

    postmortemIncident: {
      async findMany({ where = {} } = {}) {
        const out = [];
        for (const row of postmortemIncidents.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.postmortemId && row.postmortemId !== where.postmortemId) continue;
          if (where.incidentId && row.incidentId !== where.incidentId) continue;
          out.push({ ...row });
        }
        return out;
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.postmortemIncident.findMany({ where });
        return rows[0] || null;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          postmortemId: data.postmortemId,
          incidentId: data.incidentId,
          isPrimary: Boolean(data.isPrimary),
          createdAt: new Date(),
        };
        postmortemIncidents.set(id, row);
        return { ...row };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, row] of postmortemIncidents.entries()) {
          if (where.postmortemId && row.postmortemId !== where.postmortemId) continue;
          if (where.incidentId && row.incidentId !== where.incidentId) continue;
          postmortemIncidents.delete(id);
          count++;
        }
        return { count };
      },
    },

    postmortemActionItem: {
      async findUnique({ where }) {
        const row = postmortemActionItems.get(where.id);
        if (!row) return null;
        checkRlsRead(row.organizationId);
        return { ...row };
      },
      async findMany({ where = {}, orderBy, take } = {}) {
        let out = [];
        for (const row of postmortemActionItems.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.postmortemId && row.postmortemId !== where.postmortemId) continue;
          if (where.serviceId && row.serviceId !== where.serviceId) continue;
          if (where.team && row.team !== where.team) continue;
          if (where.ownerId && row.ownerId !== where.ownerId) continue;
          if (where.status) {
            if (where.status.in && !where.status.in.includes(row.status)) continue;
            if (typeof where.status === 'string' && row.status !== where.status) continue;
          }
          if (where.priority) {
            if (where.priority.in && !where.priority.in.includes(row.priority)) continue;
            if (typeof where.priority === 'string' && row.priority !== where.priority) continue;
          }
          if (
            where.dueDate?.lt &&
            (!row.dueDate || new Date(row.dueDate) >= new Date(where.dueDate.lt))
          ) {
            continue;
          }
          out.push({ ...row });
        }
        if (orderBy?.dueDate === 'asc') {
          out.sort(
            (a, b) => new Date(a.dueDate || '9999-12-31') - new Date(b.dueDate || '9999-12-31')
          );
        } else if (orderBy?.createdAt === 'desc') {
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        if (take) out = out.slice(0, take);
        return out;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          postmortemId: data.postmortemId || null,
          serviceId: data.serviceId || null,
          title: data.title,
          description: data.description ?? '',
          ownerId: data.ownerId || null,
          ownerName: data.ownerName || null,
          ownerEmail: data.ownerEmail || null,
          team: data.team || 'platform',
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          priority: data.priority || 'MEDIUM',
          status: data.status || 'OPEN',
          externalTicketLink: data.externalTicketLink || null,
          notifiedAt: data.notifiedAt || null,
          lastReminderAt: data.lastReminderAt || null,
          completedAt: data.completedAt || null,
          createdAt: now,
          updatedAt: now,
        };
        postmortemActionItems.set(id, row);
        return { ...row };
      },
      async update({ where, data }) {
        const existing = postmortemActionItems.get(where.id);
        if (!existing) throw new Error('ActionItem not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        postmortemActionItems.set(existing.id, updated);
        return { ...updated };
      },
      async delete({ where }) {
        const existing = postmortemActionItems.get(where.id);
        if (!existing) throw new Error('ActionItem not found');
        checkRlsWrite(existing.organizationId);
        postmortemActionItems.delete(existing.id);
        return { ...existing };
      },
    },

    postmortemReviewer: {
      async findMany({ where = {} } = {}) {
        const out = [];
        for (const row of postmortemReviewers.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.postmortemId && row.postmortemId !== where.postmortemId) continue;
          if (where.userId && row.userId !== where.userId) continue;
          out.push({ ...row });
        }
        return out;
      },
      async findFirst({ where = {} } = {}) {
        const rows = await mockDb.postmortemReviewer.findMany({ where });
        return rows[0] || null;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          postmortemId: data.postmortemId,
          userId: data.userId,
          userName: data.userName || null,
          userEmail: data.userEmail || null,
          status: data.status || 'PENDING',
          decisionNote: data.decisionNote || null,
          requestedAt: data.requestedAt || new Date(),
          decidedAt: data.decidedAt || null,
        };
        postmortemReviewers.set(id, row);
        return { ...row };
      },
      async update({ where, data }) {
        const existing = postmortemReviewers.get(where.id);
        if (!existing) throw new Error('Reviewer not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data };
        postmortemReviewers.set(existing.id, updated);
        return { ...updated };
      },
      async upsert({ where, create, update }) {
        const key = where.postmortemId_userId;
        const existing = key
          ? await mockDb.postmortemReviewer.findFirst({
              where: { postmortemId: key.postmortemId, userId: key.userId },
            })
          : null;
        if (existing) {
          return mockDb.postmortemReviewer.update({ where: { id: existing.id }, data: update });
        }
        return mockDb.postmortemReviewer.create({ data: create });
      },
      async delete({ where }) {
        const existing = postmortemReviewers.get(where.id);
        if (!existing) throw new Error('Reviewer not found');
        checkRlsWrite(existing.organizationId);
        postmortemReviewers.delete(existing.id);
        return { ...existing };
      },
    },

    postmortemComment: {
      async findMany({ where = {}, orderBy } = {}) {
        const out = [];
        for (const row of postmortemComments.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.postmortemId && row.postmortemId !== where.postmortemId) continue;
          out.push({ ...row });
        }
        if (orderBy?.createdAt === 'asc') {
          out.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        }
        return out;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          postmortemId: data.postmortemId,
          authorId: data.authorId || null,
          authorName: data.authorName || null,
          section: data.section || 'general',
          body: data.body,
          resolved: Boolean(data.resolved),
          createdAt: now,
          updatedAt: now,
        };
        postmortemComments.set(id, row);
        return { ...row };
      },
      async update({ where, data }) {
        const existing = postmortemComments.get(where.id);
        if (!existing) throw new Error('Comment not found');
        checkRlsWrite(existing.organizationId);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        postmortemComments.set(existing.id, updated);
        return { ...updated };
      },
      async delete({ where }) {
        const existing = postmortemComments.get(where.id);
        if (!existing) throw new Error('Comment not found');
        checkRlsWrite(existing.organizationId);
        postmortemComments.delete(existing.id);
        return { ...existing };
      },
    },

    serviceReliabilitySnapshot: {
      async findMany({ where = {}, orderBy, take } = {}) {
        let out = [];
        for (const row of serviceReliabilitySnapshots.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.serviceId && row.serviceId !== where.serviceId) continue;
          if (where.computedAt?.gte && new Date(row.computedAt) < new Date(where.computedAt.gte))
            continue;
          out.push({ ...row });
        }
        if (orderBy?.computedAt === 'asc') {
          out.sort((a, b) => new Date(a.computedAt) - new Date(b.computedAt));
        } else if (orderBy?.computedAt === 'desc') {
          out.sort((a, b) => new Date(b.computedAt) - new Date(a.computedAt));
        }
        if (take) out = out.slice(0, take);
        return out;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          serviceId: data.serviceId,
          score: data.score,
          grade: data.grade,
          sloComplianceScore: data.sloComplianceScore,
          incidentFrequencyScore: data.incidentFrequencyScore,
          mttrScore: data.mttrScore,
          errorBudgetBurnScore: data.errorBudgetBurnScore,
          openCriticalActionsScore: data.openCriticalActionsScore,
          factors: data.factors ?? {},
          computedAt: data.computedAt ? new Date(data.computedAt) : new Date(),
        };
        serviceReliabilitySnapshots.set(id, row);
        return { ...row };
      },
    },

    weeklyDigestRun: {
      async findMany({ where = {}, orderBy, take } = {}) {
        let out = [];
        for (const row of weeklyDigestRuns.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          out.push({ ...row });
        }
        if (orderBy?.createdAt === 'desc') {
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        if (take) out = out.slice(0, take);
        return out;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          periodStart: new Date(data.periodStart),
          periodEnd: new Date(data.periodEnd),
          improvements: data.improvements ?? [],
          regressions: data.regressions ?? [],
          focusAreas: data.focusAreas ?? [],
          emailSentCount: data.emailSentCount ?? 0,
          slackSentCount: data.slackSentCount ?? 0,
          payload: data.payload ?? {},
          createdAt: new Date(),
        };
        weeklyDigestRuns.set(id, row);
        return { ...row };
      },
    },

    plan: {
      async findUnique({ where }) {
        if (where.code) return plans.get(where.code.toUpperCase()) || null;
        if (where.id) {
          for (const p of plans.values()) {
            if (p.id === where.id) return p;
          }
        }
        return null;
      },
      async findMany({ where = {} } = {}) {
        const out = [];
        for (const p of plans.values()) {
          if (where.isActive !== undefined && p.isActive !== where.isActive) continue;
          out.push({ ...p });
        }
        return out;
      },
      async upsert({ where, create, update }) {
        const code = (where.code || create.code).toUpperCase();
        const existing = plans.get(code);
        if (existing) {
          const next = { ...existing, ...update, updatedAt: new Date() };
          plans.set(code, next);
          return { ...next };
        }
        const created = {
          id: create.id || `plan-${code.toLowerCase()}`,
          ...create,
          code,
          ingestBytesPerMonth: BigInt(create.ingestBytesPerMonth ?? 1073741824),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        plans.set(code, created);
        return { ...created };
      },
      async update({ where, data }) {
        const code = (where.code || '').toUpperCase();
        let existing = code ? plans.get(code) : null;
        if (!existing && where.id) {
          for (const p of plans.values()) {
            if (p.id === where.id) {
              existing = p;
              break;
            }
          }
        }
        if (!existing) throw new Error(`Plan not found`);
        const next = {
          ...existing,
          ...data,
          ...(data.ingestBytesPerMonth !== undefined
            ? { ingestBytesPerMonth: BigInt(data.ingestBytesPerMonth) }
            : {}),
          updatedAt: new Date(),
        };
        plans.set(existing.code, next);
        return { ...next };
      },
    },

    orgEntitlementOverride: {
      async findMany({ where = {} } = {}) {
        const out = [];
        for (const row of orgEntitlementOverrides.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          out.push({ ...row });
        }
        return out;
      },
      async upsert({ where, create, update }) {
        const orgId = where.organizationId_entitlementKey?.organizationId || create.organizationId;
        const key = where.organizationId_entitlementKey?.entitlementKey || create.entitlementKey;
        checkRlsWrite(orgId);
        let existing = null;
        for (const row of orgEntitlementOverrides.values()) {
          if (row.organizationId === orgId && row.entitlementKey === key) {
            existing = row;
            break;
          }
        }
        if (existing) {
          const next = { ...existing, ...update, updatedAt: new Date() };
          orgEntitlementOverrides.set(existing.id, next);
          return { ...next };
        }
        const id = create.id || crypto.randomUUID();
        const created = {
          id,
          organizationId: orgId,
          entitlementKey: key,
          value: create.value,
          reason: create.reason || null,
          createdBy: create.createdBy || null,
          expiresAt: create.expiresAt ? new Date(create.expiresAt) : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        orgEntitlementOverrides.set(id, created);
        return { ...created };
      },
      async delete({ where }) {
        if (where.id) {
          const existing = orgEntitlementOverrides.get(where.id);
          if (!existing) throw new Error('Override not found');
          orgEntitlementOverrides.delete(where.id);
          return existing;
        }
        if (where.organizationId_entitlementKey) {
          const { organizationId, entitlementKey } = where.organizationId_entitlementKey;
          for (const [id, row] of orgEntitlementOverrides.entries()) {
            if (row.organizationId === organizationId && row.entitlementKey === entitlementKey) {
              orgEntitlementOverrides.delete(id);
              return row;
            }
          }
        }
        throw new Error('Override not found');
      },
    },

    usageDaily: {
      async findUnique({ where }) {
        if (where.organizationId_date) {
          const key = `${where.organizationId_date.organizationId}:${where.organizationId_date.date}`;
          return usageDaily.get(key) || null;
        }
        if (where.id) {
          for (const row of usageDaily.values()) {
            if (row.id === where.id) return row;
          }
        }
        return null;
      },
      async findMany({ where = {}, orderBy } = {}) {
        const out = [];
        for (const row of usageDaily.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.date?.gte && row.date < where.date.gte) continue;
          if (where.date?.lte && row.date > where.date.lte) continue;
          if (where.date?.startsWith && !row.date.startsWith(where.date.startsWith)) continue;
          if (!checkRlsRead(row.organizationId)) continue;
          out.push({ ...row });
        }
        if (orderBy?.date === 'asc') {
          out.sort((a, b) => a.date.localeCompare(b.date));
        } else if (orderBy?.date === 'desc') {
          out.sort((a, b) => b.date.localeCompare(a.date));
        }
        return out;
      },
      async upsert({ where, create, update }) {
        const orgId = where.organizationId_date?.organizationId || create.organizationId;
        const date = where.organizationId_date?.date || create.date;
        checkRlsWrite(orgId);
        const key = `${orgId}:${date}`;
        const existing = usageDaily.get(key);
        const fields = [
          'checksExecuted',
          'notificationsSent',
          'ingestBytes',
          'aiTokens',
          'apiCalls',
          'reportGenerations',
          'browserRuns',
        ];
        if (existing) {
          const next = { ...existing, updatedAt: new Date() };
          for (const f of fields) {
            const uVal = update?.[f];
            if (uVal && typeof uVal === 'object' && 'increment' in uVal) {
              next[f] = BigInt(existing[f] || 0) + BigInt(uVal.increment);
            } else if (uVal !== undefined) {
              next[f] = BigInt(uVal);
            }
          }
          usageDaily.set(key, next);
          return { ...next };
        }
        const created = {
          id: create.id || crypto.randomUUID(),
          organizationId: orgId,
          date,
          checksExecuted: BigInt(create.checksExecuted ?? 0),
          notificationsSent: BigInt(create.notificationsSent ?? 0),
          ingestBytes: BigInt(create.ingestBytes ?? 0),
          aiTokens: BigInt(create.aiTokens ?? 0),
          apiCalls: BigInt(create.apiCalls ?? 0),
          reportGenerations: BigInt(create.reportGenerations ?? 0),
          browserRuns: BigInt(create.browserRuns ?? 0),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        usageDaily.set(key, created);
        return { ...created };
      },
    },

    usageFlushLedger: {
      async findUnique({ where }) {
        if (where.flushKey) return usageFlushLedgers.get(where.flushKey) || null;
        return null;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        if (usageFlushLedgers.has(data.flushKey)) {
          const err = new Error('Unique constraint failed on flushKey');
          err.code = 'P2002';
          throw err;
        }
        const row = {
          id: data.id || crypto.randomUUID(),
          flushKey: data.flushKey,
          organizationId: data.organizationId,
          date: data.date,
          deltas: data.deltas ?? {},
          flushedAt: new Date(),
        };
        usageFlushLedgers.set(data.flushKey, row);
        return { ...row };
      },
      async findMany({ where = {} } = {}) {
        const out = [];
        for (const row of usageFlushLedgers.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.date && row.date !== where.date) continue;
          out.push({ ...row });
        }
        return out;
      },
    },

    featureFlag: {
      async findUnique({ where }) {
        let flag = null;
        if (where.key) flag = featureFlags.get(where.key) || null;
        else if (where.id) {
          for (const f of featureFlags.values()) {
            if (f.id === where.id) {
              flag = f;
              break;
            }
          }
        }
        if (!flag) return null;
        const overrides = [];
        for (const ov of featureFlagOverrides.values()) {
          if (ov.flagId === flag.id) overrides.push({ ...ov });
        }
        return { ...flag, overrides };
      },
      async findMany() {
        const out = [];
        for (const flag of featureFlags.values()) {
          const overrides = [];
          for (const ov of featureFlagOverrides.values()) {
            if (ov.flagId === flag.id) overrides.push({ ...ov });
          }
          out.push({ ...flag, overrides });
        }
        return out;
      },
      async upsert({ where, create, update }) {
        const key = where.key || create.key;
        const existing = featureFlags.get(key);
        if (existing) {
          const next = { ...existing, ...update, updatedAt: new Date() };
          featureFlags.set(key, next);
          return { ...next };
        }
        const created = {
          id: create.id || crypto.randomUUID(),
          key,
          name: create.name || key,
          description: create.description || null,
          enabled: Boolean(create.enabled),
          rolloutPercentage: create.rolloutPercentage ?? 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        featureFlags.set(key, created);
        return { ...created };
      },
      async update({ where, data }) {
        let existing = where.key ? featureFlags.get(where.key) : null;
        if (!existing && where.id) {
          for (const f of featureFlags.values()) {
            if (f.id === where.id) {
              existing = f;
              break;
            }
          }
        }
        if (!existing) throw new Error('FeatureFlag not found');
        const next = { ...existing, ...data, updatedAt: new Date() };
        featureFlags.set(existing.key, next);
        return { ...next };
      },
    },

    featureFlagOverride: {
      async findUnique({ where }) {
        if (where.flagId_organizationId) {
          const key = `${where.flagId_organizationId.flagId}:${where.flagId_organizationId.organizationId}`;
          return featureFlagOverrides.get(key) || null;
        }
        return null;
      },
      async findMany({ where = {} } = {}) {
        const out = [];
        for (const row of featureFlagOverrides.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.flagId && row.flagId !== where.flagId) continue;
          out.push({ ...row });
        }
        return out;
      },
      async upsert({ where, create, update }) {
        const flagId = where.flagId_organizationId?.flagId || create.flagId;
        const organizationId = where.flagId_organizationId?.organizationId || create.organizationId;
        const key = `${flagId}:${organizationId}`;
        const existing = featureFlagOverrides.get(key);
        if (existing) {
          const next = { ...existing, ...update, updatedAt: new Date() };
          featureFlagOverrides.set(key, next);
          return { ...next };
        }
        const created = {
          id: create.id || crypto.randomUUID(),
          flagId,
          organizationId,
          enabled: Boolean(create.enabled),
          reason: create.reason || null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        featureFlagOverrides.set(key, created);
        return { ...created };
      },
      async delete({ where }) {
        if (where.flagId_organizationId) {
          const key = `${where.flagId_organizationId.flagId}:${where.flagId_organizationId.organizationId}`;
          const existing = featureFlagOverrides.get(key);
          if (!existing) throw new Error('FeatureFlagOverride not found');
          featureFlagOverrides.delete(key);
          return existing;
        }
        throw new Error('FeatureFlagOverride not found');
      },
    },

    orgExportJob: {
      async findUnique({ where }) {
        if (where.id) return orgExportJobs.get(where.id) || null;
        if (where.downloadToken) {
          for (const j of orgExportJobs.values()) {
            if (j.downloadToken === where.downloadToken) return j;
          }
        }
        return null;
      },
      async findMany({ where = {}, orderBy, take } = {}) {
        let out = [];
        for (const j of orgExportJobs.values()) {
          if (where.organizationId && j.organizationId !== where.organizationId) continue;
          if (where.status && j.status !== where.status) continue;
          out.push({ ...j });
        }
        if (orderBy?.createdAt === 'desc')
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (take) out = out.slice(0, take);
        return out;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const job = {
          id,
          organizationId: data.organizationId,
          requestedById: data.requestedById || null,
          status: data.status || 'PENDING',
          format: data.format || 'zip',
          fileName: data.fileName || null,
          sizeBytes: data.sizeBytes ?? null,
          downloadToken: data.downloadToken || null,
          expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
          downloadedAt: data.downloadedAt ? new Date(data.downloadedAt) : null,
          error: data.error || null,
          metadata: data.metadata || null,
          createdAt: new Date(),
          completedAt: data.completedAt ? new Date(data.completedAt) : null,
        };
        orgExportJobs.set(id, job);
        return { ...job };
      },
      async update({ where, data }) {
        const existing = orgExportJobs.get(where.id);
        if (!existing) throw new Error(`OrgExportJob not found: ${where.id}`);
        const next = { ...existing, ...data };
        orgExportJobs.set(where.id, next);
        return { ...next };
      },
      async count({ where = {} } = {}) {
        return (await mockDb.orgExportJob.findMany({ where })).length;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, j] of orgExportJobs.entries()) {
          if (where.organizationId && j.organizationId !== where.organizationId) continue;
          orgExportJobs.delete(id);
          count++;
        }
        return { count };
      },
    },

    orgDeletionRequest: {
      async findUnique({ where }) {
        if (where.id) return orgDeletionRequests.get(where.id) || null;
        return null;
      },
      async findFirst({ where = {}, orderBy } = {}) {
        const list = await mockDb.orgDeletionRequest.findMany({ where, orderBy });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy } = {}) {
        const out = [];
        for (const r of orgDeletionRequests.values()) {
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.status) {
            if (typeof where.status === 'string' && r.status !== where.status) continue;
            if (where.status.in && !where.status.in.includes(r.status)) continue;
          }
          if (
            where.graceEndsAt?.lte &&
            (!r.graceEndsAt || new Date(r.graceEndsAt) > new Date(where.graceEndsAt.lte))
          )
            continue;
          out.push({ ...r });
        }
        if (orderBy?.createdAt === 'desc')
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return out;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          requestedById: data.requestedById || null,
          status: data.status || 'PENDING_CONFIRMATION',
          confirmationTokenHash: data.confirmationTokenHash || null,
          confirmedAt: data.confirmedAt ? new Date(data.confirmedAt) : null,
          graceEndsAt: data.graceEndsAt ? new Date(data.graceEndsAt) : null,
          cancelledAt: data.cancelledAt ? new Date(data.cancelledAt) : null,
          purgedAt: data.purgedAt ? new Date(data.purgedAt) : null,
          noticesSent: data.noticesSent ?? [],
          verificationReport: data.verificationReport ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        orgDeletionRequests.set(id, row);
        return { ...row };
      },
      async update({ where, data }) {
        const existing = orgDeletionRequests.get(where.id);
        if (!existing) throw new Error(`OrgDeletionRequest not found: ${where.id}`);
        const next = { ...existing, ...data, updatedAt: new Date() };
        orgDeletionRequests.set(where.id, next);
        return { ...next };
      },
      async count({ where = {} } = {}) {
        return (await mockDb.orgDeletionRequest.findMany({ where })).length;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, r] of orgDeletionRequests.entries()) {
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          orgDeletionRequests.delete(id);
          count++;
        }
        return { count };
      },
    },

    retentionPolicy: {
      async findUnique({ where }) {
        if (where.organizationId) return retentionPolicies.get(where.organizationId) || null;
        if (where.id) {
          for (const p of retentionPolicies.values()) {
            if (p.id === where.id) return p;
          }
        }
        return null;
      },
      async upsert({ where, create, update }) {
        const orgId = where.organizationId || create.organizationId;
        const existing = retentionPolicies.get(orgId);
        if (existing) {
          const next = { ...existing, ...update, updatedAt: new Date() };
          retentionPolicies.set(orgId, next);
          return { ...next };
        }
        const created = {
          id: create.id || crypto.randomUUID(),
          organizationId: orgId,
          checkResultsDays: create.checkResultsDays ?? 7,
          logsDays: create.logsDays ?? 7,
          spansDays: create.spansDays ?? 3,
          notificationsDays: create.notificationsDays ?? 14,
          auditDays: create.auditDays ?? 30,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        retentionPolicies.set(orgId, created);
        return { ...created };
      },
      async count({ where = {} } = {}) {
        if (where.organizationId) return retentionPolicies.has(where.organizationId) ? 1 : 0;
        return retentionPolicies.size;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [k, p] of retentionPolicies.entries()) {
          if (where.organizationId && p.organizationId !== where.organizationId) continue;
          retentionPolicies.delete(k);
          count++;
        }
        return { count };
      },
    },

    retentionRun: {
      async findMany({ where = {}, orderBy, take } = {}) {
        let out = [];
        for (const r of retentionRuns.values()) {
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.status && r.status !== where.status) continue;
          out.push({ ...r });
        }
        if (orderBy?.startedAt === 'desc')
          out.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
        if (take) out = out.slice(0, take);
        return out;
      },
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          status: data.status || 'COMPLETED',
          deletedCounts: data.deletedCounts ?? {},
          totalDeleted: data.totalDeleted ?? 0,
          durationMs: data.durationMs ?? 0,
          error: data.error || null,
          startedAt: data.startedAt ? new Date(data.startedAt) : new Date(),
          completedAt: data.completedAt ? new Date(data.completedAt) : new Date(),
        };
        retentionRuns.set(id, row);
        return { ...row };
      },
      async count({ where = {} } = {}) {
        return (await mockDb.retentionRun.findMany({ where })).length;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, r] of retentionRuns.entries()) {
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          retentionRuns.delete(id);
          count++;
        }
        return { count };
      },
    },

    customer: {
      async findUnique({ where, include } = {}) {
        const rlsOrg = getRlsOrgId();
        let found = null;
        if (where?.id) {
          found = customers.get(where.id) || null;
        } else if (where?.organizationId_externalId) {
          const { organizationId, externalId } = where.organizationId_externalId;
          for (const c of customers.values()) {
            if (c.organizationId === organizationId && c.externalId === externalId) {
              found = c;
              break;
            }
          }
        }
        if (!found) return null;
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        const res = { ...found };
        if (include?.services) {
          res.services = Array.from(customerServices.values())
            .filter((cs) => cs.customerId === found.id)
            .map((cs) => ({ ...cs, service: services.get(cs.serviceId) || null }));
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        const list = await mockDb.customer.findMany({ where, include, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy, skip = 0, take, include } = {}) {
        const rlsOrg = getRlsOrgId();
        let out = [];
        for (const c of customers.values()) {
          if (enforceRls && rlsOrg && c.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && c.organizationId !== where.organizationId) continue;
          if (where.tier && c.tier !== where.tier) continue;
          if (where.externalId !== undefined && c.externalId !== where.externalId) continue;
          const res = { ...c };
          if (include?.services) {
            res.services = Array.from(customerServices.values())
              .filter((cs) => cs.customerId === c.id)
              .map((cs) => ({ ...cs, service: services.get(cs.serviceId) || null }));
          }
          out.push(res);
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['createdAt', 'desc'];
          out.sort((a, b) => {
            if (a[field] === b[field]) return 0;
            const cmp = a[field] < b[field] ? -1 : 1;
            return String(direction).toLowerCase() === 'desc' ? -cmp : cmp;
          });
        }
        if (skip > 0 || take !== undefined) {
          out = out.slice(skip, skip + (take ?? out.length));
        }
        return out;
      },
      async count({ where = {} } = {}) {
        return (await mockDb.customer.findMany({ where })).length;
      },
      async create({ data, include } = {}) {
        checkRlsWrite(data.organizationId);
        if (data.externalId) {
          for (const existing of customers.values()) {
            if (
              existing.organizationId === data.organizationId &&
              existing.externalId === data.externalId
            ) {
              const err = new Error('Unique constraint failed on (organizationId, externalId)');
              err.code = 'P2002';
              throw err;
            }
          }
        }
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          tier: data.tier || 'STANDARD',
          externalId: data.externalId || null,
          notes: data.notes || null,
          createdAt: now,
          updatedAt: now,
        };
        customers.set(id, row);
        const res = { ...row };
        if (include?.services) res.services = [];
        return res;
      },
      async update({ where, data, include } = {}) {
        const c = customers.get(where.id);
        if (!c) throw new Error('Customer not found');
        checkRlsWrite(c.organizationId);
        Object.assign(c, data, { updatedAt: new Date() });
        const res = { ...c };
        if (include?.services) {
          res.services = Array.from(customerServices.values())
            .filter((cs) => cs.customerId === c.id)
            .map((cs) => ({ ...cs, service: services.get(cs.serviceId) || null }));
        }
        return res;
      },
      async upsert({ where, create, update, include } = {}) {
        const existing = await mockDb.customer.findUnique({ where });
        if (existing) {
          return mockDb.customer.update({ where: { id: existing.id }, data: update, include });
        }
        return mockDb.customer.create({ data: create, include });
      },
      async delete({ where } = {}) {
        const c = customers.get(where.id);
        if (!c) throw new Error('Customer not found');
        checkRlsWrite(c.organizationId);
        customers.delete(where.id);
        for (const [csId, cs] of customerServices.entries()) {
          if (cs.customerId === where.id) customerServices.delete(csId);
        }
        return { ...c };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, c] of customers.entries()) {
          if (where.organizationId && c.organizationId !== where.organizationId) continue;
          customers.delete(id);
          count++;
        }
        return { count };
      },
    },

    customerService: {
      async findUnique({ where, include } = {}) {
        const rlsOrg = getRlsOrgId();
        let found = null;
        if (where?.id) {
          found = customerServices.get(where.id) || null;
        } else if (where?.customerId_serviceId) {
          const { customerId, serviceId } = where.customerId_serviceId;
          for (const cs of customerServices.values()) {
            if (cs.customerId === customerId && cs.serviceId === serviceId) {
              found = cs;
              break;
            }
          }
        }
        if (!found) return null;
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        const res = { ...found };
        if (include?.customer) res.customer = customers.get(found.customerId) || null;
        if (include?.service) res.service = services.get(found.serviceId) || null;
        return res;
      },
      async findMany({ where = {}, include } = {}) {
        const rlsOrg = getRlsOrgId();
        const out = [];
        for (const cs of customerServices.values()) {
          if (enforceRls && rlsOrg && cs.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && cs.organizationId !== where.organizationId) continue;
          if (where.customerId && cs.customerId !== where.customerId) continue;
          if (where.serviceId) {
            if (typeof where.serviceId === 'object' && Array.isArray(where.serviceId.in)) {
              if (!where.serviceId.in.includes(cs.serviceId)) continue;
            } else if (cs.serviceId !== where.serviceId) {
              continue;
            }
          }
          const res = { ...cs };
          if (include?.customer) res.customer = customers.get(cs.customerId) || null;
          if (include?.service) res.service = services.get(cs.serviceId) || null;
          out.push(res);
        }
        return out;
      },
      async create({ data, include } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          customerId: data.customerId,
          serviceId: data.serviceId,
          weight: data.weight ?? 1.0,
          createdAt: now,
          updatedAt: now,
        };
        customerServices.set(id, row);
        const res = { ...row };
        if (include?.customer) res.customer = customers.get(row.customerId) || null;
        if (include?.service) res.service = services.get(row.serviceId) || null;
        return res;
      },
      async update({ where, data, include } = {}) {
        const cs = customerServices.get(where.id);
        if (!cs) throw new Error('CustomerService not found');
        checkRlsWrite(cs.organizationId);
        Object.assign(cs, data, { updatedAt: new Date() });
        const res = { ...cs };
        if (include?.customer) res.customer = customers.get(cs.customerId) || null;
        if (include?.service) res.service = services.get(cs.serviceId) || null;
        return res;
      },
      async upsert({ where, create, update, include } = {}) {
        const existing = await mockDb.customerService.findUnique({ where });
        if (existing) {
          return mockDb.customerService.update({
            where: { id: existing.id },
            data: update,
            include,
          });
        }
        return mockDb.customerService.create({ data: create, include });
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, cs] of customerServices.entries()) {
          if (where.organizationId && cs.organizationId !== where.organizationId) continue;
          if (where.customerId && cs.customerId !== where.customerId) continue;
          if (where.serviceId && cs.serviceId !== where.serviceId) continue;
          customerServices.delete(id);
          count++;
        }
        return { count };
      },
    },

    incidentCustomerImpact: {
      async findUnique({ where } = {}) {
        const rlsOrg = getRlsOrgId();
        let found = null;
        if (where?.id) {
          found = incidentCustomerImpacts.get(where.id) || null;
        } else if (where?.incidentId_customerId) {
          const { incidentId, customerId } = where.incidentId_customerId;
          for (const row of incidentCustomerImpacts.values()) {
            if (row.incidentId === incidentId && row.customerId === customerId) {
              found = row;
              break;
            }
          }
        }
        if (!found) return null;
        if (enforceRls && rlsOrg && found.organizationId !== rlsOrg) return null;
        return { ...found };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        const out = [];
        for (const row of incidentCustomerImpacts.values()) {
          if (enforceRls && rlsOrg && row.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.incidentId && row.incidentId !== where.incidentId) continue;
          if (where.customerId && row.customerId !== where.customerId) continue;
          if (where.startedAt) {
            const t = new Date(row.startedAt).getTime();
            if (where.startedAt.gte && t < new Date(where.startedAt.gte).getTime()) continue;
            if (where.startedAt.lte && t > new Date(where.startedAt.lte).getTime()) continue;
            if (where.startedAt.lt && t >= new Date(where.startedAt.lt).getTime()) continue;
          }
          out.push({ ...row });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['impactScore', 'desc'];
          out.sort((a, b) => {
            if (a[field] === b[field]) return 0;
            const cmp = a[field] < b[field] ? -1 : 1;
            return String(direction).toLowerCase() === 'desc' ? -cmp : cmp;
          });
        }
        return out;
      },
      async create({ data } = {}) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          incidentId: data.incidentId,
          customerId: data.customerId,
          customerName: data.customerName,
          customerTier: data.customerTier || 'STANDARD',
          impactScore: data.impactScore ?? 0,
          matchedServices: data.matchedServices || null,
          startedAt: data.startedAt ? new Date(data.startedAt) : now,
          resolvedAt: data.resolvedAt ? new Date(data.resolvedAt) : null,
          durationMinutes: data.durationMinutes ?? null,
          createdAt: now,
          updatedAt: now,
        };
        incidentCustomerImpacts.set(id, row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const row = incidentCustomerImpacts.get(where.id);
        if (!row) throw new Error('IncidentCustomerImpact not found');
        checkRlsWrite(row.organizationId);
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row };
      },
      async updateMany({ where = {}, data } = {}) {
        let count = 0;
        for (const row of incidentCustomerImpacts.values()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.incidentId && row.incidentId !== where.incidentId) continue;
          Object.assign(row, data, { updatedAt: new Date() });
          count++;
        }
        return { count };
      },
      async upsert({ where, create, update } = {}) {
        const existing = await mockDb.incidentCustomerImpact.findUnique({ where });
        if (existing) {
          return mockDb.incidentCustomerImpact.update({ where: { id: existing.id }, data: update });
        }
        return mockDb.incidentCustomerImpact.create({ data: create });
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, row] of incidentCustomerImpacts.entries()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.incidentId && row.incidentId !== where.incidentId) continue;
          incidentCustomerImpacts.delete(id);
          count++;
        }
        return { count };
      },
    },

    runbook: {
      async findUnique({ where, include } = {}) {
        const rlsOrg = getRlsOrgId();
        const found = where?.id ? runbooks.get(where.id) || null : null;
        if (!found || (rlsOrg && found.organizationId !== rlsOrg)) return null;
        const copy = { ...found };
        if (include?.steps) {
          copy.steps = [...runbookSteps.values()]
            .filter((s) => s.runbookId === found.id)
            .sort((a, b) => a.orderIndex - b.orderIndex)
            .map((s) => ({ ...s }));
        }
        if (include?.versions) {
          copy.versions = [...runbookVersions.values()]
            .filter((v) => v.runbookId === found.id)
            .sort((a, b) => b.version - a.version)
            .map((v) => ({ ...v }));
        }
        return copy;
      },
      async findFirst({ where = {}, include, orderBy } = {}) {
        const list = await mockDb.runbook.findMany({ where, include, orderBy });
        return list[0] || null;
      },
      async findMany({ where = {}, include, orderBy, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let out = [];
        for (const r of runbooks.values()) {
          if (rlsOrg && r.organizationId !== rlsOrg) continue;
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.status) {
            if (typeof where.status === 'string' && r.status !== where.status) continue;
            if (where.status.in && !where.status.in.includes(r.status)) continue;
          }
          if (where.isTemplate !== undefined && r.isTemplate !== where.isTemplate) continue;
          if (where.ownerId && r.ownerId !== where.ownerId) continue;
          const copy = { ...r };
          if (include?.steps) {
            copy.steps = [...runbookSteps.values()]
              .filter((s) => s.runbookId === r.id)
              .sort((a, b) => a.orderIndex - b.orderIndex)
              .map((s) => ({ ...s }));
          }
          if (include?.versions) {
            copy.versions = [...runbookVersions.values()]
              .filter((v) => v.runbookId === r.id)
              .sort((a, b) => b.version - a.version)
              .map((v) => ({ ...v }));
          }
          out.push(copy);
        }
        if (orderBy?.updatedAt === 'desc')
          out.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        else if (orderBy?.createdAt === 'desc')
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (take) out = out.slice(0, take);
        return out;
      },
      async create({ data, include } = {}) {
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          title: data.title,
          description: data.description ?? null,
          markdownBody: data.markdownBody ?? '',
          tags: Array.isArray(data.tags) ? [...data.tags] : [],
          serviceIds: Array.isArray(data.serviceIds) ? [...data.serviceIds] : [],
          serviceGroupIds: Array.isArray(data.serviceGroupIds) ? [...data.serviceGroupIds] : [],
          alertRuleIds: Array.isArray(data.alertRuleIds) ? [...data.alertRuleIds] : [],
          errorSignatures: Array.isArray(data.errorSignatures) ? [...data.errorSignatures] : [],
          ownerId: data.ownerId ?? null,
          status: data.status || 'DRAFT',
          version: data.version ?? 1,
          isTemplate: Boolean(data.isTemplate),
          templateCategory: data.templateCategory ?? null,
          aiDrafted: Boolean(data.aiDrafted),
          aiReviewed: Boolean(data.aiReviewed),
          aiDraftSourcePostmortemIds: Array.isArray(data.aiDraftSourcePostmortemIds)
            ? [...data.aiDraftSourcePostmortemIds]
            : [],
          reviewedBy: data.reviewedBy ?? null,
          reviewedAt: data.reviewedAt ? new Date(data.reviewedAt) : null,
          publishedBy: data.publishedBy ?? null,
          publishedAt: data.publishedAt ? new Date(data.publishedAt) : null,
          lastVerifiedAt: data.lastVerifiedAt ? new Date(data.lastVerifiedAt) : null,
          lastUsedAt: data.lastUsedAt ? new Date(data.lastUsedAt) : null,
          usageCount: data.usageCount ?? 0,
          staleAfterDays: data.staleAfterDays ?? 90,
          createdBy: data.createdBy ?? null,
          createdAt: now,
          updatedAt: now,
        };
        runbooks.set(id, row);
        if (data.steps?.create && Array.isArray(data.steps.create)) {
          for (const st of data.steps.create) {
            await mockDb.runbookStep.create({
              data: { ...st, runbookId: id, organizationId: row.organizationId },
            });
          }
        }
        return mockDb.runbook.findUnique({ where: { id }, include });
      },
      async update({ where, data, include } = {}) {
        const existing = runbooks.get(where.id);
        if (!existing) throw new Error(`Runbook not found: ${where.id}`);
        const patch = { ...data };
        if (patch.usageCount?.increment) {
          patch.usageCount = (existing.usageCount || 0) + patch.usageCount.increment;
        }
        if (patch.version?.increment) {
          patch.version = (existing.version || 1) + patch.version.increment;
        }
        const next = { ...existing, ...patch, updatedAt: new Date() };
        runbooks.set(where.id, next);
        return mockDb.runbook.findUnique({ where: { id: where.id }, include });
      },
      async delete({ where } = {}) {
        const existing = runbooks.get(where.id);
        if (!existing) throw new Error(`Runbook not found: ${where.id}`);
        runbooks.delete(where.id);
        for (const [sid, s] of runbookSteps.entries()) {
          if (s.runbookId === where.id) runbookSteps.delete(sid);
        }
        for (const [vid, v] of runbookVersions.entries()) {
          if (v.runbookId === where.id) runbookVersions.delete(vid);
        }
        return { ...existing };
      },
      async count({ where = {} } = {}) {
        return (await mockDb.runbook.findMany({ where })).length;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, r] of runbooks.entries()) {
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          runbooks.delete(id);
          count++;
        }
        return { count };
      },
    },

    runbookStep: {
      async findUnique({ where } = {}) {
        const rlsOrg = getRlsOrgId();
        let found = null;
        if (where?.id) found = runbookSteps.get(where.id) || null;
        else if (where?.runbookId_stepKey) {
          const { runbookId, stepKey } = where.runbookId_stepKey;
          for (const s of runbookSteps.values()) {
            if (s.runbookId === runbookId && s.stepKey === stepKey) {
              found = s;
              break;
            }
          }
        }
        if (!found || (rlsOrg && found.organizationId !== rlsOrg)) return null;
        return { ...found };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        const out = [];
        for (const s of runbookSteps.values()) {
          if (rlsOrg && s.organizationId !== rlsOrg) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.runbookId && s.runbookId !== where.runbookId) continue;
          out.push({ ...s });
        }
        if (orderBy?.orderIndex === 'asc') out.sort((a, b) => a.orderIndex - b.orderIndex);
        return out;
      },
      async create({ data } = {}) {
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          runbookId: data.runbookId,
          stepKey: data.stepKey,
          orderIndex: data.orderIndex ?? 0,
          title: data.title,
          description: data.description ?? null,
          type: data.type || 'MANUAL',
          config: data.config ?? {},
          required: data.required ?? true,
          createdAt: now,
          updatedAt: now,
        };
        runbookSteps.set(id, row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const existing = runbookSteps.get(where.id);
        if (!existing) throw new Error(`RunbookStep not found: ${where.id}`);
        const next = { ...existing, ...data, updatedAt: new Date() };
        runbookSteps.set(where.id, next);
        return { ...next };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, s] of runbookSteps.entries()) {
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.runbookId && s.runbookId !== where.runbookId) continue;
          runbookSteps.delete(id);
          count++;
        }
        return { count };
      },
    },

    runbookVersion: {
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        const out = [];
        for (const v of runbookVersions.values()) {
          if (rlsOrg && v.organizationId !== rlsOrg) continue;
          if (where.organizationId && v.organizationId !== where.organizationId) continue;
          if (where.runbookId && v.runbookId !== where.runbookId) continue;
          out.push({ ...v });
        }
        if (orderBy?.version === 'desc') out.sort((a, b) => b.version - a.version);
        return out;
      },
      async findUnique({ where } = {}) {
        if (where?.id) return runbookVersions.get(where.id) || null;
        if (where?.runbookId_version) {
          const { runbookId, version } = where.runbookId_version;
          for (const v of runbookVersions.values()) {
            if (v.runbookId === runbookId && v.version === version) return { ...v };
          }
        }
        return null;
      },
      async create({ data } = {}) {
        const id = data.id || crypto.randomUUID();
        const row = {
          id,
          organizationId: data.organizationId,
          runbookId: data.runbookId,
          version: data.version,
          title: data.title,
          markdownBody: data.markdownBody ?? '',
          stepsSnapshot: data.stepsSnapshot ?? [],
          tags: Array.isArray(data.tags) ? [...data.tags] : [],
          serviceIds: Array.isArray(data.serviceIds) ? [...data.serviceIds] : [],
          serviceGroupIds: Array.isArray(data.serviceGroupIds) ? [...data.serviceGroupIds] : [],
          alertRuleIds: Array.isArray(data.alertRuleIds) ? [...data.alertRuleIds] : [],
          errorSignatures: Array.isArray(data.errorSignatures) ? [...data.errorSignatures] : [],
          status: data.status || 'DRAFT',
          changedBy: data.changedBy ?? null,
          changeNote: data.changeNote ?? null,
          createdAt: new Date(),
        };
        runbookVersions.set(id, row);
        return { ...row };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, v] of runbookVersions.entries()) {
          if (where.organizationId && v.organizationId !== where.organizationId) continue;
          if (where.runbookId && v.runbookId !== where.runbookId) continue;
          runbookVersions.delete(id);
          count++;
        }
        return { count };
      },
    },

    runbookSession: {
      async findUnique({ where, include } = {}) {
        const rlsOrg = getRlsOrgId();
        const found = where?.id ? runbookSessions.get(where.id) || null : null;
        if (!found || (rlsOrg && found.organizationId !== rlsOrg)) return null;
        const copy = { ...found };
        if (include?.runbook) {
          copy.runbook = await mockDb.runbook.findUnique({
            where: { id: found.runbookId },
            include: typeof include.runbook === 'object' ? include.runbook.include : undefined,
          });
        }
        if (include?.actionApprovals) {
          copy.actionApprovals = [...runbookActionApprovals.values()]
            .filter((a) => a.sessionId === found.id)
            .map((a) => ({ ...a }));
        }
        return copy;
      },
      async findFirst({ where = {}, include, orderBy } = {}) {
        const list = await mockDb.runbookSession.findMany({ where, include, orderBy });
        return list[0] || null;
      },
      async findMany({ where = {}, include, orderBy, take } = {}) {
        const rlsOrg = getRlsOrgId();
        let out = [];
        for (const s of runbookSessions.values()) {
          if (rlsOrg && s.organizationId !== rlsOrg) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.incidentId && s.incidentId !== where.incidentId) continue;
          if (where.runbookId && s.runbookId !== where.runbookId) continue;
          if (where.status) {
            if (typeof where.status === 'string' && s.status !== where.status) continue;
            if (where.status.in && !where.status.in.includes(s.status)) continue;
          }
          const copy = { ...s };
          if (include?.runbook) {
            copy.runbook = await mockDb.runbook.findUnique({
              where: { id: s.runbookId },
              include: typeof include.runbook === 'object' ? include.runbook.include : undefined,
            });
          }
          if (include?.actionApprovals) {
            copy.actionApprovals = [...runbookActionApprovals.values()]
              .filter((a) => a.sessionId === s.id)
              .map((a) => ({ ...a }));
          }
          out.push(copy);
        }
        if (orderBy?.startedAt === 'desc')
          out.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
        else if (orderBy?.createdAt === 'desc')
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (take) out = out.slice(0, take);
        return out;
      },
      async create({ data, include } = {}) {
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          runbookId: data.runbookId,
          runbookVersion: data.runbookVersion ?? 1,
          incidentId: data.incidentId,
          responderId: data.responderId ?? null,
          status: data.status || 'IN_PROGRESS',
          stepStates: Array.isArray(data.stepStates) ? data.stepStates : [],
          notes: data.notes ?? null,
          outcome: data.outcome ?? null,
          startedAt: data.startedAt ? new Date(data.startedAt) : now,
          completedAt: data.completedAt ? new Date(data.completedAt) : null,
          durationSeconds: data.durationSeconds ?? null,
          createdAt: now,
          updatedAt: now,
        };
        runbookSessions.set(id, row);
        return mockDb.runbookSession.findUnique({ where: { id }, include });
      },
      async update({ where, data, include } = {}) {
        const existing = runbookSessions.get(where.id);
        if (!existing) throw new Error(`RunbookSession not found: ${where.id}`);
        const next = { ...existing, ...data, updatedAt: new Date() };
        runbookSessions.set(where.id, next);
        return mockDb.runbookSession.findUnique({ where: { id: where.id }, include });
      },
      async count({ where = {} } = {}) {
        return (await mockDb.runbookSession.findMany({ where })).length;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, s] of runbookSessions.entries()) {
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          runbookSessions.delete(id);
          count++;
        }
        return { count };
      },
    },

    runbookActionApproval: {
      async findUnique({ where } = {}) {
        const rlsOrg = getRlsOrgId();
        const found = where?.id ? runbookActionApprovals.get(where.id) || null : null;
        if (!found || (rlsOrg && found.organizationId !== rlsOrg)) return null;
        return { ...found };
      },
      async findMany({ where = {}, orderBy } = {}) {
        const rlsOrg = getRlsOrgId();
        const out = [];
        for (const a of runbookActionApprovals.values()) {
          if (rlsOrg && a.organizationId !== rlsOrg) continue;
          if (where.organizationId && a.organizationId !== where.organizationId) continue;
          if (where.sessionId && a.sessionId !== where.sessionId) continue;
          if (where.status && a.status !== where.status) continue;
          out.push({ ...a });
        }
        if (orderBy?.createdAt === 'desc')
          out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return out;
      },
      async create({ data } = {}) {
        const id = data.id || crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          organizationId: data.organizationId,
          sessionId: data.sessionId,
          runbookId: data.runbookId,
          stepId: data.stepId,
          incidentId: data.incidentId,
          actionType: data.actionType,
          target: data.target,
          payload: data.payload ?? {},
          status: data.status || 'PENDING',
          requestedBy: data.requestedBy ?? null,
          requestedAt: data.requestedAt ? new Date(data.requestedAt) : now,
          requestReason: data.requestReason ?? null,
          approvedBy: data.approvedBy ?? null,
          approvedAt: data.approvedAt ? new Date(data.approvedAt) : null,
          decisionReason: data.decisionReason ?? null,
          result: data.result ?? null,
          executedAt: data.executedAt ? new Date(data.executedAt) : null,
          createdAt: now,
          updatedAt: now,
        };
        runbookActionApprovals.set(id, row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const existing = runbookActionApprovals.get(where.id);
        if (!existing) throw new Error(`RunbookActionApproval not found: ${where.id}`);
        const next = { ...existing, ...data, updatedAt: new Date() };
        runbookActionApprovals.set(where.id, next);
        return { ...next };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, a] of runbookActionApprovals.entries()) {
          if (where.organizationId && a.organizationId !== where.organizationId) continue;
          runbookActionApprovals.delete(id);
          count++;
        }
        return { count };
      },
    },

    browserMonitor: {
      async findUnique({ where, include } = {}) {
        if (!where?.id) return null;
        const rlsOrg = getRlsOrgId();
        const m = browserMonitors.get(where.id);
        if (!m) return null;
        if (enforceRls && rlsOrg && m.organizationId !== rlsOrg) return null;
        const res = { ...m };
        if (include?.runs) {
          res.runs = Array.from(browserRuns.values())
            .filter((r) => r.browserMonitorId === m.id)
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        }
        return res;
      },
      async findFirst({ where = {}, include } = {}) {
        const list = await mockDb.browserMonitor.findMany({ where, include, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, include, take, skip } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const m of browserMonitors.values()) {
          if (enforceRls && rlsOrg && m.organizationId !== rlsOrg) continue;
          if (where.id && m.id !== where.id) continue;
          if (where.organizationId && m.organizationId !== where.organizationId) continue;
          if (where.status !== undefined) {
            if (typeof where.status === 'string' && m.status !== where.status) continue;
            if (where.status?.notIn && where.status.notIn.includes(m.status)) continue;
            if (where.status?.in && !where.status.in.includes(m.status)) continue;
          }
          const res = { ...m };
          if (include?.runs) {
            res.runs = Array.from(browserRuns.values())
              .filter((r) => r.browserMonitorId === m.id)
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          }
          list.push(res);
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip) list = list.slice(skip);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const m = {
          id,
          organizationId: data.organizationId,
          name: data.name,
          description: data.description || null,
          targetUrl: data.targetUrl,
          status: data.status || 'ACTIVE',
          interval: data.interval || 300,
          timeout: data.timeout || 45000,
          regions: Array.isArray(data.regions) ? data.regions : ['us-east-1'],
          quorumCount: data.quorumCount || 1,
          failureThreshold: data.failureThreshold || 3,
          successThreshold: data.successThreshold || 2,
          consecutiveFailures: data.consecutiveFailures || 0,
          consecutiveSuccesses: data.consecutiveSuccesses || 0,
          criticality: data.criticality || 'HIGH',
          steps: Array.isArray(data.steps) ? data.steps : [],
          variables: data.variables || {},
          secretRefs: data.secretRefs || [],
          limits: data.limits || null,
          webVitalsBudget: data.webVitalsBudget || null,
          screenshotOnSuccess: Boolean(data.screenshotOnSuccess),
          viewport: data.viewport || null,
          lastRunAt: data.lastRunAt ? new Date(data.lastRunAt) : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        browserMonitors.set(id, m);
        return { ...m };
      },
      async update({ where, data }) {
        const m = browserMonitors.get(where.id);
        if (!m) throw new Error('BrowserMonitor not found for update');
        checkRlsWrite(m.organizationId);
        Object.assign(m, data, { updatedAt: new Date() });
        return { ...m };
      },
      async delete({ where }) {
        const m = browserMonitors.get(where.id);
        if (!m) return null;
        checkRlsWrite(m.organizationId);
        browserMonitors.delete(where.id);
        return m;
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.browserMonitor.findMany({ where });
        return list.length;
      },
    },

    browserRun: {
      async findUnique({ where, include } = {}) {
        if (!where?.id) return null;
        const rlsOrg = getRlsOrgId();
        const r = browserRuns.get(where.id);
        if (!r) return null;
        if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) return null;
        const res = { ...r };
        if (include?.stepResults) {
          res.stepResults = Array.from(browserStepResults.values())
            .filter((s) => s.runId === r.id)
            .sort((a, b) => a.stepIndex - b.stepIndex);
        }
        if (include?.artifacts) {
          res.artifacts = Array.from(browserArtifacts.values()).filter((a) => a.runId === r.id);
        }
        if (include?.browserMonitor) {
          res.browserMonitor = browserMonitors.get(r.browserMonitorId) || null;
        }
        return res;
      },
      async findFirst({ where = {}, include, orderBy } = {}) {
        const list = await mockDb.browserRun.findMany({ where, include, orderBy, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, include, take, skip } = {}) {
        const rlsOrg = getRlsOrgId();
        let list = [];
        for (const r of browserRuns.values()) {
          if (enforceRls && rlsOrg && r.organizationId !== rlsOrg) continue;
          if (where.organizationId && r.organizationId !== where.organizationId) continue;
          if (where.browserMonitorId && r.browserMonitorId !== where.browserMonitorId) continue;
          if (where.status && r.status !== where.status) continue;
          if (where.createdAt?.gte && new Date(r.createdAt) < new Date(where.createdAt.gte))
            continue;
          const res = { ...r };
          if (include?.stepResults) {
            res.stepResults = Array.from(browserStepResults.values())
              .filter((s) => s.runId === r.id)
              .sort((a, b) => a.stepIndex - b.stepIndex);
          }
          if (include?.artifacts) {
            res.artifacts = Array.from(browserArtifacts.values()).filter((a) => a.runId === r.id);
          }
          list.push(res);
        }
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (skip) list = list.slice(skip);
        if (take) list = list.slice(0, take);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const r = {
          id,
          organizationId: data.organizationId,
          browserMonitorId: data.browserMonitorId,
          region: data.region || 'us-east-1',
          status: data.status || 'RUNNING',
          failingStep: data.failingStep ?? null,
          failingStepName: data.failingStepName ?? null,
          errorMessage: data.errorMessage ?? null,
          totalDurationMs: data.totalDurationMs ?? 0,
          navigationsCount: data.navigationsCount ?? 0,
          requestsCount: data.requestsCount ?? 0,
          webVitals: data.webVitals || null,
          consoleErrors: data.consoleErrors || [],
          startedAt: data.startedAt ? new Date(data.startedAt) : new Date(),
          completedAt: data.completedAt ? new Date(data.completedAt) : null,
          createdAt: new Date(),
        };
        browserRuns.set(id, r);
        return { ...r };
      },
      async update({ where, data }) {
        const r = browserRuns.get(where.id);
        if (!r) throw new Error('BrowserRun not found for update');
        checkRlsWrite(r.organizationId);
        Object.assign(r, data);
        return { ...r };
      },
      async count({ where = {} } = {}) {
        const list = await mockDb.browserRun.findMany({ where });
        return list.length;
      },
    },

    browserStepResult: {
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        const list = [];
        for (const s of browserStepResults.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.runId && s.runId !== where.runId) continue;
          list.push({ ...s });
        }
        list.sort((a, b) => a.stepIndex - b.stepIndex);
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const s = {
          id,
          organizationId: data.organizationId,
          runId: data.runId,
          stepIndex: data.stepIndex,
          stepName: data.stepName,
          action: data.action,
          selector: data.selector ?? null,
          expectedText: data.expectedText ?? null,
          actualText: data.actualText ?? null,
          durationMs: data.durationMs ?? 0,
          isSuccess: data.isSuccess !== undefined ? Boolean(data.isSuccess) : true,
          errorMessage: data.errorMessage ?? null,
          screenshotArtifactId: data.screenshotArtifactId ?? null,
          createdAt: new Date(),
        };
        browserStepResults.set(id, s);
        return { ...s };
      },
    },

    browserArtifact: {
      async findUnique({ where } = {}) {
        if (!where?.id) return null;
        const rlsOrg = getRlsOrgId();
        const a = browserArtifacts.get(where.id);
        if (!a) return null;
        if (enforceRls && rlsOrg && a.organizationId !== rlsOrg) return null;
        return { ...a };
      },
      async findMany({ where = {} } = {}) {
        const rlsOrg = getRlsOrgId();
        const list = [];
        for (const a of browserArtifacts.values()) {
          if (enforceRls && rlsOrg && a.organizationId !== rlsOrg) continue;
          if (where.organizationId && a.organizationId !== where.organizationId) continue;
          if (where.browserMonitorId && a.browserMonitorId !== where.browserMonitorId) continue;
          if (where.runId && a.runId !== where.runId) continue;
          if (where.kind && a.kind !== where.kind) continue;
          if (where.expiresAt?.lt && new Date(a.expiresAt) >= new Date(where.expiresAt.lt))
            continue;
          list.push({ ...a });
        }
        return list;
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const a = {
          id,
          organizationId: data.organizationId,
          browserMonitorId: data.browserMonitorId,
          runId: data.runId,
          kind: data.kind,
          stepIndex: data.stepIndex ?? null,
          storageKey: data.storageKey,
          contentType: data.contentType,
          sizeBytes: data.sizeBytes ?? 0,
          sha256: data.sha256 ?? null,
          containsSensitiveWarning:
            data.containsSensitiveWarning !== undefined
              ? Boolean(data.containsSensitiveWarning)
              : true,
          expiresAt: data.expiresAt
            ? new Date(data.expiresAt)
            : new Date(Date.now() + 7 * 86400_000),
          createdAt: new Date(),
        };
        browserArtifacts.set(id, a);
        return { ...a };
      },
      async delete({ where }) {
        const a = browserArtifacts.get(where.id);
        if (!a) return null;
        checkRlsWrite(a.organizationId);
        browserArtifacts.delete(where.id);
        return a;
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, a] of browserArtifacts.entries()) {
          if (where.organizationId && a.organizationId !== where.organizationId) continue;
          if (where.expiresAt?.lt && new Date(a.expiresAt) >= new Date(where.expiresAt.lt))
            continue;
          browserArtifacts.delete(id);
          count++;
        }
        return { count };
      },
    },
    metricPoint: {
      async findMany({ where = {}, orderBy, skip = 0, take } = {}) {
        let results = [];
        for (const row of metrics.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.metricName && row.metricName !== where.metricName) continue;
          if (where.metricType && row.metricType !== where.metricType) continue;
          if (where.host !== undefined && row.host !== where.host) continue;
          if (where.serviceName && row.serviceName !== where.serviceName) continue;
          if (where.seriesHash && row.seriesHash !== where.seriesHash) continue;
          if (where.ts?.gte && new Date(row.ts) < new Date(where.ts.gte)) continue;
          if (where.ts?.lt && new Date(row.ts) >= new Date(where.ts.lt)) continue;
          if (where.ts?.lte && new Date(row.ts) > new Date(where.ts.lte)) continue;
          results.push({ ...row });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['ts', 'desc'];
          results.sort((a, b) => {
            const va = field === 'ts' ? new Date(a.ts).getTime() : a[field];
            const vb = field === 'ts' ? new Date(b.ts).getTime() : b[field];
            return direction === 'asc' ? (va > vb ? 1 : -1) : va < vb ? 1 : -1;
          });
        }
        return take ? results.slice(skip, skip + take) : results.slice(skip);
      },
      async create({ data }) {
        checkRlsWrite(data.organizationId);
        const id = data.id || crypto.randomUUID();
        const row = { id, createdAt: new Date(), ts: new Date(), attributes: {}, ...data };
        metrics.set(id, row);
        return { ...row };
      },
      async createMany({ data = [] } = {}) {
        let count = 0;
        for (const item of data) {
          checkRlsWrite(item.organizationId);
          const id = item.id || crypto.randomUUID();
          metrics.set(id, { id, createdAt: new Date(), ts: new Date(), attributes: {}, ...item });
          count++;
        }
        return { count };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, row] of metrics.entries()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.ts?.lt && new Date(row.ts) >= new Date(where.ts.lt)) continue;
          metrics.delete(id);
          count++;
        }
        return { count };
      },
    },
    metricRollup: {
      async findMany({ where = {}, orderBy, skip = 0, take } = {}) {
        let results = [];
        for (const row of metricRollups.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.metricName && row.metricName !== where.metricName) continue;
          if (where.metricType && row.metricType !== where.metricType) continue;
          if (where.host !== undefined && row.host !== where.host) continue;
          if (where.serviceName && row.serviceName !== where.serviceName) continue;
          if (where.bucketResolution && row.bucketResolution !== where.bucketResolution) continue;
          if (where.bucketStart?.gte && new Date(row.bucketStart) < new Date(where.bucketStart.gte))
            continue;
          if (where.bucketStart?.lt && new Date(row.bucketStart) >= new Date(where.bucketStart.lt))
            continue;
          if (where.bucketStart?.lte && new Date(row.bucketStart) > new Date(where.bucketStart.lte))
            continue;
          results.push({ ...row });
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['bucketStart', 'asc'];
          results.sort((a, b) => {
            const va = field === 'bucketStart' ? new Date(a.bucketStart).getTime() : a[field];
            const vb = field === 'bucketStart' ? new Date(b.bucketStart).getTime() : b[field];
            return direction === 'asc' ? (va > vb ? 1 : -1) : va < vb ? 1 : -1;
          });
        }
        return take ? results.slice(skip, skip + take) : results.slice(skip);
      },
      async upsert({ where, create, update }) {
        const keyObj = where.organizationId_seriesHash_bucketResolution_bucketStart;
        const startMs = new Date(keyObj.bucketStart).getTime();
        let existing = null;
        for (const row of metricRollups.values()) {
          if (
            row.organizationId === keyObj.organizationId &&
            row.seriesHash === keyObj.seriesHash &&
            row.bucketResolution === keyObj.bucketResolution &&
            new Date(row.bucketStart).getTime() === startMs
          ) {
            existing = row;
            break;
          }
        }
        if (existing) {
          checkRlsWrite(existing.organizationId);
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        checkRlsWrite(create.organizationId);
        const id = create.id || crypto.randomUUID();
        const row = { id, updatedAt: new Date(), ...create };
        metricRollups.set(id, row);
        return { ...row };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, row] of metricRollups.entries()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.bucketResolution && row.bucketResolution !== where.bucketResolution) continue;
          if (where.bucketStart?.lt && new Date(row.bucketStart) >= new Date(where.bucketStart.lt))
            continue;
          metricRollups.delete(id);
          count++;
        }
        return { count };
      },
    },
    host: {
      async findMany({ where = {}, orderBy, include } = {}) {
        let results = [];
        for (const row of hosts.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.hostname && row.hostname !== where.hostname) continue;
          if (where.environment && row.environment !== where.environment) continue;
          const copy = { ...row };
          if (include?.serviceMappings) {
            copy.serviceMappings = [...hostServiceMappings.values()]
              .filter((m) => m.hostId === row.id)
              .map((m) => ({
                ...m,
                service: services.get(m.serviceId) ? { ...services.get(m.serviceId) } : null,
              }));
          }
          results.push(copy);
        }
        if (orderBy) {
          const [field, direction] = Object.entries(orderBy)[0] || ['lastSeenAt', 'desc'];
          results.sort((a, b) => {
            const va = field === 'lastSeenAt' ? new Date(a.lastSeenAt).getTime() : a[field];
            const vb = field === 'lastSeenAt' ? new Date(b.lastSeenAt).getTime() : b[field];
            return direction === 'asc' ? (va > vb ? 1 : -1) : va < vb ? 1 : -1;
          });
        }
        return results;
      },
      async findUnique({ where, include } = {}) {
        let found = null;
        if (where.id) found = hosts.get(where.id) || null;
        else if (where.organizationId_hostname) {
          const { organizationId, hostname } = where.organizationId_hostname;
          for (const row of hosts.values()) {
            if (row.organizationId === organizationId && row.hostname === hostname) {
              found = row;
              break;
            }
          }
        }
        if (!found || !checkRlsRead(found.organizationId)) return null;
        const copy = { ...found };
        if (include?.serviceMappings) {
          copy.serviceMappings = [...hostServiceMappings.values()]
            .filter((m) => m.hostId === found.id)
            .map((m) => ({
              ...m,
              service: services.get(m.serviceId) ? { ...services.get(m.serviceId) } : null,
            }));
        }
        return copy;
      },
      async upsert({ where, create, update }) {
        const { organizationId, hostname } = where.organizationId_hostname;
        let existing = null;
        for (const row of hosts.values()) {
          if (row.organizationId === organizationId && row.hostname === hostname) {
            existing = row;
            break;
          }
        }
        if (existing) {
          checkRlsWrite(existing.organizationId);
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        checkRlsWrite(create.organizationId);
        const id = create.id || crypto.randomUUID();
        const row = {
          id,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSeenAt: new Date(),
          ...create,
        };
        hosts.set(id, row);
        return { ...row };
      },
    },
    hostServiceMapping: {
      async findMany({ where = {}, include } = {}) {
        const results = [];
        for (const row of hostServiceMappings.values()) {
          if (!checkRlsRead(row.organizationId)) continue;
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.hostname && row.hostname !== where.hostname) continue;
          if (where.serviceId && row.serviceId !== where.serviceId) continue;
          const copy = { ...row };
          if (include?.service) {
            copy.service = services.get(row.serviceId) ? { ...services.get(row.serviceId) } : null;
          }
          if (include?.host) {
            copy.host = hosts.get(row.hostId) ? { ...hosts.get(row.hostId) } : null;
          }
          results.push(copy);
        }
        return results;
      },
      async upsert({ where, create, update }) {
        const { organizationId, hostname, serviceId } = where.organizationId_hostname_serviceId;
        let existing = null;
        for (const row of hostServiceMappings.values()) {
          if (
            row.organizationId === organizationId &&
            row.hostname === hostname &&
            row.serviceId === serviceId
          ) {
            existing = row;
            break;
          }
        }
        if (existing) {
          checkRlsWrite(existing.organizationId);
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        checkRlsWrite(create.organizationId);
        const id = create.id || crypto.randomUUID();
        const row = {
          id,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSeenAt: new Date(),
          ...create,
        };
        hostServiceMappings.set(id, row);
        return { ...row };
      },
      async deleteMany({ where = {} } = {}) {
        let count = 0;
        for (const [id, row] of hostServiceMappings.entries()) {
          if (where.organizationId && row.organizationId !== where.organizationId) continue;
          if (where.hostname && row.hostname !== where.hostname) continue;
          if (where.serviceId && row.serviceId !== where.serviceId) continue;
          hostServiceMappings.delete(id);
          count++;
        }
        return { count };
      },
    },
  };

  // Generic tenant store registry for complete org purge & zero-row verification in mockDb
  mockDb._tenantStores = {
    memberships,
    customRoles,
    invitations,
    apiKeys,
    monitors,
    serviceGroups,
    services,
    checkResults,
    incidents,
    incidentEvents,
    incidentComments,
    incidentLinks,
    auditLogs,
    organizationKeys,
    alertChannels,
    alertRules,
    escalationPolicies,
    escalationSteps,
    onCallSchedules,
    onCallOverrides,
    maintenanceWindows,
    notificationDeliveries,
    metricAggregates,
    probes,
    domainVerifications,
    securityEvents,
    workflows,
    workflowRuns,
    stepResults,
    studioCollections,
    studioRequests,
    studioEnvironments,
    studioHistory,
    slos,
    sloBurnAlerts,
    slaReports,
    anomalyEvents,
    anomalySettings,
    statusPages,
    statusPageComponentGroups,
    statusPageComponents,
    statusPageAnnouncements,
    statusPageAnnouncementUpdates,
    statusPageSubscribers,
    uptimeDaily,
    serviceDependencies,
    deployments,
    deploymentMappings,
    deliveryKeys,
    deploymentFreezes,
    deployGatePolicies,
    deployGateOverrides,
    deployGateDecisions,
    serviceStatusHistory,
    ingestApiKeys,
    telemetryQuotaUsage,
    domainOutboxEvents,
    automations,
    automationVersions,
    automationExecutions,
    actionLogs,
    automationApprovals,
    automationSettings,
    logs,
    spans,
    metrics,
    metricRollups,
    hosts,
    hostServiceMappings,
    savedTelemetrySearches,
    scrubbingRules,
    aiUsageLogs,
    aiCacheEntries,
    aiToolAuditLogs,
    aiActionApprovals,
    idempotencyRecords,
    webhookEndpoints,
    webhookDeliveries,
    integrations,
    reportSchedules,
    reportRuns,
    dashboards,
    dashboardVersions,
    dashboardShareTokens,
    notifications,
    notificationMuteRules,
    pushSubscriptions,
    pushPreferences,
    incidentSlackThreads,
    orgSecrets,
    postmortems,
    postmortemIncidents,
    postmortemActionItems,
    postmortemReviewers,
    postmortemComments,
    serviceReliabilitySnapshots,
    weeklyDigestRuns,
    orgEntitlementOverrides,
    usageDaily,
    usageFlushLedgers,
    featureFlagOverrides,
    orgExportJobs,
    retentionPolicies,
    retentionRuns,
    customers,
    customerServices,
    incidentCustomerImpacts,
    runbooks,
    runbookSteps,
    runbookVersions,
    runbookSessions,
    runbookActionApprovals,
    browserMonitors,
    browserRuns,
    browserStepResults,
    browserArtifacts,
  };

  return mockDb;
}
