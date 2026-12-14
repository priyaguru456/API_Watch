import { z } from 'zod';

export const ALLOWED_BROWSER_ACTIONS = [
  'goto',
  'click',
  'fill',
  'select',
  'press',
  'waitForSelector',
  'expectText',
  'expectVisible',
  'expectUrl',
  'screenshot',
];

export const SENSITIVE_SCREENSHOT_WARNING =
  'Screenshots may contain sensitive content (PII, credentials, or session state). Access is restricted to authorized organization members via signed URLs.';

export const DEFAULT_BROWSER_LIMITS = {
  maxSteps: 20,
  maxDurationMs: 45_000,
  maxNavigations: 10,
  maxRequests: 150,
  maxMemoryMb: 512,
};

export const HARD_BROWSER_LIMITS = {
  maxSteps: 25,
  maxDurationMs: 60_000,
  maxNavigations: 15,
  maxRequests: 250,
  maxMemoryMb: 1024,
};

const stepBaseSchema = {
  name: z.string().min(1).max(120).optional(),
  timeoutMs: z.number().int().min(500).max(30_000).optional(),
  screenshot: z.boolean().optional(),
};

export const browserStepSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('goto'),
    url: z.string().min(1).max(2048),
    waitUntil: z.enum(['load', 'domcontentloaded', 'networkidle']).default('load'),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('click'),
    selector: z.string().min(1).max(500),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('fill'),
    selector: z.string().min(1).max(500),
    value: z.string().max(4096),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('select'),
    selector: z.string().min(1).max(500),
    value: z.string().max(1024),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('press'),
    selector: z.string().min(1).max(500).optional(),
    key: z.string().min(1).max(64),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('waitForSelector'),
    selector: z.string().min(1).max(500),
    state: z.enum(['attached', 'detached', 'visible', 'hidden']).default('visible'),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('expectText'),
    selector: z.string().min(1).max(500),
    expectedText: z.string().min(1).max(2048),
    matchMode: z.enum(['contains', 'exact', 'regex']).default('contains'),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('expectVisible'),
    selector: z.string().min(1).max(500),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('expectUrl'),
    expectedUrl: z.string().min(1).max(2048),
    matchMode: z.enum(['contains', 'exact', 'prefix']).default('contains'),
    ...stepBaseSchema,
  }),
  z.object({
    action: z.literal('screenshot'),
    fullPage: z.boolean().default(false),
    ...stepBaseSchema,
  }),
]);

export const browserLimitsSchema = z
  .object({
    maxSteps: z
      .number()
      .int()
      .min(1)
      .max(HARD_BROWSER_LIMITS.maxSteps)
      .default(DEFAULT_BROWSER_LIMITS.maxSteps),
    maxDurationMs: z
      .number()
      .int()
      .min(2000)
      .max(HARD_BROWSER_LIMITS.maxDurationMs)
      .default(DEFAULT_BROWSER_LIMITS.maxDurationMs),
    maxNavigations: z
      .number()
      .int()
      .min(1)
      .max(HARD_BROWSER_LIMITS.maxNavigations)
      .default(DEFAULT_BROWSER_LIMITS.maxNavigations),
    maxRequests: z
      .number()
      .int()
      .min(1)
      .max(HARD_BROWSER_LIMITS.maxRequests)
      .default(DEFAULT_BROWSER_LIMITS.maxRequests),
    maxMemoryMb: z
      .number()
      .int()
      .min(128)
      .max(HARD_BROWSER_LIMITS.maxMemoryMb)
      .default(DEFAULT_BROWSER_LIMITS.maxMemoryMb),
  })
  .default(DEFAULT_BROWSER_LIMITS);

export const webVitalsBudgetSchema = z
  .object({
    lcpMs: z.number().min(100).max(60_000).default(2500),
    cls: z.number().min(0).max(5).default(0.1),
    inpMs: z.number().min(10).max(10_000).default(200),
    ttfbMs: z.number().min(10).max(30_000).default(800),
  })
  .default({ lcpMs: 2500, cls: 0.1, inpMs: 200, ttfbMs: 800 });

