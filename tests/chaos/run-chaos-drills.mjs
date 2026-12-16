import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to run chaos drills with NODE_ENV=production');
}
process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST = 'true';

if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('connection_limit')) {
  const sep = process.env.DATABASE_URL.includes('?') ? '&' : '?';
  process.env.DATABASE_URL = `${process.env.DATABASE_URL}${sep}connection_limit=30&pool_timeout=30`;
}

const { prisma, PrismaClient, seedProbeRegions } = await import('@apiwatch/db');
const { ServiceScheduler } = await import('../../apps/worker/src/scheduler/scheduler.js');
const { LeaderElector } = await import('../../apps/worker/src/scheduler/leader.js');
const { createCheckWorker } = await import('../../apps/worker/src/worker.js');
const { processAlertNotification } =
  await import('../../apps/worker/src/alerting/alert-processor.js');
const { EscalationEngine } = await import('../../apps/worker/src/alerting/escalation-engine.js');
const { createMockFleetServer } = await import('../load/mock-fleet.mjs');

const BASE_REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6380';
const BULLMQ_PREFIX = 'apiwatch';
const CHAOS_ORG_SLUG = 'chaos-drill-org';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function runDocker(args) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

async function ensureChaosOrg() {
  await seedProbeRegions(prisma);
  return prisma.organization.upsert({
    where: { slug: CHAOS_ORG_SLUG },
    create: {
      name: 'Chaos Drill Org',
      slug: CHAOS_ORG_SLUG,
      plan: 'enterprise',
      planCode: 'ENTERPRISE',
    },
    update: {},
  });
}

async function createTestService(
  orgId,
  { name, url, regions = ['us-east-1'], quorumCount = 1, failureThreshold = 1 } = {}
) {
  return prisma.service.create({
    data: {
      id: crypto.randomUUID(),
      organizationId: orgId,
      name,
      url,
      method: 'GET',
      environment: 'prod',
      interval: 60,
      timeout: 5,
      retries: 0,
      expectedStatus: 200,
      status: 'OPERATIONAL',
      regions,
      quorumCount,
      failureThreshold,
      successThreshold: 1,
      lastCheckedAt: new Date(Date.now() - 120_000),
    },
  });
}

