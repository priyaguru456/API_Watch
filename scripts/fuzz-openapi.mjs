import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { createApp } from '../apps/api/src/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const openApiPath = path.join(rootDir, 'packages', 'client', 'openapi.json');
const schemaPath = path.join(rootDir, 'packages', 'db', 'prisma', 'schema.prisma');

const FUZZ_DB_NAME = 'apiwatch_fuzz_test';
const BASE_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgrespassword@localhost:5432/apiwatch?schema=public';
const REDIS_URL = process.env.TEST_REDIS_URL || 'redis://localhost:6380';
const REDIS_PREFIX = 'apiwatch:fuzz:';

const STACK_TRACE_PATTERNS = [
  /\bat\s+[A-Za-z0-9_$.]+\s+\([^)]+:\d+:\d+\)/,
  /node_modules[\\/]/,
  /PrismaClient[A-Za-z]*Error/,
  /ERR_ASSERTION/,
  /UnhandledPromiseRejection/,
];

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

async function setupFuzzDatabase() {
  const adminUrl = buildDbUrl('postgres');
  const fuzzUrl = buildDbUrl(FUZZ_DB_NAME);
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  await admin.$connect();
  try {
    const existing = await admin.$queryRawUnsafe(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      FUZZ_DB_NAME
    );
    if (existing.length === 0) {
      await admin.$executeRawUnsafe(`CREATE DATABASE "${FUZZ_DB_NAME}"`);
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
      stdio: 'pipe',
      env: { ...process.env, DATABASE_URL: fuzzUrl, DIRECT_URL: fuzzUrl },
    }
  );

  return fuzzUrl;
}

function generateMalformedPayloads(seed) {
  const arb = fc.oneof(
    fc.constant(null),
    fc.constant([]),
    fc.constant(''),
    fc.constant("' OR 1=1; DROP TABLE services; --"),
    fc.constant('<script>alert(1)</script>'),
    fc.constant({ __proto__: { role: 'ADMIN' }, constructor: { prototype: { isAdmin: true } } }),
    fc.dictionary(fc.string({ maxLength: 16 }), fc.oneof(fc.string(), fc.integer(), fc.boolean()), {
      maxKeys: 6,
    }),
    fc.record({
      name: fc.string({ maxLength: 120 }),
      url: fc.constantFrom('http://127.0.0.1:80', 'file:///etc/passwd', 'not-a-url', ''),
      interval: fc.oneof(fc.integer({ min: -1000, max: 1000000 }), fc.constant('invalid')),
    })
  );
  return fc.sample(arb, { seed, numRuns: 4 });
}

function resolvePathParams(rawPath, tenantBIds, malformedToken) {
  return rawPath.replace(/\{([^}]+)\}/g, (_m, paramName) => {
    const lower = paramName.toLowerCase();
    if (lower.includes('org')) return tenantBIds.orgId;
    if (lower.includes('service')) return tenantBIds.serviceId;
    return malformedToken;
  });
}

