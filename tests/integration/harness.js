import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { TEMPLATE_DB_NAME } from './global-setup.js';

const TEMPLATE_LOCK_ID = 987654321;

function buildDbUrl(baseUrl, dbName, { user, password } = {}) {
  const url = new URL(baseUrl);
  url.pathname = `/${dbName}`;
  if (user) url.username = user;
  if (password) url.password = password;
  return url.toString();
}

function sanitizeSlug(name) {
  return String(name || 'suite')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}

/**
 * Creates an isolated PostgreSQL database (cloned from the migrated template DB)
 * and an isolated Redis key prefix for a single integration test file.
 * Safe for parallel execution across Vitest forks.
 *
 * @param {{ name: string }} options
 */
export async function createIntegrationContext({ name }) {
  const baseUrl =
    process.env.APIWATCH_TEST_BASE_URL ||
    process.env.TEST_DATABASE_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgrespassword@localhost:5432/apiwatch_test?schema=public';
  const redisUrl =
    process.env.APIWATCH_TEST_REDIS_URL || process.env.TEST_REDIS_URL || 'redis://localhost:6380';

  const slug = sanitizeSlug(name);
  const rand = crypto.randomBytes(4).toString('hex');
  const dbName = `apiwatch_it_${slug}_${rand}_test`;
  const redisNamespace = `apiwatch:it:${slug}_${rand}`;
  const redisKeyPrefix = `${redisNamespace}:`;

  const postgresAdminUrl = buildDbUrl(baseUrl, 'postgres');
  const pgAdmin = new PrismaClient({
    datasources: { db: { url: postgresAdminUrl } },
  });
  await pgAdmin.$connect();

  try {
    // Serialize only the brief CREATE DATABASE ... TEMPLATE step across parallel workers
    await pgAdmin.$executeRawUnsafe(`SELECT pg_advisory_lock(${TEMPLATE_LOCK_ID})`);
    try {
      await pgAdmin.$executeRawUnsafe(`CREATE DATABASE "${dbName}" TEMPLATE "${TEMPLATE_DB_NAME}"`);
    } finally {
      await pgAdmin.$executeRawUnsafe(`SELECT pg_advisory_unlock(${TEMPLATE_LOCK_ID})`);
    }
  } finally {
    await pgAdmin.$disconnect();
  }

  const adminUrl = buildDbUrl(baseUrl, dbName);
  const appUrl = buildDbUrl(baseUrl, dbName, {
    user: 'apiwatch_app',
    password: 'apiwatch_app_secure_password',
  });

  const adminDb = new PrismaClient({
    datasources: { db: { url: adminUrl } },
  });
  const appDb = new PrismaClient({
    datasources: { db: { url: appUrl } },
  });

  await adminDb.$connect();
  await appDb.$connect();

  const redis = new Redis(redisUrl, {
    keyPrefix: redisKeyPrefix,
    maxRetriesPerRequest: null,
  });

  // Raw Redis client without keyPrefix (required by BullMQ, which uses its own `prefix` option)
  const rawRedis = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
  });

  /**
   * Truncates all public base tables (excluding _prisma_migrations and child partitions)
   * and deletes all Redis keys in this file's namespace.
   */
  async function truncateAll() {
    await adminDb.$executeRawUnsafe(`
      DO $$
      DECLARE
        rec RECORD;
        has_rows BOOLEAN;
        to_truncate TEXT[] := ARRAY[]::TEXT[];
      BEGIN
        FOR rec IN
          SELECT c.relname AS table_name
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public'
            AND c.relkind IN ('r', 'p')
            AND c.relispartition = false
            AND c.relname <> '_prisma_migrations'
        LOOP
          EXECUTE format('SELECT EXISTS (SELECT 1 FROM "public".%I LIMIT 1)', rec.table_name) INTO has_rows;
          IF has_rows THEN
            to_truncate := array_append(to_truncate, format('"public".%I', rec.table_name));
          END IF;
        END LOOP;
        IF array_length(to_truncate, 1) > 0 THEN
          EXECUTE 'TRUNCATE TABLE ' || array_to_string(to_truncate, ', ') || ' CASCADE';
        END IF;
      END $$;
    `);

    // Clear only this test file's Redis keys
    let cursor = '0';
    do {
      const [nextCursor, keys] = await rawRedis.scan(
        cursor,
        'MATCH',
        `${redisNamespace}:*`,
        'COUNT',
        500
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await rawRedis.del(...keys);
      }
    } while (cursor !== '0');
  }

  /**
   * Disconnects all clients and drops the isolated test database.
   */
  async function cleanup() {
    await appDb.$disconnect().catch(() => {});
    await adminDb.$disconnect().catch(() => {});
    await redis.quit().catch(() => {});
    await rawRedis.quit().catch(() => {});

    const dropAdmin = new PrismaClient({
      datasources: { db: { url: postgresAdminUrl } },
    });
    try {
      await dropAdmin.$connect();
      await dropAdmin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    } finally {
      await dropAdmin.$disconnect().catch(() => {});
    }
  }

  return {
    dbName,
    adminUrl,
    appUrl,
    adminDb,
    appDb,
    redis,
    rawRedis,
    redisUrl,
    redisKeyPrefix,
    bullmqPrefix: redisNamespace,
    truncateAll,
    cleanup,
  };
}
