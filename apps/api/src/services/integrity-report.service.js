import { prisma } from '@apiwatch/db';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function ageDays(dateVal, now = new Date()) {
  if (!dateVal) return 0;
  return Math.max(0, Math.floor((now.getTime() - new Date(dateVal).getTime()) / MS_PER_DAY));
}

function parseVaultVersion(ciphertext) {
  if (typeof ciphertext !== 'string') return null;
  const match = ciphertext.match(/^vault:v(\d+):/);
  return match ? parseInt(match[1], 10) : null;
}

/**
 * Generates an admin report of key rotation status and secrets age for an organization.
 */
export class IntegrityReportService {
  constructor({ db = prisma } = {}) {
    this.db = db;
  }

  /**
   * @param {string} organizationId
   * @param {Date} [now=new Date()]
   */
  async getSecretsAndKeyReport(organizationId, now = new Date()) {
    const org = await this.db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new Error(`Organization not found: ${organizationId}`);

    const maxKeyAgeDays = org.apiKeyMaxAgeDays || 90;

    // 1. Vault DEK status
    const orgKeys = this.db.organizationKey?.findMany
      ? await this.db.organizationKey.findMany({ where: { organizationId } })
      : [];
    const activeKey = orgKeys.find((k) => k.status === 'ACTIVE') || null;
    const retiredKeys = orgKeys.filter((k) => k.status === 'RETIRED');

    const dekAgeDays = activeKey ? ageDays(activeKey.rotatedAt || activeKey.createdAt, now) : null;

    // 2. OrgSecrets age & version drift
    const orgSecretsRaw = this.db.orgSecret?.findMany
      ? await this.db.orgSecret.findMany({ where: { organizationId } })
      : [];
    const orgSecrets = orgSecretsRaw.map((s) => {
      const secretAgeDays = ageDays(s.updatedAt || s.createdAt, now);
      const version = parseVaultVersion(s.encryptedValue);
      const needsReencryption =
        activeKey !== null && version !== null && version < activeKey.keyVersion;
      return {
        id: s.id,
        name: s.name,
        keyVersion: version,
        ageDays: secretAgeDays,
        needsReencryption,
        isStale: secretAgeDays > maxKeyAgeDays,
        updatedAt: s.updatedAt,
      };
    });

    // 3. Monitor encryptedAuth version drift
    const monitors = this.db.monitor?.findMany
      ? await this.db.monitor.findMany({ where: { organizationId } })
      : [];
    const monitorsWithAuth = monitors.filter((m) => Boolean(m.encryptedAuth));
    const monitorsNeedingReencryption = monitorsWithAuth
      .filter((m) => {
        if (!activeKey) return false;
        const ver = parseVaultVersion(m.encryptedAuth);
        return ver !== null && ver < activeKey.keyVersion;
      })
      .map((m) => ({
        id: m.id,
        name: m.name,
        keyVersion: parseVaultVersion(m.encryptedAuth),
        ageDays: ageDays(m.updatedAt || m.createdAt, now),
      }));

    // 4. API keys age, expiry & rotation status
    const apiKeys = this.db.apiKey?.findMany
      ? await this.db.apiKey.findMany({ where: { organizationId } })
      : [];
    const activeApiKeys = apiKeys.filter((k) => !k.isRevoked);
    const expiredApiKeys = activeApiKeys.filter(
      (k) => k.expiresAt && new Date(k.expiresAt) <= now
    );
    const staleApiKeys = activeApiKeys.filter((k) => ageDays(k.createdAt, now) > maxKeyAgeDays);
    const oldestApiKeyAgeDays = activeApiKeys.reduce(
      (max, k) => Math.max(max, ageDays(k.createdAt, now)),
      0
    );

    return {
      organizationId,
      generatedAt: now.toISOString(),
      dekStatus: {
        hasActiveKey: Boolean(activeKey),
        activeKeyVersion: activeKey?.keyVersion ?? null,
        activeKeyAgeDays: dekAgeDays,
        lastRotatedAt: activeKey?.rotatedAt || activeKey?.createdAt || null,
        retiredKeyCount: retiredKeys.length,
        rotationRecommended: dekAgeDays !== null && dekAgeDays > maxKeyAgeDays,
      },
      orgSecrets: {
        totalCount: orgSecrets.length,
        staleCount: orgSecrets.filter((s) => s.isStale).length,
        needingReencryptionCount: orgSecrets.filter((s) => s.needsReencryption).length,
        items: orgSecrets,
      },
      monitors: {
        withEncryptedAuthCount: monitorsWithAuth.length,
        needingReencryptionCount: monitorsNeedingReencryption.length,
        items: monitorsNeedingReencryption,
      },
      apiKeys: {
        totalCount: apiKeys.length,
        activeCount: activeApiKeys.length,
        revokedCount: apiKeys.filter((k) => k.isRevoked).length,
        expiredCount: expiredApiKeys.length,
        staleCount: staleApiKeys.length,
        oldestAgeDays: oldestApiKeyAgeDays,
      },
    };
  }
}

export function createIntegrityReportService(options = {}) {
  return new IntegrityReportService(options);
}
