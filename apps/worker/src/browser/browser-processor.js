import {
  collectBrowserTargetUrls,
  DEFAULT_BROWSER_LIMITS,
  DomainNotVerifiedError,
  LocalDiskObjectStore,
  PlanLimitError,
  SENSITIVE_SCREENSHOT_WARNING,
} from '@apiwatch/shared';
import { DEFAULT_PLANS } from '@apiwatch/db';
import { postToInternalProbe } from '@apiwatch/ssrf-guard';
import { createVaultService } from '@apiwatch/vault';
import { checkServiceOwnership, extractDomain } from '../security/ownership.js';
import { calculateIncidentSeverity } from '../incidents/incident-engine.js';
import { logger } from '../logger.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ARTIFACT_MAX_BYTES = {
  SCREENSHOT: 5 * 1024 * 1024,
  TRACE: 20 * 1024 * 1024,
  HAR: 20 * 1024 * 1024,
};

// In-memory fallback concurrency counters when Redis is not passed
const memoryOrgConcurrency = new Map();
let memoryGlobalConcurrency = 0;

/**
 * Verifies that all target domains (monitor.targetUrl and any goto steps)
 * have a VERIFIED DomainVerification record for the organization.
 *
 * @param {object} monitor
 * @param {{ db: any }} context
 */
export async function assertBrowserMonitorOwnership(monitor, { db }) {
  const urls = collectBrowserTargetUrls(monitor.targetUrl, monitor.steps || []);
  for (const url of urls) {
    const { isVerified } = await checkServiceOwnership({
      service: { url, name: url },
      organizationId: monitor.organizationId,
      db,
    });
    if (!isVerified) {
      const domain = extractDomain(url);
      throw new DomainNotVerifiedError(
        `Browser monitor target domain "${domain}" is not verified for organization ${monitor.organizationId}. DNS TXT or file token verification is required.`,
        { domain, browserMonitorId: monitor.id }
      );
    }
  }
}

/**
 * Resolves and decrypts referenced OrgSecret values for a browser monitor.
 *
 * @param {object} monitor
 * @param {{ db: any, vault?: any }} context
 * @returns {Promise<Record<string, string>>}
 */
export async function resolveBrowserSecrets(monitor, { db, vault = null } = {}) {
  const refs = Array.isArray(monitor.secretRefs) ? monitor.secretRefs : [];
  if (refs.length === 0 || !db?.orgSecret) return {};

  const vaultSvc = vault || createVaultService({ db });
  const secrets = {};
  for (const name of refs) {
    if (!name || typeof name !== 'string') continue;
    const row = db.orgSecret.findUnique
      ? await db.orgSecret.findUnique({
          where: { organizationId_name: { organizationId: monitor.organizationId, name } },
        })
      : await db.orgSecret.findFirst({
          where: { organizationId: monitor.organizationId, name },
        });
    if (row?.encryptedValue) {
      secrets[name] = await vaultSvc.decrypt(monitor.organizationId, row.encryptedValue);
    }
  }
  return secrets;
}

/**
 * Resolves plan retention days and monthly browser run limits for an organization.
 */
async function resolveOrgBrowserPlan(organizationId, db) {
  const org = db?.organization?.findUnique
    ? await db.organization.findUnique({ where: { id: organizationId } })
    : null;
  const planCode = (org?.planCode || org?.plan || 'FREE').toUpperCase();
  let planRow = db?.plan?.findUnique
    ? await db.plan.findUnique({ where: { code: planCode } })
    : null;
  if (!planRow) {
    planRow = DEFAULT_PLANS.find((p) => p.code === planCode) || DEFAULT_PLANS[0];
  }

  let browserRunsPerMonth = Number(planRow.browserRunsPerMonth ?? 500);
  const retentionDays = Number(planRow.retentionDays?.browserArtifacts ?? 7);

  if (db?.orgEntitlementOverride?.findMany) {
    const overrides = await db.orgEntitlementOverride.findMany({ where: { organizationId } });
    const nowMs = Date.now();
    for (const ov of overrides) {
      if (ov.expiresAt && new Date(ov.expiresAt).getTime() <= nowMs) continue;
      if (ov.entitlementKey === 'browserRunsPerMonth') {
        browserRunsPerMonth = Number(ov.value);
      }
    }
  }

  return { planCode, browserRunsPerMonth, retentionDays };
}

/**
 * Checks whether the organization has remaining monthly browser run quota.
 */
