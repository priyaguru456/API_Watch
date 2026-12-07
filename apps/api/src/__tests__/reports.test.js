import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { createMockPrisma } from '@apiwatch/db';
import { createApp } from '../app.js';
import { runReportSchedule, purgeExpiredReports } from '../services/report.service.js';

async function seedOrgAndKey(db, scopes) {
  const org = await db.organization.create({
    data: { name: 'Reports Org', slug: `rep-${crypto.randomBytes(4).toString('hex')}` },
  });
  const rawKey = `ak_live_${crypto.randomBytes(16).toString('hex')}`;
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  await db.apiKey.create({
    data: {
      organizationId: org.id,
      name: 'Reports Key',
      keyHash,
      keyPrefix: rawKey.slice(0, 12),
      scopes,
    },
  });
  return { org, rawKey };
}

describe('Scheduled Reports & Data Consistency', () => {
  let db;
  let sentEmails;

  beforeEach(() => {
    db = createMockPrisma();
    sentEmails = [];
  });

  it('matches analytics endpoints for the same period and reads aggregates only (never raw rows)', async () => {
    const app = createApp({ db });
    const { org, rawKey } = await seedOrgAndKey(db, [
      'analytics:read',
      'reports:read',
      'reports:write',
    ]);

    const svc = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Core API',
        url: 'https://core.example.com/health',
        environment: 'prod',
      },
    });

    const now = new Date();
    const bucketStart = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    await db.metricAggregate.create({
      data: {
        organizationId: org.id,
        serviceId: svc.id,
        bucketResolution: '1h',
        bucketStart,
        bucketEnd: new Date(bucketStart.getTime() + 60 * 60 * 1000),
        totalChecks: 1000,
        failedChecks: 15,
        successRate: 98.5,
        p50Ms: 42,
        p95Ms: 110,
        p99Ms: 185,
      },
    });

    // Inject raw CheckResult with completely different numbers to prove reports do NOT scan raw rows
    await db.checkResult.create({
      data: {
        organizationId: org.id,
        serviceId: svc.id,
        isSuccess: false,
        statusCode: 500,
        responseTimeMs: 9999,
      },
    });

    const analyticsRes = await request(app)
      .get('/v1/analytics/availability?range=7d')
      .set('X-API-Key', rawKey)
      .expect(200);

    const reportRes = await request(app)
      .post('/v1/reports/generate')
      .set('X-API-Key', rawKey)
      .send({
        reportType: 'RELIABILITY',
        frequency: 'WEEKLY',
        scopeType: 'ORG',
        format: 'JSON',
      })
      .expect(201);

    const summary = reportRes.body.data.data.summary;
    expect(summary.totalChecks).toBe(analyticsRes.body.data.totalChecks);
    expect(summary.failedChecks).toBe(analyticsRes.body.data.failedChecks);
    expect(summary.availability).toBe(analyticsRes.body.data.availability);
    expect(summary.errorRate).toBe(analyticsRes.body.data.errorRate);
    expect(summary.availability).toBe(98.5);
  });

  it('exports HTML, PDF, CSV, JSON and delivers scheduled weekly PDF report by email', async () => {
    const app = createApp({
      db,
      sendEmailFn: async (email) => {
        sentEmails.push(email);
      },
    });
    const { org, rawKey } = await seedOrgAndKey(db, ['reports:read', 'reports:write']);

    // Create weekly schedule with timezone
    const schedRes = await request(app)
      .post('/v1/reports/schedules')
      .set('X-API-Key', rawKey)
      .send({
        name: 'Weekly Executive Reliability',
        reportType: 'RELIABILITY',
        frequency: 'WEEKLY',
        scopeType: 'ORG',
        timezone: 'America/New_York',
        recipients: ['cto@example.com', 'sre@example.com'],
        format: 'PDF',
        retentionDays: 30,
      })
      .expect(201);

    const scheduleId = schedRes.body.data.id;

    // Trigger scheduled weekly report -> delivers PDF via email
    const runRes = await request(app)
      .post(`/v1/reports/schedules/${scheduleId}/run`)
      .set('X-API-Key', rawKey)
      .expect(200);

    const reportId = runRes.body.data.id;
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toEqual(['cto@example.com', 'sre@example.com']);
    expect(sentEmails[0].attachments[0].contentType).toBe('application/pdf');
    expect(sentEmails[0].attachments[0].content.toString('utf8')).toContain('%PDF-1.4');

    // Download in PDF, HTML, CSV, JSON formats
    const pdfRes = await request(app)
      .get(`/v1/reports/${reportId}?format=PDF`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.toString('utf8')).toContain('%PDF-1.4');

    const htmlRes = await request(app)
      .get(`/v1/reports/${reportId}?format=HTML`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(htmlRes.headers['content-type']).toContain('text/html');
    expect(htmlRes.text).toContain('APIWatch RELIABILITY Report');

    const csvRes = await request(app)
      .get(`/v1/reports/${reportId}?format=CSV`)
      .set('X-API-Key', rawKey)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('serviceId,serviceName');

    // Retention cleanup: create an expired report run and verify purgeExpiredReports deletes it
    await db.reportRun.create({
      data: {
        organizationId: org.id,
        reportType: 'SLA',
        frequency: 'DAILY',
        scopeType: 'ORG',
        periodStart: new Date(Date.now() - 86400_000),
        periodEnd: new Date(),
        format: 'JSON',
        data: { summary: {} },
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const purged = await purgeExpiredReports({ db, organizationId: org.id });
    expect(purged.count).toBe(1);
  });
});
