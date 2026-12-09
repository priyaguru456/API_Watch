import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Queue, Worker } from 'bullmq';
import { LeaderElector } from '../../apps/worker/src/scheduler/leader.js';
import { ServiceScheduler } from '../../apps/worker/src/scheduler/scheduler.js';
import { DeadLetterQueueManager } from '../../apps/worker/src/dlq.js';
import { createIntegrationContext } from './harness.js';

describe('BullMQ Scheduler, Leader Election, DLQ & Shutdown Integration (Real Redis)', () => {
  let ctx;

  beforeAll(async () => {
    ctx = await createIntegrationContext({ name: 'scheduler_queue' });
  });

  beforeEach(async () => {
    await ctx.truncateAll();
  });

  afterAll(async () => {
    if (ctx) await ctx.cleanup();
  });

  it('elects exactly one leader between two schedulers, prevents duplicate jobs, and recovers after leader crash', async () => {
    const org = await ctx.adminDb.organization.create({
      data: { name: 'Sched Org', slug: 'sched-org' },
    });
    await ctx.adminDb.service.create({
      data: {
        organizationId: org.id,
        name: 'Scheduled API',
        url: 'https://sched.example.com/health',
        interval: 60,
        regions: ['us-east-1'],
      },
    });

    const lockKey = `${ctx.bullmqPrefix}:scheduler:leader`;
    const queue = new Queue('service-checks', {
      connection: ctx.rawRedis,
      prefix: ctx.bullmqPrefix,
    });

    const leader1 = new LeaderElector({
      redis: ctx.rawRedis,
      lockKey,
      workerId: 'sched-1',
      leaseMs: 500,
      renewIntervalMs: 200,
    });
    const leader2 = new LeaderElector({
      redis: ctx.rawRedis,
      lockKey,
      workerId: 'sched-2',
      leaseMs: 500,
      renewIntervalMs: 200,
    });

    const sched1 = new ServiceScheduler({ db: ctx.adminDb, queue, leaderElector: leader1 });
    const sched2 = new ServiceScheduler({ db: ctx.adminDb, queue, leaderElector: leader2 });

    try {
      const won1 = await leader1.acquire();
      const won2 = await leader2.acquire();

      expect(won1).toBe(true);
      expect(won2).toBe(false);
      expect(leader1.isLeader).toBe(true);
      expect(leader2.isLeader).toBe(false);

      const nowMs = Date.now();
      const tick1 = await sched1.tick(nowMs);
      const tick2 = await sched2.tick(nowMs);

      expect(tick1.enqueued).toBe(1);
      expect(tick2.status).toBe('standby');
      expect(tick2.enqueued).toBe(0);

      // Simulate another tick in the same bucket even with cleared local cache -> BullMQ deduplicates by jobId
      sched1.enqueuedJobIds.clear();
      await sched1.tick(nowMs);
      const waitingJobs = await queue.getJobs(['waiting', 'delayed']);
      expect(waitingJobs).toHaveLength(1);

      // Simulate abrupt crash of leader1 (stop renewal timer without deleting Redis key)
      clearInterval(leader1.renewTimer);
      leader1.renewTimer = null;

      // Wait for leaseMs (500ms) to expire, then leader2 takes over
      await new Promise((r) => setTimeout(r, 650));
      const failoverWon = await leader2.acquire();
      expect(failoverWon).toBe(true);
      expect(leader2.isLeader).toBe(true);
    } finally {
      await leader1.release();
      await leader2.release();
      await queue.close();
    }
  });

  it('routes exhausted jobs to DLQ and performs graceful worker shutdown on in-flight jobs', async () => {
    const queue = new Queue('service-checks-dlq-test', {
      connection: ctx.rawRedis,
      prefix: ctx.bullmqPrefix,
    });
    const dlqQueue = new Queue('service-checks-dlq', {
      connection: ctx.rawRedis,
      prefix: ctx.bullmqPrefix,
    });
    const dlqManager = new DeadLetterQueueManager({ dlqQueue });

    let inFlightCompleted = false;
    let resolveStarted;
    const inFlightStarted = new Promise((r) => {
      resolveStarted = r;
    });

    const worker = new Worker(
      'service-checks-dlq-test',
      async (job) => {
        if (job.name === 'fail-to-dlq') {
          const err = new Error('Persistent upstream failure');
          if (job.attemptsMade + 1 >= (job.opts.attempts || 1)) {
            await dlqManager.sendToDlq({
              job: { ...job, attemptsMade: job.attemptsMade + 1 },
              error: err,
              errorType: 'SERVER_ERROR',
            });
          }
          throw err;
        }
        if (job.name === 'graceful-job') {
          resolveStarted();
          await new Promise((r) => setTimeout(r, 250));
          inFlightCompleted = true;
          return { ok: true };
        }
        return { ok: true };
      },
      {
        connection: ctx.rawRedis,
        prefix: ctx.bullmqPrefix,
        concurrency: 2,
      }
    );

    try {
      await worker.waitUntilReady();

      // 1. DLQ test: job fails twice and is sent to DLQ
      await queue.add(
        'fail-to-dlq',
        { serviceId: 'svc-dlq-1', organizationId: 'org-dlq-1' },
        { attempts: 2, backoff: { type: 'fixed', delay: 50 } }
      );

      // Poll briefly for DLQ entry
      let dlqJobs = [];
      for (let i = 0; i < 30; i++) {
        dlqJobs = await dlqQueue.getJobs(['waiting', 'delayed', 'completed']);
        if (dlqJobs.length > 0) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(dlqJobs).toHaveLength(1);
      expect(dlqJobs[0].data.serviceId).toBe('svc-dlq-1');
      expect(dlqJobs[0].data.errorType).toBe('SERVER_ERROR');

      // 2. Graceful shutdown test: wait for job to start, then call worker.close()
      await queue.add('graceful-job', { serviceId: 'svc-graceful' });
      await inFlightStarted;
      await worker.close();
      expect(inFlightCompleted).toBe(true);
    } finally {
      await worker.close().catch(() => {});
      await queue.close();
      await dlqQueue.close();
    }
  });
});
