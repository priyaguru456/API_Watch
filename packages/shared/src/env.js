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

const portSchema = (defaultPort) =>
  z
    .string()
    .or(z.number())
    .default(defaultPort)
    .transform((val) => (typeof val === 'number' ? val : parseInt(val, 10)))
    .refine((val) => Number.isInteger(val) && val >= 0 && val <= 65535, {
      message: 'Port must be an integer between 0 and 65535',
    });

const DEFAULT_JWT_SECRET = 'apiwatch_dev_super_secret_jwt_key_at_least_32_characters_long';
const DEFAULT_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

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
  });
}

const baseEnvObject = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: portSchema(5000),
  INGEST_PORT: portSchema(5001),
  WORKER_PORT: portSchema(5002),
  STATUS_PORT: portSchema(3002),
  API_PREFIX: z.string().default('/api/v1'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//i, 'DATABASE_URL must be a valid PostgreSQL connection URI'),
  REDIS_URL: z.string().regex(/^redis(s)?:\/\//i, 'REDIS_URL must be a valid Redis connection URI'),
  REDIS_KEY_PREFIX: z.string().default('apiwatch:'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters long for security')
    .default(DEFAULT_JWT_SECRET),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ENCRYPTION_KEY: z
    .string()
    .length(64, 'ENCRYPTION_KEY must be a 64-character hex string (32 bytes AES-256 key)')
    .regex(/^[0-9a-fA-F]+$/, 'ENCRYPTION_KEY must be a hexadecimal string')
    .default(DEFAULT_ENCRYPTION_KEY),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
});

export const envSchema = withSecretPolicy(baseEnvObject);
export const apiEnvSchema = envSchema;
export const workerEnvSchema = envSchema;
export const ingestEnvSchema = withSecretPolicy(
  baseEnvObject.extend({
    REDIS_URL: z
      .string()
      .regex(/^redis(s)?:\/\//i, 'REDIS_URL must be a valid Redis connection URI')
      .optional(),
  })
);
export const statusEnvSchema = withSecretPolicy(
  baseEnvObject.extend({
    REDIS_URL: z
      .string()
      .regex(/^redis(s)?:\/\//i, 'REDIS_URL must be a valid Redis connection URI')
      .optional(),
  })
);

/**
 * Validates environment variables against a Zod schema without throwing.
 * @param {z.ZodTypeAny} [schema]
 * @param {Record<string, unknown>} [source]
 */
export function validateEnv(schema = envSchema, source = process.env) {
  const result = schema.safeParse(source);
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
  const source = {
    ...process.env,
    ...overrides,
  };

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
