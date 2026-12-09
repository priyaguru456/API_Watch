import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, it, expect } from 'vitest';
import {
  startServer as startApiServer,
  stopServer as stopApiServer,
} from '../apps/api/src/server.js';
import {
  startServer as startWorkerServer,
  stopServer as stopWorkerServer,
} from '../apps/worker/src/index.js';
import {
  startServer as startIngestServer,
  stopServer as stopIngestServer,
} from '../apps/ingest/src/server.js';
import {
  startServer as startStatusServer,
  stopServer as stopStatusServer,
} from '../apps/status/src/index.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const testEnv = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '0',
  INGEST_PORT: '0',
  WORKER_PORT: '0',
  STATUS_PORT: '0',
  DATABASE_URL: 'postgresql://postgres:postgrespassword@localhost:5432/apiwatch_test',
  REDIS_URL: 'redis://localhost:6380',
  REDIS_KEY_PREFIX: 'apiwatch:',
  JWT_SECRET: 'apiwatch_test_super_secret_jwt_key_at_least_32_chars',
  ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
};

const mockDb = {
  $queryRaw: async () => [{ '?column?': 1 }],
  $disconnect: async () => {},
};

const mockRedis = {
  status: 'ready',
  ping: async () => 'PONG',
  quit: async () => 'OK',
};

describe('Process Boot Smoke Tests', () => {
  it('boots api on a random port, serves /health and /ready, and stops cleanly', async () => {
    const instance = await startApiServer({
      port: 0,
      host: '127.0.0.1',
      db: mockDb,
      redis: mockRedis,
      env: testEnv,
    });

    try {
      expect(instance.port).toBeGreaterThan(0);

      const healthRes = await fetch(`http://127.0.0.1:${instance.port}/health`);
      expect(healthRes.status).toBe(200);
      const healthBody = await healthRes.json();
      expect(healthBody.status).toBe('healthy');

      const readyRes = await fetch(`http://127.0.0.1:${instance.port}/ready`);
      expect(readyRes.status).toBe(200);
      const readyBody = await readyRes.json();
      expect(readyBody.status).toBe('ready');
    } finally {
      await stopApiServer(instance.server, { db: mockDb, redis: mockRedis });
      expect(instance.server.listening).toBe(false);
    }
  });

  it('boots worker on a random port, serves /health and /ready, and stops cleanly', async () => {
    const instance = await startWorkerServer({
      port: 0,
      host: '127.0.0.1',
      startWorker: false,
      db: mockDb,
      connection: mockRedis,
      env: testEnv,
    });

    try {
      expect(instance.port).toBeGreaterThan(0);

      const healthRes = await fetch(`http://127.0.0.1:${instance.port}/health`);
      expect(healthRes.status).toBe(200);
      const healthBody = await healthRes.json();
      expect(healthBody.status).toBe('healthy');

      const readyRes = await fetch(`http://127.0.0.1:${instance.port}/ready`);
      expect(readyRes.status).toBe(200);
      const readyBody = await readyRes.json();
      expect(readyBody.status).toBe('ready');
    } finally {
      await stopWorkerServer(instance.server, { db: mockDb });
      expect(instance.server.listening).toBe(false);
    }
  });

  it('boots ingest on a random port, serves /health, and stops cleanly', async () => {
    const instance = await startIngestServer({
      port: 0,
      host: '127.0.0.1',
      db: mockDb,
      redis: null,
      autoFlush: false,
      env: testEnv,
    });

    try {
      expect(instance.port).toBeGreaterThan(0);

      const healthRes = await fetch(`http://127.0.0.1:${instance.port}/health`);
      expect(healthRes.status).toBe(200);
      const healthBody = await healthRes.json();
      expect(healthBody.status).toBe('ok');
    } finally {
      await stopIngestServer(instance.server, { app: instance.app, db: mockDb });
      expect(instance.server.listening).toBe(false);
    }
  });

  it('boots status on a random port, serves /health, and stops cleanly', async () => {
    const instance = await startStatusServer({
      port: 0,
      host: '127.0.0.1',
      db: mockDb,
      env: testEnv,
    });

    try {
      expect(instance.port).toBeGreaterThan(0);

      const healthRes = await fetch(`http://127.0.0.1:${instance.port}/health`);
      expect(healthRes.status).toBe(200);
      const healthBody = await healthRes.json();
      expect(healthBody.status).toBe('ok');
    } finally {
      await stopStatusServer(instance.server, { db: mockDb });
      expect(instance.server.listening).toBe(false);
    }
  });
});

describe('Startup Environment Validation', () => {
  const entrypoints = [
    { name: 'api', file: 'apps/api/src/server.js', expectedVars: ['DATABASE_URL', 'REDIS_URL'] },
    {
      name: 'worker',
      file: 'apps/worker/src/index.js',
      expectedVars: ['DATABASE_URL', 'REDIS_URL'],
    },
    { name: 'ingest', file: 'apps/ingest/src/server.js', expectedVars: ['DATABASE_URL'] },
    { name: 'status', file: 'apps/status/src/index.js', expectedVars: ['DATABASE_URL'] },
  ];

  for (const { name, file, expectedVars } of entrypoints) {
    it(`${name} exits with code 1 and lists missing env vars`, async () => {
      let failed = false;
      try {
        await execFileAsync(process.execPath, [path.join(rootDir, file)], {
          cwd: rootDir,
          env: {
            PATH: process.env.PATH,
            NODE_ENV: 'test',
            APIWATCH_SKIP_DOTENV: '1',
            DATABASE_URL: '',
            REDIS_URL: '',
          },
          timeout: 20000,
        });
      } catch (err) {
        failed = true;
        expect(err.code).toBe(1);
        for (const varName of expectedVars) {
          expect(err.stderr).toContain(varName);
        }
      }
      expect(failed).toBe(true);
    }, 25000);
  }
});
