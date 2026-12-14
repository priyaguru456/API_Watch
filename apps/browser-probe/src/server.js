import crypto from 'node:crypto';
import express from 'express';
import { runDeclarativeBrowserJourney } from './runner.js';

function getProbeToken() {
  const token = process.env.BROWSER_PROBE_TOKEN;
  if (token) return token;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('BROWSER_PROBE_TOKEN must be set in production');
  }
  return 'apiwatch-dev-browser-probe-token';
}

function timingSafeMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Creates the isolated browser-probe Express app.
 * Note: This service has NO database and NO Redis access.
 *
 * @param {object} [options]
 * @param {number} [options.maxGlobalConcurrency]
 * @param {boolean} [options.allowLoopbackInTest]
 * @param {(hostname: string) => Promise<Array<{ address: string }>>} [options.lookup]
 */
export function createBrowserProbeApp(options = {}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const maxGlobalConcurrency = Math.max(
    1,
    Number(options.maxGlobalConcurrency || process.env.BROWSER_MAX_GLOBAL_CONCURRENCY || 5)
  );
  let activeRuns = 0;

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'browser-probe',
      activeRuns,
      maxGlobalConcurrency,
    });
  });

  app.post('/run', async (req, res) => {
    const expectedToken = getProbeToken();
    const providedToken = req.headers['x-browser-probe-token'];
    if (!timingSafeMatch(String(providedToken || ''), expectedToken)) {
      return res.status(401).json({ error: 'Unauthorized: invalid browser probe token' });
    }

    if (activeRuns >= maxGlobalConcurrency) {
      return res.status(429).json({
        error: 'Global browser probe concurrency cap reached',
        activeRuns,
        maxGlobalConcurrency,
      });
    }

    activeRuns += 1;
    try {
      const result = await runDeclarativeBrowserJourney(req.body, {
        allowLoopbackInTest:
          options.allowLoopbackInTest ?? process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST === 'true',
        lookup: options.lookup,
      });
      return res.json({ success: result.isSuccess, result });
    } catch (err) {
      const status = err?.name === 'ZodError' ? 400 : 500;
      return res.status(status).json({
        success: false,
        error: err?.message || 'Browser probe execution error',
      });
    } finally {
      activeRuns = Math.max(0, activeRuns - 1);
    }
  });

  return app;
}

const isMain =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isMain) {
  const port = Number(process.env.BROWSER_PROBE_PORT || 4100);
  const app = createBrowserProbeApp();
  app.listen(port, '0.0.0.0', () => {
    console.info(`[browser-probe] listening on port ${port} (isolated, non-root, no DB/Redis)`);
  });
}