export const createBrowserMonitorSchema = z
  .object({
    name: z.string().min(1).max(120),
    description: z.string().max(1000).optional().nullable(),
    targetUrl: z.string().url().max(2048),
    interval: z.number().int().min(30).max(86_400).default(300),
    timeout: z.number().int().min(5000).max(HARD_BROWSER_LIMITS.maxDurationMs).default(45_000),
    regions: z.array(z.string().min(1)).min(1).max(10).default(['us-east-1']),
    quorumCount: z.number().int().min(1).max(10).default(1),
    failureThreshold: z.number().int().min(1).max(20).default(3),
    successThreshold: z.number().int().min(1).max(20).default(2),
    criticality: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('HIGH'),
    steps: z.array(browserStepSchema).min(1).max(HARD_BROWSER_LIMITS.maxSteps),
    variables: z.record(z.string(), z.string()).optional().default({}),
    secretRefs: z.array(z.string().min(1).max(120)).optional().default([]),
    limits: browserLimitsSchema,
    webVitalsBudget: webVitalsBudgetSchema,
    screenshotOnSuccess: z.boolean().default(false),
    viewport: z
      .object({
        width: z.number().int().min(320).max(3840).default(1280),
        height: z.number().int().min(240).max(2160).default(720),
      })
      .optional(),
  })
  .refine(
    (data) => {
      const maxSteps = data.limits?.maxSteps ?? DEFAULT_BROWSER_LIMITS.maxSteps;
      return data.steps.length <= maxSteps;
    },
    { message: 'Number of steps exceeds configured limits.maxSteps', path: ['steps'] }
  );

export const updateBrowserMonitorSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(1000).optional().nullable(),
  targetUrl: z.string().url().max(2048).optional(),
  status: z.enum(['ACTIVE', 'PAUSED', 'OPERATIONAL', 'DEGRADED', 'DOWN']).optional(),
  interval: z.number().int().min(30).max(86_400).optional(),
  timeout: z.number().int().min(5000).max(HARD_BROWSER_LIMITS.maxDurationMs).optional(),
  regions: z.array(z.string().min(1)).min(1).max(10).optional(),
  quorumCount: z.number().int().min(1).max(10).optional(),
  failureThreshold: z.number().int().min(1).max(20).optional(),
  successThreshold: z.number().int().min(1).max(20).optional(),
  criticality: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  steps: z.array(browserStepSchema).min(1).max(HARD_BROWSER_LIMITS.maxSteps).optional(),
  variables: z.record(z.string(), z.string()).optional(),
  secretRefs: z.array(z.string().min(1).max(120)).optional(),
  limits: browserLimitsSchema.optional(),
  webVitalsBudget: webVitalsBudgetSchema.optional(),
  screenshotOnSuccess: z.boolean().optional(),
  viewport: z
    .object({
      width: z.number().int().min(320).max(3840).default(1280),
      height: z.number().int().min(240).max(2160).default(720),
    })
    .optional(),
});

export const testBrowserMonitorRunSchema = z.object({
  targetUrl: z.string().url().max(2048),
  steps: z.array(browserStepSchema).min(1).max(HARD_BROWSER_LIMITS.maxSteps),
  variables: z.record(z.string(), z.string()).optional().default({}),
  secretRefs: z.array(z.string().min(1).max(120)).optional().default([]),
  limits: browserLimitsSchema.optional(),
  webVitalsBudget: webVitalsBudgetSchema.optional(),
  screenshotOnSuccess: z.boolean().default(true),
  region: z.string().min(1).optional().default('us-east-1'),
});

/**
 * Extracts all target URLs from a monitor's targetUrl and goto steps.
 * @param {string} targetUrl
 * @param {Array<object>} steps
 * @returns {string[]}
 */
export function collectBrowserTargetUrls(targetUrl, steps = []) {
  const urls = [];
  if (targetUrl && typeof targetUrl === 'string') {
    urls.push(targetUrl);
  }
  for (const step of steps) {
    if (step?.action === 'goto' && typeof step.url === 'string') {
      // Ignore pure template strings without host if unresolved, otherwise include
      if (/^https?:\/\//i.test(step.url)) {
        urls.push(step.url);
      }
    }
  }
  return [...new Set(urls)];
}

