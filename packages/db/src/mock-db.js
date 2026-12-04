import crypto from 'node:crypto';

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

  // Seed default probe regions
  const DEFAULT_REGIONS = [
    { id: 'reg-us-east-1', code: 'us-east-1', name: 'US East (N. Virginia)', description: 'North America East Coast', latitude: 38.13, longitude: -78.45, country: 'US', city: 'North Virginia', isEnabled: true },
    { id: 'reg-us-west-2', code: 'us-west-2', name: 'US West (Oregon)', description: 'North America West Coast', latitude: 45.84, longitude: -119.70, country: 'US', city: 'Oregon', isEnabled: true },
    { id: 'reg-eu-west-1', code: 'eu-west-1', name: 'Europe (Ireland)', description: 'Western Europe Node', latitude: 53.33, longitude: -6.25, country: 'IE', city: 'Dublin', isEnabled: true },
    { id: 'reg-eu-central-1', code: 'eu-central-1', name: 'Europe (Frankfurt)', description: 'Central Europe Node', latitude: 50.11, longitude: 8.68, country: 'DE', city: 'Frankfurt', isEnabled: true },
    { id: 'reg-ap-southeast-1', code: 'ap-southeast-1', name: 'Asia Pacific (Singapore)', description: 'Southeast Asia Hub', latitude: 1.35, longitude: 103.82, country: 'SG', city: 'Singapore', isEnabled: true },
    { id: 'reg-ap-northeast-1', code: 'ap-northeast-1', name: 'Asia Pacific (Tokyo)', description: 'East Asia Hub', latitude: 35.68, longitude: 139.77, country: 'JP', city: 'Tokyo', isEnabled: true },
    { id: 'reg-sa-east-1', code: 'sa-east-1', name: 'South America (São Paulo)', description: 'South America Hub', latitude: -23.55, longitude: -46.63, country: 'BR', city: 'São Paulo', isEnabled: true },
  ];
  for (const r of DEFAULT_REGIONS) {
    probeRegions.set(r.code, { ...r, createdAt: new Date(), updatedAt: new Date(), probes: [] });
  }

  let currentTenantOrgId = initialTenantOrgId;

  function getRlsOrgId() {
    return currentTenantOrgId;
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
    _monitors: monitors,
    _serviceGroups: serviceGroups,
    _services: services,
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
      async create({ data }) {
        const id = data.id || crypto.randomUUID();
        const org = {
          id,
          name: data.name,
          slug: data.slug,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        organizations.set(id, org);
        return org;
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
          if (where.family && r.family === where.family) {
            Object.assign(r, data, { updatedAt: new Date() });
            count++;
          }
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
      async findUnique({ where }) {
        if (where.keyHash) {
          for (const k of apiKeys.values()) {
            if (k.keyHash === where.keyHash) return k;
          }
        }
        if (where.id) return apiKeys.get(where.id) || null;
        return null;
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
            if (g.organizationId === organizationId && g.name.toLowerCase() === name.toLowerCase()) {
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
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take, include } = {}) {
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
          if (where.tags) {
            if (where.tags.has && !s.tags.includes(where.tags.has)) continue;
            if (where.tags.hasSome && !where.tags.hasSome.some((t) => s.tags.includes(t))) continue;
            if (where.tags.hasEvery && !where.tags.hasEvery.every((t) => s.tags.includes(t))) continue;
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
          consecutiveFailures: data.consecutiveFailures || 0,
          consecutiveSuccesses: data.consecutiveSuccesses || 0,
          failureThreshold: data.failureThreshold || 3,
          successThreshold: data.successThreshold || 2,
          quorumCount: data.quorumCount || 1,
          checkType: data.checkType || 'HTTP',
          checkConfig: data.checkConfig || {},
          assertions: data.assertions || [],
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
      async findMany({ where = {}, orderBy = { checkedAt: 'desc' }, take = 100 } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const cr of checkResults.values()) {
          if (enforceRls && rlsOrg && cr.organizationId !== rlsOrg) continue;
          if (where.organizationId && cr.organizationId !== where.organizationId) continue;
          if (where.serviceId && cr.serviceId !== where.serviceId) continue;
          if (where.monitorId && cr.monitorId !== where.monitorId) continue;
          if (where.isSuccess !== undefined && cr.isSuccess !== where.isSuccess) continue;
          results.push(cr);
        }
        results.sort((a, b) => b.checkedAt.getTime() - a.checkedAt.getTime());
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
          res.links = Array.from(incidentLinks.values())
            .filter((l) => l.incidentId === inc.id);
        }
        if (include?.notificationDeliveries) {
          res.notificationDeliveries = Array.from(notificationDeliveries.values())
            .filter((d) => d.incidentId === inc.id);
        }
        return res;
      },
      async findFirst({ where = {}, include, orderBy } = {}) {
        const list = await mockDb.incident.findMany({ where, include, orderBy, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take = 50, include } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const inc of incidents.values()) {
          if (enforceRls && rlsOrg && inc.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && inc.organizationId !== where.organizationId) continue;
          if (where.serviceId && inc.serviceId !== where.serviceId) continue;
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
            item.notificationDeliveries = Array.from(notificationDeliveries.values())
              .filter((d) => d.incidentId === inc.id);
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
          status: data.status || 'DETECTED',
          severity: data.severity || 'SEV2',
          title: data.title,
          summary: data.summary || null,
          rootCause: data.rootCause || null,
          assignedTo: data.assignedTo || null,
          mergedIntoId: data.mergedIntoId || null,
          metadata: data.metadata || null,
          escalationPolicyId: data.escalationPolicyId || null,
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
          createdAt: new Date(),
        };
        incidentEvents.set(id, ev);
        return ev;
      },
    },

    incidentComment: {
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
          url: data.url || null,
          title: data.title,
          type: data.type || 'RELATED',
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
          createdAt: new Date(),
        };
        auditLogs.set(id, log);
        return log;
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
          }

          results.push({
            ...log,
            user: log.userId ? users.get(log.userId) : null,
          });
        }

        results.sort((a, b) => {
          const dateA = new Date(a.createdAt).getTime();
          const dateB = new Date(b.createdAt).getTime();
          return orderBy.createdAt === 'asc' ? dateA - dateB : dateB - dateA;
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
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take, include } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const rule of alertRules.values()) {
          if (enforceRls && rlsOrg && rule.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && rule.organizationId !== where.organizationId) continue;
          if (where.isEnabled !== undefined && rule.isEnabled !== where.isEnabled) continue;
          if (where.escalationPolicyId && rule.escalationPolicyId !== where.escalationPolicyId) continue;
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
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take, include } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const ep of escalationPolicies.values()) {
          if (enforceRls && rlsOrg && ep.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && ep.organizationId !== where.organizationId) continue;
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
        Object.assign(ep, data, { updatedAt: new Date() });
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
          if (where.escalationPolicyId && step.escalationPolicyId !== where.escalationPolicyId) continue;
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
          if (where.escalationPolicyId && step.escalationPolicyId !== where.escalationPolicyId) continue;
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
            res.overrides = Array.from(onCallOverrides.values())
              .filter((o) => o.scheduleId === sched.id);
          }
          return res;
        }
        return null;
      },
      async findFirst({ where = {}, include } = {}) {
        const list = await mockDb.onCallSchedule.findMany({ where, include, take: 1 });
        return list[0] || null;
      },
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take, include } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const sched of onCallSchedules.values()) {
          if (enforceRls && rlsOrg && sched.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && sched.organizationId !== where.organizationId) continue;
          const res = { ...sched };
          if (include?.overrides) {
            res.overrides = Array.from(onCallOverrides.values())
              .filter((o) => o.scheduleId === sched.id);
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
          res.overrides = Array.from(onCallOverrides.values())
            .filter((o) => o.scheduleId === sched.id);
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
            if (new Date(o.endTime) <= new Date(where.startTime) || new Date(o.startTime) >= new Date(where.endTime)) continue;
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
          if (where.suppressAlerts !== undefined && mw.suppressAlerts !== where.suppressAlerts) continue;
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
            if (where.bucketStart.gte && bStart < new Date(where.bucketStart.gte).getTime()) continue;
            if (where.bucketStart.lte && bStart > new Date(where.bucketStart.lte).getTime()) continue;
            if (where.bucketStart.gt && bStart <= new Date(where.bucketStart.gt).getTime()) continue;
            if (where.bucketStart.lt && bStart >= new Date(where.bucketStart.lt).getTime()) continue;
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
          dnsTxtRecord: data.dnsTxtRecord || `_apiwatch-challenge.${data.domain.toLowerCase().trim()}`,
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
        domainVerifications.set(`${verification.organizationId}:${verification.domain}`, verification);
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
            res.requests = Array.from(studioRequests.values()).filter((r) => r.collectionId === c.id);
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
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take, include } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const s of slos.values()) {
          if (enforceRls && rlsOrg && s.organizationId !== rlsOrg) continue;
          if (enforceRls && !rlsOrg && !where.organizationId) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.serviceId && s.serviceId !== where.serviceId) continue;
          if (where.sliType && s.sliType !== where.sliType) continue;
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
            return direction.toLowerCase() === 'desc' ? (valA < valB ? 1 : -1) : (valA < valB ? -1 : 1);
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
          target: data.target !== undefined ? data.target : data.targetPercentage !== undefined ? data.targetPercentage : 99.0,
          targetPercentage: data.targetPercentage !== undefined ? data.targetPercentage : data.target !== undefined ? data.target : 99.0,
          latencyThresholdMs: data.latencyThresholdMs || null,
          windowType: data.windowType || 'rolling',
          windowDays: data.windowDays || 30,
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
            return direction.toLowerCase() === 'desc' ? (valA < valB ? 1 : -1) : (valA < valB ? -1 : 1);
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
            return direction.toLowerCase() === 'desc' ? (valA < valB ? 1 : -1) : (valA < valB ? -1 : 1);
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
          if (where.detectedAt?.gte && new Date(e.detectedAt) < new Date(where.detectedAt.gte)) continue;
          if (where.detectedAt?.lte && new Date(e.detectedAt) > new Date(where.detectedAt.lte)) continue;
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
            return direction.toLowerCase() === 'desc' ? (valA < valB ? 1 : -1) : (valA < valB ? -1 : 1);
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
          latencyThresholdPercent: data.latencyThresholdPercent !== undefined ? data.latencyThresholdPercent : 50.0,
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
            if (p.customDomain && p.customDomain.toLowerCase() === where.customDomain.toLowerCase()) {
              page = p;
              break;
            }
          }
        }
        if (!page) return null;
        const rlsOrg = getRlsOrgId();
        if (enforceRls && rlsOrg && !where?.slug && !where?.customDomain && page.organizationId !== rlsOrg) {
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
          res.subscribers = Array.from(statusPageSubscribers.values())
            .filter((s) => s.statusPageId === page.id);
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
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, skip = 0, take, include } = {}) {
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
            return direction.toLowerCase() === 'desc' ? (valA < valB ? 1 : -1) : (valA < valB ? -1 : 1);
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
          domainVerificationToken: data.domainVerificationToken || `apiwatch-sp-${crypto.randomBytes(12).toString('hex')}`,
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
          res.components = Array.from(statusPageComponents.values()).filter((c) => c.groupId === g.id);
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
      async findMany({ where = {}, orderBy = { createdAt: 'desc' }, include } = {}) {
        let results = [];
        const rlsOrg = getRlsOrgId();
        for (const a of statusPageAnnouncements.values()) {
          if (enforceRls && rlsOrg && a.organizationId !== rlsOrg) continue;
          if (where.organizationId && a.organizationId !== where.organizationId) continue;
          if (where.statusPageId && a.statusPageId !== where.statusPageId) continue;
          if (where.type && a.type !== where.type) continue;
          if (where.status && a.status !== where.status) continue;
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
          type: data.type || 'INCIDENT',
          title: data.title,
          status: data.status || 'INVESTIGATING',
          severity: data.severity || 'MINOR',
          scheduledStart: data.scheduledStart ? new Date(data.scheduledStart) : null,
          scheduledEnd: data.scheduledEnd ? new Date(data.scheduledEnd) : null,
          affectedComponentIds: Array.isArray(data.affectedComponentIds) ? data.affectedComponentIds : [],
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
          if (where.verificationToken && s.verificationToken === where.verificationToken) return { ...s };
          if (where.unsubscribeToken && s.unsubscribeToken === where.unsubscribeToken) return { ...s };
        }
        return null;
      },
      async findFirst({ where = {} } = {}) {
        for (const s of statusPageSubscribers.values()) {
          if (where.statusPageId && s.statusPageId !== where.statusPageId) continue;
          if (where.destination && s.destination.toLowerCase() !== where.destination.toLowerCase()) continue;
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
          unsubscribeToken: data.unsubscribeToken || `unsub_${crypto.randomBytes(24).toString('hex')}`,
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
          if (where.serviceGroupId !== undefined && row.serviceGroupId !== where.serviceGroupId) continue;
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
  };

  return mockDb;
}
