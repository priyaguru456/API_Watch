import fs from 'node:fs';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Load .env from monorepo root if running locally
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '../../../');
if (process.env.APIWATCH_SKIP_DOTENV !== '1') {
  dotenv.config({ path: path.join(monorepoRoot, '.env') });
  dotenv.config(); // fallback to process.cwd()
}

const portSchema = (defaultPort, description) =>
  z
    .string()
    .or(z.number())
    .default(defaultPort)
    .transform((val) => (typeof val === 'number' ? val : parseInt(val, 10)))
    .refine((val) => Number.isInteger(val) && val >= 0 && val <= 65535, {
      message: 'Port must be an integer between 0 and 65535',
    })
    .describe(description);

const DEFAULT_JWT_SECRET = 'apiwatch_dev_super_secret_jwt_key_at_least_32_characters_long';
const DEFAULT_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const DEFAULT_CORS_ORIGIN = 'http://localhost:5173';

/**
 * Resolves `*_FILE` environment variables (e.g. Docker secrets) into their target keys
 * when the direct variable is not already set.
 * @param {Record<string, unknown>} source
 * @returns {Record<string, unknown>}
 */
export function resolveEnvFiles(source = process.env) {
  const resolved = { ...source };
  for (const [key, val] of Object.entries(source)) {
    if (!key.endsWith('_FILE') || typeof val !== 'string' || !val.trim()) continue;
    const targetKey = key.slice(0, -5);
    if (resolved[targetKey] !== undefined && resolved[targetKey] !== '') continue;
    if (fs.existsSync(val)) {
      resolved[targetKey] = fs.readFileSync(val, 'utf8').trim();
    }
  }
  return resolved;
}

/**
 * Checks whether a cryptographic secret/key is weak, low-entropy, or a known default.
 * @param {string} value
 * @returns {boolean}
 */
export function isWeakOrDefaultSecret(value) {
  if (!value || typeof value !== 'string') return true;
  if (value === DEFAULT_JWT_SECRET || value === DEFAULT_ENCRYPTION_KEY) return true;
  const lower = value.toLowerCase();
  if (
    lower.includes('changeme') ||
    lower.includes('placeholder') ||
    lower.includes('dev_super_secret') ||
    lower.includes('default_secret')
  ) {
    return true;
  }
  // Reject repeated single character or very low entropy (< 8 unique characters)
  if (new Set(value).size < 8) return true;
  return false;
}

/**
 * Checks whether a connection URI or origin still uses known development defaults.
 * @param {string | undefined} value
 * @returns {boolean}
 */
export function isDevelopmentDefaultValue(value) {
  if (!value || typeof value !== 'string') return false;
  return (
    value === DEFAULT_CORS_ORIGIN ||
    value.includes('postgres:postgrespassword@') ||
    value.includes('apiwatch_dev_super_secret')
  );
}

function withSecretPolicy(schema) {
  return schema.superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' || data.NODE_ENV === 'staging') {
      if (isWeakOrDefaultSecret(data.JWT_SECRET)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message:
            'JWT_SECRET must not use a weak or default value outside development (NODE_ENV=production/staging)',
        });
      }
      if (isWeakOrDefaultSecret(data.ENCRYPTION_KEY)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['ENCRYPTION_KEY'],
          message:
            'ENCRYPTION_KEY must not use a weak or default value outside development (NODE_ENV=production/staging)',
        });
      }
    }

    if (data.NODE_ENV === 'production') {
      if (isDevelopmentDefaultValue(data.CORS_ORIGIN)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGIN'],
          message:
            'CORS_ORIGIN must not use the development default in production (NODE_ENV=production)',
        });
      }
      if (isDevelopmentDefaultValue(data.DATABASE_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message:
            'DATABASE_URL must not use development default credentials in production (NODE_ENV=production)',
        });
      }
      if (data.DIRECT_URL && isDevelopmentDefaultValue(data.DIRECT_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DIRECT_URL'],
          message:
            'DIRECT_URL must not use development default credentials in production (NODE_ENV=production)',
        });
      }
    }
  });
}

