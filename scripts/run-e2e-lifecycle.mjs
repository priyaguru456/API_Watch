import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const schemaPath = path.join(rootDir, 'packages', 'db', 'prisma', 'schema.prisma');

const E2E_DB_NAME = 'apiwatch_e2e_test';
const BASE_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgrespassword@localhost:5432/apiwatch?schema=public';
const REDIS_URL = process.env.TEST_REDIS_URL || 'redis://localhost:6380';
const REDIS_PREFIX = 'apiwatch:e2e:';

const API_PORT = 5050;
const WORKER_PORT = 5052;
const WEB_PORT = 5174;
const TARGET_PORT = 19101;
const WEBHOOK_PORT = 19102;

function buildDbUrl(dbName) {
  const u = new URL(BASE_DB_URL);
  u.pathname = `/${dbName}`;
  return u.toString();
}

function getPrismaEntrypoint() {
  const localEntry = path.join(
    rootDir,
    'packages',
    'db',
    'node_modules',
    'prisma',
    'build',
    'index.js'
  );
  if (fs.existsSync(localEntry)) return localEntry;
  return path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
}

async function resetEmptyDatabase() {
  const adminUrl = buildDbUrl('postgres');
  const e2eUrl = buildDbUrl(E2E_DB_NAME);

  const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  for (let attempt = 1; attempt <= 20; attempt++) {
    try {
      await admin.$connect();
      await admin.$queryRaw`SELECT 1`;
      break;
    } catch (err) {
      if (attempt === 20) throw err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  try {
    const existing = await admin.$queryRawUnsafe(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      E2E_DB_NAME
    );
    if (existing.length === 0) {
      await admin.$executeRawUnsafe(`CREATE DATABASE "${E2E_DB_NAME}"`);
    }
  } finally {
    await admin.$disconnect();
  }

  execFileSync(
    process.execPath,
    [
      getPrismaEntrypoint(),
      'db',
      'push',
      '--force-reset',
      '--accept-data-loss',
      '--skip-generate',
      '--schema',
      schemaPath,
    ],
    {
      cwd: rootDir,
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: e2eUrl, DIRECT_URL: e2eUrl },
    }
  );

  const e2eDb = new PrismaClient({ datasources: { db: { url: e2eUrl } } });
  await e2eDb.$connect();
  try {
    await e2eDb.$executeRawUnsafe(`
      DO $$
      DECLARE
        tbl TEXT;
      BEGIN
        FOR tbl IN
          SELECT tablename FROM pg_tables
          WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
        LOOP
          EXECUTE format('TRUNCATE TABLE %I.%I CASCADE', 'public', tbl);
        END LOOP;
      END $$;
    `);
  } finally {
    await e2eDb.$disconnect();
  }

  // Clear only apiwatch:e2e:* keys on Redis 6380
  const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: 2 });
  try {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', `${REDIS_PREFIX}*`, 'COUNT', 200);
      cursor = next;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== '0');
  } finally {
    await redis.quit();
  }

  return e2eUrl;
}

function startControlTargetServer() {
  let failing = false;
  let hits = 0;

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/__control/fail') {
      failing = true;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ failing: true }));
      return;
    }
    if (urlPath === '/__control/recover') {
      failing = false;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ failing: false }));
      return;
    }
    if (urlPath === '/__control/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ failing, hits }));
      return;
    }

    hits += 1;
    if (failing) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Simulated outage' }));
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, hits }));
    }
  });

  return new Promise((resolve) => {
    server.listen(TARGET_PORT, '127.0.0.1', () => resolve(server));
  });
}

function startWebhookReceiverServer() {
  const received = [];

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/__received') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ count: received.length, items: received }));
      return;
    }

    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = raw;
      try {
        body = JSON.parse(raw);
      } catch {
        // keep raw
      }
      received.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
        receivedAt: new Date().toISOString(),
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
    });
  });

  return new Promise((resolve) => {
    server.listen(WEBHOOK_PORT, '127.0.0.1', () => resolve(server));
  });
}

