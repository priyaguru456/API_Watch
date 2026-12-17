import crypto from 'node:crypto';
import client from 'prom-client';

const UUID_SEGMENT_RE = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi;
const NUMERIC_SEGMENT_RE = /\/\d+(?=\/|$)/g;

/**
 * Normalizes a request path to prevent unbounded Prometheus label cardinality.
 * @param {import('express').Request | import('node:http').IncomingMessage} req
 * @returns {string}
 */
export function normalizeRouteLabel(req) {
  if (req?.route?.path) {
    const base = req.baseUrl || '';
    const routePath = req.route.path === '/' ? '' : req.route.path;
    return `${base}${routePath}` || '/';
  }
  const raw = (req?.originalUrl || req?.url || '/').split('?')[0];
  return raw.replace(UUID_SEGMENT_RE, '/:id').replace(NUMERIC_SEGMENT_RE, '/:id') || '/';
}

/**
 * Checks whether an IP address is loopback or RFC1918/ULA internal.
 * @param {string | undefined} rawIp
 * @returns {boolean}
 */
export function isInternalMetricsIp(rawIp) {
  if (!rawIp) return false;
  const ip = String(rawIp)
    .trim()
    .toLowerCase()
    .replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  if (ip.startsWith('172.')) {
    const second = parseInt(ip.split('.')[1] || '', 10);
    if (second >= 16 && second <= 31) return true;
  }
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

function timingSafeStringEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies whether a `/metrics` request is authorized (token or internal network).
 * @param {import('node:http').IncomingMessage} req
 * @param {{ token?: string, allowPublic?: boolean }} [options]
 * @returns {boolean}
 */
export function isAuthorizedMetricsRequest(req, options = {}) {
  const token = options.token !== undefined ? options.token : process.env.METRICS_TOKEN || '';
  if (token) {
    const authHeader = String(req.headers?.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerToken = String(req.headers?.['x-metrics-token'] || '').trim();
    const candidate = bearer || headerToken;
    return Boolean(candidate) && timingSafeStringEqual(candidate, token);
  }

  const allowPublic =
    options.allowPublic !== undefined
      ? options.allowPublic
      : process.env.METRICS_ALLOW_PUBLIC === 'true';
  if (allowPublic) return true;

  const remoteIp = req.socket?.remoteAddress || req.ip;
  return isInternalMetricsIp(remoteIp);
}

/**
 * Creates a `prom-client` Registry and standard APIWatch metrics for a process.
 * @param {string} serviceName
 * @param {{ registerDefaultMetrics?: boolean }} [options]
 */
export function createServiceMetrics(serviceName, options = {}) {
  const register = new client.Registry();
  register.setDefaultLabels({ service: serviceName });

  if (options.registerDefaultMetrics !== false) {
    client.collectDefaultMetrics({
      register,
      prefix: 'apiwatch_',
    });
  }

  const httpRequestDurationSeconds = new client.Histogram({
    name: 'apiwatch_http_request_duration_seconds',
    help: 'HTTP request latency in seconds',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [register],
  });

  const httpRequestsTotal = new client.Counter({
    name: 'apiwatch_http_requests_total',
    help: 'Total HTTP requests processed',
    labelNames: ['method', 'route', 'status_code'],
    registers: [register],
  });

  const httpErrorsTotal = new client.Counter({
    name: 'apiwatch_http_errors_total',
    help: 'Total HTTP 4xx and 5xx responses',
    labelNames: ['method', 'route', 'status_code'],
    registers: [register],
  });

  const queueDepth = new client.Gauge({
    name: 'apiwatch_queue_depth',
    help: 'Current BullMQ queue depth by queue and state',
    labelNames: ['queue', 'state'],
    registers: [register],
  });

  const queueJobWaitSeconds = new client.Histogram({
    name: 'apiwatch_queue_job_wait_seconds',
    help: 'Time a job waited in the queue before processing started',
    labelNames: ['queue'],
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 15, 30, 60],
    registers: [register],
  });

  const jobDurationSeconds = new client.Histogram({
    name: 'apiwatch_job_duration_seconds',
    help: 'Worker job execution duration in seconds',
    labelNames: ['queue', 'job_type', 'status'],
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60],
    registers: [register],
  });

  const jobFailuresTotal = new client.Counter({
    name: 'apiwatch_job_failures_total',
    help: 'Total failed worker jobs',
    labelNames: ['queue', 'job_type', 'reason'],
    registers: [register],
  });

  const dlqSize = new client.Gauge({
    name: 'apiwatch_dlq_size',
    help: 'Number of jobs currently in the Dead Letter Queue',
    labelNames: ['queue'],
    registers: [register],
  });

  const schedulerLagSeconds = new client.Gauge({
    name: 'apiwatch_scheduler_lag_seconds',
    help: 'Maximum scheduling lag for due services in seconds',
    registers: [register],
  });

  const schedulerTickDurationSeconds = new client.Histogram({
    name: 'apiwatch_scheduler_tick_duration_seconds',
    help: 'Duration of a ServiceScheduler tick in seconds',
    buckets: [0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [register],
  });

  const schedulerEnqueuedTotal = new client.Counter({
    name: 'apiwatch_scheduler_enqueued_total',
    help: 'Total service/workflow check jobs enqueued by the scheduler',
    registers: [register],
  });

  const workerHeartbeatTimestampSeconds = new client.Gauge({
    name: 'apiwatch_worker_heartbeat_timestamp_seconds',
    help: 'Unix timestamp of the last recorded worker heartbeat',
    labelNames: ['worker_id', 'region'],
    registers: [register],
  });

  const probeHeartbeatTimestampSeconds = new client.Gauge({
    name: 'apiwatch_probe_heartbeat_timestamp_seconds',
    help: 'Unix timestamp of the last recorded probe heartbeat',
    labelNames: ['probe_id', 'region'],
    registers: [register],
  });

  const workerActiveJobs = new client.Gauge({
    name: 'apiwatch_worker_active_jobs',
    help: 'Currently executing jobs on this worker',
    labelNames: ['worker_id', 'region'],
    registers: [register],
  });

  const dbPoolConnections = new client.Gauge({
    name: 'apiwatch_db_pool_connections',
    help: 'PostgreSQL connection counts by state',
    labelNames: ['state'],
    registers: [register],
  });

  const dbQueryDurationSeconds = new client.Histogram({
    name: 'apiwatch_db_query_duration_seconds',
    help: 'PostgreSQL health/query latency in seconds',
    labelNames: ['operation'],
    buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
    registers: [register],
  });

  const dbUp = new client.Gauge({
    name: 'apiwatch_db_up',
    help: 'Whether PostgreSQL is reachable (1 = up, 0 = down)',
    registers: [register],
  });

  const redisLatencySeconds = new client.Histogram({
    name: 'apiwatch_redis_latency_seconds',
    help: 'Redis command latency in seconds',
    labelNames: ['command'],
    buckets: [0.0005, 0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
    registers: [register],
  });

  const redisUp = new client.Gauge({
    name: 'apiwatch_redis_up',
    help: 'Whether Redis is reachable (1 = up, 0 = down)',
    registers: [register],
  });

  const rateLimitHitsTotal = new client.Counter({
    name: 'apiwatch_rate_limit_hits_total',
    help: 'Total requests rejected by rate limiters (HTTP 429)',
    labelNames: ['limiter', 'route'],
    registers: [register],
  });

  const ssrfBlocksTotal = new client.Counter({
    name: 'apiwatch_ssrf_blocks_total',
    help: 'Total outbound requests or URLs blocked by SSRF guard',
    labelNames: ['reason'],
    registers: [register],
  });

  const notificationsTotal = new client.Counter({
    name: 'apiwatch_notifications_total',
    help: 'Total alert notifications attempted by channel type and outcome',
    labelNames: ['channel_type', 'status'],
    registers: [register],
  });

  const ingestEventsTotal = new client.Counter({
    name: 'apiwatch_ingest_events_total',
    help: 'Total telemetry events ingested or flushed',
    labelNames: ['signal_type', 'status'],
    registers: [register],
  });

  const ingestRejectionsTotal = new client.Counter({
    name: 'apiwatch_ingest_rejections_total',
    help: 'Total telemetry ingest rejections by reason',
    labelNames: ['reason'],
    registers: [register],
  });

  const ingestQueueDepth = new client.Gauge({
    name: 'apiwatch_ingest_queue_depth',
    help: 'Current telemetry ingest buffer/stream queue depth',
    registers: [register],
  });

  const ingestCardinalityDroppedTotal = new client.Counter({
    name: 'apiwatch_ingest_cardinality_dropped_total',
    help: 'Total metric data points dropped due to per-organization cardinality limits',
    labelNames: ['organization_id'],
    registers: [register],
  });

  const partitionJobRunsTotal = new client.Counter({
    name: 'apiwatch_partition_job_runs_total',
    help: 'Total monthly partition maintenance runs by table and status',
    labelNames: ['table', 'status'],
    registers: [register],
  });

  const partitionJobLastSuccessTimestampSeconds = new client.Gauge({
    name: 'apiwatch_partition_job_last_success_timestamp_seconds',
    help: 'Unix timestamp of the last successful partition maintenance run',
    labelNames: ['table'],
    registers: [register],
  });

  const tlsCertificateExpirySeconds = new client.Gauge({
    name: 'apiwatch_tls_certificate_expiry_seconds',
    help: 'Seconds remaining until TLS certificate expiry for monitored endpoints',
    labelNames: ['host'],
    registers: [register],
  });

  const metrics = {
    serviceName,
    register,
    httpRequestDurationSeconds,
    httpRequestsTotal,
    httpErrorsTotal,
    queueDepth,
    queueJobWaitSeconds,
    jobDurationSeconds,
    jobFailuresTotal,
    dlqSize,
    schedulerLagSeconds,
    schedulerTickDurationSeconds,
    schedulerEnqueuedTotal,
    workerHeartbeatTimestampSeconds,
    probeHeartbeatTimestampSeconds,
    workerActiveJobs,
    dbPoolConnections,
    dbQueryDurationSeconds,
    dbUp,
    redisLatencySeconds,
    redisUp,
    rateLimitHitsTotal,
    ssrfBlocksTotal,
    notificationsTotal,
    ingestEventsTotal,
    ingestRejectionsTotal,
    ingestQueueDepth,
    ingestCardinalityDroppedTotal,
    partitionJobRunsTotal,
    partitionJobLastSuccessTimestampSeconds,
    tlsCertificateExpirySeconds,
  };

  return metrics;
}

let activeMetricsInstance = null;

/**
 * Registers the process-wide metrics instance for shared helpers (e.g., rate limiters, SSRF hooks).
 * @param {ReturnType<createServiceMetrics> | null} metrics
 */
export function setActiveMetrics(metrics) {
  activeMetricsInstance = metrics;
}

/**
 * Returns the process-wide metrics instance if registered.
 * @returns {ReturnType<createServiceMetrics> | null}
 */
export function getActiveMetrics() {
  return activeMetricsInstance;
}

/**
 * Express middleware that records HTTP request duration, counts, and 4xx/5xx errors.
 * @param {ReturnType<createServiceMetrics>} metrics
 */
export function httpMetricsMiddleware(metrics) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const urlPath = (req.originalUrl || req.url || '/').split('?')[0];
      if (urlPath === '/metrics') return;
      const elapsedSeconds = Number(process.hrtime.bigint() - start) / 1e9;
      const method = req.method || 'GET';
      const route = normalizeRouteLabel(req);
      const statusCode = String(res.statusCode || 0);

      metrics.httpRequestDurationSeconds.observe(
        { method, route, status_code: statusCode },
        elapsedSeconds
      );
      metrics.httpRequestsTotal.inc({ method, route, status_code: statusCode });
      if (res.statusCode >= 400) {
        metrics.httpErrorsTotal.inc({ method, route, status_code: statusCode });
      }
    });
    next();
  };
}

