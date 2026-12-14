import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  BadRequestError,
  createBrowserMonitorSchema,
  ForbiddenError,
  LocalDiskObjectStore,
  NotFoundError,
  SENSITIVE_SCREENSHOT_WARNING,
  testBrowserMonitorRunSchema,
  updateBrowserMonitorSchema,
} from '@apiwatch/shared';
import {
  assertBrowserMonitorOwnership,
  executeBrowserMonitorRun,
} from '../../../worker/src/browser/browser-processor.js';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { requireEntitlement } from '../middleware/entitlements.js';

/**
 * Creates the Express router for Synthetic Browser Monitors, runs, and signed artifact downloads.
 *
 * @param {object} [options]
 * @param {any} [options.db]
 * @param {LocalDiskObjectStore} [options.objectStore]
 */
export function createBrowserMonitorRouter({ db = prisma, objectStore = null } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });
  const store = objectStore || new LocalDiskObjectStore();

  router.use(requireAuth, resolveOrg);

  function getStore(req) {
    return req.app?.locals?.browserObjectStore || store;
  }

  function signArtifacts(artifacts = [], organizationId, activeStore) {
    return artifacts.map((art) => {
      const signed = activeStore.signDownloadUrl({
        artifactId: art.id,
        organizationId,
        expiresInSeconds: 900,
      });
      return {
        ...art,
        downloadUrl: signed.url,
        expiresAtUrl: signed.expiresAt,
      };
    });
  }

  /**
   * GET /api/v1/browser-monitors
   * Lists browser monitors for the active organization.
   */
  router.get('/', requirePermission('services:read'), async (req, res, next) => {
    try {
      const organizationId = req.organizationId;
      const monitors = await db.browserMonitor.findMany({
        where: { organizationId },
        include: { runs: true },
      });

      res.json({
        success: true,
        browserMonitors: monitors,
        total: monitors.length,
        sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/browser-monitors
   * Creates a declarative browser monitor after verifying target domain ownership and plan quota.
   */
  router.post(
    '/',
    requirePermission('services:create'),
    requireEntitlement('browserMonitors', { db }),
    async (req, res, next) => {
      try {
        const organizationId = req.organizationId;
        const validated = createBrowserMonitorSchema.parse(req.body);

        await assertBrowserMonitorOwnership(
          { organizationId, targetUrl: validated.targetUrl, steps: validated.steps },
          { db }
        );

        const monitor = await db.browserMonitor.create({
          data: {
            organizationId,
            ...validated,
          },
        });

        res.status(201).json({
          success: true,
          browserMonitor: monitor,
          sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  /**
   * POST /api/v1/browser-monitors/test-run
   * Executes an immediate ephemeral test run of declarative browser steps.
   */
  router.post(
    '/test-run',
    requirePermission('services:create'),
    requireEntitlement('browserRuns', { db }),
    async (req, res, next) => {
      try {
        const organizationId = req.organizationId;
        const validated = testBrowserMonitorRunSchema.parse(req.body);

        await assertBrowserMonitorOwnership(
          { organizationId, targetUrl: validated.targetUrl, steps: validated.steps },
          { db }
        );

        const ephemeralMonitor = {
          id: `test-bm-${Date.now()}`,
          isEphemeral: true,
          organizationId,
          name: 'Test Browser Run',
          targetUrl: validated.targetUrl,
          steps: validated.steps,
          variables: validated.variables || {},
          secretRefs: validated.secretRefs || [],
          limits: validated.limits,
          webVitalsBudget: validated.webVitalsBudget,
          screenshotOnSuccess: validated.screenshotOnSuccess,
          consecutiveFailures: 0,
          consecutiveSuccesses: 0,
          failureThreshold: 999,
          successThreshold: 999,
        };

        const activeStore = getStore(req);
        const outcome = await executeBrowserMonitorRun(ephemeralMonitor, {
          db,
          region: validated.region || 'us-east-1',
          objectStore: activeStore,
          probeClient: req.app?.locals?.browserProbeClient,
        });

        const stepResults = outcome.run?.id
          ? await db.browserStepResult.findMany({
              where: { runId: outcome.run.id, organizationId },
            })
          : [];

        res.json({
          success: outcome.isSuccess,
          run: outcome.run,
          stepResults,
          webVitals: outcome.webVitals,
          consoleErrors: outcome.consoleErrors,
          artifacts: signArtifacts(outcome.artifacts, organizationId, activeStore),
          egressAudit: outcome.egressAudit,
          sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  /**
   * GET /api/v1/browser-monitors/artifacts/:artifactId/download
   * Signed artifact download endpoint that ALWAYS enforces authentication, org membership,
   * and HMAC URL signature verification.
   */
  router.get(
    '/artifacts/:artifactId/download',
    requirePermission('services:read'),
    async (req, res, next) => {
      try {
        const organizationId = req.organizationId;
        const { artifactId } = req.params;
        const { expires, sig } = req.query;

        const artifact = await db.browserArtifact.findUnique({ where: { id: artifactId } });
        if (!artifact || artifact.organizationId !== organizationId) {
          throw new NotFoundError('Browser artifact not found');
        }

        const activeStore = getStore(req);
        const verification = activeStore.verifyDownloadSignature({
          artifactId,
          organizationId,
          expiresAt: expires,
          signature: sig,
        });
        if (!verification.valid) {
          throw new ForbiddenError(`Invalid or expired artifact signature: ${verification.reason}`);
        }

        if (artifact.expiresAt && new Date(artifact.expiresAt).getTime() <= Date.now()) {
          throw new NotFoundError('Browser artifact has expired');
        }

        const buffer = await activeStore.getObject(artifact.storageKey);
        if (!buffer) {
          throw new NotFoundError('Browser artifact file not found in storage');
        }

        res.setHeader('Content-Type', artifact.contentType || 'application/octet-stream');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        if (artifact.containsSensitiveWarning) {
          res.setHeader('X-Sensitive-Screenshot-Warning', SENSITIVE_SCREENSHOT_WARNING);
        }
        res.send(buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  /**
   * GET /api/v1/browser-monitors/:id
   * Retrieves a single browser monitor and its recent runs.
   */
  router.get('/:id', requirePermission('services:read'), async (req, res, next) => {
    try {
      const organizationId = req.organizationId;
      const monitor = await db.browserMonitor.findUnique({
        where: { id: req.params.id },
        include: { runs: true },
      });
      if (!monitor || monitor.organizationId !== organizationId) {
        throw new NotFoundError('Browser monitor not found');
      }

      res.json({
        success: true,
        browserMonitor: monitor,
        sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /api/v1/browser-monitors/:id
   * Updates a browser monitor, re-verifying domain ownership if URLs/steps changed.
   */
  router.patch('/:id', requirePermission('services:update'), async (req, res, next) => {
    try {
      const organizationId = req.organizationId;
      const existing = await db.browserMonitor.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Browser monitor not found');
      }

      const validated = updateBrowserMonitorSchema.parse(req.body);
      const nextTargetUrl = validated.targetUrl ?? existing.targetUrl;
      const nextSteps = validated.steps ?? existing.steps;

      if (validated.targetUrl !== undefined || validated.steps !== undefined) {
        await assertBrowserMonitorOwnership(
          { id: existing.id, organizationId, targetUrl: nextTargetUrl, steps: nextSteps },
          { db }
        );
      }

      const maxSteps = validated.limits?.maxSteps ?? existing.limits?.maxSteps ?? 20;
      if (Array.isArray(nextSteps) && nextSteps.length > maxSteps) {
        throw new BadRequestError(
          `Step count (${nextSteps.length}) exceeds maxSteps (${maxSteps})`
        );
      }

      const updated = await db.browserMonitor.update({
        where: { id: existing.id },
        data: validated,
      });

      res.json({
        success: true,
        browserMonitor: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /api/v1/browser-monitors/:id
   * Deletes a browser monitor.
   */
  router.delete('/:id', requirePermission('services:delete'), async (req, res, next) => {
    try {
      const organizationId = req.organizationId;
      const existing = await db.browserMonitor.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.organizationId !== organizationId) {
        throw new NotFoundError('Browser monitor not found');
      }

      await db.browserMonitor.delete({ where: { id: existing.id } });
      res.json({ success: true, deletedId: existing.id });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/browser-monitors/:id/run
   * Triggers an immediate run for an existing browser monitor.
   */
  router.post(
    '/:id/run',
    requirePermission('services:update'),
    requireEntitlement('browserRuns', { db }),
    async (req, res, next) => {
      try {
        const organizationId = req.organizationId;
        const monitor = await db.browserMonitor.findUnique({ where: { id: req.params.id } });
        if (!monitor || monitor.organizationId !== organizationId) {
          throw new NotFoundError('Browser monitor not found');
        }

        const activeStore = getStore(req);
        const outcome = await executeBrowserMonitorRun(monitor, {
          db,
          region:
            req.body?.region ||
            (Array.isArray(monitor.regions) && monitor.regions[0]) ||
            'us-east-1',
          objectStore: activeStore,
          probeClient: req.app?.locals?.browserProbeClient,
        });

        res.json({
          success: outcome.isSuccess,
          run: outcome.run,
          artifacts: signArtifacts(outcome.artifacts, organizationId, activeStore),
          incident: outcome.incident,
          sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  /**
   * GET /api/v1/browser-monitors/:id/runs
   * Lists execution runs for a browser monitor.
   */
  router.get('/:id/runs', requirePermission('services:read'), async (req, res, next) => {
    try {
      const organizationId = req.organizationId;
      const monitor = await db.browserMonitor.findUnique({ where: { id: req.params.id } });
      if (!monitor || monitor.organizationId !== organizationId) {
        throw new NotFoundError('Browser monitor not found');
      }

      const runs = await db.browserRun.findMany({
        where: { browserMonitorId: monitor.id, organizationId },
        take: Math.min(100, Number(req.query.limit || 25)),
      });

      res.json({
        success: true,
        runs,
        sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/browser-monitors/:id/runs/:runId
   * Retrieves full run details: step waterfall, signed artifacts, redacted HAR entries, console, Web Vitals.
   */
  router.get('/:id/runs/:runId', requirePermission('services:read'), async (req, res, next) => {
    try {
      const organizationId = req.organizationId;
      const run = await db.browserRun.findUnique({
        where: { id: req.params.runId },
        include: { stepResults: true, artifacts: true },
      });

      if (!run || run.organizationId !== organizationId || run.browserMonitorId !== req.params.id) {
        throw new NotFoundError('Browser run not found');
      }

      const activeStore = getStore(req);
      const signedArtifacts = signArtifacts(run.artifacts || [], organizationId, activeStore);

      // Parse redacted HAR entries if available for the network waterfall tab
      let harEntries = [];
      const harArt = (run.artifacts || []).find((a) => a.kind === 'HAR');
      if (harArt) {
        const harBuf = await activeStore.getObject(harArt.storageKey).catch(() => null);
        if (harBuf) {
          try {
            const parsed = JSON.parse(harBuf.toString('utf8'));
            harEntries = (parsed?.log?.entries || []).slice(0, 200).map((e) => ({
              method: e.request?.method || 'GET',
              url: e.request?.url || '',
              status: e.response?.status || 0,
              timeMs: Math.round(e.time || 0),
              sizeBytes: e.response?.content?.size || 0,
              mimeType: e.response?.content?.mimeType || '',
            }));
          } catch {
            // ignore malformed HAR
          }
        }
      }

      res.json({
        success: true,
        run: {
          ...run,
          artifacts: signedArtifacts,
        },
        harEntries,
        sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
