import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPkgRoot = path.resolve(__dirname, '..');
const monorepoRoot = path.resolve(dbPkgRoot, '../..');
const schemaPath = path.join(dbPkgRoot, 'prisma', 'schema.prisma');
const migrationsDir = path.join(dbPkgRoot, 'prisma', 'migrations');
const rootEnvPath = path.join(monorepoRoot, '.env');

if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

/**
 * Extracts the PostgreSQL database name from a connection URI.
 * @param {string} databaseUrl
 * @returns {string}
 */
export function extractDatabaseName(databaseUrl) {
  const parsed = new URL(databaseUrl);
  return parsed.pathname.replace(/^\/+/, '');
}

/**
 * Validates that db:reset is safe to run against the configured database.
 * Refuses unless NODE_ENV !== 'production' and database name ends with _dev, _test, or _audit.
 * @param {string | undefined} databaseUrl
 * @param {string | undefined} nodeEnv
 */
export function assertSafeResetEnvironment(databaseUrl, nodeEnv = process.env.NODE_ENV) {
  if (nodeEnv === 'production') {
    throw new Error('Refusing db:reset: NODE_ENV is "production".');
  }
  if (!databaseUrl) {
    throw new Error('Refusing db:reset: DATABASE_URL is not set.');
  }
  const dbName = extractDatabaseName(databaseUrl);
  if (!/_(dev|test|audit)$/.test(dbName)) {
    throw new Error(
      `Refusing db:reset: database name "${dbName}" must end with _dev, _test, or _audit.`
    );
  }
  return dbName;
}

function getPrismaEntrypoint() {
  const localEntry = path.join(dbPkgRoot, 'node_modules', 'prisma', 'build', 'index.js');
  if (fs.existsSync(localEntry)) return localEntry;
  return path.join(monorepoRoot, 'node_modules', 'prisma', 'build', 'index.js');
}

function runPrisma(args, { useMigratorUrl = false } = {}) {
  const prismaEntry = getPrismaEntrypoint();
  const env = { ...process.env };
  if (useMigratorUrl && process.env.MIGRATOR_DATABASE_URL) {
    env.DATABASE_URL = process.env.MIGRATOR_DATABASE_URL;
  }
  if (!env.DIRECT_URL) {
    env.DIRECT_URL =
      (useMigratorUrl && process.env.MIGRATOR_DATABASE_URL) ||
      env.DATABASE_URL ||
      'postgresql://localhost:5432/apiwatch';
  }
  execFileSync(process.execPath, [prismaEntry, ...args], {
    stdio: 'inherit',
    cwd: monorepoRoot,
    env,
  });
}

function getEffectiveDatabaseUrl(useMigratorUrl = false) {
  if (useMigratorUrl && process.env.MIGRATOR_DATABASE_URL) {
    return process.env.MIGRATOR_DATABASE_URL;
  }
  return process.env.DATABASE_URL;
}

function requireDatabaseUrl(useMigratorUrl = false) {
  if (!getEffectiveDatabaseUrl(useMigratorUrl)) {
    throw new Error(`DATABASE_URL is not set. Checked environment and ${rootEnvPath}.`);
  }
}

async function main() {
  const [, , command, ...extraArgs] = process.argv;

  switch (command) {
    case 'generate': {
      runPrisma(['generate', '--schema', schemaPath, ...extraArgs]);
      break;
    }
    case 'push': {
      requireDatabaseUrl(true);
      runPrisma(['db', 'push', '--schema', schemaPath, ...extraArgs], { useMigratorUrl: true });
      break;
    }
    case 'migrate': {
      requireDatabaseUrl(true);
      runPrisma(['migrate', 'dev', '--schema', schemaPath, ...extraArgs], { useMigratorUrl: true });
      break;
    }
    case 'deploy': {
      requireDatabaseUrl(true);
      runPrisma(['migrate', 'deploy', '--schema', schemaPath, ...extraArgs], {
        useMigratorUrl: true,
      });
      break;
    }
    case 'seed': {
      requireDatabaseUrl(false);
      const { runSeed } = await import('./seed.js');
      await runSeed();
      break;
    }
    case 'reset': {
      requireDatabaseUrl(true);
      const targetUrl = getEffectiveDatabaseUrl(true);
      const dbName = assertSafeResetEnvironment(targetUrl, process.env.NODE_ENV);
      console.info(
        `Resetting safe database "${dbName}" (NODE_ENV=${process.env.NODE_ENV || 'unset'})...`
      );
      runPrisma(
        ['migrate', 'reset', '--force', '--skip-seed', '--schema', schemaPath, ...extraArgs],
        {
          useMigratorUrl: true,
        }
      );
      const { runSeed } = await import('./seed.js');
      await runSeed();
      break;
    }
    case 'drift': {
      const shadowUrl = process.env.SHADOW_DATABASE_URL || process.env.DATABASE_URL;
      if (!shadowUrl) {
        throw new Error('SHADOW_DATABASE_URL or DATABASE_URL is required for drift check.');
      }
      runPrisma([
        'migrate',
        'diff',
        '--from-migrations',
        migrationsDir,
        '--to-schema-datamodel',
        schemaPath,
        '--shadow-database-url',
        shadowUrl,
        '--exit-code',
        ...extraArgs,
      ]);
      break;
    }
    default: {
      console.error(
        `Unknown db command "${command || ''}". Expected one of: generate, push, migrate, deploy, seed, reset, drift.`
      );
      process.exit(1);
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
