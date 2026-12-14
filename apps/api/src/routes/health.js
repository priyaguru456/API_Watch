import { Router } from 'express';
import { checkDatabaseHealth, prisma } from '@apiwatch/db';
import {
  createServiceMetrics,
  handleMetricsRequest,
  sampleDbPoolMetrics,
  sampleRedisLatency,
} from '@apiwatch/shared';
import { checkRedisHealth, getRedisClient } from '../config/redis.js';

export function createHealthRouter({
  db = prisma,
  redis = getRedisClient(),
  metrics = createServiceMetrics('apiwatch-api'),
} = {}) {
  const router = Router();

  /**
   * GET /metrics - Prometheus metrics endpoint (token or internal-IP protected)
   */
  router.get('/metrics', async (req, res) => {
    await handleMetricsRequest(metrics, req, res, {
      onBeforeScrape: async () => {
        await Promise.all([sampleDbPoolMetrics(db, metrics), sampleRedisLatency(redis, metrics)]);
      },
    });
  });

  /**
   * GET /health - Liveness probe
   */
  router.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'healthy',
      service: 'apiwatch-api',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * GET /ready - Readiness probe (verifies Postgres and Redis)
   */
  router.get('/ready', async (_req, res) => {
    const [dbResult, redisResult] = await Promise.all([
      checkDatabaseHealth(db),
      checkRedisHealth(redis),
    ]);

    const isAllReady = dbResult.isHealthy && redisResult.isHealthy;
    const statusCode = isAllReady ? 200 : 503;

    res.status(statusCode).json({
      status: isAllReady ? 'ready' : 'unhealthy',
      checks: {
        database: {
          status: dbResult.isHealthy ? 'healthy' : 'unhealthy',
          latencyMs: dbResult.latencyMs,
          ...(dbResult.error ? { error: dbResult.error } : {}),
        },
        redis: {
          status: redisResult.isHealthy ? 'healthy' : 'unhealthy',
          latencyMs: redisResult.latencyMs,
          ...(redisResult.error ? { error: redisResult.error } : {}),
        },
      },
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}

export const healthRouter = createHealthRouter();