/**
 * Redacts sensitive secret values from arbitrary text.
 * @param {string} text
 * @param {string[]} [secretValues]
 * @returns {string}
 */
export function redactBrowserSecrets(text, secretValues = []) {
  if (typeof text !== 'string' || !text) return text;
  let out = text;
  for (const secret of secretValues) {
    if (typeof secret === 'string' && secret.length >= 3) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  return out;
}

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-csrf-token',
  'x-xsrf-token',
]);

const SENSITIVE_PARAM_PATTERN =
  /(token|key|secret|password|passwd|pwd|auth|code|session|jwt|bearer)/i;

function redactHeaderArray(headers = [], secretValues = []) {
  if (!Array.isArray(headers)) return [];
  return headers.map((h) => {
    const name = String(h?.name || '');
    if (SENSITIVE_HEADER_NAMES.has(name.toLowerCase())) {
      return { ...h, value: '[REDACTED]' };
    }
    return { ...h, value: redactBrowserSecrets(String(h?.value ?? ''), secretValues) };
  });
}

function redactUrlString(rawUrl, secretValues = []) {
  if (typeof rawUrl !== 'string') return rawUrl;
  let result = redactBrowserSecrets(rawUrl, secretValues);
  try {
    const parsed = new URL(result);
    for (const [key] of parsed.searchParams.entries()) {
      if (SENSITIVE_PARAM_PATTERN.test(key)) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    result = parsed.toString();
  } catch {
    // keep string as-is if not parseable
  }
  return result;
}

/**
 * Redacts credentials, cookies, tokens, and secret values from a Playwright HAR object.
 * @param {object} har
 * @param {string[]} [secretValues]
 * @returns {object}
 */
export function redactHar(har, secretValues = []) {
  if (!har || typeof har !== 'object') return { log: { version: '1.2', entries: [] } };
  const log = har.log || {};
  const entries = Array.isArray(log.entries) ? log.entries : [];

  const sanitizedEntries = entries.map((entry) => {
    const req = entry.request
      ? {
          ...entry.request,
          url: redactUrlString(entry.request.url, secretValues),
          headers: redactHeaderArray(entry.request.headers, secretValues),
          cookies: Array.isArray(entry.request.cookies)
            ? entry.request.cookies.map((c) => ({ ...c, value: '[REDACTED]' }))
            : [],
          queryString: Array.isArray(entry.request.queryString)
            ? entry.request.queryString.map((q) =>
                SENSITIVE_PARAM_PATTERN.test(String(q?.name || ''))
                  ? { ...q, value: '[REDACTED]' }
                  : { ...q, value: redactBrowserSecrets(String(q?.value ?? ''), secretValues) }
              )
            : [],
          postData: entry.request.postData
            ? {
                ...entry.request.postData,
                text: entry.request.postData.text ? '[REDACTED]' : undefined,
                params: Array.isArray(entry.request.postData.params)
                  ? entry.request.postData.params.map((p) => ({
                      ...p,
                      value: '[REDACTED]',
                    }))
                  : undefined,
              }
            : undefined,
        }
      : undefined;

    const res = entry.response
      ? {
          ...entry.response,
          headers: redactHeaderArray(entry.response.headers, secretValues),
          cookies: Array.isArray(entry.response.cookies)
            ? entry.response.cookies.map((c) => ({ ...c, value: '[REDACTED]' }))
            : [],
          content: entry.response.content
            ? {
                ...entry.response.content,
                text: entry.response.content.text
                  ? redactBrowserSecrets(String(entry.response.content.text), secretValues).slice(
                      0,
                      4096
                    )
                  : undefined,
              }
            : undefined,
        }
      : undefined;

    return {
      ...entry,
      request: req,
      response: res,
    };
  });

  return {
    ...har,
    log: {
      ...log,
      entries: sanitizedEntries,
    },
  };
}
