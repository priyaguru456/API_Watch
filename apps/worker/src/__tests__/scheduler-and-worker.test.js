import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { LeaderElector } from '../scheduler/leader.js';
import { ServiceScheduler } from '../scheduler/scheduler.js';
import { processServiceCheck, classifyError, isTransientError } from '../service-processor.js';
import { DeadLetterQueueManager } from '../dlq.js';
import { WorkerHeartbeat } from '../heartbeat.js';
import { createVaultService, MemoryKeyStore, EnvMasterKeyProvider } from '@apiwatch/vault';

// Mock Redis client for unit & fast integration tests
class MockRedis {
  constructor() {
    this.store = new Map();
    this.ttls = new Map();
  }

  async set(key, value, ...opts) {
    // Handle SET key value PX ms NX
    if (opts.includes('NX')) {
      if (this.store.has(key)) return null;
    }
    this.store.set(key, String(value));
    return 'OK';
  }

  async get(key) {
    return this.store.get(key) || null;
  }

  async del(key) {
    const deleted = this.store.delete(key);
    return deleted ? 1 : 0;
  }

  async eval(script, numKeys, key, ...args) {
    // Simulate leader renew and release scripts
    if (script.includes('pexpire')) {
      const expectedOwner = args[0];
      if (this.store.get(key) === expectedOwner) {
        return 1;
      }
      return 0;
    }
    if (script.includes('del')) {
      const expectedOwner = args[0];
      if (this.store.get(key) === expectedOwner) {
        this.store.delete(key);
        return 1;
      }
      return 0;
    }
    return 0;
  }
}

// In-Memory BullMQ Queue Mock supporting deduplication via deterministic jobId
class MockQueue {
  constructor(name = 'test-queue') {
    this.name = name;
    this.jobs = new Map(); // key: jobId -> job
    this.history = [];
  }

  async add(name, data, opts = {}) {
    const jobId = opts.jobId || `job-${Math.random().toString(36).slice(2)}`;
    // Exact BullMQ deduplication: If job with jobId exists in queue, reject or ignore
    if (this.jobs.has(jobId)) {
      const err = new Error(`Job ${jobId} already exists`);
      err.code = 'JOB_EXISTS';
      throw err;
    }

    const job = {
      id: jobId,
      name,
      data,
      opts,
      attemptsMade: 0,
      timestamp: Date.now(),
    };

    this.jobs.set(jobId, job);
    this.history.push(job);
    return job;
  }

  getJobCount() {
    return this.jobs.size;
  }

  getJobs() {
    return Array.from(this.jobs.values());
  }

  clear() {
    this.jobs.clear();
    this.history = [];
  }
}

