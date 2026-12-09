import { createIngestApp } from './app.js';
import { prisma } from '@apiwatch/db';
import { Redis } from 'ioredis';

const port = process.env.INGEST_PORT || 5001;
const redisUrl = process.env.REDIS_URL || null;
const redisKeyPrefix = process.env.REDIS_KEY_PREFIX || 'apiwatch:';
const redis = redisUrl
  ? new Redis(redisUrl, { keyPrefix: redisKeyPrefix, lazyConnect: true, maxRetriesPerRequest: 2 })
  : null;

const app = createIngestApp({
  db: prisma,
  redis,
  autoFlush: process.env.NODE_ENV !== 'test',
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.info(`APIWatch High-Throughput Ingest Service listening on port ${port}`);
  });
}

export default app;