export async function checkBrowserRunPlanLimit({ organizationId, db }) {
  const { planCode, browserRunsPerMonth } = await resolveOrgBrowserPlan(organizationId, db);
  if (!db?.usageDaily?.findMany) {
    return { allowed: true, used: 0, limit: browserRunsPerMonth, planCode };
  }

  const monthPrefix = new Date().toISOString().slice(0, 7); // YYYY-MM
  const rows = await db.usageDaily.findMany({
    where: {
      organizationId,
      date: { gte: `${monthPrefix}-01`, lte: `${monthPrefix}-31` },
    },
  });
  const used = rows.reduce((sum, r) => sum + Number(r.browserRuns || 0), 0);

  if (used >= browserRunsPerMonth) {
    throw new PlanLimitError(
      `Monthly browser run limit (${browserRunsPerMonth}) reached for plan ${planCode}`,
      { resource: 'browserRuns', used, limit: browserRunsPerMonth, planCode }
    );
  }
  return { allowed: true, used, limit: browserRunsPerMonth, planCode };
}

/**
 * Acquires per-org and global concurrency slots for browser execution.
 */
export async function acquireBrowserConcurrencySlot({
  organizationId,
  redis = null,
  maxPerOrg = Number(process.env.BROWSER_MAX_ORG_CONCURRENCY || 2),
  maxGlobal = Number(process.env.BROWSER_MAX_GLOBAL_CONCURRENCY || 5),
} = {}) {
  if (redis && typeof redis.incr === 'function' && (!redis.status || redis.status === 'ready')) {
    const orgKey = `apiwatch:browser:conc:org:${organizationId}`;
    const globalKey = 'apiwatch:browser:conc:global';
    const orgCount = await redis.incr(orgKey);
    await redis.expire(orgKey, 120);
    if (orgCount > maxPerOrg) {
      await redis.decr(orgKey);
      throw new Error(`Organization browser concurrency limit reached (${maxPerOrg})`);
    }
    const globalCount = await redis.incr(globalKey);
    await redis.expire(globalKey, 120);
    if (globalCount > maxGlobal) {
      await redis.decr(globalKey);
      await redis.decr(orgKey);
      throw new Error(`Global browser concurrency limit reached (${maxGlobal})`);
    }
    return async () => {
      await redis.decr(globalKey).catch(() => {});
      await redis.decr(orgKey).catch(() => {});
    };
  }

  const currentOrg = memoryOrgConcurrency.get(organizationId) || 0;
  if (currentOrg >= maxPerOrg) {
    throw new Error(`Organization browser concurrency limit reached (${maxPerOrg})`);
  }
  if (memoryGlobalConcurrency >= maxGlobal) {
    throw new Error(`Global browser concurrency limit reached (${maxGlobal})`);
  }
  memoryOrgConcurrency.set(organizationId, currentOrg + 1);
  memoryGlobalConcurrency += 1;

  let released = false;
  return async () => {
    if (released) return;
    released = true;
    memoryGlobalConcurrency = Math.max(0, memoryGlobalConcurrency - 1);
    const nextOrg = Math.max(0, (memoryOrgConcurrency.get(organizationId) || 1) - 1);
    if (nextOrg === 0) {
      memoryOrgConcurrency.delete(organizationId);
    } else {
      memoryOrgConcurrency.set(organizationId, nextOrg);
    }
  };
}

/**
 * Evaluates multi-region quorum for a browser monitor run.
 */
async function evaluateBrowserRegionQuorum(monitor, isCurrentSuccess, currentRegion, db) {
  const quorumCount = Math.max(1, Number(monitor.quorumCount || 1));
  const regions =
    Array.isArray(monitor.regions) && monitor.regions.length > 0 ? monitor.regions : ['us-east-1'];

  if (regions.length <= 1 || quorumCount <= 1 || isCurrentSuccess) {
    return {
      quorumMet: !isCurrentSuccess,
      failingRegions: isCurrentSuccess ? [] : [currentRegion],
    };
  }

  const windowMs = Math.max((monitor.interval || 300) * 2000, 120_000);
  const recentRuns = await db.browserRun.findMany({
    where: {
      browserMonitorId: monitor.id,
      organizationId: monitor.organizationId,
      createdAt: { gte: new Date(Date.now() - windowMs) },
    },
    take: 25,
  });

  const failingSet = new Set([currentRegion]);
  const seenRegions = new Set([currentRegion]);
  for (const r of recentRuns) {
    const reg = r.region || 'us-east-1';
    if (seenRegions.has(reg)) continue;
    seenRegions.add(reg);
    if (r.status !== 'SUCCESS') {
      failingSet.add(reg);
    }
  }

  const failingRegions = [...failingSet];
  return {
    quorumMet: failingRegions.length >= quorumCount,
    failingRegions,
  };
}

