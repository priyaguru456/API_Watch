import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { describe, it, expect, afterEach } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import { LocalDiskObjectStore, DomainNotVerifiedError, PlanLimitError } from '@apiwatch/shared';
import {
  executeBrowserMonitorRun,
  acquireBrowserConcurrencySlot,
  purgeExpiredBrowserArtifacts,
} from '../browser/browser-processor.js';

describe('Worker Browser Monitor Processor', () => {
  const tempDirs = [];

  afterEach(async () => {
    for (const d of tempDirs.splice(0)) {
      await fs.rm(d, { recursive: true, force: true });
    }
  });

  async function setupOrgAndDomain(db, { planCode = 'FREE', verified = true } = {}) {
    const org = await db.organization.create({
      data: { name: 'Acme Corp', slug: `acme-${Date.now()}`, planCode },
    });
    if (verified) {
      await db.domainVerification.create({
        data: {
          organizationId: org.id,
          domain: 'app.acme.test',
          verificationMethod: 'DNS_TXT',
          verificationToken: 'tok-123',
          status: 'VERIFIED',
        },
      });
    }
    return org;
  }

  it('rejects unverified target domains with DomainNotVerifiedError', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const org = await setupOrgAndDomain(db, { verified: false });
    const monitor = await db.browserMonitor.create({
      data: {
        organizationId: org.id,
        name: 'Unverified Flow',
        targetUrl: 'https://evil.example.com/login',
        steps: [{ action: 'goto', url: 'https://evil.example.com/login' }],
      },
    });

    await expect(
      executeBrowserMonitorRun(monitor, { db, probeClient: async () => ({ isSuccess: true }) })
    ).rejects.toThrow(DomainNotVerifiedError);
  });

  it('resolves vault secrets, stores artifacts, and opens an incident naming the failing step with screenshot', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const org = await setupOrgAndDomain(db, { verified: true });
    const vault = createVaultService({ db });

    const encryptedValue = await vault.encrypt(org.id, 'super-secret-pw');
    await db.orgSecret.create({
      data: {
        organizationId: org.id,
        name: 'LOGIN_PASSWORD',
        encryptedValue,
      },
    });

    const monitor = await db.browserMonitor.create({
      data: {
        organizationId: org.id,
        name: 'Login Journey',
        targetUrl: 'https://app.acme.test/login',
        failureThreshold: 1,
        secretRefs: ['LOGIN_PASSWORD'],
        steps: [
          { action: 'goto', url: 'https://app.acme.test/login', name: 'Open login' },
          {
            action: 'fill',
            selector: '#pw',
            value: '{{secret.LOGIN_PASSWORD}}',
            name: 'Fill password',
          },
          {
            action: 'expectText',
            selector: '.welcome',
            expectedText: 'Welcome',
            name: 'Verify dashboard',
          },
        ],
      },
    });

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apiwatch-art-'));
    tempDirs.push(dir);
    const objectStore = new LocalDiskObjectStore({ rootDir: dir, signingSecret: 'test-secret' });

    let receivedSecrets = null;
    const result = await executeBrowserMonitorRun(monitor, {
      db,
      vault,
      objectStore,
      probeClient: async (payload) => {
        receivedSecrets = payload.secrets;
        return {
          status: 'FAILED',
          isSuccess: false,
          failingStep: 3,
          failingStepName: 'Verify dashboard',
          errorMessage: 'Expected ".welcome" to contain "Welcome"',
          totalDurationMs: 1200,
          navigationsCount: 1,
          requestsCount: 4,
          webVitals: { lcpMs: 900, cls: 0.01, inpMs: 25, ttfbMs: 120 },
          consoleErrors: [],
          stepResults: [
            {
              stepIndex: 1,
              stepName: 'Open login',
              action: 'goto',
              durationMs: 400,
              isSuccess: true,
            },
            {
              stepIndex: 2,
              stepName: 'Fill password',
              action: 'fill',
              durationMs: 100,
              isSuccess: true,
            },
            {
              stepIndex: 3,
              stepName: 'Verify dashboard',
              action: 'expectText',
              selector: '.welcome',
              expectedText: 'Welcome',
              durationMs: 700,
              isSuccess: false,
              errorMessage: 'Expected ".welcome" to contain "Welcome"',
              screenshotBase64: Buffer.from('fake-png-bytes').toString('base64'),
            },
          ],
          traceBase64: Buffer.from('fake-trace-zip').toString('base64'),
          harBase64: Buffer.from(JSON.stringify({ log: { entries: [] } })).toString('base64'),
        };
      },
    });

    expect(receivedSecrets).toEqual({ LOGIN_PASSWORD: 'super-secret-pw' });
    expect(result.isSuccess).toBe(false);
    expect(result.incident).toBeTruthy();
    expect(result.incident.title).toContain('step 3');
    expect(result.incident.title).toContain('Verify dashboard');
    expect(result.incident.metadata.screenshotArtifactId).toBe(result.primaryScreenshotArtifact.id);
    expect(result.incident.metadata.screenshotUrl).toContain(
      `/api/v1/browser-monitors/artifacts/${result.primaryScreenshotArtifact.id}/download`
    );
    expect(result.incident.summary).toContain('Screenshots may contain sensitive content');

    const storedShot = await objectStore.getObject(result.primaryScreenshotArtifact.storageKey);
    expect(storedShot.toString('utf8')).toBe('fake-png-bytes');
  });

  it('enforces per-org and global concurrency caps', async () => {
    const release1 = await acquireBrowserConcurrencySlot({
      organizationId: 'org-conc-1',
      maxPerOrg: 1,
      maxGlobal: 2,
    });
    await expect(
      acquireBrowserConcurrencySlot({
        organizationId: 'org-conc-1',
        maxPerOrg: 1,
        maxGlobal: 2,
      })
    ).rejects.toThrow(/Organization browser concurrency limit/);

    const release2 = await acquireBrowserConcurrencySlot({
      organizationId: 'org-conc-2',
      maxPerOrg: 1,
      maxGlobal: 2,
    });
    await expect(
      acquireBrowserConcurrencySlot({
        organizationId: 'org-conc-3',
        maxPerOrg: 1,
        maxGlobal: 2,
      })
    ).rejects.toThrow(/Global browser concurrency limit/);

    await release1();
    await release2();
  });

  it('enforces monthly plan browser run limit', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const org = await setupOrgAndDomain(db, { planCode: 'FREE', verified: true });
    const today = new Date().toISOString().slice(0, 10);
    await db.usageDaily.upsert({
      where: { organizationId_date: { organizationId: org.id, date: today } },
      create: { organizationId: org.id, date: today, browserRuns: 500 },
      update: { browserRuns: 500 },
    });

    const monitor = await db.browserMonitor.create({
      data: {
        organizationId: org.id,
        name: 'Quota Check',
        targetUrl: 'https://app.acme.test/',
        steps: [{ action: 'goto', url: 'https://app.acme.test/' }],
      },
    });

    await expect(
      executeBrowserMonitorRun(monitor, { db, probeClient: async () => ({ isSuccess: true }) })
    ).rejects.toThrow(PlanLimitError);
  });

  it('purges expired browser artifacts from disk and DB', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const org = await setupOrgAndDomain(db, { verified: true });
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apiwatch-ret-'));
    tempDirs.push(dir);
    const objectStore = new LocalDiskObjectStore({ rootDir: dir });

    const stored = await objectStore.putObject(`${org.id}/m1/r1/shot.png`, Buffer.from('old-png'));
    await db.browserArtifact.create({
      data: {
        organizationId: org.id,
        browserMonitorId: 'm1',
        runId: 'r1',
        kind: 'SCREENSHOT',
        storageKey: stored.key,
        contentType: 'image/png',
        sizeBytes: stored.sizeBytes,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const res = await purgeExpiredBrowserArtifacts({ db, objectStore });
    expect(res.deletedCount).toBe(1);
    expect(await objectStore.getObject(stored.key)).toBeNull();
  });
});