function startMockWebhookServer() {
  const deliveries = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      deliveries.push({
        receivedAt: Date.now(),
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  return {
    deliveries,
    start: () =>
      new Promise((resolve) => {
        server.listen(0, '0.0.0.0', () => {
          const addr = server.address();
          resolve({ port: typeof addr === 'object' && addr ? addr.port : 0 });
        });
      }),
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

// ============================================================================
// Drill 1: Kill a worker mid-job
// ============================================================================
async function drillKillWorkerMidJob(org, fleetBaseUrl) {
  const queueName = 'chaos-kill-worker';
  const redis = new Redis(BASE_REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const queue = new Queue(queueName, { connection: redis, prefix: BULLMQ_PREFIX });
  await queue.obliterate({ force: true }).catch(() => {});

  const svc = await createTestService(org.id, {
    name: `chaos-kill-worker-${Date.now()}`,
    url: `${fleetBaseUrl}/fleet/kill-worker?status=503&delayMs=3000`,
    failureThreshold: 1,
  });

  // Start worker 1 with short lockDuration/stalledInterval so stalled job recovers quickly
  const w1 = createCheckWorker({
    db: prisma,
    redisUrl: BASE_REDIS_URL,
    bullmqPrefix: BULLMQ_PREFIX,
    queueName,
    concurrency: 2,
    workerId: 'chaos-w1',
    heartbeatIntervalMs: 60_000,
    workerOptions: { lockDuration: 4000, stalledInterval: 2000 },
  });

  let activeSeen = false;
  w1.worker.on('active', () => {
    activeSeen = true;
  });

  await queue.add(
    'check',
    { serviceId: svc.id, organizationId: org.id, region: 'us-east-1' },
    { jobId: `${svc.id}-1` }
  );

  const waitStart = Date.now();
  while (!activeSeen && Date.now() - waitStart < 10_000) {
    await sleep(50);
  }
  await sleep(150);
  // Force-close worker 1 mid-job (simulate crash)
  await w1.worker.close(true);
  await w1.heartbeat.stop();
  await w1.dlqQueue.close();
  await w1.connection.quit();

  // Start replacement worker 2 and wait for completion
  let completed = false;
  const w2 = createCheckWorker({
    db: prisma,
    redisUrl: BASE_REDIS_URL,
    bullmqPrefix: BULLMQ_PREFIX,
    queueName,
    concurrency: 2,
    workerId: 'chaos-w2',
    heartbeatIntervalMs: 60_000,
    workerOptions: { lockDuration: 10000, stalledInterval: 2000 },
  });
  w2.worker.on('completed', () => {
    completed = true;
  });

  // Wait for BullMQ stalled check (default 30s) or re-enqueue if needed
  const deadline = Date.now() + 45_000;
  while (!completed && Date.now() < deadline) {
    await sleep(250);
  }

  const incidents = await prisma.incident.findMany({ where: { serviceId: svc.id } });
  await w2.close();
  await queue.obliterate({ force: true }).catch(() => {});
  await queue.close();
  await redis.quit();

  return {
    drill: 'kill_worker_mid_job',
    passed: completed && incidents.length <= 1,
    activeSeenBeforeKill: activeSeen,
    recoveredByWorker2: completed,
    incidentCount: incidents.length,
    note: 'Assert <= 1 incident (no duplicate incidents after mid-job kill)',
  };
}

// ============================================================================
// Drill 2: Kill the scheduler (leader failover, zero duplicate jobs)
// ============================================================================
async function drillKillScheduler(org, fleetBaseUrl) {
  const queueName = 'chaos-kill-scheduler';
  const redis1 = new Redis(BASE_REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const redis2 = new Redis(BASE_REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const queue = new Queue(queueName, { connection: redis1, prefix: BULLMQ_PREFIX });
  await queue.obliterate({ force: true }).catch(() => {});

  const svc = await createTestService(org.id, {
    name: `chaos-sched-${Date.now()}`,
    url: `${fleetBaseUrl}/fleet/sched?status=200&delayMs=2`,
  });

  const lockKey = `apiwatch:chaos:sched-lock:${Date.now()}`;
  const l1 = new LeaderElector({
    redis: redis1,
    lockKey,
    leaseMs: 3000,
    renewIntervalMs: 1000,
    workerId: 'sched-1',
  });
  const l2 = new LeaderElector({
    redis: redis2,
    lockKey,
    leaseMs: 3000,
    renewIntervalMs: 1000,
    workerId: 'sched-2',
  });

  await l1.acquire();
  await l2.acquire();
  const l1WasLeader = l1.isLeader;
  const l2WasStandby = !l2.isLeader;

  // Scoped DB returning only svc
  const scopedDb = {
    service: { findMany: async () => [svc] },
    workflow: { findMany: async () => [] },
    browserMonitor: { findMany: async () => [] },
  };
  const s1 = new ServiceScheduler({ db: scopedDb, queue, leaderElector: l1, maxJitterPercent: 0 });
  const s2 = new ServiceScheduler({ db: scopedDb, queue, leaderElector: l2, maxJitterPercent: 0 });

  const now = Date.now();
  const r1 = await s1.tick(now);

  // Kill scheduler 1 without graceful release (simulate SIGKILL) -> wait for TTL expiry
  l1._stopRenewal();
  l1.stopped = true;
  // Wait for leaseMs (3000ms) TTL expiry
  await sleep(3300);
  await l2.acquire();
  const l2TookOver = l2.isLeader;
  const r2 = await s2.tick(now); // Same bucket -> deterministic jobId deduplicates!

  const waiting = await queue.getWaitingCount();
  await l2.release();
  await queue.obliterate({ force: true }).catch(() => {});
  await queue.close();
  await redis1.quit();
  await redis2.quit();

  return {
    drill: 'kill_scheduler',
    passed: l1WasLeader && l2WasStandby && l2TookOver && r1.enqueued === 1 && waiting === 1,
    l1WasLeader,
    l2WasStandby,
    l2TookOver,
    firstTickEnqueued: r1.enqueued,
    secondTickEnqueued: r2.enqueued,
    queueDepthAfterFailover: waiting,
  };
}

// ============================================================================
// Drill 3: Restart Redis (dedicated chaos Redis container)
// ============================================================================
async function drillRestartRedis(org, fleetBaseUrl) {
  const containerName = 'apiwatch-chaos-redis';
  const chaosPort = 16381;
  try {
    runDocker(['rm', '-f', containerName]);
  } catch {
    // ignore
  }
  runDocker([
    'run',
    '-d',
    '--name',
    containerName,
    '-p',
    `${chaosPort}:6379`,
    'redis:7.4.2-alpine',
    'redis-server',
    '--appendonly',
    'yes',
  ]);
  await sleep(1500);

  const chaosRedisUrl = `redis://127.0.0.1:${chaosPort}`;
  const queueName = 'chaos-redis-restart';
  const redis = new Redis(chaosRedisUrl, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const queue = new Queue(queueName, { connection: redis, prefix: BULLMQ_PREFIX });

  const svc = await createTestService(org.id, {
    name: `chaos-redis-${Date.now()}`,
    url: `${fleetBaseUrl}/fleet/redis?status=200&delayMs=2`,
  });

  await queue.add(
    'check',
    { serviceId: svc.id, organizationId: org.id },
    { jobId: `${svc.id}-before` }
  );

  // Restart Redis container mid-flight
  runDocker(['restart', containerName]);
  await sleep(2000);

  let completed = 0;
  const worker = createCheckWorker({
    db: prisma,
    redisUrl: chaosRedisUrl,
    bullmqPrefix: BULLMQ_PREFIX,
    queueName,
    concurrency: 2,
    workerId: 'chaos-redis-worker',
    heartbeatIntervalMs: 60_000,
  });
  worker.worker.on('completed', () => {
    completed += 1;
  });

  await queue.add(
    'check',
    { serviceId: svc.id, organizationId: org.id },
    { jobId: `${svc.id}-after` }
  );

  const deadline = Date.now() + 20_000;
  while (completed < 2 && Date.now() < deadline) {
    await sleep(100);
  }

  await worker.close();
  await queue.close();
  await redis.quit();
  try {
    runDocker(['rm', '-f', containerName]);
  } catch {
    // ignore
  }

  return {
    drill: 'restart_redis',
    passed: completed === 2,
    jobsCompletedAfterRedisRestart: completed,
    expectedJobs: 2,
  };
}

// ============================================================================
// Drill 4: Add Postgres latency via Toxiproxy
// ============================================================================
async function drillPostgresLatencyToxiproxy(org, fleetBaseUrl) {
  const toxiName = 'apiwatch-chaos-toxiproxy-pg';
  const toxiApiPort = 18474;
  const toxiPgPort = 15432;
  try {
    runDocker(['rm', '-f', toxiName]);
  } catch {
    // ignore
  }
  runDocker([
    'run',
    '-d',
    '--name',
    toxiName,
    '--network',
    'apiwatch_default',
    '-p',
    `${toxiApiPort}:8474`,
    '-p',
    `${toxiPgPort}:${toxiPgPort}`,
    'ghcr.io/shopify/toxiproxy:2.9.0',
  ]);
  await sleep(1500);

  // Create proxy to apiwatch-postgres:5432 + 250ms latency toxic
  await fetch(`http://127.0.0.1:${toxiApiPort}/proxies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'postgres_proxy',
      listen: `0.0.0.0:${toxiPgPort}`,
      upstream: 'apiwatch-postgres:5432',
      enabled: true,
    }),
  });
  await fetch(`http://127.0.0.1:${toxiApiPort}/proxies/postgres_proxy/toxics`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'pg_latency',
      type: 'latency',
      stream: 'downstream',
      toxicity: 1.0,
      attributes: { latency: 250, jitter: 50 },
    }),
  });

  const baseUrl = new URL(process.env.DATABASE_URL);
  baseUrl.hostname = '127.0.0.1';
  baseUrl.port = String(toxiPgPort);
  const toxiPrisma = new PrismaClient({ datasources: { db: { url: baseUrl.toString() } } });

  const svc = await createTestService(org.id, {
    name: `chaos-pg-latency-${Date.now()}`,
    url: `${fleetBaseUrl}/fleet/pg-lat?status=503&delayMs=5`,
    failureThreshold: 1,
  });

  const queueName = 'chaos-pg-latency';
  const redis = new Redis(BASE_REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const queue = new Queue(queueName, { connection: redis, prefix: BULLMQ_PREFIX });
  await queue.obliterate({ force: true }).catch(() => {});

  let completed = 0;
  const worker = createCheckWorker({
    db: toxiPrisma,
    redisUrl: BASE_REDIS_URL,
    bullmqPrefix: BULLMQ_PREFIX,
    queueName,
    concurrency: 2,
    workerId: 'chaos-pg-worker',
    heartbeatIntervalMs: 60_000,
  });
  worker.worker.on('completed', () => {
    completed += 1;
  });

  await queue.add('check', { serviceId: svc.id, organizationId: org.id }, { jobId: `${svc.id}-1` });
  await queue.add('check', { serviceId: svc.id, organizationId: org.id }, { jobId: `${svc.id}-2` });

  const deadline = Date.now() + 90_000;
  while (completed < 2 && Date.now() < deadline) {
    await sleep(100);
  }

  const incidents = await prisma.incident.findMany({ where: { serviceId: svc.id } });
  await worker.close();
  await toxiPrisma.$disconnect();
  await queue.obliterate({ force: true }).catch(() => {});
  await queue.close();
  await redis.quit();
  try {
    runDocker(['rm', '-f', toxiName]);
  } catch {
    // ignore
  }

  return {
    drill: 'postgres_latency_toxiproxy',
    passed: completed === 2 && incidents.length === 1,
    completedChecksThrough250msToxic: completed,
    incidentCount: incidents.length,
  };
}

// ============================================================================
// Drill 5: Cut a probe region (quorum protection)
// ============================================================================
async function drillCutProbeRegion(org, fleetBaseUrl) {
  const svc = await createTestService(org.id, {
    name: `chaos-region-${Date.now()}`,
    url: `${fleetBaseUrl}/fleet/region?status=503&delayMs=2`,
    regions: ['us-east-1', 'eu-west-1'],
    quorumCount: 2,
    failureThreshold: 1,
  });

  const queueName = 'chaos-cut-region';
  const redis = new Redis(BASE_REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const queue = new Queue(queueName, { connection: redis, prefix: BULLMQ_PREFIX });
  await queue.obliterate({ force: true }).catch(() => {});

  let completed = 0;
  const worker = createCheckWorker({
    db: prisma,
    redisUrl: BASE_REDIS_URL,
    bullmqPrefix: BULLMQ_PREFIX,
    queueName,
    concurrency: 2,
    region: 'us-east-1',
    workerId: 'chaos-region-us',
    heartbeatIntervalMs: 60_000,
  });
  worker.worker.on('completed', () => {
    completed += 1;
  });

  // Only us-east-1 runs (eu-west-1 region is cut) -> quorum=2 must NOT trigger false incident
  await queue.add(
    'check',
    { serviceId: svc.id, organizationId: org.id, region: 'us-east-1' },
    { jobId: `${svc.id}-us` }
  );

  const deadline = Date.now() + 15_000;
  while (completed < 1 && Date.now() < deadline) {
    await sleep(100);
  }

  const incidentsAfter1Region = await prisma.incident.findMany({ where: { serviceId: svc.id } });
  await worker.close();
  await queue.obliterate({ force: true }).catch(() => {});
  await queue.close();
  await redis.quit();

  return {
    drill: 'cut_probe_region',
    passed: completed === 1 && incidentsAfter1Region.length === 0,
    singleRegionFailedCompleted: completed,
    incidentsWithQuorum2: incidentsAfter1Region.length,
    note: 'With eu-west-1 cut and quorumCount=2, single-region failure does not open false-positive incident',
  };
}

// ============================================================================
// Drill 6: Slow notification provider via Toxiproxy + escalation timing
// ============================================================================
async function drillSlowNotificationProvider(org) {
  const webhook = startMockWebhookServer();
  const { port: webhookPort } = await webhook.start();

  const toxiName = 'apiwatch-chaos-toxiproxy-notify';
  const toxiApiPort = 18475;
  const toxiNotifyPort = 19095;
  try {
    runDocker(['rm', '-f', toxiName]);
  } catch {
    // ignore
  }
  runDocker([
    'run',
    '-d',
    '--name',
    toxiName,
    '--add-host',
    'host.docker.internal:host-gateway',
    '-p',
    `${toxiApiPort}:8474`,
    '-p',
    `${toxiNotifyPort}:${toxiNotifyPort}`,
    'ghcr.io/shopify/toxiproxy:2.9.0',
  ]);
  await sleep(1500);

  await fetch(`http://127.0.0.1:${toxiApiPort}/proxies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'notify_proxy',
      listen: `0.0.0.0:${toxiNotifyPort}`,
      upstream: `host.docker.internal:${webhookPort}`,
      enabled: true,
    }),
  });
  await fetch(`http://127.0.0.1:${toxiApiPort}/proxies/notify_proxy/toxics`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'slow_notify',
      type: 'latency',
      stream: 'downstream',
      toxicity: 1.0,
      attributes: { latency: 1500, jitter: 100 },
    }),
  });

  const channel = await prisma.alertChannel.create({
    data: {
      organizationId: org.id,
      name: `chaos-webhook-${Date.now()}`,
      type: 'WEBHOOK',
      config: { url: `http://127.0.0.1:${toxiNotifyPort}/hook` },
      isEnabled: true,
    },
  });

  const policy = await prisma.escalationPolicy.create({
    data: {
      organizationId: org.id,
      name: `chaos-policy-${Date.now()}`,
      steps: {
        create: [
          { stepOrder: 1, delayMinutes: 0, targetType: 'CHANNEL', targetId: channel.id },
          { stepOrder: 2, delayMinutes: 0, targetType: 'CHANNEL', targetId: channel.id },
        ],
      },
    },
    include: { steps: true },
  });

  const incident = await prisma.incident.create({
    data: {
      organizationId: org.id,
      title: 'Chaos slow-notification test incident',
      severity: 'SEV1',
      status: 'DETECTED',
      escalationPolicyId: policy.id,
      currentEscalationStep: 0,
      lastEscalatedAt: new Date(Date.now() - 120_000),
    },
  });

  const alertQueueName = 'chaos-alert-notifications';
  const redis = new Redis(BASE_REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const alertQueue = new Queue(alertQueueName, { connection: redis, prefix: BULLMQ_PREFIX });
  await alertQueue.obliterate({ force: true }).catch(() => {});

  const processor = new Worker(
    alertQueueName,
    (job) => processAlertNotification(job, { db: prisma }),
    { connection: redis, prefix: BULLMQ_PREFIX }
  );
  const escEngine = new EscalationEngine({ db: prisma, alertQueue });

  const startMs = Date.now();
  await alertQueue.add('notify', {
    organizationId: org.id,
    incidentId: incident.id,
    channelId: channel.id,
    eventType: 'INCIDENT_OPENED',
  });
  await escEngine.processPendingEscalations();

  const deadline = Date.now() + 25_000;
  while (webhook.deliveries.length < 2 && Date.now() < deadline) {
    await sleep(100);
  }
  const elapsedMs = Date.now() - startMs;

  await processor.close();
  await alertQueue.obliterate({ force: true }).catch(() => {});
  await alertQueue.close();
  await redis.quit();
  await webhook.stop();
  try {
    runDocker(['rm', '-f', toxiName]);
  } catch {
    // ignore
  }

  return {
    drill: 'slow_notification_provider',
    passed: webhook.deliveries.length >= 2,
    deliveriesReceived: webhook.deliveries.length,
    alertTimingMs: elapsedMs,
    note: 'All notifications + escalation step delivered despite 1500ms Toxiproxy latency',
  };
}

// ============================================================================
// Drill 7: 10x check burst (bounded queues, no duplicate incidents)
// ============================================================================
async function drillBurst10x(org, fleetBaseUrl) {
  const queueName = 'chaos-burst-10x';
  const redis = new Redis(BASE_REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  const queue = new Queue(queueName, { connection: redis, prefix: BULLMQ_PREFIX });
  await queue.obliterate({ force: true }).catch(() => {});

  const svc = await createTestService(org.id, {
    name: `chaos-burst-${Date.now()}`,
    url: `${fleetBaseUrl}/fleet/burst?status=503&delayMs=2`,
    failureThreshold: 1,
  });

  const burstCount = 20;
  const jobs = [];
  for (let i = 0; i < burstCount; i++) {
    jobs.push({
      name: 'check',
      data: { serviceId: svc.id, organizationId: org.id },
      opts: { jobId: `${svc.id}-burst-${i}` },
    });
  }
  await queue.addBulk(jobs);

  let completed = 0;
  const worker = createCheckWorker({
    db: prisma,
    redisUrl: BASE_REDIS_URL,
    bullmqPrefix: BULLMQ_PREFIX,
    queueName,
    concurrency: 10,
    workerId: 'chaos-burst-worker',
    heartbeatIntervalMs: 60_000,
  });
  await worker.dlqQueue.obliterate({ force: true }).catch(() => {});
  worker.worker.on('completed', () => {
    completed += 1;
  });

  const deadline = Date.now() + 90_000;
  while (completed < burstCount && Date.now() < deadline) {
    await sleep(100);
  }

  const remainingWaiting = await queue.getWaitingCount();
  const dlqCount = await worker.dlqQueue.getWaitingCount();
  const incidents = await prisma.incident.findMany({ where: { serviceId: svc.id } });

  await worker.close();
  await queue.obliterate({ force: true }).catch(() => {});
  await queue.close();
  await redis.quit();

  return {
    drill: 'burst_10x_checks',
    passed: completed === burstCount && remainingWaiting === 0 && incidents.length === 1,
    burstCount,
    completed,
    remainingWaiting,
    dlqCount,
    incidentCount: incidents.length,
  };
}

// ============================================================================
// Main Runner
// ============================================================================
const fleet = createMockFleetServer({ port: 0, host: '127.0.0.1' });
const { port: fleetPort } = await fleet.start();
const fleetBaseUrl = `http://127.0.0.1:${fleetPort}`;
const org = await ensureChaosOrg();

const drills = [
  () => drillKillWorkerMidJob(org, fleetBaseUrl),
  () => drillKillScheduler(org, fleetBaseUrl),
  () => drillRestartRedis(org, fleetBaseUrl),
  () => drillPostgresLatencyToxiproxy(org, fleetBaseUrl),
  () => drillCutProbeRegion(org, fleetBaseUrl),
  () => drillSlowNotificationProvider(org),
  () => drillBurst10x(org, fleetBaseUrl),
];

const results = [];
for (const run of drills) {
  try {
    const res = await run();
    results.push(res);
    console.info(JSON.stringify(res));
  } catch (err) {
    const failRes = { drill: run.name, passed: false, error: err?.message || String(err) };
    results.push(failRes);
    console.error(JSON.stringify(failRes));
  }
}

await fleet.stop();
await prisma.$disconnect();
const allPassed = results.every((r) => r.passed);
process.exit(allPassed ? 0 : 1);
