import { isMainModule, statusEnvSchema, validateEnvOrExit } from '@apiwatch/shared';
import { prisma } from '@apiwatch/db';
import { createStatusApp } from './app.js';

export function createApp(options = {}) {
  return createStatusApp({ db: prisma, ...options });
}

export async function stopServer(server, options = {}) {
  if (server && server.listening) {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
  if (!options.db) {
    await prisma.$disconnect().catch(() => {});
  }
}

export async function startServer(options = {}) {
  const parsedEnv = validateEnvOrExit('status', statusEnvSchema, options.env ?? process.env);
  const port = options.port ?? parsedEnv.STATUS_PORT ?? 3002;
  const host = options.host ?? parsedEnv.HOST ?? '0.0.0.0';

  const app = createApp(options);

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
    stop: () => stopServer(server, options),
  };
}

if (isMainModule(import.meta.url)) {
  startServer()
    .then(({ server, port }) => {
      console.info(`[APIWatch Status] Read-only status app listening on port ${port}`);
      const shutdown = async () => {
        await stopServer(server);
        process.exit(0);
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
    })
    .catch((err) => {
      console.error('[APIWatch Status] Fatal error starting status app:', err);
      process.exit(1);
    });
}