describe('Worker Scheduler & Check Worker Pipeline', () => {
  let db;
  let redis;
  let queue;
  let dlqQueue;
  let dlq;
  let vault;
  let org;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: false });
    redis = new MockRedis();
    queue = new MockQueue('service-checks');
    dlqQueue = new MockQueue('service-checks-dlq');
    dlq = new DeadLetterQueueManager({ dlqQueue });

    const masterKeyProvider = new EnvMasterKeyProvider({
      keys: { v1: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef' },
      activeKeyId: 'v1',
    });
    vault = createVaultService({ masterKeyProvider, keyStore: new MemoryKeyStore(), db });

    org = await db.organization.create({
      data: { name: 'Worker Test Org', slug: 'worker-test' },
    });
  });

  describe('Leader Election for Scheduler (Redis Lock)', () => {
    it('elects leader using Redis lock (SET NX PX) and keeps secondary in standby', async () => {
      const leader1 = new LeaderElector({
        redis,
        workerId: 'worker-node-1',
        lockKey: 'test:scheduler:leader',
      });

      const leader2 = new LeaderElector({
        redis,
        workerId: 'worker-node-2',
        lockKey: 'test:scheduler:leader',
      });

      // 1. Worker 1 acquires lock -> becomes leader
      const acquired1 = await leader1.acquire();
      expect(acquired1).toBe(true);
      expect(leader1.isLeader).toBe(true);

      // 2. Worker 2 tries to acquire -> rejected, remains in standby
      const acquired2 = await leader2.acquire();
      expect(acquired2).toBe(false);
      expect(leader2.isLeader).toBe(false);

      // 3. Worker 1 releases lock on shutdown
      await leader1.release();
      expect(leader1.isLeader).toBe(false);

      // 4. Worker 2 can now acquire lock
      const acquired2After = await leader2.acquire();
      expect(acquired2After).toBe(true);
      expect(leader2.isLeader).toBe(true);

      await leader2.release();
    });
  });

  describe('Check Execution, Vault Decryption, and Error Handling', () => {
    it('executes check, decrypts credentials, and persists CheckResult', async () => {
      const RAW_KEY = 'secret-service-bearer-token';
      const encCreds = await vault.encrypt(org.id, RAW_KEY);

      const service = await db.service.create({
        data: {
          organizationId: org.id,
          name: 'Payment Ping',
          url: 'https://example.com/health',
          method: 'GET',
          authType: 'bearer',
          encryptedCredentials: encCreds,
          expectedStatus: 200,
          interval: 60,
          timeout: 10,
        },
      });

      const job = {
        id: `${service.id}:100`,
        data: {
          serviceId: service.id,
          organizationId: org.id,
        },
        attemptsMade: 0,
      };

      const result = await processServiceCheck(job, { db, vault, dlq, region: 'us-east-1' });
      expect(result).toBeDefined();

      // Verify CheckResult was stored with correct fields
      const results = await db.checkResult.findMany({
        where: { serviceId: service.id },
      });
      expect(results).toHaveLength(1);
      const cr = results[0];
      expect(cr.serviceId).toBe(service.id);
      expect(cr.organizationId).toBe(org.id);
      expect(cr.region).toBe('us-east-1');
      expect(cr.statusCode).toBeDefined();
      expect(cr.checkedAt).toBeDefined();

      // Verify service lastCheckedAt was updated
      const updatedSvc = await db.service.findUnique({ where: { id: service.id } });
      expect(updatedSvc.lastCheckedAt).not.toBeNull();
    });

    it('classifies transient errors and routes exhausted failures to DLQ', async () => {
      expect(classifyError(new Error('getaddrinfo ENOTFOUND'))).toBe('DNS_RESOLUTION_FAILED');
      expect(classifyError(new Error('connect ECONNREFUSED'))).toBe('CONNECTION_REFUSED');
      expect(classifyError(new Error('Request timed out after 5000ms'))).toBe('TIMEOUT');
      expect(classifyError(null, 503)).toBe('SERVER_ERROR');

      expect(isTransientError('TIMEOUT')).toBe(true);
      expect(isTransientError('CONNECTION_REFUSED')).toBe(true);
      expect(isTransientError('SSRF_BLOCKED')).toBe(false);

      // Test DLQ routing on exhausted failure
      const failedJob = {
        id: 'job-failed-exhausted',
        data: { serviceId: 'svc-1', organizationId: org.id },
        attemptsMade: 3,
      };

      await dlq.sendToDlq({
        job: failedJob,
        error: 'Connection timeout after 3 retries',
        errorType: 'TIMEOUT',
      });

      expect(dlqQueue.getJobCount()).toBe(1);
      const dlqItem = dlqQueue.getJobs()[0];
      expect(dlqItem.data.errorType).toBe('TIMEOUT');
      expect(dlqItem.data.serviceId).toBe('svc-1');
      expect(dlqItem.data.attemptsMade).toBe(3);
    });

    it('records worker heartbeats in Redis', async () => {
      const heartbeat = new WorkerHeartbeat({
        redis,
        workerId: 'worker-node-alpha',
        intervalMs: 1000,
        ttlSeconds: 30,
      });

      heartbeat.incrementActive();
      await heartbeat.ping();

      const raw = await redis.get('apiwatch:worker:heartbeat:worker-node-alpha');
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw);
      expect(parsed.workerId).toBe('worker-node-alpha');
      expect(parsed.activeJobs).toBe(1);

      heartbeat.decrementActive(true);
      await heartbeat.ping();
      const raw2 = await redis.get('apiwatch:worker:heartbeat:worker-node-alpha');
      const parsed2 = JSON.parse(raw2);
      expect(parsed2.activeJobs).toBe(0);
      expect(parsed2.completedJobs).toBe(1);

      await heartbeat.stop();
      const rawAfterStop = await redis.get('apiwatch:worker:heartbeat:worker-node-alpha');
      expect(rawAfterStop).toBeNull();
    });
  });

  describe('Scale & Reliability Benchmark: 500 Seeded Services Scheduling', () => {
    it('runs 500 seeded services on schedule with NO duplicate or missed jobs', async () => {
      const TOTAL_SERVICES = 500;
      const intervals = [10, 30, 60, 120, 300];
      const environments = ['prod', 'staging', 'dev'];

      // 1. Seed 500 services across multiple tenants
      const seededServices = [];
      for (let i = 0; i < TOTAL_SERVICES; i++) {
        const interval = intervals[i % intervals.length];
        const env = environments[i % environments.length];

        const svc = await db.service.create({
          data: {
            organizationId: org.id,
            name: `Microservice-${i + 1}`,
            url: `https://example.com/api/v1/service-${i + 1}/health`,
            method: 'GET',
            environment: env,
            interval,
            timeout: 15,
            expectedStatus: 200,
            status: 'ACTIVE',
            lastCheckedAt: null, // Initial run: all services are due immediately
          },
        });
        seededServices.push(svc);
      }

      expect(seededServices).toHaveLength(TOTAL_SERVICES);

      // 2. Initialize Scheduler
      const scheduler = new ServiceScheduler({
        db,
        queue,
        maxJitterPercent: 0.15,
      });

      const fixedTime = 1700000000000; // Fixed timestamp for deterministic interval bucketing

      // 3. First Scheduler Tick: MUST enqueue all 500 due services (NO missed jobs)
      const tick1Result = await scheduler.tick(fixedTime);
      expect(tick1Result.totalActive).toBe(TOTAL_SERVICES);
      expect(tick1Result.enqueued).toBe(TOTAL_SERVICES);
      expect(tick1Result.skipped).toBe(0);

      // Queue must contain exactly 500 unique jobs
      expect(queue.getJobCount()).toBe(TOTAL_SERVICES);

      // 4. Verify each enqueued job has deterministic jobId = `${service.id}:${bucket}` and jitter delay
      const enqueuedJobs = queue.getJobs();
      const seenJobIds = new Set();

      for (const job of enqueuedJobs) {
        expect(job.opts.jobId).toBeDefined();
        // Check pattern serviceId_bucket (BullMQ v5 forbids ':' in custom jobId)
        expect(job.opts.jobId).toMatch(/^[0-9a-fA-F-]+_\d+$/);
        expect(job.opts.delay).toBeGreaterThanOrEqual(0);

        // Ensure no duplicate IDs exist among enqueued jobs
        expect(seenJobIds.has(job.opts.jobId)).toBe(false);
        seenJobIds.add(job.opts.jobId);
      }

      // 5. Second Scheduler Tick immediately in the same interval bucket:
      // MUST NOT enqueue any jobs (NO duplicate jobs)
      const tick2Result = await scheduler.tick(fixedTime + 500); // 500ms later in same bucket
      expect(tick2Result.totalActive).toBe(TOTAL_SERVICES);
      expect(tick2Result.enqueued).toBe(0);
      expect(tick2Result.skipped).toBe(TOTAL_SERVICES);

      // Queue count must strictly remain 500
      expect(queue.getJobCount()).toBe(TOTAL_SERVICES);

      // 6. Execute checks for a representative slice of the 500 services
      const sampleJobs = enqueuedJobs.slice(0, 10);
      for (const sampleJob of sampleJobs) {
        const execResult = await processServiceCheck(sampleJob, { db, vault, dlq });
        expect(execResult).toBeDefined();
        expect(execResult.checkResultId).toBeDefined();
      }

      // Check results recorded
      const storedResults = await db.checkResult.findMany({
        where: { organizationId: org.id },
      });
      expect(storedResults.length).toBeGreaterThanOrEqual(10);
      for (const cr of storedResults) {
        expect(cr.serviceId).toBeDefined();
        expect(cr.checkedAt).toBeDefined();
        expect(cr.statusCode).toBeDefined();
      }
    });
  });
});
