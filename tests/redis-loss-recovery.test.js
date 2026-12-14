import { describe, it, expect } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { ServiceScheduler } from '../apps/worker/src/scheduler/scheduler.js';

describe('Redis Loss Recovery (Queue Rebuild from Postgres)', () => {
  it('rebuilds BullMQ service-check queues from Postgres after total Redis loss', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const org = await db.organization.create({
      data: { name: 'Recovery Org', slug: 'recovery-org' },
    });
    await db.service.create({
      data: {
        organizationId: org.id,
        name: 'Primary API',
        url: 'https://api.example.com/health',
        interval: 30,
        status: 'OPERATIONAL',
        regions: ['us-east-1', 'eu-west-1'],
        lastCheckedAt: null,
      },
    });

    // Simulate BullMQ queue backed by Redis
    const redisJobs = new Map();
    const mockQueue = {
      add: async (_name, data, opts) => {
        if (redisJobs.has(opts.jobId)) {
          const err = new Error('Job already exists');
          err.code = 'JOB_EXISTS';
          throw err;
        }
        redisJobs.set(opts.jobId, data);
      },
    };

    const schedulerBeforeLoss = new ServiceScheduler({ db, queue: mockQueue });
    const firstTick = await schedulerBeforeLoss.tick(1_700_000_000_000);
    expect(firstTick.enqueued).toBe(2);
    expect(redisJobs.size).toBe(2);

    // Simulate total Redis loss (FLUSHALL / container restart)
    redisJobs.clear();
    expect(redisJobs.size).toBe(0);

    // A restarted scheduler (or next bucket tick) rebuilds the queue from Postgres
    const schedulerAfterLoss = new ServiceScheduler({ db, queue: mockQueue });
    const rebuildTick = await schedulerAfterLoss.tick(1_700_000_000_000);
    expect(rebuildTick.enqueued).toBe(2);
    expect(redisJobs.size).toBe(2);
  });
});
