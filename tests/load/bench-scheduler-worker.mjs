import 'dotenv/config';
import crypto from 'node:crypto';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('connection_limit')) {
  const sep = process.env.DATABASE_URL.includes('?') ? '&' : '?';
  process.env.DATABASE_URL = `${process.env.DATABASE_URL}${sep}connection_limit=40&pool_timeout=60`;
}

const { prisma, seedProbeRegions } = await import('@apiwatch/db');
import { ServiceScheduler } from '../../apps/worker/src/scheduler/scheduler.js';
import { createCheckWorker } from '../../apps/worker/src/worker.js';
import { createMockFleetServer } from './mock-fleet.mjs';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to run load benchmark with NODE_ENV=production');
}
process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST = 'true';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6380';
const BULLMQ_PREFIX = 'apiwatch';
const QUEUE_NAME = 'service-checks-bench';
const BENCH_ORG_SLUG = 'load-bench-org';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

async function ensureBenchOrg() {
  await seedProbeRegions(prisma);
  return prisma.organization.upsert({
    where: { slug: BENCH_ORG_SLUG },
    create: {
      name: 'Load Benchmark Org',
      slug: BENCH_ORG_SLUG,
      plan: 'enterprise',
      planCode: 'ENTERPRISE',
    },
    update: {},
  });
}

async function seedServices(orgId, count, fleetBaseUrl) {
  await prisma.checkResult.deleteMany({ where: { organizationId: orgId } });
  await prisma.incident.deleteMany({ where: { organizationId: orgId } });
  await prisma.service.deleteMany({ where: { organizationId: orgId } });

  const batchSize = 500;
  const now = new Date(Date.now() - 120_000); // due immediately
  for (let offset = 0; offset < count; offset += batchSize) {
    const chunk = [];
    const limit = Math.min(count, offset + batchSize);
    for (let i = offset; i < limit; i++) {
      chunk.push({
        id: crypto.randomUUID(),
        organizationId: orgId,
        name: `bench-svc-${i}`,
        url: `${fleetBaseUrl}/fleet/svc-${i}?delayMs=2`,
        method: 'GET',
        environment: 'prod',
        interval: 60,
        timeout: 5000,
        retries: 0,
        expectedStatus: 200,
        status: 'OPERATIONAL',
        regions: ['us-east-1'],
        lastCheckedAt: now,
      });
    }
    await prisma.service.createMany({ data: chunk });
  }
}

async function runBenchmarkForScale(serviceCount, { concurrency = 50 } = {}) {
  const fleet = createMockFleetServer({ port: 0, host: '127.0.0.1' });
  const { port } = await fleet.start();
  const fleetBaseUrl = `http://127.0.0.1:${port}`;

  const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const queue = new Queue(QUEUE_NAME, { connection: redis, prefix: BULLMQ_PREFIX });
  await queue.obliterate({ force: true }).catch(() => {});

  const org = await ensureBenchOrg();
  const seedStart = performance.now();
  await seedServices(org.id, serviceCount, fleetBaseUrl);
  const seedDurationMs = Number((performance.now() - seedStart).toFixed(1));

  // Wrap db so scheduler only sees bench org's services
  const scopedDb = new Proxy(prisma, {
    get(target, prop) {
      if (prop === 'workflow' || prop === 'browserMonitor') {
        return new Proxy(target[prop], {
          get(mTarget, mProp) {
            if (mProp === 'findMany') return async () => [];
            return mTarget[mProp];
          },
        });
      }
      if (prop === 'service') {
        return new Proxy(target.service, {
          get(sTarget, sProp) {
            if (sProp === 'findMany') {
              return (args = {}) =>
                sTarget.findMany({
                  ...args,
                  where: { ...(args.where || {}), organizationId: org.id },
                });
            }
            return sTarget[sProp];
          },
        });
      }
      return target[prop];
    },
  });

  const scheduler = new ServiceScheduler({
    db: scopedDb,
    queue,
    maxJitterPercent: 0, // zero jitter for throughput measurement
  });

  const tickStart = performance.now();
  const tickStats = await scheduler.tick(Date.now());
  const schedulerTickMs = Number((performance.now() - tickStart).toFixed(1));
  console.info('Tick stats:', tickStats);

  const durations = [];
  let completed = 0;

  let resolveAll;
  const allDone = new Promise((resolve) => {
    resolveAll = resolve;
  });

  const drainStart = performance.now();
  const { worker, close } = createCheckWorker({
    db: prisma,
    redisUrl: REDIS_URL,
    bullmqPrefix: BULLMQ_PREFIX,
    queueName: QUEUE_NAME,
    concurrency,
    workerId: `bench-worker-${serviceCount}`,
    heartbeatIntervalMs: 60_000,
  });

  worker.on('completed', (job, result) => {
    completed += 1;
    if (
      completed === 1 ||
      completed === 25 ||
      completed % 100 === 0 ||
      completed === tickStats.enqueued
    ) {
      console.info(`Progress: ${completed}/${tickStats.enqueued}`);
    }
    if (result && typeof result.responseTimeMs === 'number') {
      durations.push(result.responseTimeMs);
    }
    if (completed >= tickStats.enqueued) {
      resolveAll();
    }
  });

  worker.on('failed', (_job, err) => {
    completed += 1;
    console.error(`Bench job failed (${completed}/${tickStats.enqueued}): ${err?.message}`);
    if (completed >= tickStats.enqueued) {
      resolveAll();
    }
  });

  await Promise.race([
    allDone,
    new Promise((_, reject) =>
      setTimeout(
        () =>
          reject(
            new Error(`Timeout waiting for ${tickStats.enqueued} jobs (completed=${completed})`)
          ),
        600_000
      )
    ),
  ]);

  const workerDrainMs = Number((performance.now() - drainStart).toFixed(1));
  const sorted = [...durations].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);

  await close();
  await queue.obliterate({ force: true }).catch(() => {});
  await queue.close();
  await redis.quit();
  await fleet.stop();

  const throughputChecksPerSec = Number(
    ((completed / Math.max(1, workerDrainMs)) * 1000).toFixed(1)
  );

  return {
    serviceCount,
    concurrency,
    seedDurationMs,
    schedulerTickMs,
    enqueuedCount: tickStats.enqueued,
    completedCount: completed,
    mockFleetRequests: fleet.stats.totalRequests,
    workerDrainMs,
    throughputChecksPerSec,
    latencyMs: {
      mean: sorted.length ? Number((sum / sorted.length).toFixed(2)) : 0,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      max: sorted.length ? sorted[sorted.length - 1] : 0,
    },
  };
}

const scales = process.argv
  .slice(2)
  .map((s) => parseInt(s, 10))
  .filter((n) => n > 0);
const targetScales = scales.length > 0 ? scales : [1000, 5000];

const results = [];
for (const scale of targetScales) {
  console.info(`Running scheduler + worker benchmark for ${scale} services...`);
  const res = await runBenchmarkForScale(scale, { concurrency: 25 });
  results.push(res);
  console.info(JSON.stringify(res, null, 2));
}

// Cleanup bench org data
const benchOrg = await prisma.organization.findUnique({ where: { slug: BENCH_ORG_SLUG } });
if (benchOrg) {
  await prisma.checkResult.deleteMany({ where: { organizationId: benchOrg.id } });
  await prisma.incident.deleteMany({ where: { organizationId: benchOrg.id } });
  await prisma.service.deleteMany({ where: { organizationId: benchOrg.id } });
  await prisma.organization.delete({ where: { id: benchOrg.id } });
}
await prisma.$disconnect();
process.exit(0);