export const baseEnvObject = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'staging', 'production'])
    .default('development')
    .describe('Runtime environment mode.'),
  HOST: z.string().default('0.0.0.0').describe('Network interface address to bind HTTP servers.'),
  PORT: portSchema(5000, 'HTTP listen port for the API service.'),
  INGEST_PORT: portSchema(5001, 'HTTP listen port for the telemetry ingest service.'),
  WORKER_PORT: portSchema(5002, 'HTTP listen port for the worker health/readiness server.'),
  STATUS_PORT: portSchema(3002, 'HTTP listen port for the public status page service.'),
  WORKER_MODE: z
    .enum(['all', 'worker', 'scheduler'])
    .default('all')
    .describe(
      'Worker process role: all (combined), worker (queue consumers), or scheduler (leader-elected).'
    ),
  API_PREFIX: z.string().default('/api/v1').describe('URL path prefix for REST API routes.'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info')
    .describe('Structured Pino log verbosity level.'),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//i, 'DATABASE_URL must be a valid PostgreSQL connection URI')
    .describe(
      'Primary PostgreSQL connection URI used at runtime (include ?pgbouncer=true when routing through PgBouncer).'
    ),
  DIRECT_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//i, 'DIRECT_URL must be a valid PostgreSQL connection URI')
    .optional()
    .describe('Direct PostgreSQL connection URI bypassing PgBouncer, used by Prisma migrations.'),
  MIGRATOR_DATABASE_URL: z
    .string()
    .regex(
      /^postgres(ql)?:\/\//i,
      'MIGRATOR_DATABASE_URL must be a valid PostgreSQL connection URI'
    )
    .optional()
    .describe('Optional migrator-role PostgreSQL URI used by @apiwatch/db CLI migration commands.'),
  REDIS_URL: z
    .string()
    .regex(/^redis(s)?:\/\//i, 'REDIS_URL must be a valid Redis connection URI')
    .describe('Redis connection URI for BullMQ queues, caching, and leader election.'),
  REDIS_KEY_PREFIX: z
    .string()
    .default('apiwatch:')
    .describe('Key prefix for all Redis keys and BullMQ queues to isolate workloads.'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters long for security')
    .default(DEFAULT_JWT_SECRET)
    .describe(
      'HMAC secret for signing JWT access tokens (minimum 32 chars; non-default required outside dev).'
    ),
  JWT_EXPIRES_IN: z
    .string()
    .default('7d')
    .describe('JWT access token expiration duration (e.g. 7d, 1h).'),
  ENCRYPTION_KEY: z
    .string()
    .length(64, 'ENCRYPTION_KEY must be a 64-character hex string (32 bytes AES-256 key)')
    .regex(/^[0-9a-fA-F]+$/, 'ENCRYPTION_KEY must be a hexadecimal string')
    .default(DEFAULT_ENCRYPTION_KEY)
    .describe(
      '64-character hex AES-256-GCM key for encrypting secrets at rest (non-default required outside dev).'
    ),
  CORS_ORIGIN: z
    .string()
    .default(DEFAULT_CORS_ORIGIN)
    .describe(
      'Allowed CORS origin(s) for browser requests to the API (must not be localhost dev default in prod).'
    ),
  API_BASE_URL: z
    .string()
    .optional()
    .describe('Public base URL for API links (e.g., push notification acknowledge actions).'),
  VAPID_PUBLIC_KEY: z
    .string()
    .optional()
    .describe(
      'Web Push VAPID public key (base64url). Keep private key in env or vault; never commit.'
    ),
  VAPID_PRIVATE_KEY: z
    .string()
    .optional()
    .describe('Web Push VAPID private key (base64url). Never commit to source control.'),
  VAPID_SUBJECT: z
    .string()
    .default('mailto:oncall@apiwatch.local')
    .describe('Web Push VAPID contact URI (mailto: or https:).'),
});

export const envSchema = withSecretPolicy(baseEnvObject);
export const apiEnvSchema = envSchema;
export const workerEnvSchema = envSchema;
export const ingestEnvObject = baseEnvObject.extend({
  REDIS_URL: z
    .string()
    .regex(/^redis(s)?:\/\//i, 'REDIS_URL must be a valid Redis connection URI')
    .optional()
    .describe('Optional Redis connection URI for ingest quota caching and pub/sub.'),
});
export const ingestEnvSchema = withSecretPolicy(ingestEnvObject);
export const statusEnvObject = baseEnvObject.extend({
  REDIS_URL: z
    .string()
    .regex(/^redis(s)?:\/\//i, 'REDIS_URL must be a valid Redis connection URI')
    .optional()
    .describe('Optional Redis connection URI for public status page caching.'),
});
export const statusEnvSchema = withSecretPolicy(statusEnvObject);

/**
 * Validates environment variables against a Zod schema without throwing.
 * @param {z.ZodTypeAny} [schema]
 * @param {Record<string, unknown>} [source]
 */
export function validateEnv(schema = envSchema, source = process.env) {
  const resolvedSource = resolveEnvFiles(source);
  const result = schema.safeParse(resolvedSource);
  if (!result.success) {
    const issues = result.error.issues.map((err) => {
      const key = err.path.join('.') || '(root)';
      return `  - ${key}: ${err.message}`;
    });
    return {
      ok: false,
      issues,
      message: `Environment validation failed:\n${issues.join('\n')}`,
    };
  }
  return { ok: true, data: result.data, issues: [] };
}

/**
 * Validates environment variables at process startup and exits with code 1 on failure.
 * @param {string} serviceName
 * @param {z.ZodTypeAny} [schema]
 * @param {Record<string, unknown>} [source]
 */
export function validateEnvOrExit(serviceName, schema = envSchema, source = process.env) {
  const res = validateEnv(schema, source);
  if (!res.ok) {
    console.error(
      `[${serviceName}] Startup environment validation failed:\n${res.issues.join('\n')}`
    );
    process.exit(1);
  }
  return res.data;
}

/**
 * Returns true when the given import.meta.url is the Node entrypoint script.
 * @param {string} metaUrl
 * @returns {boolean}
 */
export function isMainModule(metaUrl) {
  if (!process.argv[1]) return false;
  const entryPath = path.resolve(process.argv[1]);
  const modulePath = path.resolve(fileURLToPath(metaUrl));
  if (process.platform === 'win32') {
    return entryPath.toLowerCase() === modulePath.toLowerCase();
  }
  return entryPath === modulePath;
}

/**
 * Validates and returns parsed environment variables.
 * @param {Record<string, unknown>} [overrides]
 * @returns {z.infer<typeof envSchema>}
 */
export function loadEnv(overrides = {}) {
  const source = resolveEnvFiles({
    ...process.env,
    ...overrides,
  });

  const result = envSchema.safeParse(source);
  if (!result.success) {
    const errorDetails = result.error.errors
      .map((err) => `  - ${err.path.join('.')}: ${err.message}`)
      .join('\n');
    throw new Error(`Environment validation failed:\n${errorDetails}`);
  }

  return result.data;
}

// Lazy/eager export
let cachedEnv = null;
export const env = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!cachedEnv) {
        cachedEnv = loadEnv();
      }
      return cachedEnv[prop];
    },
  }
);