async function run() {
  const spec = JSON.parse(fs.readFileSync(openApiPath, 'utf8'));
  const externalUrl = process.env.FUZZ_API_URL || '';

  let server = null;
  let db = null;
  let redis = null;
  let baseUrl = externalUrl;

  try {
    if (!baseUrl) {
      const fuzzDbUrl = await setupFuzzDatabase();
      process.env.LOG_LEVEL = 'silent';
      process.env.DATABASE_URL = fuzzDbUrl;
      process.env.JWT_SECRET =
        process.env.JWT_SECRET || 'fuzz_jwt_secret_key_for_testing_only_1234567890';
      process.env.JWT_REFRESH_SECRET =
        process.env.JWT_REFRESH_SECRET || 'fuzz_refresh_secret_key_for_testing_only_123456';

      db = new PrismaClient({ datasources: { db: { url: fuzzDbUrl } } });
      await db.$connect();
      redis = new Redis(REDIS_URL, { keyPrefix: REDIS_PREFIX, maxRetriesPerRequest: 2 });
      const app = createApp({ db, redis });
      server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }

    const ts = Date.now();
    const sentinel = `TENANT_B_SECRET_SENTINEL_${ts}`;

    // Register Tenant A and Tenant B
    const regA = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `fuzz-a-${ts}@apiwatch.local`,
        password: 'FuzzPassword123!',
        name: 'Fuzz Tenant A',
        organizationName: `Fuzz Org A ${ts}`,
      }),
    }).then((r) => r.json());

    const regB = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `fuzz-b-${ts}@apiwatch.local`,
        password: 'FuzzPassword123!',
        name: 'Fuzz Tenant B',
        organizationName: `Fuzz Org B ${ts}`,
      }),
    }).then((r) => r.json());

    const tokenA = regA.accessToken;
    const orgA = regA.organization?.id || regA.organizations?.[0]?.id;
    const tokenB = regB.accessToken;
    const orgB = regB.organization?.id || regB.organizations?.[0]?.id;

    if (!tokenA || !tokenB || !orgA || !orgB) {
      throw new Error('Failed to register Tenant A / Tenant B for fuzzing');
    }

    // Create a secret marker service in Tenant B
    const svcBRes = await fetch(`${baseUrl}/api/v1/services`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
        'X-Organization-Id': orgB,
      },
      body: JSON.stringify({
        name: sentinel,
        url: 'https://example.com/health',
        method: 'GET',
        interval: 60,
      }),
    }).then((r) => r.json());

    const serviceBId = svcBRes.service?.id || svcBRes.id || '00000000-0000-0000-0000-000000000002';
    const tenantBIds = { orgId: orgB, serviceId: serviceBId };

    const paths = Object.entries(spec.paths || {});
    let totalRequests = 0;
    let endpointsFuzzed = 0;
    const statusBuckets = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
    const failures = [];

    const malformedTokens = ['invalid-uuid', '../etc/passwd', "' OR 1=1--", '0'];
    const payloads = generateMalformedPayloads(42);

    for (const [rawPath, pathItem] of paths) {
      // Skip auth logout/password-reset endpoints that would invalidate our own token
      if (rawPath.includes('/auth/logout') || rawPath.includes('/auth/reset-password')) {
        continue;
      }

      for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
        if (!pathItem[method]) continue;
        endpointsFuzzed++;

        const cases = method === 'get' || method === 'delete' ? [undefined, undefined] : payloads;
        for (let i = 0; i < cases.length; i++) {
          const targetPath = resolvePathParams(
            rawPath,
            tenantBIds,
            malformedTokens[i % malformedTokens.length]
          );
          const query = i % 2 === 0 ? '?limit=-1&offset=abc&q=%27%20OR%201=1--' : '';
          const url = `${baseUrl}${targetPath}${query}`;

          const headers = {
            Authorization: `Bearer ${tokenA}`,
            'X-Organization-Id': orgA,
          };
          let body;
          if (cases[i] !== undefined) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(cases[i]);
          }

          totalRequests++;
          const res = await fetch(url, {
            method: method.toUpperCase(),
            headers,
            body,
            signal: AbortSignal.timeout(10000),
          });

          const text = await res.text();
          if (res.status >= 500) {
            statusBuckets['5xx']++;
            failures.push({
              type: '5XX',
              method: method.toUpperCase(),
              path: rawPath,
              status: res.status,
              snippet: text.slice(0, 200),
            });
          } else if (res.status >= 400) {
            statusBuckets['4xx']++;
          } else if (res.status >= 300) {
            statusBuckets['3xx']++;
          } else {
            statusBuckets['2xx']++;
          }

          for (const pat of STACK_TRACE_PATTERNS) {
            if (pat.test(text)) {
              failures.push({
                type: 'STACK_TRACE',
                method: method.toUpperCase(),
                path: rawPath,
                status: res.status,
                snippet: text.slice(0, 200),
              });
              break;
            }
          }

          if (text.includes(sentinel) || (text.includes(orgB) && !url.includes(orgB))) {
            failures.push({
              type: 'CROSS_TENANT_LEAK',
              method: method.toUpperCase(),
              path: rawPath,
              status: res.status,
              snippet: text.slice(0, 200),
            });
          }
        }
      }
    }

    const summary = {
      endpointsFuzzed,
      totalRequests,
      statusBuckets,
      failuresCount: failures.length,
      failures: failures.slice(0, 20),
    };

    console.info(JSON.stringify(summary, null, 2));

    if (failures.length > 0) {
      console.error(`OpenAPI fuzzing failed with ${failures.length} violation(s).`);
      process.exit(1);
    } else {
      console.info('OpenAPI fuzzing passed: 0 5xx, 0 stack traces, 0 cross-tenant leaks.');
      process.exit(0);
    }
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    if (redis) {
      await redis.quit().catch(() => {});
    }
    if (db) {
      await db.$disconnect().catch(() => {});
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
