import { ingestEnvSchema, isMainModule, validateEnvOrExit } from '@apiwatch/shared';
import { prisma } from '@apiwatch/db';
import { Redis } from 'ioredis';
import { createIngestApp } from './app.js';

export function createApp(options = {}) {
  return createIngestApp(options);
}

export async function stopServer(server, { app = null, redis = null, db = null } = {}) {
  if (app?.pipeline?.stop) {
    app.pipeline.stop();
  }
  if (server && server.listening) {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
  if (redis && redis.status !== 'wait' && redis.status !== 'end') {
    await redis.quit().catch(() => redis.disconnect());
  }
  if (!db) {
    await prisma.$disconnect().catch(() => {});
  }
}

export async function startServer(options = {}) {
  const parsedEnv = validateEnvOrExit('ingest', ingestEnvSchema, options.env ?? process.env);
  const port = options.port ?? parsedEnv.INGEST_PORT ?? 5001;
  const host = options.host ?? parsedEnv.HOST ?? '0.0.0.0';

  const redisUrl = options.redisUrl ?? parsedEnv.REDIS_URL ?? null;
  const ownRedis =
    options.redis !== undefined
      ? options.redis
      : redisUrl
        ? new Redis(redisUrl, {
            keyPrefix: parsedEnv.REDIS_KEY_PREFIX || 'apiwatch:',
            lazyConnect: true,
            maxRetriesPerRequest: 2,
          })
        : null;

  const app = createApp({
    db: options.db ?? prisma,
    redis: ownRedis,
    autoFlush: options.autoFlush ?? parsedEnv.NODE_ENV !== 'test',
    ...options,
  });

  const server = await new Promise((resolve, reject) => {
    const s = app.listen(port, host, () => resolve(s));
    s.once('error', reject);
  });

  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : port;

  return {
    app,
    server,
    port: boundPort,
    stop: () =>
      stopServer(server, {
        app,
        redis: options.redis === undefined ? ownRedis : null,
        db: options.db,
      }),
  };
}

if (isMainModule(import.meta.url)) {
  startServer()
    .then(({ app, port }) => {
      console.info(`APIWatch High-Throughput Ingest Service listening on port ${port}`);
      const shutdown = async () => {
        await stopServer(null, { app });
        process.exit(0);
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
    })
    .catch((err) => {
      console.error('Fatal error starting APIWatch Ingest Service:', err);
      process.exit(1);
    });
}
