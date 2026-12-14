import { describe, it, expect, beforeEach } from 'vitest';
import {
  createServiceMetrics,
  isAuthorizedMetricsRequest,
  isInternalMetricsIp,
  normalizeRouteLabel,
  sampleDbPoolMetrics,
  sampleRedisLatency,
} from '../metrics.js';

describe('Prometheus Service Metrics (@apiwatch/shared)', () => {
  let metrics;

  beforeEach(() => {
    metrics = createServiceMetrics('test-service', { registerDefaultMetrics: false });
  });

  it('normalizes UUID and numeric path segments to keep label cardinality bounded', () => {
    expect(
      normalizeRouteLabel({
        originalUrl: '/api/v1/services/550e8400-e29b-41d4-a716-446655440000/checks?limit=10',
      })
    ).toBe('/api/v1/services/:id/checks');

    expect(normalizeRouteLabel({ originalUrl: '/api/v1/incidents/42' })).toBe(
      '/api/v1/incidents/:id'
    );
  });

  it('identifies internal/loopback IPs and enforces METRICS_TOKEN when configured', () => {
    expect(isInternalMetricsIp('127.0.0.1')).toBe(true);
    expect(isInternalMetricsIp('::ffff:127.0.0.1')).toBe(true);
    expect(isInternalMetricsIp('172.18.0.5')).toBe(true);
    expect(isInternalMetricsIp('10.0.0.4')).toBe(true);
    expect(isInternalMetricsIp('203.0.113.10')).toBe(false);

    expect(
      isAuthorizedMetricsRequest(
        {
          headers: { authorization: 'Bearer secret-123' },
          socket: { remoteAddress: '203.0.113.10' },
        },
        { token: 'secret-123' }
      )
    ).toBe(true);

    expect(
      isAuthorizedMetricsRequest(
        { headers: { authorization: 'Bearer wrong' }, socket: { remoteAddress: '127.0.0.1' } },
        { token: 'secret-123' }
      )
    ).toBe(false);
  });

  it('records all required APIWatch metric families in Prometheus exposition format', async () => {
    metrics.httpRequestDurationSeconds.observe(
      { method: 'GET', route: '/health', status_code: '200' },
      0.012
    );
    metrics.httpRequestsTotal.inc({ method: 'GET', route: '/health', status_code: '200' });
    metrics.httpErrorsTotal.inc({ method: 'GET', route: '/boom', status_code: '500' });
    metrics.queueDepth.set({ queue: 'service-checks', state: 'waiting' }, 5);
    metrics.queueJobWaitSeconds.observe({ queue: 'service-checks' }, 0.25);
    metrics.jobDurationSeconds.observe(
      { queue: 'service-checks', job_type: 'service_check', status: 'success' },
      0.15
    );
    metrics.jobFailuresTotal.inc({
      queue: 'service-checks',
      job_type: 'service_check',
      reason: 'timeout',
    });
    metrics.dlqSize.set({ queue: 'service-checks-dlq' }, 2);
    metrics.schedulerLagSeconds.set(3.5);
    metrics.workerHeartbeatTimestampSeconds.set(
      { worker_id: 'w-1', region: 'us-east-1' },
      1700000000
    );
    metrics.probeHeartbeatTimestampSeconds.set(
      { probe_id: 'w-1', region: 'us-east-1' },
      1700000000
    );
    metrics.rateLimitHitsTotal.inc({ limiter: 'login', route: '/auth/login' });
    metrics.ssrfBlocksTotal.inc({ reason: 'SSRF_BLOCKED' });
    metrics.notificationsTotal.inc({ channel_type: 'WEBHOOK', status: 'success' });
    metrics.ingestEventsTotal.inc({ signal_type: 'traces', status: 'accepted' }, 10);
    metrics.ingestRejectionsTotal.inc({ reason: 'backpressure' });
    metrics.partitionJobRunsTotal.inc({ table: 'check_results', status: 'success' });
    metrics.tlsCertificateExpirySeconds.set({ host: 'api.apiwatch.local' }, 86400 * 30);

    const output = await metrics.register.metrics();
    expect(output).toContain('apiwatch_http_request_duration_seconds');
    expect(output).toContain('apiwatch_http_errors_total');
    expect(output).toContain('apiwatch_queue_depth');
    expect(output).toContain('apiwatch_queue_job_wait_seconds');
    expect(output).toContain('apiwatch_job_duration_seconds');
    expect(output).toContain('apiwatch_job_failures_total');
    expect(output).toContain('apiwatch_dlq_size');
    expect(output).toContain('apiwatch_scheduler_lag_seconds');
    expect(output).toContain('apiwatch_worker_heartbeat_timestamp_seconds');
    expect(output).toContain('apiwatch_probe_heartbeat_timestamp_seconds');
    expect(output).toContain('apiwatch_rate_limit_hits_total');
    expect(output).toContain('apiwatch_ssrf_blocks_total');
    expect(output).toContain('apiwatch_notifications_total');
    expect(output).toContain('apiwatch_ingest_events_total');
    expect(output).toContain('apiwatch_ingest_rejections_total');
    expect(output).toContain('apiwatch_partition_job_runs_total');
    expect(output).toContain('apiwatch_tls_certificate_expiry_seconds');
  });

  it('samples DB pool and Redis latency gracefully', async () => {
    const mockDb = {
      $queryRaw: async (strings) => {
        const sql = strings.join('');
        if (sql.includes('pg_stat_activity')) {
          return [
            { state: 'active', count: 3 },
            { state: 'idle', count: 7 },
          ];
        }
        return [{ '?column?': 1 }];
      },
    };
    const mockRedis = { status: 'ready', ping: async () => 'PONG' };

    await sampleDbPoolMetrics(mockDb, metrics);
    await sampleRedisLatency(mockRedis, metrics);

    const output = await metrics.register.metrics();
    expect(output).toContain('apiwatch_db_up{service="test-service"} 1');
    expect(output).toContain(
      'apiwatch_db_pool_connections{state="active",service="test-service"} 3'
    );
    expect(output).toContain('apiwatch_db_pool_connections{state="idle",service="test-service"} 7');
    expect(output).toContain('apiwatch_redis_up{service="test-service"} 1');
  });
});
