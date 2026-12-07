import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import { generateAccessToken } from '../utils/tokens.js';
import { extractZipEntries } from '../utils/zip.js';
import { AuditService } from '../services/audit.service.js';
import { OrgExportService } from '../services/org-export.service.js';
import { OrgDeletionService } from '../services/org-deletion.service.js';
import { RetentionJobRunner } from '../../../worker/src/retention/retention-job.js';
import { AuditChainVerifier } from '../../../worker/src/security/audit-chain-verifier.js';

describe('Enterprise Data Handling, Retention, Integrity & Access Security', () => {
  let db;
  let app;
  let auditService;
  let exportService;
  let emailNotices;
  let org;
  let owner;
  let ownerToken;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    auditService = new AuditService({ db });
    exportService = new OrgExportService({ db, auditService });
    emailNotices = [];

    app = createApp({
      db,
      auditService,
      orgExportService: exportService,
      emailNotifier: async (notice) => {
        emailNotices.push(notice);
      },
    });

    owner = await db.user.create({
      data: {
        email: 'owner@enterprise.io',
        passwordHash: 'argon2-hash-placeholder',
        name: 'Enterprise Owner',
        totpEnabled: true,
      },
    });
    org = await db.organization.create({
      data: {
        name: 'Enterprise Corp',
        slug: 'enterprise-corp',
        plan: 'free',
        planCode: 'FREE',
      },
    });
    await db.membership.create({
      data: {
        organizationId: org.id,
        userId: owner.id,
        role: 'OWNER',
      },
    });
    ownerToken = generateAccessToken(owner);
  });

  // =========================================================================
  // 1. ORG DATA EXPORT (ZIP, JSON+CSV, NO SECRETS, SIGNED LINK, LOGGED)
  // =========================================================================
  it('exports org data as a secret-free ZIP via signed expiring link and logs download', async () => {
    await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Checkout API',
        url: 'https://api.enterprise.io/checkout',
        method: 'POST',
      },
    });
    await db.monitor.create({
      data: {
        organizationId: org.id,
        name: 'Auth Monitor',
        url: 'https://api.enterprise.io/auth',
        encryptedAuth: 'vault:v1:iv:tag:super-secret-ciphertext',
      },
    });
    await db.alertChannel.create({
      data: {
        organizationId: org.id,
        name: 'PagerDuty',
        type: 'WEBHOOK',
        config: { url: 'https://hooks.example.com', secret: 'whsec_top_secret_123' },
      },
    });
    await db.incident.create({
      data: {
        organizationId: org.id,
        title: 'Latency Spike',
        severity: 'HIGH',
        status: 'OPEN',
      },
    });
    await db.postmortem.create({
      data: {
        organizationId: org.id,
        title: 'Latency Postmortem',
        status: 'DRAFT',
        severity: 'HIGH',
      },
    });
    await auditService.record({
      organizationId: org.id,
      userId: owner.id,
      action: 'monitor.create',
      entityType: 'monitor',
      details: { apiKey: 'ak_live_should_be_redacted' },
    });

    // Request async export job
    const reqRes = await request(app)
      .post(`/api/v1/orgs/${org.id}/exports`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sync: true });

    expect(reqRes.status).toBe(200);
    expect(reqRes.body.exportJob.status).toBe('COMPLETED');
    expect(reqRes.body.exportJob.downloadUrl).toContain('sig=');

    // Tampered signature must be rejected
    const badRes = await request(app).get(
      `${reqRes.body.exportJob.downloadUrl.replace(/sig=[^&]+/, 'sig=deadbeef')}`
    );
    expect(badRes.status).toBe(403);

    // Valid signed download returns ZIP buffer
    const dlRes = await request(app)
      .get(reqRes.body.exportJob.downloadUrl)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-type']).toContain('application/zip');

    const entries = extractZipEntries(dlRes.body);
    expect(Object.keys(entries)).toEqual(
      expect.arrayContaining([
        'manifest.json',
        'services.json',
        'services.csv',
        'incidents.json',
        'incidents.csv',
        'postmortems.json',
        'postmortems.csv',
        'alert-config.json',
        'alert-config.csv',
        'audit-log.json',
        'audit-log.csv',
        'usage.json',
        'usage.csv',
      ])
    );

    const allZipText = Object.values(entries).join('\n');
    expect(allZipText).not.toContain('super-secret-ciphertext');
    expect(allZipText).not.toContain('whsec_top_secret_123');
    expect(allZipText).not.toContain('ak_live_should_be_redacted');
    expect(allZipText).toContain('Checkout API');
    expect(allZipText).toContain('Latency Spike');

    // Download was logged in audit log
    const logs = await db.auditLog.findMany({
      where: { organizationId: org.id, action: 'org.export_downloaded' },
    });
    expect(logs.length).toBe(1);
  });

  // =========================================================================
  // 2. ORG DELETION, 14-DAY GRACE, LEGAL HOLD BLOCK, ZERO-ROW PURGE
  // =========================================================================
  it('enforces 14-day grace, blocks purge on legal hold, and verifies zero rows after purge', async () => {
    await db.service.create({
      data: { organizationId: org.id, name: 'S1', url: 'https://example.com' },
    });
    await db.checkResult.create({
      data: { organizationId: org.id, serviceId: 'svc-1', status: 'UP', latencyMs: 42 },
    });
    await db.logEntry.create({
      data: { organizationId: org.id, serviceName: 'S1', message: 'ok', ts: new Date() },
    });
    await db.traceSpan.create({
      data: {
        organizationId: org.id,
        traceId: 't1',
        spanId: 's1',
        serviceName: 'S1',
        operationName: 'GET /',
        startTime: new Date(),
      },
    });
    await db.apiKey.create({
      data: {
        organizationId: org.id,
        userId: owner.id,
        name: 'CI Key',
        keyHash: 'hash-ci',
        keyPrefix: 'ak_live_ci',
        scopes: ['monitors:read'],
      },
    });

    // Enable legal hold -> deletion request must be blocked
    await request(app)
      .put(`/api/v1/orgs/${org.id}/legal-hold`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: true, reason: 'Pending litigation' })
      .expect(200);

    const blockedReq = await request(app)
      .post(`/api/v1/orgs/${org.id}/deletion`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(blockedReq.status).toBe(409);

    // Lift legal hold -> request & confirm deletion
    await request(app)
      .put(`/api/v1/orgs/${org.id}/legal-hold`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: false })
      .expect(200);

    const reqDel = await request(app)
      .post(`/api/v1/orgs/${org.id}/deletion`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(201);
    const { confirmationToken } = reqDel.body;
    expect(emailNotices.some((n) => n.type === 'DELETION_REQUESTED')).toBe(true);

    const confirmDel = await request(app)
      .post(`/api/v1/orgs/${org.id}/deletion/confirm`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ confirmationToken })
      .expect(200);
    expect(confirmDel.body.deletionRequest.status).toBe('GRACE_PERIOD');
    expect(emailNotices.some((n) => n.type === 'DELETION_CONFIRMED_GRACE_STARTED')).toBe(true);

    // Purge before 14 days must be blocked
    const earlyPurge = await request(app)
      .post(`/api/v1/orgs/${org.id}/deletion/purge`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({});
    expect(earlyPurge.status).toBe(409);
    expect(earlyPurge.body.reason).toBe('GRACE_PERIOD_ACTIVE');

    // Re-enable legal hold during grace -> purge even after 14 days must be blocked!
    await request(app)
      .put(`/api/v1/orgs/${org.id}/legal-hold`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: true, reason: 'Subpoena' })
      .expect(200);

    const futureDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
    const holdPurge = await request(app)
      .post(`/api/v1/orgs/${org.id}/deletion/purge`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ atTime: futureDate });
    expect(holdPurge.status).toBe(409);
    expect(holdPurge.body.reason).toBe('LEGAL_HOLD');

    // Lift legal hold and purge after 14 days
    await request(app)
      .put(`/api/v1/orgs/${org.id}/legal-hold`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: false })
      .expect(200);

    const purgeRes = await request(app)
      .post(`/api/v1/orgs/${org.id}/deletion/purge`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ atTime: futureDate })
      .expect(200);

    expect(purgeRes.body.purged).toBe(true);
    expect(purgeRes.body.totalRemainingRows).toBe(0);

    // Verify via service counter directly
    const deletionSvc = new OrgDeletionService({ db, auditService });
    const countCheck = await deletionSvc.countRemainingOrgRows(org.id);
    expect(countCheck.totalRemainingRows).toBe(0);
  });

  // =========================================================================
  // 3. USER DATA EXPORT & PSEUDONYMIZED DELETION (AUDIT CHAIN STAYS VALID)
  // =========================================================================
  it('exports user data and pseudonymizes user while keeping audit chain verifiable', async () => {
    await db.refreshToken.create({
      data: {
        userId: owner.id,
        tokenHash: 'tok-hash-1',
        family: 'fam-1',
        ipAddress: '203.0.113.5',
        userAgent: 'TestAgent/1.0',
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await auditService.record({
      organizationId: org.id,
      userId: owner.id,
      action: 'service.create',
      entityType: 'service',
      entityId: 'svc-1',
    });
    await auditService.record({
      organizationId: org.id,
      userId: owner.id,
      action: 'service.update',
      entityType: 'service',
      entityId: 'svc-1',
    });

    // Export user data
    const exportRes = await request(app)
      .get('/api/v1/auth/me/export')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(exportRes.body.export.profile.email).toBe('owner@enterprise.io');
    expect(exportRes.body.export.profile.passwordHash).toBeUndefined();
    expect(exportRes.body.export.profile.totpSecret).toBeUndefined();
    expect(exportRes.body.export.auditLogs.length).toBe(2);

    // Delete & pseudonymize user
    const delRes = await request(app)
      .delete('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(delRes.body.pseudonymousId).toMatch(/^anon_/);
    expect(delRes.body.auditChainPreserved).toBe(true);

    const updatedUser = await db.user.findUnique({ where: { id: owner.id } });
    expect(updatedUser.email).toContain('@deleted.apiwatch.local');
    expect(updatedUser.name).toContain('Deleted User');
    expect(updatedUser.totpEnabled).toBe(false);
    expect(updatedUser.totpSecret).toBeNull();

    const remainingSessions = await db.refreshToken.findMany({ where: { userId: owner.id } });
    expect(remainingSessions.length).toBe(0);

    // Audit chain MUST still validate!
    const chainResult = await auditService.verifyChain(org.id);
    expect(chainResult.valid).toBe(true);
    expect(chainResult.checkedCount).toBe(3); // 2 prior + user.pseudonymized
  });

  // =========================================================================
  // 4. RETENTION POLICIES, PLAN LIMITS, LEGAL HOLD, METERED RETENTION JOB
  // =========================================================================
  it('enforces plan limits on retention policies and pauses retention under legal hold', async () => {
    // Exceeding free plan limit (e.g. checkResultsDays = 30 > 7) must fail
    const invalidRes = await request(app)
      .put(`/api/v1/orgs/${org.id}/retention`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ checkResultsDays: 30 });
    expect(invalidRes.status).toBe(400);

    // Within free plan limits succeeds
    await request(app)
      .put(`/api/v1/orgs/${org.id}/retention`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ checkResultsDays: 5, logsDays: 3, spansDays: 2, notificationsDays: 7, auditDays: 14 })
      .expect(200);

    const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    const recentDate = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);

    // Seed old & recent records
    const oldCheck = await db.checkResult.create({
      data: { organizationId: org.id, serviceId: 's1', status: 'UP', createdAt: oldDate },
    });
    // Ensure mockDb createdAt reflects oldDate
    db._tenantStores.checkResults.get(oldCheck.id).createdAt = oldDate;

    await db.checkResult.create({
      data: { organizationId: org.id, serviceId: 's1', status: 'UP', createdAt: recentDate },
    });

    const runner = new RetentionJobRunner({ db });

    // Enable legal hold -> retention job must skip deletion
    await request(app)
      .put(`/api/v1/orgs/${org.id}/legal-hold`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: true, reason: 'Hold' })
      .expect(200);

    const holdRun = await runner.runForOrganization(org.id);
    expect(holdRun.status).toBe('SKIPPED_LEGAL_HOLD');
    expect(holdRun.totalDeleted).toBe(0);
    expect(db._tenantStores.checkResults.has(oldCheck.id)).toBe(true);

    // Lift legal hold -> retention job deletes expired records and meters run
    await request(app)
      .put(`/api/v1/orgs/${org.id}/legal-hold`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: false })
      .expect(200);

    const cleanRun = await runner.runForOrganization(org.id);
    expect(cleanRun.status).toBe('COMPLETED');
    expect(cleanRun.deletedCounts.checkResults).toBe(1);
    expect(cleanRun.totalDeleted).toBe(1);
    expect(cleanRun.durationMs).toBeGreaterThanOrEqual(1);
    expect(db._tenantStores.checkResults.has(oldCheck.id)).toBe(false);
  });

  // =========================================================================
  // 5. ACCESS SECURITY: 2FA POLICY, IP ALLOWLIST, SESSIONS, KEY ROTATION
  // =========================================================================
  it('enforces org 2FA policy and IP allowlist for both web users and API keys', async () => {
    const member = await db.user.create({
      data: {
        email: 'member@enterprise.io',
        passwordHash: 'hash',
        name: 'Member No 2FA',
        totpEnabled: false,
      },
    });
    await db.membership.create({
      data: { organizationId: org.id, userId: member.id, role: 'ADMIN' },
    });
    const memberToken = generateAccessToken(member);

    // Enable require2FA + IP allowlist
    await request(app)
      .put(`/api/v1/orgs/${org.id}/security-policy`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        require2FA: true,
        ipAllowlist: ['203.0.113.0/24'],
        apiKeyMaxAgeDays: 90,
      })
      .expect(200);

    // Member without 2FA (even from allowed IP) is blocked!
    const no2faRes = await request(app)
      .get(`/api/v1/orgs/${org.id}/members`)
      .set('Authorization', `Bearer ${memberToken}`)
      .set('X-Forwarded-For', '203.0.113.42');
    expect(no2faRes.status).toBe(403);
    expect(JSON.stringify(no2faRes.body)).toContain('two-factor authentication');

    // Owner with 2FA from disallowed IP is blocked!
    const badIpRes = await request(app)
      .get(`/api/v1/orgs/${org.id}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Forwarded-For', '198.51.100.99');
    expect(badIpRes.status).toBe(403);
    expect(JSON.stringify(badIpRes.body)).toContain('allowlist');

    // Owner with 2FA from allowed IP succeeds!
    const okRes = await request(app)
      .get(`/api/v1/orgs/${org.id}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Forwarded-For', '203.0.113.42');
    expect(okRes.status).toBe(200);

    // Create API key from allowed IP
    const keyRes = await request(app)
      .post(`/api/v1/orgs/${org.id}/api-keys`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Forwarded-For', '203.0.113.42')
      .send({ name: 'Prod Key', scopes: ['members:read'] })
      .expect(201);
    const { secretKey } = keyRes.body;
    expect(keyRes.body.apiKey.expiresAt).toBeDefined();

    // API key from disallowed IP is blocked!
    const apiBadIp = await request(app)
      .get(`/api/v1/orgs/${org.id}/members`)
      .set('X-API-Key', secretKey)
      .set('X-Forwarded-For', '198.51.100.77');
    expect(apiBadIp.status).toBe(403);

    // API key from allowed IP succeeds!
    const apiOk = await request(app)
      .get(`/api/v1/orgs/${org.id}/members`)
      .set('X-API-Key', secretKey)
      .set('X-Forwarded-For', '203.0.113.10');
    expect(apiOk.status).toBe(200);
  });

  it('supports session listing/revocation, suspicious login alerts, and password policy', async () => {
    // Weak password rejected on register
    const weakReg = await request(app).post('/api/v1/auth/register').send({
      email: 'weak@enterprise.io',
      password: 'weakpassword',
      name: 'Weak',
    });
    expect(weakReg.status).toBe(400);

    // Register strong user from IP1
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Forwarded-For', '203.0.113.1')
      .set('User-Agent', 'Chrome/120')
      .send({
        email: 'secuser@enterprise.io',
        password: 'StrongPassword123!',
        name: 'Sec User',
      })
      .expect(201);

    const userToken = reg.body.accessToken;

    // Login from IP1 (establishes baseline)
    await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '203.0.113.1')
      .set('User-Agent', 'Chrome/120')
      .send({ email: 'secuser@enterprise.io', password: 'StrongPassword123!' })
      .expect(200);

    // Login from new IP2 -> triggers suspicious login alert
    await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '198.51.100.55')
      .set('User-Agent', 'Chrome/120')
      .send({ email: 'secuser@enterprise.io', password: 'StrongPassword123!' })
      .expect(200);

    const secOrgId = reg.body.organization.id;
    const suspLogs = await db.auditLog.findMany({
      where: { organizationId: secOrgId, action: 'AUTH_SUSPICIOUS_LOGIN' },
    });
    expect(suspLogs.length).toBe(1);

    // List sessions & revoke one
    const sessRes = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
    expect(sessRes.body.sessions.length).toBeGreaterThanOrEqual(2);

    const sessionId = sessRes.body.sessions[0].id;
    await request(app)
      .delete(`/api/v1/auth/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
  });

  // =========================================================================
  // 6. INTEGRITY: AUDIT CHAIN TAMPER ALERT, SECRETS REPORT & SECURITY.TXT
  // =========================================================================
  it('detects audit chain tampering via AuditChainVerifier, generates secrets report, and serves security.txt', async () => {
    await auditService.record({
      organizationId: org.id,
      userId: owner.id,
      action: 'org.created',
      entityType: 'organization',
      entityId: org.id,
    });
    const entry2 = await auditService.record({
      organizationId: org.id,
      userId: owner.id,
      action: 'key.created',
      entityType: 'api_key',
      entityId: 'k1',
    });

    // Tamper with entry2 in DB
    const stored = db._auditLogs.get(entry2.id);
    stored.action = 'tampered.action';

    const alerts = [];
    const verifier = new AuditChainVerifier({
      db,
      auditService,
      onAlert: async (a) => alerts.push(a),
    });

    const verifyAllRes = await verifier.verifyAll();
    expect(verifyAllRes.allValid).toBe(false);
    expect(verifyAllRes.failedCount).toBe(1);
    expect(alerts.length).toBe(1);
    expect(alerts[0].type).toBe('AUDIT_CHAIN_TAMPER_DETECTED');

    // Secrets & key rotation status report
    const reportRes = await request(app)
      .get(`/api/v1/orgs/${org.id}/security/secrets-report`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(reportRes.body.report.organizationId).toBe(org.id);
    expect(reportRes.body.report.dekStatus).toBeDefined();

    // RFC 9116 security.txt
    const secTxt = await request(app).get('/.well-known/security.txt').expect(200);
    expect(secTxt.text).toContain('Contact: mailto:security@apiwatch.io');
  });
});
