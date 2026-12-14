import { apiEnvSchema, isMainModule, validateEnvOrExit } from '@apiwatch/shared';
import { prisma } from '@apiwatch/db';
import { createApp } from './app.js';
import { logger } from './config/logger.js';
import { getRedisClient } from './config/redis.js';

export { createApp };

/**
 * Stops a running API HTTP server and cleans up connections.
 * @param {import('node:http').Server} server
 * @param {object} [options]
 */
export async function stopServer(server, options = {}) {
  if (server && server.listening) {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }

  if (options.redis === undefined) {
    const redis = getRedisClient();
    if (redis && redis.status !== 'wait' && redis.status !== 'end') {
      await redis.quit().catch(() => redis.disconnect());
    }
  }

  if (!options.db) {
    await prisma.$disconnect().catch(() => {});
  }
}

/**
 * Validates env, creates the Express app, and starts listening.
 * @param {object} [options]
 */
export async function startServer(options = {}) {
  const parsedEnv = validateEnvOrExit('api', apiEnvSchema, options.env ?? process.env);
  const port = options.port ?? parsedEnv.PORT ?? 5000;
  const host = options.host ?? parsedEnv.HOST ?? '0.0.0.0';

  const app = createApp(options);

  const server = await new Promise((resolve, reject) => {
    const s = app.listen(port, host, () => resolve(s));
    s.once('error', reject);
  });

  // Bound request/header/keep-alive timeouts against slow-loris and hanging sockets
  server.requestTimeout = options.requestTimeout ?? 30_000;
  server.headersTimeout = options.headersTimeout ?? 15_000;
  server.keepAliveTimeout = options.keepAliveTimeout ?? 5_000;

  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : port;

  return {
    app,
    server,
    port: boundPort,
    stop: () => stopServer(server, options),
  };
}

if (isMainModule(import.meta.url)) {
  startServer()
    .then(({ server, port }) => {
      const host = process.env.HOST || '0.0.0.0';
      const mode = process.env.NODE_ENV || 'development';
      logger.info(`🚀 APIWatch API server running in ${mode} mode on http://${host}:${port}`);
      logger.info(`👉 Health check: http://${host}:${port}/health`);
      logger.info(`👉 Readiness check: http://${host}:${port}/ready`);

      const gracefulShutdown = async (signal) => {
        logger.info(`Received ${signal}. Gracefully shutting down API server...`);
        const forceTimer = setTimeout(() => {
          logger.error('Forceful shutdown timeout reached. Terminating process.');
          process.exit(1);
        }, 10000);

        try {
          await stopServer(server);
          clearTimeout(forceTimer);
          logger.info('API server closed gracefully.');
          process.exit(0);
        } catch (err) {
          logger.error({ err }, 'Error during graceful shutdown cleanup');
          process.exit(1);
        }
      };

      process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
      process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    })
    .catch((err) => {
      logger.error({ err }, 'Fatal error starting APIWatch API server');
      process.exit(1);
    });
}
