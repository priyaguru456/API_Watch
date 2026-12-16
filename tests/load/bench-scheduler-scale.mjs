import 'dotenv/config';
import crypto from 'node:crypto';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { prisma, createMockPrisma } from '@apiwatch/db';
import { ServiceScheduler } from '../../apps/worker/src/scheduler/scheduler.js';
import { createCheckWorker } from '../../apps/worker/src/worker.js';
import { createMockFleetServer } from './mock-fleet.mjs';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to run benchmark with NODE_ENV=production');
}
process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST = 'true';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6380';
const BULLMQ_PREFIX = 'apiwatch';
const QUEUE_NAME = 'service-checks-scale-bench';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

async function runScale(serviceCount, { concurrency = 50 } = {}) {
  const fleet = createMockFleetServer({ port: 0, host: '127.0.0.1' });
  const { port } = await fleet.start();
  const fleetBaseUrl = `http://127.0.0.1:${port}`;

  const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const queue = new Queue(QUEUE_NAME, { connection: redis, prefix: BULLMQ_PREFIX });
  await queue.obliterate({ force: true }).catch(() => {});

  const mockDb = createMockPrisma();
  const org = await mockDb.organization.create({
    data: { name: `Scale Org ${serviceCount}`, slug: `scale-${serviceCount}`, plan: 'enterprise' },
  });

  const dueAt = new Date(Date.now() - 120_000);
  const seededServices = [];
  for (let i = 0; i < serviceCount; i++) {
    const created = await mockDb.service.create({
      data: {
        id: crypto.randomUUID(),
        organizationId: org.id,
        name: `scale-svc-${i}`,
        url: `${fleetBaseUrl}/fleet/svc-${i}?delayMs=2`,
        method: 'GET',
        environment: 'prod',
        interval: 60,
        timeout: 5,
        retries: 0,
        expectedStatus: 200,
        status: 'OPERATIONAL',
        regions: ['us-east-1'],
        lastCheckedAt: dueAt,
      },
    });
    seededServices.push(created);
  }

  const scopedDb = new Proxy(mockDb, {
    get(target, prop) {
      if (prop === 'service') {
        return new Proxy(target.service, {
          get(sTarget, sProp) {
            if (sProp === 'findMany') return async () => seededServices;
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
    maxJitterPercent: 0,
  });

  const tickStart = performance.now();
  const tickStats = await scheduler.tick(Date.now());
  const schedulerTickMs = Number((performance.now() - tickStart).toFixed(1));
  if (!tickStats.enqueued) {
    throw new Error(`Scheduler enqueued 0 jobs: ${JSON.stringify(tickStats)}`);
  }
  const enqueueRatePerSec = Number(
    ((tickStats.enqueued / Math.max(1, schedulerTickMs)) * 1000).toFixed(1)
  );

  const durations = [];
  let completed = 0;
  let resolveAll;
  const allDone = new Promise((resolve) => {
    resolveAll = resolve;
  });

  const drainStart = performance.now();
  const workerBundle = createCheckWorker({
    db: mockDb,
    redisUrl: REDIS_URL,
    bullmqPrefix: BULLMQ_PREFIX,
    queueName: QUEUE_NAME,
    concurrency,
    workerId: `scale-worker-${serviceCount}`,
    heartbeatIntervalMs: 60_000,
  });

  workerBundle.worker.on('completed', (_job, result) => {
    completed += 1;
    if (result && typeof result.responseTimeMs === 'number') {
      durations.push(result.responseTimeMs);
    }
    if (completed >= tickStats.enqueued) {
      resolveAll();
    }
  });

  workerBundle.worker.on('failed', (_job, err) => {
    completed += 1;
    console.error(`Job failed: ${err?.message}`);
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
        450_000
      )
    ),
  ]);

  const workerDrainMs = Number((performance.now() - drainStart).toFixed(1));
  const sorted = [...durations].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);

  await workerBundle.close();
  await queue.obliterate({ force: true }).catch(() => {});
  await queue.close();
  await redis.quit();
  await fleet.stop();

  return {
    serviceCount,
    concurrency,
    schedulerTickMs,
    enqueuedCount: tickStats.enqueued,
    enqueueRatePerSec,
    completedCount: completed,
    mockFleetRequests: fleet.stats.totalRequests,
    workerDrainMs,
    workerThroughputChecksPerSec: Number(
      ((completed / Math.max(1, workerDrainMs)) * 1000).toFixed(1)
    ),
    probeLatencyMs: {
      mean: sorted.length ? Number((sum / sorted.length).toFixed(2)) : 0,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      max: sorted.length ? sorted[sorted.length - 1] : 0,
    },
  };
}

const only5000 = process.argv.includes('--5000');
if (!only5000) {
  const r1000 = await runScale(1000, { concurrency: 50 });
  console.info('SCALE_1000:', JSON.stringify(r1000));
}

const r5000 = await runScale(5000, { concurrency: 50 });
console.info('SCALE_5000:', JSON.stringify(r5000));

await prisma.$disconnect();
process.exit(0);
