import { PassThrough } from 'node:stream';
import pino from 'pino';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import { createApp } from '../app.js';
import { AuditService } from '../services/audit.service.js';
import { OrgExportService } from '../services/org-export.service.js';

const CANARY_SECRET = 'sk_canary_9f8e7d6c5b4a3210fedcba9876543210';
const CANARY_PASSWORD = 'CanaryPassword!9f8e7d6c5b4a';

describe('Secret Leak Prevention (Logs, Responses, Audit Rows, Exports)', () => {
  it('never leaks seeded canary secrets in logs, HTTP responses, audit rows, or exports', async () => {
    const db = createMockPrisma();
    const vault = createVaultService({ db });

    // Capture all Pino log lines into memory
    const logChunks = [];
    const logStream = new PassThrough();
    logStream.on('data', (chunk) => logChunks.push(chunk.toString('utf8')));
    const testLogger = pino({ level: 'trace' }, logStream);

    const auditService = new AuditService({ db });
    const app = createApp({ db, vault, logger: testLogger, auditService });

    // 1. Register user with CANARY_PASSWORD
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${CANARY_SECRET}`)
      .send({
        email: 'canary-owner@example.com',
        password: CANARY_PASSWORD,
        name: 'Canary Owner',
      })
      .expect(201);

    const token = regRes.body.accessToken;
    const orgId = regRes.body.organization.id;
    const userId = regRes.body.user.id;

    // 2. Create a service with CANARY_SECRET in headers
    const createSvcRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .send({
        name: 'Canary Service',
        url: 'https://example.com/health',
        method: 'GET',
        headers: {
          Authorization: `Bearer ${CANARY_SECRET}`,
          'X-Api-Key': CANARY_SECRET,
        },
      })
      .expect(201);

    const serviceId = createSvcRes.body.service.id;
    expect(JSON.stringify(createSvcRes.body)).not.toContain(CANARY_SECRET);

    // 3. Fetch service details & list -> secret must not appear in responses
    const getSvcRes = await request(app)
      .get(`/api/v1/services/${serviceId}`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    expect(JSON.stringify(getSvcRes.body)).not.toContain(CANARY_SECRET);

    const listSvcRes = await request(app)
      .get('/api/v1/services')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    expect(JSON.stringify(listSvcRes.body)).not.toContain(CANARY_SECRET);

    // 4. Write an audit row with CANARY_SECRET in metadata/changes -> must be redacted
    await auditService.record({
      organizationId: orgId,
      actor: { id: userId, email: 'canary-owner@example.com' },
      action: 'SERVICE_SECRET_TEST',
      resourceType: 'Service',
      resourceId: serviceId,
      changes: {
        apiKey: CANARY_SECRET,
        password: CANARY_PASSWORD,
        headers: { Authorization: `Bearer ${CANARY_SECRET}` },
      },
      metadata: {
        token: CANARY_SECRET,
        secret: CANARY_SECRET,
      },
    });

    const auditRows = await db.auditLog.findMany({ where: { organizationId: orgId } });
    const serializedAudit = JSON.stringify(auditRows);
    expect(serializedAudit).not.toContain(CANARY_SECRET);
    expect(serializedAudit).not.toContain(CANARY_PASSWORD);

    const auditRes = await request(app)
      .get(`/api/v1/orgs/${orgId}/audit-logs`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .expect(200);
    expect(JSON.stringify(auditRes.body)).not.toContain(CANARY_SECRET);
    expect(JSON.stringify(auditRes.body)).not.toContain(CANARY_PASSWORD);

    // 5. User privacy export & Organization export -> must not contain CANARY_SECRET or CANARY_PASSWORD
    const userExportRes = await request(app)
      .get('/api/v1/auth/me/export')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(JSON.stringify(userExportRes.body)).not.toContain(CANARY_SECRET);
    expect(JSON.stringify(userExportRes.body)).not.toContain(CANARY_PASSWORD);

    const orgExportService = new OrgExportService({ db, auditService });
    const exportJob = await orgExportService.requestExport({
      organizationId: orgId,
      requestedById: userId,
      runAsync: false,
    });
    const archiveBuf = orgExportService.archiveStore.get(exportJob.id);
    if (archiveBuf) {
      expect(archiveBuf.toString('utf8')).not.toContain(CANARY_SECRET);
      expect(archiveBuf.toString('utf8')).not.toContain(CANARY_PASSWORD);
    }

    // 6. Logs -> flush stream and verify neither CANARY_SECRET nor CANARY_PASSWORD leaked
    await new Promise((resolve) => setTimeout(resolve, 25));
    const allLogs = logChunks.join('');
    expect(allLogs.length).toBeGreaterThan(0);
    expect(allLogs).not.toContain(CANARY_SECRET);
    expect(allLogs).not.toContain(CANARY_PASSWORD);
  });
});
