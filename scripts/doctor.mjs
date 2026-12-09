import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Redis } from 'ioredis';
import { checkDatabaseHealth, prisma } from '@apiwatch/db';
import { envSchema, validateEnv } from '@apiwatch/shared';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const results = [];

function record(name, ok, detail, fixHint = '') {
  results.push({ name, ok, detail, fixHint });
}

async function checkNodeVersion() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major >= 20) {
    record('Node.js version', true, `v${process.versions.node} (>= 20)`);
  } else {
    record(
      'Node.js version',
      false,
      `v${process.versions.node} (< 20)`,
      'Install Node.js 20 or newer.'
    );
  }
}

async function checkEnvVars() {
  const res = validateEnv(envSchema, process.env);
  if (!res.ok) {
    record(
      'Environment variables',
      false,
      `${res.issues.length} issue(s):\n${res.issues.join('\n')}`,
      'Copy .env.example to .env and set DATABASE_URL, REDIS_URL=redis://localhost:6380, REDIS_KEY_PREFIX=apiwatch:, JWT_SECRET, and ENCRYPTION_KEY.'
    );
    return;
  }

  const redisUrl = res.data.REDIS_URL;
  const prefix = res.data.REDIS_KEY_PREFIX;
  if (!redisUrl.includes(':6380')) {
    record(
      'Environment variables',
      false,
      `REDIS_URL is "${redisUrl}" (expected dedicated port 6380, never 6379)`,
      'Set REDIS_URL=redis://localhost:6380 and REDIS_KEY_PREFIX=apiwatch: in .env'
    );
    return;
  }

  if (prefix !== 'apiwatch:') {
    record(
      'Environment variables',
      false,
      `REDIS_KEY_PREFIX is "${prefix}" (expected "apiwatch:")`,
      'Set REDIS_KEY_PREFIX=apiwatch: in .env'
    );
    return;
  }

  record(
    'Environment variables',
    true,
    'All required Zod-validated env vars present (Redis 6380, prefix apiwatch:)'
  );
}

async function checkDockerContainers() {
  try {
    const { stdout } = await execFileAsync(
      'docker',
      ['ps', '--filter', 'name=apiwatch', '--format', '{{.Names}}\t{{.Status}}'],
      {
        cwd: rootDir,
        timeout: 5000,
      }
    );
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      record(
        'Docker containers',
        false,
        'No running apiwatch containers found',
        'Start Docker Desktop and run: npm run docker:up'
      );
      return;
    }

    const hasPg = lines.some((l) => l.includes('postgres'));
    const hasRedis = lines.some((l) => l.includes('redis'));
    if (hasPg && hasRedis) {
      record(
        'Docker containers',
        true,
        `${lines.length} container(s) running (${lines.join(', ')})`
      );
    } else {
      record(
        'Docker containers',
        false,
        `Missing expected containers. Found: ${lines.join(', ')}`,
        'Run: npm run docker:up'
      );
    }
  } catch (err) {
    record(
      'Docker containers',
      false,
      err instanceof Error ? err.message.split('\n')[0] : String(err),
      'Ensure Docker Desktop is running, then run: npm run docker:up'
    );
  }
}

async function checkPostgres() {
  try {
    const health = await checkDatabaseHealth(prisma);
    if (health.isHealthy) {
      record('Postgres connection', true, `Connected (${health.latencyMs}ms)`);
    } else {
      record(
        'Postgres connection',
        false,
        (health.error || 'Database health check failed').replace(/\s+/g, ' ').trim().slice(0, 140),
        'Ensure PostgreSQL is running and DATABASE_URL in .env is reachable (npm run docker:up).'
      );
    }
  } catch (err) {
    record(
      'Postgres connection',
      false,
      err instanceof Error ? err.message : String(err),
      'Ensure PostgreSQL is running and DATABASE_URL in .env is reachable.'
    );
  }
}

async function checkRedis6380() {
  const client = new Redis({
    host: '127.0.0.1',
    port: 6380,
    lazyConnect: true,
    connectTimeout: 2000,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  client.on('error', () => {});

  try {
    await client.connect();
    const pong = await client.ping();
    if (pong === 'PONG') {
      record('Redis on 6380', true, 'PONG received from 127.0.0.1:6380');
    } else {
      record(
        'Redis on 6380',
        false,
        `Unexpected PING response: ${pong}`,
        'Start dedicated Redis on port 6380.'
      );
    }
  } catch (err) {
    record(
      'Redis on 6380',
      false,
      err instanceof Error ? err.message : String(err),
      'Start dedicated APIWatch Redis on port 6380 (never 6379), e.g. npm run docker:up'
    );
  } finally {
    await client.quit().catch(() => client.disconnect());
  }
}

async function checkMigrations() {
  const cmd = process.platform === 'win32' ? 'cmd.exe' : 'npx';
  const args =
    process.platform === 'win32'
      ? ['/c', 'npx', 'prisma', 'migrate', 'status', '--schema=packages/db/prisma/schema.prisma']
      : ['prisma', 'migrate', 'status', '--schema=packages/db/prisma/schema.prisma'];
  try {
    const { stdout } = await execFileAsync(cmd, args, { cwd: rootDir, timeout: 15000 });
    const upToDate = stdout.includes('Database schema is up to date');
    if (upToDate) {
      record('Migration status', true, 'Database schema is up to date');
    } else {
      record(
        'Migration status',
        false,
        stdout.trim().split(/\r?\n/).slice(-3).join(' '),
        'Run: npm run db:push (or npm --workspace=@apiwatch/db run deploy)'
      );
    }
  } catch (err) {
    const combined = `${err.stdout || ''}\n${err.stderr || ''}\n${err.message || ''}`
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('npm notice') && !l.startsWith('Command failed:'));
    record(
      'Migration status',
      false,
      combined.slice(-3).join(' '),
      'Ensure Postgres is running, then run: npm run db:push (or npm --workspace=@apiwatch/db run deploy)'
    );
  }
}

async function main() {
  await checkNodeVersion();
  await checkEnvVars();
  await checkDockerContainers();
  await checkPostgres();
  await checkRedis6380();
  await checkMigrations();

  await prisma.$disconnect().catch(() => {});

  console.info('\n=== APIWatch Doctor Checklist ===\n');
  let passed = 0;
  for (const r of results) {
    const badge = r.ok ? 'PASS' : 'FAIL';
    console.info(`[${badge}] ${r.name}: ${r.detail}`);
    if (!r.ok && r.fixHint) {
      console.info(`       Fix: ${r.fixHint}`);
    }
    if (r.ok) passed += 1;
  }

  console.info(`\nSummary: ${passed}/${results.length} checks passed.\n`);
  process.exit(passed === results.length ? 0 : 1);
}

main();