/**
 * Handles a `/metrics` HTTP request (works for both Express and raw `node:http`).
 * @param {ReturnType<createServiceMetrics>} metrics
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ token?: string, allowPublic?: boolean, onBeforeScrape?: () => Promise<void> | void }} [options]
 */
export async function handleMetricsRequest(metrics, req, res, options = {}) {
  if (!isAuthorizedMetricsRequest(req, options)) {
    const body = JSON.stringify({ error: 'Unauthorized metrics scrape' });
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(body);
    return;
  }

  if (typeof options.onBeforeScrape === 'function') {
    try {
      await options.onBeforeScrape();
    } catch {
      // Best-effort pre-scrape sampling; still serve existing metrics
    }
  }

  const output = await metrics.register.metrics();
  res.writeHead(200, { 'Content-Type': metrics.register.contentType });
  res.end(output);
}

/**
 * Samples PostgreSQL connection pool / activity state and query latency.
 * @param {any} db
 * @param {ReturnType<createServiceMetrics>} metrics
 */
export async function sampleDbPoolMetrics(db, metrics) {
  if (!db || typeof db.$queryRaw !== 'function') return;
  const start = process.hrtime.bigint();
  try {
    await db.$queryRaw`SELECT 1`;
    const elapsed = Number(process.hrtime.bigint() - start) / 1e9;
    metrics.dbQueryDurationSeconds.observe({ operation: 'health' }, elapsed);
    metrics.dbUp.set(1);

    const rows = await db.$queryRaw`
      SELECT COALESCE(state, 'background') AS state, COUNT(*)::int AS count
      FROM pg_stat_activity
      WHERE datname = current_database()
      GROUP BY COALESCE(state, 'background')
    `;
    let active = 0;
    let idle = 0;
    let waiting = 0;
    let total = 0;
    if (Array.isArray(rows)) {
      for (const row of rows) {
        const count = Number(row.count || 0);
        total += count;
        if (row.state === 'active') active += count;
        else if (row.state === 'idle') idle += count;
        else if (String(row.state).includes('idle in transaction')) waiting += count;
      }
    }
    metrics.dbPoolConnections.set({ state: 'active' }, active);
    metrics.dbPoolConnections.set({ state: 'idle' }, idle);
    metrics.dbPoolConnections.set({ state: 'waiting' }, waiting);
    metrics.dbPoolConnections.set({ state: 'total' }, total);
  } catch {
    metrics.dbUp.set(0);
  }
}

/**
 * Samples Redis ping latency and availability.
 * @param {any} redis
 * @param {ReturnType<createServiceMetrics>} metrics
 */
export async function sampleRedisLatency(redis, metrics) {
  if (!redis || typeof redis.ping !== 'function') return;
  const start = process.hrtime.bigint();
  try {
    if (redis.status === 'wait' && typeof redis.connect === 'function') {
      await redis.connect();
    }
    const pong = await redis.ping();
    const elapsed = Number(process.hrtime.bigint() - start) / 1e9;
    metrics.redisLatencySeconds.observe({ command: 'ping' }, elapsed);
    metrics.redisUp.set(pong === 'PONG' ? 1 : 0);
  } catch {
    metrics.redisUp.set(0);
  }
}