async function waitForHttp(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function spawnProc(label, cmd, args, extraEnv = {}) {
  const child = spawn(cmd, args, {
    cwd: rootDir,
    env: { ...process.env, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32' && cmd.endsWith('.cmd'),
  });
  child.stdout.on('data', (d) => {
    process.stdout.write(`[${label}] ${d}`);
  });
  child.stderr.on('data', (d) => {
    process.stderr.write(`[${label}] ${d}`);
  });
  return child;
}

async function main() {
  console.info('1. Resetting dedicated E2E database (empty state) & Redis apiwatch:e2e:*...');
  const e2eDbUrl = await resetEmptyDatabase();

  const targetServer = await startControlTargetServer();
  const webhookServer = await startWebhookReceiverServer();
  const children = [];

  try {
    const sharedEnv = {
      NODE_ENV: 'test',
      APIWATCH_SKIP_DOTENV: '1',
      DATABASE_URL: e2eDbUrl,
      DIRECT_URL: e2eDbUrl,
      REDIS_URL,
      REDIS_KEY_PREFIX: REDIS_PREFIX,
      JWT_SECRET: 'apiwatch_e2e_super_secret_jwt_key_at_least_32_characters',
      ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      CORS_ORIGIN: `http://127.0.0.1:${WEB_PORT}`,
      SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST: 'true',
      E2E_ORG_RATE_LIMIT_OVERRIDE: '1000',
      HOST: '127.0.0.1',
      PORT: String(API_PORT),
      WORKER_PORT: String(WORKER_PORT),
      LOG_LEVEL: 'warn',
    };

    console.info('2. Starting API, Worker, and Web servers...');
    const apiProc = spawnProc('api', process.execPath, ['apps/api/src/server.js'], sharedEnv);
    children.push(apiProc);

    const workerProc = spawnProc('worker', process.execPath, ['apps/worker/src/index.js'], {
      ...sharedEnv,
      NODE_ENV: 'development',
      LOG_LEVEL: 'info',
    });
    children.push(workerProc);

    const webViteBin = path.join(rootDir, 'apps', 'web', 'node_modules', 'vite', 'bin', 'vite.js');
    const viteBin = fs.existsSync(webViteBin)
      ? webViteBin
      : path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
    const webEnv = {
      ...sharedEnv,
      NODE_ENV: 'production',
      VITE_API_BASE_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
    };
    // Build once so Playwright never races Vite dev-server dependency re-optimization
    execFileSync(process.execPath, [viteBin, 'build', 'apps/web'], {
      cwd: rootDir,
      env: webEnv,
      stdio: 'inherit',
    });
    const webProc = spawnProc(
      'web',
      process.execPath,
      [viteBin, 'preview', 'apps/web', '--port', String(WEB_PORT), '--host', '127.0.0.1'],
      webEnv
    );
    children.push(webProc);

    await Promise.all([
      waitForHttp(`http://127.0.0.1:${API_PORT}/health`),
      waitForHttp(`http://127.0.0.1:${WORKER_PORT}/health`),
      waitForHttp(`http://127.0.0.1:${WEB_PORT}`),
    ]);
    console.info('3. All servers ready. Running Playwright E2E...');

    const extraArgs = process.argv.slice(2);
    const pwArgs =
      extraArgs.length > 0
        ? extraArgs
        : ['tests/e2e/full-lifecycle.spec.js', 'tests/e2e/visual-regression.spec.js'];

    const pwCli = path.join(rootDir, 'node_modules', '@playwright', 'test', 'cli.js');
    await new Promise((resolve, reject) => {
      const pwProc = spawn(process.execPath, [pwCli, 'test', '--reporter=line', ...pwArgs], {
        cwd: rootDir,
        stdio: 'inherit',
        env: {
          ...process.env,
          PLAYWRIGHT_BASE_URL: `http://127.0.0.1:${WEB_PORT}`,
          PLAYWRIGHT_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
          VITE_API_BASE_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
          E2E_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
          E2E_TARGET_URL: `http://127.0.0.1:${TARGET_PORT}`,
          E2E_WEBHOOK_URL: `http://127.0.0.1:${WEBHOOK_PORT}`,
          E2E_DATABASE_URL: e2eDbUrl,
        },
      });
      pwProc.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Playwright exited with code ${code}`));
      });
      pwProc.on('error', reject);
    });
  } finally {
    for (const c of children) {
      if (!c.killed) {
        c.kill('SIGKILL');
      }
    }
    targetServer.closeAllConnections?.();
    targetServer.close();
    webhookServer.closeAllConnections?.();
    webhookServer.close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
