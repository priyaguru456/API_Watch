import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createVaultService } from '@apiwatch/vault';
import { AuditService } from '../../apps/api/src/services/audit.service.js';
import { AuditChainVerifier } from '../../apps/worker/src/security/audit-chain-verifier.js';
import { createIntegrationContext } from './harness.js';

describe('Audit Append-Only Trigger, Hash Chain & Vault Key Rotation (Real PostgreSQL)', () => {
  let ctx;
  let auditService;
  let verifier;
  let prevEncryptionKey;

  beforeAll(async () => {
    prevEncryptionKey = process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEY =
      process.env.ENCRYPTION_KEY ||
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    ctx = await createIntegrationContext({ name: 'audit_vault' });
    auditService = new AuditService({ db: ctx.adminDb });
    verifier = new AuditChainVerifier({ db: ctx.adminDb, auditService });
  });

  beforeEach(async () => {
    await ctx.truncateAll();
  });

  afterAll(async () => {
    if (prevEncryptionKey === undefined) {
      delete process.env.ENCRYPTION_KEY;
    } else {
      process.env.ENCRYPTION_KEY = prevEncryptionKey;
    }
    if (ctx) await ctx.cleanup();
  });

  it('blocks UPDATE and DELETE on audit_logs via append-only PostgreSQL trigger', async () => {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Audit Org', slug: 'audit-org' },
    });
    const user = await ctx.adminDb.user.create({
      data: { email: 'auditor@example.com', passwordHash: 'hash', name: 'Auditor' },
    });

    const entry = await auditService.record({
      organizationId: org.id,
      actor: user,
      action: 'monitor.create',
      target: { type: 'monitor', id: 'mon-1' },
      after: { name: 'Primary API' },
    });

    await expect(
      ctx.adminDb.$executeRawUnsafe(
        `UPDATE "audit_logs" SET "action" = 'tampered.action' WHERE "id" = $1`,
        entry.id
      )
    ).rejects.toThrow(/append-only/i);

    await expect(
      ctx.adminDb.$executeRawUnsafe(`DELETE FROM "audit_logs" WHERE "id" = $1`, entry.id)
    ).rejects.toThrow(/append-only/i);
  });

  it('verifies valid audit hash chain and detects tampering', async () => {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Chain Org', slug: 'chain-org' },
    });
    const user = await ctx.adminDb.user.create({
      data: { email: 'chain@example.com', passwordHash: 'hash', name: 'Chain User' },
    });

    const e1 = await auditService.record({
      organizationId: org.id,
      actor: user,
      action: 'service.create',
      target: { type: 'service', id: 'svc-1' },
      after: { name: 'API v1' },
    });
    const e2 = await auditService.record({
      organizationId: org.id,
      actor: user,
      action: 'service.update',
      target: { type: 'service', id: 'svc-1' },
      before: { name: 'API v1' },
      after: { name: 'API v2' },
    });
    const e3 = await auditService.record({
      organizationId: org.id,
      actor: user,
      action: 'apikey.create',
      target: { type: 'api_key', id: 'key-1' },
    });

    expect(e2.prevHash).toBe(e1.hash);
    expect(e3.prevHash).toBe(e2.hash);

    const validResult = await verifier.verifyOrganization(org.id);
    expect(validResult.valid).toBe(true);
    expect(validResult.checkedCount).toBe(3);

    // Temporarily disable trigger as superuser to simulate DB-level tampering, then re-enable
    await ctx.adminDb.$executeRawUnsafe(
      'ALTER TABLE "audit_logs" DISABLE TRIGGER audit_logs_append_only_trigger'
    );
    try {
      await ctx.adminDb.$executeRawUnsafe(
        `UPDATE "audit_logs" SET "action" = 'forged.action' WHERE "id" = $1`,
        e2.id
      );
    } finally {
      await ctx.adminDb.$executeRawUnsafe(
        'ALTER TABLE "audit_logs" ENABLE TRIGGER audit_logs_append_only_trigger'
      );
    }

    const tamperedResult = await verifier.verifyOrganization(org.id);
    expect(tamperedResult.valid).toBe(false);
    expect(tamperedResult.brokenEntryId).toBe(e2.id);
  });

  it('performs Vault encryption round trip and key rotation against real organization_keys table', async () => {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Vault Org', slug: 'vault-org' },
    });

    const vault = createVaultService({ db: ctx.adminDb });
    const secretPayload = JSON.stringify({ bearer: 'sk_live_real_secret_value_123' });

    const encryptedV1 = await vault.encrypt(org.id, secretPayload);
    expect(encryptedV1.startsWith('vault:v1:')).toBe(true);

    const monitor = await ctx.adminDb.monitor.create({
      data: {
        organizationId: org.id,
        name: 'Vaulted Monitor',
        url: 'https://vault.example.com/health',
        encryptedAuth: encryptedV1,
      },
    });

    // Confirm real organization_keys row exists with keyVersion 1 ACTIVE
    const keysBefore = await ctx.adminDb.organizationKey.findMany({
      where: { organizationId: org.id },
      orderBy: { keyVersion: 'asc' },
    });
    expect(keysBefore).toHaveLength(1);
    expect(keysBefore[0].keyVersion).toBe(1);
    expect(keysBefore[0].status).toBe('ACTIVE');

    // Clear in-memory DEK cache and decrypt from real DB key store
    vault.dekCache.clear();
    expect(await vault.decrypt(org.id, encryptedV1)).toBe(secretPayload);

    // Rotate key with reencrypt: true
    const rotation = await vault.rotateOrgKey(org.id, { reencrypt: true, db: ctx.adminDb });
    expect(rotation.previousVersion).toBe(1);
    expect(rotation.newVersion).toBe(2);
    expect(rotation.reencryptedCount).toBe(1);

    const keysAfter = await ctx.adminDb.organizationKey.findMany({
      where: { organizationId: org.id },
      orderBy: { keyVersion: 'asc' },
    });
    expect(keysAfter).toHaveLength(2);
    expect(keysAfter[0].status).toBe('RETIRED');
    expect(keysAfter[1].status).toBe('ACTIVE');

    const updatedMonitor = await ctx.adminDb.monitor.findUnique({ where: { id: monitor.id } });
    expect(updatedMonitor.encryptedAuth.startsWith('vault:v2:')).toBe(true);

    // Both old v1 ciphertext and re-encrypted v2 ciphertext decrypt cleanly from real key tables
    vault.dekCache.clear();
    expect(await vault.decrypt(org.id, encryptedV1)).toBe(secretPayload);
    expect(await vault.decrypt(org.id, updatedMonitor.encryptedAuth)).toBe(secretPayload);
  });
});
