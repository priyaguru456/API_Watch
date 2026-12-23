import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '../..');
const schemaPath = path.join(monorepoRoot, 'packages', 'db', 'prisma', 'schema.prisma');

export const TEMPLATE_DB_NAME = 'apiwatch_test_template';
export const DEFAULT_TEST_DB_NAME = 'apiwatch_test';

function getPrismaEntrypoint() {
  const localEntry = path.join(
    monorepoRoot,
    'packages',
    'db',
    'node_modules',
    'prisma',
    'build',
    'index.js'
  );
  if (fs.existsSync(localEntry)) return localEntry;
  return path.join(monorepoRoot, 'node_modules', 'prisma', 'build', 'index.js');
}

function buildDbUrl(baseUrl, dbName) {
  const url = new URL(baseUrl);
  url.pathname = `/${dbName}`;
  return url.toString();
}

async function ensureDatabaseExists(adminClient, dbName) {
  const existing = await adminClient.$queryRawUnsafe(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    dbName
  );
  if (existing.length === 0) {
    await adminClient.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  }
}

function runMigrateDeploy(databaseUrl) {
  const prismaEntry = getPrismaEntrypoint();
  execFileSync(process.execPath, [prismaEntry, 'migrate', 'deploy', '--schema', schemaPath], {
    cwd: monorepoRoot,
    stdio: 'pipe',
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      DIRECT_URL: databaseUrl,
    },
  });
}

export async function setup() {
  const baseUrl =
    process.env.TEST_DATABASE_URL ||
    process.env.MIGRATOR_DATABASE_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgrespassword@localhost:5432/apiwatch_test?schema=public';

  const redisUrl = process.env.TEST_REDIS_URL || 'redis://localhost:6380';
  const postgresAdminUrl = buildDbUrl(baseUrl, 'postgres');

  // 1. Verify PostgreSQL is reachable
  const adminClient = new PrismaClient({
    datasources: { db: { url: postgresAdminUrl } },
  });

  try {
    await adminClient.$connect();
    await adminClient.$queryRaw`SELECT 1`;
  } catch (err) {
    await adminClient.$disconnect().catch(() => {});
    throw new Error(
      `Integration tests require PostgreSQL at ${postgresAdminUrl}. Error: ${err.message}`
    );
  }

  try {
    // 2. Ensure template database and default test database exist
    await ensureDatabaseExists(adminClient, TEMPLATE_DB_NAME);
    await ensureDatabaseExists(adminClient, DEFAULT_TEST_DB_NAME);
  } finally {
    await adminClient.$disconnect();
  }

  // 3. Apply all Prisma migrations once to template DB (and default test DB)
  const templateUrl = buildDbUrl(baseUrl, TEMPLATE_DB_NAME);
  const defaultTestUrl = buildDbUrl(baseUrl, DEFAULT_TEST_DB_NAME);

  runMigrateDeploy(templateUrl);
  runMigrateDeploy(defaultTestUrl);

  // 4. Verify Redis is reachable on dedicated port (default 6380) with apiwatch: prefix
  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 5000,
    lazyConnect: true,
  });
  try {
    await redis.connect();
    await redis.ping();
  } catch (err) {
    throw new Error(`Integration tests require Redis at ${redisUrl}. Error: ${err.message}`);
  } finally {
    await redis.quit().catch(() => {});
  }

  // Export resolved URLs for worker processes
  process.env.APIWATCH_TEST_BASE_URL = baseUrl;
  process.env.APIWATCH_TEST_REDIS_URL = redisUrl;
  process.env.DATABASE_URL = defaultTestUrl;
  process.env.DIRECT_URL = defaultTestUrl;
  process.env.MIGRATOR_DATABASE_URL = defaultTestUrl;
}

export async function teardown() {
  // Template DB is intentionally kept between runs so migrate deploy is a fast no-op.
}
