import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  browserLimitsSchema,
  browserStepSchema,
  DEFAULT_BROWSER_LIMITS,
  HARD_BROWSER_LIMITS,
  interpolateVariables,
  redactBrowserSecrets,
  redactHar,
  SENSITIVE_SCREENSHOT_WARNING,
} from '@apiwatch/shared';
import { z } from 'zod';
import { createEgressProxy } from './egress-proxy.js';

const runRequestSchema = z.object({
  targetUrl: z.string().url().max(2048),
  steps: z.array(browserStepSchema).min(1).max(HARD_BROWSER_LIMITS.maxSteps),
  variables: z.record(z.string(), z.string()).optional().default({}),
  secrets: z.record(z.string(), z.string()).optional().default({}),
  limits: browserLimitsSchema,
  screenshotOnSuccess: z.boolean().optional().default(false),
  viewport: z
    .object({
      width: z.number().int().min(320).max(3840).default(1280),
      height: z.number().int().min(240).max(2160).default(720),
    })
    .optional(),
});

const WEB_VITALS_INIT_SCRIPT = () => {
  globalThis.__apiwatchWebVitals = {
    lcpMs: null,
    cls: 0,
    inpMs: null,
    ttfbMs: null,
  };

  try {
    const navEntries = performance.getEntriesByType('navigation');
    if (navEntries && navEntries[0]) {
      const nav = navEntries[0];
      globalThis.__apiwatchWebVitals.ttfbMs = Math.max(
        0,
        Math.round(nav.responseStart - nav.requestStart)
      );
    }
  } catch {
    // ignore
  }

  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) {
        globalThis.__apiwatchWebVitals.lcpMs = Math.round(last.startTime);
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    // ignore
  }

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          globalThis.__apiwatchWebVitals.cls = Number(
            (globalThis.__apiwatchWebVitals.cls + entry.value).toFixed(4)
          );
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {
    // ignore
  }

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const dur = Math.round(entry.duration || 0);
        if (
          globalThis.__apiwatchWebVitals.inpMs === null ||
          dur > globalThis.__apiwatchWebVitals.inpMs
        ) {
          globalThis.__apiwatchWebVitals.inpMs = dur;
        }
      }
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
  } catch {
    // ignore
  }
};

function isAllowedScheme(urlStr) {
  return (
    urlStr.startsWith('http://') ||
    urlStr.startsWith('https://') ||
    urlStr.startsWith('ws://') ||
    urlStr.startsWith('wss://') ||
    urlStr.startsWith('data:') ||
    urlStr.startsWith('blob:') ||
    urlStr === 'about:blank'
  );
}

/**
 * Executes a declarative Playwright browser journey inside a locked-down context
 * with all network traffic routed through the SSRF-enforcing egress proxy.
 *
 * @param {object} rawPayload
 * @param {object} [options]
 * @param {boolean} [options.allowLoopbackInTest=false]
 * @param {(hostname: string) => Promise<Array<{ address: string }>>} [options.lookup]
 * @returns {Promise<object>}
 */