/**
 * Executes a scheduled or manual BrowserMonitor run, stores artifacts,
 * evaluates quorum/hysteresis, and opens/resolves incidents.
 */
export async function executeBrowserMonitorRun(
  monitor,
  {
    db,
    vault = null,
    redis = null,
    region = process.env.WORKER_REGION || 'us-east-1',
    objectStore = new LocalDiskObjectStore(),
    probeClient = null,
    maxOrgConcurrency,
    maxGlobalConcurrency,
  } = {}
) {
  const organizationId = monitor.organizationId;

  // 1. Domain ownership verification
  await assertBrowserMonitorOwnership(monitor, { db });

  // 2. Plan monthly run limit check
  await checkBrowserRunPlanLimit({ organizationId, db });

  // 3. Per-org and global concurrency caps
  const releaseSlot = await acquireBrowserConcurrencySlot({
    organizationId,
    redis,
    maxPerOrg: maxOrgConcurrency,
    maxGlobal: maxGlobalConcurrency,
  });

  const run = await db.browserRun.create({
    data: {
      organizationId,
      browserMonitorId: monitor.id,
      region,
      status: 'RUNNING',
      startedAt: new Date(),
    },
  });

  let probeResult;
  try {
    const secrets = await resolveBrowserSecrets(monitor, { db, vault });
    const limits = { ...DEFAULT_BROWSER_LIMITS, ...(monitor.limits || {}) };
    const probePayload = {
      targetUrl: monitor.targetUrl,
      steps: monitor.steps,
      variables: monitor.variables || {},
      secrets,
      limits,
      screenshotOnSuccess: Boolean(monitor.screenshotOnSuccess),
      viewport: monitor.viewport || undefined,
    };

    if (typeof probeClient === 'function') {
      probeResult = await probeClient(probePayload);
    } else {
      const probeUrl = process.env.BROWSER_PROBE_URL || 'http://127.0.0.1:4100/run';
      const token = process.env.BROWSER_PROBE_TOKEN || 'apiwatch-dev-browser-probe-token';
      const res = await postToInternalProbe(probeUrl, probePayload, {
        token,
        timeoutMs: limits.maxDurationMs + 10_000,
      });
      if (res.status >= 400 || !res.body?.result) {
        throw new Error(res.body?.error || `Browser probe returned HTTP ${res.status}`);
      }
      probeResult = res.body.result;
    }
  } finally {
    await releaseSlot();
  }

  // 4. Store artifacts behind LocalDiskObjectStore with plan-based retention & size caps
  const { retentionDays } = await resolveOrgBrowserPlan(organizationId, db);
  const expiresAt = new Date(Date.now() + retentionDays * MS_PER_DAY);
  const createdArtifacts = [];

  async function persistArtifact({ kind, stepIndex = null, ext, contentType, buffer }) {
    if (!buffer || buffer.length === 0) return null;
    const key = `${organizationId}/${monitor.id}/${run.id}/${kind.toLowerCase()}${stepIndex !== null ? `-step-${stepIndex}` : ''}.${ext}`;
    const stored = await objectStore.putObject(key, buffer, {
      maxBytes: ARTIFACT_MAX_BYTES[kind] || 20 * 1024 * 1024,
    });
    const artifact = await db.browserArtifact.create({
      data: {
        organizationId,
        browserMonitorId: monitor.id,
        runId: run.id,
        kind,
        stepIndex,
        storageKey: stored.key,
        contentType,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        containsSensitiveWarning: true,
        expiresAt,
      },
    });
    createdArtifacts.push(artifact);
    return artifact;
  }

  let primaryScreenshotArtifact = null;
  for (const step of probeResult.stepResults || []) {
    let screenshotArtifactId = null;
    if (step.screenshotBase64) {
      const art = await persistArtifact({
        kind: 'SCREENSHOT',
        stepIndex: step.stepIndex,
        ext: 'png',
        contentType: 'image/png',
        buffer: Buffer.from(step.screenshotBase64, 'base64'),
      });
      if (art) {
        screenshotArtifactId = art.id;
        if (!step.isSuccess || !primaryScreenshotArtifact) {
          primaryScreenshotArtifact = art;
        }
      }
    }

    await db.browserStepResult.create({
      data: {
        organizationId,
        runId: run.id,
        stepIndex: step.stepIndex,
        stepName: step.stepName,
        action: step.action,
        selector: step.selector ?? null,
        expectedText: step.expectedText ?? null,
        actualText: step.actualText ?? null,
        durationMs: step.durationMs ?? 0,
        isSuccess: Boolean(step.isSuccess),
        errorMessage: step.errorMessage ?? null,
        screenshotArtifactId,
      },
    });
  }

  if (probeResult.traceBase64) {
    await persistArtifact({
      kind: 'TRACE',
      ext: 'zip',
      contentType: 'application/zip',
      buffer: Buffer.from(probeResult.traceBase64, 'base64'),
    }).catch((err) => logger.warn({ err: err.message }, 'Failed to persist browser trace'));
  }

  if (probeResult.harBase64) {
    await persistArtifact({
      kind: 'HAR',
      ext: 'har',
      contentType: 'application/json',
      buffer: Buffer.from(probeResult.harBase64, 'base64'),
    }).catch((err) => logger.warn({ err: err.message }, 'Failed to persist browser HAR'));
  }

  // 5. Finalize BrowserRun
  const isSuccess = Boolean(probeResult.isSuccess);
  const updatedRun = await db.browserRun.update({
    where: { id: run.id },
    data: {
      status: probeResult.status || (isSuccess ? 'SUCCESS' : 'FAILED'),
      failingStep: probeResult.failingStep ?? null,
      failingStepName: probeResult.failingStepName ?? null,
      errorMessage: probeResult.errorMessage ?? null,
      totalDurationMs: probeResult.totalDurationMs ?? 0,
      navigationsCount: probeResult.navigationsCount ?? 0,
      requestsCount: probeResult.requestsCount ?? 0,
      webVitals: probeResult.webVitals || null,
      consoleErrors: probeResult.consoleErrors || [],
      completedAt: new Date(),
    },
  });

  // 6. Meter browserRuns in UsageDaily
  if (db?.usageDaily?.upsert) {
    const today = new Date().toISOString().slice(0, 10);
    await db.usageDaily
      .upsert({
        where: { organizationId_date: { organizationId, date: today } },
        create: { organizationId, date: today, browserRuns: 1 },
        update: { browserRuns: { increment: 1 } },
      })
      .catch(() => {});
  }

  // 7. Quorum, hysteresis, and incident lifecycle
  let incident = null;
  let consecutiveFailures = monitor.consecutiveFailures || 0;
  let consecutiveSuccesses = monitor.consecutiveSuccesses || 0;

  if (!isSuccess) {
    const { quorumMet, failingRegions } = await evaluateBrowserRegionQuorum(
      monitor,
      false,
      region,
      db
    );
    if (quorumMet) {
      consecutiveFailures += 1;
      consecutiveSuccesses = 0;
    }

    if (quorumMet && consecutiveFailures >= (monitor.failureThreshold || 3)) {
      const signedShot = primaryScreenshotArtifact
        ? objectStore.signDownloadUrl({
            artifactId: primaryScreenshotArtifact.id,
            organizationId,
            expiresInSeconds: 3600,
          })
        : null;

      const existingIncident = await db.incident.findFirst({
        where: {
          browserMonitorId: monitor.id,
          status: { notIn: ['RESOLVED'] },
        },
      });

      if (existingIncident) {
        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: existingIncident.id,
            type: 'CHECK_FAILED',
            description: `Browser monitor "${monitor.name}" failed again at step ${probeResult.failingStep} (${probeResult.failingStepName}): ${probeResult.errorMessage}`,
            metadata: {
              runId: run.id,
              failingStep: probeResult.failingStep,
              failingStepName: probeResult.failingStepName,
              screenshotArtifactId: primaryScreenshotArtifact?.id || null,
              screenshotUrl: signedShot?.url || null,
              region,
              failingRegions,
            },
          },
        });
        incident = existingIncident;
      } else {
        const severity = calculateIncidentSeverity(monitor.criticality || 'HIGH');
        const title = `Browser Monitor Outage: ${monitor.name} failed at step ${probeResult.failingStep} (${probeResult.failingStepName})`;
        const summary = [
          `Browser monitor "${monitor.name}" failed at step ${probeResult.failingStep} ("${probeResult.failingStepName}").`,
          `Error: ${probeResult.errorMessage || 'Step assertion failed'}.`,
          signedShot ? `Failure screenshot: ${signedShot.url}` : null,
          `Note: ${SENSITIVE_SCREENSHOT_WARNING}`,
        ]
          .filter(Boolean)
          .join(' ');

        incident = await db.incident.create({
          data: {
            organizationId,
            browserMonitorId: monitor.id,
            status: 'DETECTED',
            severity,
            title,
            summary,
            detectedAt: new Date(),
            startedAt: new Date(),
            metadata: {
              browserMonitorId: monitor.id,
              runId: run.id,
              failingStep: probeResult.failingStep,
              failingStepName: probeResult.failingStepName,
              failureReason: probeResult.errorMessage,
              screenshotArtifactId: primaryScreenshotArtifact?.id || null,
              screenshotUrl: signedShot?.url || null,
              sensitiveScreenshotWarning: SENSITIVE_SCREENSHOT_WARNING,
              region,
              failingRegions,
            },
          },
        });

        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: incident.id,
            type: 'STATUS_CHANGE',
            toStatus: 'DETECTED',
            description: `Incident opened: Browser monitor failed at step ${probeResult.failingStep} (${probeResult.failingStepName})`,
          },
        });

        if (signedShot && db.incidentLink?.create) {
          await db.incidentLink
            .create({
              data: {
                organizationId,
                incidentId: incident.id,
                title: `Failure Screenshot (Step ${probeResult.failingStep}: ${probeResult.failingStepName})`,
                url: signedShot.url,
                type: 'SCREENSHOT',
              },
            })
            .catch(() => {});
        }
      }
    }
  } else {
    consecutiveSuccesses += 1;
    consecutiveFailures = 0;

    if (consecutiveSuccesses >= (monitor.successThreshold || 2)) {
      const activeIncident = await db.incident.findFirst({
        where: {
          browserMonitorId: monitor.id,
          status: { notIn: ['RESOLVED'] },
        },
      });
      if (activeIncident) {
        incident = await db.incident.update({
          where: { id: activeIncident.id },
          data: { status: 'RESOLVED', resolvedAt: new Date() },
        });
        await db.incidentEvent.create({
          data: {
            organizationId,
            incidentId: activeIncident.id,
            type: 'STATUS_CHANGE',
            fromStatus: activeIncident.status,
            toStatus: 'RESOLVED',
            description: `Browser monitor "${monitor.name}" recovered after ${consecutiveSuccesses} consecutive successful runs.`,
          },
        });
      }
    }
  }

  if (monitor.id && !monitor.isEphemeral) {
    await db.browserMonitor
      .update({
        where: { id: monitor.id },
        data: {
          consecutiveFailures,
          consecutiveSuccesses,
          lastRunAt: new Date(),
          status: consecutiveFailures >= (monitor.failureThreshold || 3) ? 'DOWN' : 'ACTIVE',
        },
      })
      .catch(() => {});
  }

  return {
    run: updatedRun,
    isSuccess,
    failingStep: probeResult.failingStep,
    failingStepName: probeResult.failingStepName,
    errorMessage: probeResult.errorMessage,
    webVitals: probeResult.webVitals,
    consoleErrors: probeResult.consoleErrors,
    artifacts: createdArtifacts,
    primaryScreenshotArtifact,
    egressAudit: probeResult.egressAudit,
    incident,
    sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
  };
}

/**
 * Deletes expired browser artifacts from both LocalDiskObjectStore and DB.
 * @param {{ db: any, objectStore?: LocalDiskObjectStore, now?: Date }} options
 */
export async function purgeExpiredBrowserArtifacts({
  db,
  objectStore = new LocalDiskObjectStore(),
  now = new Date(),
} = {}) {
  if (!db?.browserArtifact?.findMany) return { deletedCount: 0 };
  const expired = await db.browserArtifact.findMany({
    where: { expiresAt: { lt: now } },
  });
  let deletedCount = 0;
  for (const art of expired) {
    if (art.storageKey) {
      await objectStore.deleteObject(art.storageKey).catch(() => {});
    }
    await db.browserArtifact.delete({ where: { id: art.id } }).catch(() => {});
    deletedCount += 1;
  }
  return { deletedCount };
}