export async function runDeclarativeBrowserJourney(rawPayload, options = {}) {
  const payload = runRequestSchema.parse(rawPayload);
  const limits = { ...DEFAULT_BROWSER_LIMITS, ...(payload.limits || {}) };
  if (payload.steps.length > limits.maxSteps) {
    throw new Error(`Step count ${payload.steps.length} exceeds maxSteps (${limits.maxSteps})`);
  }

  const secretValues = Object.values(payload.secrets || {}).filter(
    (v) => typeof v === 'string' && v.length > 0
  );
  const interpolationVars = {
    ...(payload.variables || {}),
    secret: payload.secrets || {},
  };

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apiwatch-pw-'));
  const harPath = path.join(tempDir, 'network.har');
  const tracePath = path.join(tempDir, 'trace.zip');

  const proxy = await createEgressProxy({
    allowLoopbackInTest: Boolean(options.allowLoopbackInTest),
    maxRequests: limits.maxRequests,
    lookup: options.lookup,
  });

  let browser = null;
  let context = null;
  let killTimer = null;
  let timedOut = false;

  const consoleErrors = [];
  const stepResults = [];
  let navigationsCount = 0;
  let failingStep = null;
  let failingStepName = null;
  let errorMessage = null;
  let runStatus = 'SUCCESS';
  let webVitals = { lcpMs: null, cls: 0, inpMs: null, ttfbMs: null };
  const runStart = Date.now();

  try {
    browser = await chromium.launch({
      headless: true,
      proxy: { server: proxy.url },
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-file-system',
        '--disable-notifications',
        '--disable-geolocation',
        `--js-flags=--max-old-space-size=${limits.maxMemoryMb}`,
      ],
    });

    context = await browser.newContext({
      acceptDownloads: false,
      permissions: [],
      viewport: payload.viewport || { width: 1280, height: 720 },
      ignoreHTTPSErrors: false,
      recordHar: { path: harPath, content: 'embed' },
    });

    await context.addInitScript(WEB_VITALS_INIT_SCRIPT);
    await context.tracing.start({ screenshots: true, snapshots: true, sources: false });

    // Block file://, chrome://, javascript: and any non-http/ws schemes
    await context.route('**/*', (route) => {
      const reqUrl = route.request().url();
      if (!isAllowedScheme(reqUrl)) {
        return route.abort('blockedbyclient');
      }
      return route.continue();
    });

    const page = await context.newPage();

    // Per-run hard kill timer
    killTimer = setTimeout(async () => {
      timedOut = true;
      try {
        await context?.close();
      } catch {
        // ignore
      }
      try {
        await browser?.close();
      } catch {
        // ignore
      }
    }, limits.maxDurationMs);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push({
          type: 'console.error',
          text: redactBrowserSecrets(msg.text(), secretValues).slice(0, 1000),
          location: msg.location()?.url || null,
          timestamp: new Date().toISOString(),
        });
      }
    });

    page.on('pageerror', (err) => {
      consoleErrors.push({
        type: 'pageerror',
        text: redactBrowserSecrets(err?.message || String(err), secretValues).slice(0, 1000),
        location: null,
        timestamp: new Date().toISOString(),
      });
    });

    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) {
        navigationsCount += 1;
      }
    });

    for (let idx = 0; idx < payload.steps.length; idx++) {
      if (timedOut) {
        throw new Error(`Browser run exceeded maxDurationMs (${limits.maxDurationMs}ms)`);
      }

      const step = payload.steps[idx];
      const stepIndex = idx + 1;
      const stepName = step.name || `${step.action} ${step.selector || step.url || ''}`.trim();
      const stepTimeout = Math.min(step.timeoutMs || 15_000, limits.maxDurationMs);
      const stepStart = Date.now();

      let stepSuccess = true;
      let stepError = null;
      let actualText = null;
      let screenshotBase64 = null;
      const expectedText = step.expectedText ?? step.expectedUrl ?? null;

      try {
        switch (step.action) {
          case 'goto': {
            const url = interpolateVariables(step.url, interpolationVars);
            const response = await page.goto(url, {
              waitUntil: step.waitUntil || 'load',
              timeout: stepTimeout,
            });
            if (navigationsCount > limits.maxNavigations) {
              throw new Error(
                `Navigation count (${navigationsCount}) exceeded maxNavigations (${limits.maxNavigations})`
              );
            }
            if (response && response.status() === 403) {
              const bodyText = await response.text().catch(() => '');
              if (bodyText.includes('SSRF/Egress Blocked')) {
                runStatus = 'BLOCKED';
                throw new Error(bodyText);
              }
            }
            break;
          }
          case 'click': {
            await page.locator(step.selector).first().click({ timeout: stepTimeout });
            break;
          }
          case 'fill': {
            const val = interpolateVariables(step.value, interpolationVars);
            await page.locator(step.selector).first().fill(val, { timeout: stepTimeout });
            break;
          }
          case 'select': {
            const val = interpolateVariables(step.value, interpolationVars);
            await page.locator(step.selector).first().selectOption(val, { timeout: stepTimeout });
            break;
          }
          case 'press': {
            if (step.selector) {
              await page.locator(step.selector).first().press(step.key, { timeout: stepTimeout });
            } else {
              await page.keyboard.press(step.key);
            }
            break;
          }
          case 'waitForSelector': {
            await page
              .locator(step.selector)
              .first()
              .waitFor({
                state: step.state || 'visible',
                timeout: stepTimeout,
              });
            break;
          }
          case 'expectText': {
            const expected = interpolateVariables(step.expectedText, interpolationVars);
            const loc = page.locator(step.selector).first();
            await loc.waitFor({ state: 'visible', timeout: stepTimeout });
            const text = (await loc.innerText({ timeout: stepTimeout })) || '';
            actualText = redactBrowserSecrets(text, secretValues).slice(0, 500);
            const mode = step.matchMode || 'contains';
            let matched = false;
            if (mode === 'exact') {
              matched = text.trim() === expected.trim();
            } else if (mode === 'regex') {
              matched = new RegExp(expected).test(text);
            } else {
              matched = text.includes(expected);
            }
            if (!matched) {
              throw new Error(
                `Expected selector "${step.selector}" text (${mode}) "${expected}", got "${actualText}"`
              );
            }
            break;
          }
          case 'expectVisible': {
            await page.locator(step.selector).first().waitFor({
              state: 'visible',
              timeout: stepTimeout,
            });
            break;
          }
          case 'expectUrl': {
            const expected = interpolateVariables(step.expectedUrl, interpolationVars);
            const currentUrl = page.url();
            actualText = currentUrl;
            const mode = step.matchMode || 'contains';
            const matched =
              mode === 'exact'
                ? currentUrl === expected
                : mode === 'prefix'
                  ? currentUrl.startsWith(expected)
                  : currentUrl.includes(expected);
            if (!matched) {
              throw new Error(`Expected URL (${mode}) "${expected}", got "${currentUrl}"`);
            }
            break;
          }
          case 'screenshot': {
            const buf = await page.screenshot({
              type: 'png',
              fullPage: Boolean(step.fullPage),
              timeout: stepTimeout,
            });
            screenshotBase64 = buf.toString('base64');
            break;
          }
          default:
            throw new Error(`Unsupported declarative action: ${step.action}`);
        }

        if (!screenshotBase64 && (step.screenshot || payload.screenshotOnSuccess)) {
          const buf = await page
            .screenshot({ type: 'png', fullPage: false, timeout: 5000 })
            .catch(() => null);
          if (buf) screenshotBase64 = buf.toString('base64');
        }
      } catch (err) {
        stepSuccess = false;
        stepError = redactBrowserSecrets(err?.message || String(err), secretValues);
        const failBuf = await page
          .screenshot({ type: 'png', fullPage: true, timeout: 5000 })
          .catch(() => null);
        if (failBuf) {
          screenshotBase64 = failBuf.toString('base64');
        }
      }

      const stepDurationMs = Date.now() - stepStart;
      stepResults.push({
        stepIndex,
        stepName,
        action: step.action,
        selector: step.selector ?? null,
        expectedText: expectedText
          ? redactBrowserSecrets(String(expectedText), secretValues)
          : null,
        actualText,
        durationMs: stepDurationMs,
        isSuccess: stepSuccess,
        errorMessage: stepError,
        screenshotBase64,
      });

      if (!stepSuccess) {
        failingStep = stepIndex;
        failingStepName = stepName;
        errorMessage = stepError;
        if (runStatus !== 'BLOCKED') {
          runStatus = timedOut ? 'TIMED_OUT' : 'FAILED';
        }
        break;
      }
    }

    if (!timedOut) {
      try {
        const vitals = await page.evaluate(() => globalThis.__apiwatchWebVitals || null);
        if (vitals) {
          webVitals = {
            lcpMs: vitals.lcpMs ?? null,
            cls: vitals.cls ?? 0,
            inpMs: vitals.inpMs ?? null,
            ttfbMs: vitals.ttfbMs ?? null,
          };
        }
      } catch {
        // ignore if page closed
      }
    }
  } catch (err) {
    if (runStatus !== 'BLOCKED') {
      runStatus = timedOut ? 'TIMED_OUT' : 'FAILED';
    }
    errorMessage = redactBrowserSecrets(err?.message || String(err), secretValues);
  } finally {
    if (killTimer) clearTimeout(killTimer);
    if (context) {
      await context.tracing.stop({ path: tracePath }).catch(() => {});
      await context.close().catch(() => {});
    }
    if (browser) {
      await browser.close().catch(() => {});
    }
    await proxy.close().catch(() => {});
  }

  let traceBase64 = null;
  let harBase64 = null;
  try {
    const traceBuf = await fs.readFile(tracePath);
    traceBase64 = traceBuf.toString('base64');
  } catch {
    // trace may not exist if browser failed early
  }
  try {
    const harRaw = await fs.readFile(harPath, 'utf8');
    const harJson = JSON.parse(harRaw);
    const redacted = redactHar(harJson, secretValues);
    harBase64 = Buffer.from(JSON.stringify(redacted), 'utf8').toString('base64');
  } catch {
    // har may not exist if context failed early
  }

  await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});

  const egressAudit = proxy.getAudit();
  return {
    status: runStatus,
    isSuccess: runStatus === 'SUCCESS',
    failingStep,
    failingStepName,
    errorMessage,
    totalDurationMs: Date.now() - runStart,
    navigationsCount,
    requestsCount: egressAudit.totalRequests,
    webVitals,
    consoleErrors,
    stepResults,
    traceBase64,
    harBase64,
    egressAudit,
    containsSensitiveWarning: true,
    sensitiveWarning: SENSITIVE_SCREENSHOT_WARNING,
  };
}
