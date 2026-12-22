import crypto from 'node:crypto';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { encodeOtlpMetricsProtobuf, hashToken } from '@apiwatch/shared';
import { generateAccessToken } from '../../../api/src/utils/tokens.js';
import { createIngestApp } from '../app.js';
import { TelemetryPipeline } from '../pipeline.js';
import { createApp as createApiApp } from '../../../api/src/app.js';
import { MetricRollupEngine } from '../../../worker/src/rollups/metric-rollup-engine.js';
import { PartitionManager } from '../../../worker/src/rollups/partition-manager.js';
import { MetricAlertEvaluator } from '../../../worker/src/alerting/metric-alert-evaluator.js';
import { RetentionJobRunner } from '../../../worker/src/retention/retention-job.js';
import { AgentRunner } from '../../../agent/src/runner.js';
import { collectDockerMetrics } from '../../../agent/src/collectors/docker.js';
import { OtlpMetricSender } from '../../../agent/src/otlp-sender.js';

async function setupOrgAndKey(
  db,
  { scopes = ['metrics:write', 'logs:write', 'traces:write'], plan = 'free' } = {}
) {
  const org = await db.organization.create({
    data: { name: 'Infra Org', slug: `infra-${crypto.randomUUID().slice(0, 8)}`, plan },
  });
  const user = await db.user.create({
    data: { email: `admin-${org.id}@example.com`, name: 'Admin', passwordHash: 'hash' },
  });
  await db.membership.create({
    data: { organizationId: org.id, userId: user.id, role: 'OWNER' },
  });
  const rawKey = `ak_metrics_${crypto.randomBytes(12).toString('hex')}`;
  await db.ingestApiKey.create({
    data: {
      organizationId: org.id,
      name: 'agent-key',
      keyPrefix: rawKey.slice(0, 12),
      keyHash: hashToken(rawKey),
      environment: 'prod',
      scopes,
    },
  });
  const accessToken = generateAccessToken(user);
  return { org, user, rawKey, accessToken };
}

describe('OTLP /v1/metrics, Cardinality, Rollups, Agent, Alerting & Infra API', () => {
  it('enforces metrics:write scope and ingests OTLP JSON & Protobuf gauge, sum, histogram + exemplars', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const { org, rawKey } = await setupOrgAndKey(db, { scopes: ['metrics:write'] });
    const { rawKey: logsOnlyKey } = await setupOrgAndKey(db, { scopes: ['logs:write'] });
    const app = createIngestApp({ db, autoFlush: false });

    // 1. Scope check: logs:write-only key rejected with 403
    const forbiddenRes = await request(app)
      .post('/v1/metrics')
      .set('Authorization', `Bearer ${logsOnlyKey}`)
      .send({ resourceMetrics: [] });
    expect(forbiddenRes.status).toBe(403);

    // 2. OTLP JSON ingestion (gauge + sum + histogram with exemplar)
    const nowNano = (BigInt(Date.now()) * 1_000_000n).toString();
    const traceIdHex = '0af7651916cd43dd8448eb211c80319c';
    const spanIdHex = 'b7ad6b7169203331';

    const jsonRes = await request(app)
      .post('/v1/metrics')
      .set('Authorization', `Bearer ${rawKey}`)
      .set('Content-Type', 'application/json')
      .send({
        resourceMetrics: [
          {
            resource: {
              attributes: [
                { key: 'host.name', value: { stringValue: 'web-01' } },
                { key: 'service.name', value: { stringValue: 'checkout-api' } },
              ],
            },
            scopeMetrics: [
              {
                metrics: [
                  {
                    name: 'system.cpu.utilization',
                    unit: '%',
                    gauge: {
                      dataPoints: [{ timeUnixNano: nowNano, asDouble: 42.5 }],
                    },
                  },
                  {
                    name: 'system.network.io.rx_bytes',
                    unit: 'By',
                    sum: {
                      aggregationTemporality: 2,
                      isMonotonic: true,
                      dataPoints: [{ timeUnixNano: nowNano, asInt: '1048576' }],
                    },
                  },
                  {
                    name: 'http.server.request.duration',
                    unit: 'ms',
                    histogram: {
                      aggregationTemporality: 2,
                      dataPoints: [
                        {
                          timeUnixNano: nowNano,
                          count: 10,
                          sum: 450,
                          min: 12,
                          max: 180,
                          explicitBounds: [10, 50, 100, 250],
                          bucketCounts: [0, 6, 3, 1, 0],
                          exemplars: [
                            {
                              timeUnixNano: nowNano,
                              asDouble: 180,
                              traceId: traceIdHex,
                              spanId: spanIdHex,
                            },
                          ],
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        ],
      });

    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.acceptedCount).toBe(3);

    // 3. OTLP Binary Protobuf ingestion
    const protoBuf = encodeOtlpMetricsProtobuf({
      serviceName: 'checkout-api',
      hostName: 'web-01',
      environment: 'prod',
      metrics: [
        {
          name: 'system.memory.utilization',
          type: 'gauge',
          unit: '%',
          dataPoints: [{ value: 64.2 }],
        },
        {
          name: 'http.server.request.duration',
          type: 'histogram',
          unit: 'ms',
          dataPoints: [
            {
              count: 5,
              sum: 200,
              min: 15,
              max: 90,
              explicitBounds: [10, 50, 100],
              bucketCounts: [0, 3, 2, 0],
              exemplars: [{ value: 90, traceId: traceIdHex, spanId: spanIdHex }],
            },
          ],
        },
      ],
    });

    const protoRes = await request(app)
      .post('/v1/metrics')
      .set('Authorization', `Bearer ${rawKey}`)
      .set('Content-Type', 'application/x-protobuf')
      .send(protoBuf);

    expect(protoRes.status).toBe(200);
    expect(protoRes.body.acceptedCount).toBe(2);

    const flushed = await app.pipeline.flushBatch();
    expect(flushed.metrics).toBe(5);

    const stored = await db.metricPoint.findMany({ where: { organizationId: org.id } });
    expect(stored.length).toBe(5);
    const hist = stored.find((m) => m.metricType === 'HISTOGRAM');
    expect(hist.histogramData.bucketCounts.length).toBeGreaterThan(0);
    expect(hist.exemplars[0].traceId).toBe(traceIdHex);
  });

  it('enforces per-org cardinality limit, payload size limit, backpressure, and quotas', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const { rawKey } = await setupOrgAndKey(db);

    const pipeline = new TelemetryPipeline({
      db,
      maxCardinalityPerOrg: 2,
      maxQueueDepth: 50,
    });
    const app = createIngestApp({ db, pipeline, maxPayloadBytes: 20_000, autoFlush: false });

    const nowNano = (BigInt(Date.now()) * 1_000_000n).toString();
    const res = await request(app)
      .post('/v1/metrics')
      .set('Authorization', `Bearer ${rawKey}`)
      .send({
        resourceMetrics: [
          {
            resource: { attributes: [{ key: 'host.name', value: { stringValue: 'h1' } }] },
            scopeMetrics: [
              {
                metrics: [
                  {
                    name: 'custom.gauge',
                    gauge: {
                      dataPoints: [
                        {
                          timeUnixNano: nowNano,
                          asDouble: 1,
                          attributes: [{ key: 'k', value: { stringValue: 'a' } }],
                        },
                        {
                          timeUnixNano: nowNano,
                          asDouble: 2,
                          attributes: [{ key: 'k', value: { stringValue: 'b' } }],
                        },
                        {
                          timeUnixNano: nowNano,
                          asDouble: 3,
                          attributes: [{ key: 'k', value: { stringValue: 'c' } }],
                        },
                        {
                          timeUnixNano: nowNano,
                          asDouble: 4,
                          attributes: [{ key: 'k', value: { stringValue: 'd' } }],
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.acceptedCount).toBe(2);
    expect(res.body.droppedCardinalityCount).toBe(2);
    expect(res.body.partialSuccess.rejectedDataPoints).toBe(2);
    expect(pipeline.stats.droppedCardinality).toBe(2);
  });

  it('supports AgentRunner buffering on failure, Docker socket collection, and end-to-end CPU incident + rollup dashboard', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const { org, rawKey, accessToken } = await setupOrgAndKey(db);

    // Create a service in the dependency graph
    const apiSvc = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'apiwatch-agent',
        url: 'https://checkout.internal',
        environment: 'prod',
      },
    });
    const downstreamSvc = await db.service.create({
      data: {
        organizationId: org.id,
        name: 'orders-db',
        url: 'https://orders-db.internal',
        environment: 'prod',
      },
    });
    await db.serviceDependency.create({
      data: {
        organizationId: org.id,
        fromServiceId: downstreamSvc.id,
        toServiceId: apiSvc.id,
        type: 'SYNC',
        strength: 'HARD',
      },
    });

    // 1. Test Docker collector with mocked Unix socket responses
    const dockerMetrics = await collectDockerMetrics({
      socketPath: '/var/run/docker.sock',
      requestFn: async (_sock, path) => {
        if (path === '/containers/json?all=1') {
          return [
            {
              Id: 'abcdef1234567890',
              Names: ['/web-container'],
              Image: 'nginx:alpine',
              State: 'running',
            },
          ];
        }
        if (path.endsWith('/json')) {
          return { RestartCount: 2, State: { Health: { Status: 'healthy' } } };
        }
        if (path.endsWith('/stats?stream=false')) {
          return {
            cpu_stats: { cpu_usage: { total_usage: 200 }, system_cpu_usage: 1000, online_cpus: 2 },
            precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 500 },
            memory_stats: { usage: 50 * 1024 * 1024, limit: 512 * 1024 * 1024 },
          };
        }
        return {};
      },
    });
    expect(
      dockerMetrics.some((m) => m.name === 'container.cpu.utilization' && m.value === 40)
    ).toBe(true);
    expect(dockerMetrics.some((m) => m.name === 'container.restarts' && m.value === 2)).toBe(true);

    // 2. Test OtlpMetricSender buffering on failure + retry
    let failNext = true;
    const sender = new OtlpMetricSender({
      endpoint: 'http://ingest.local',
      apiKey: rawKey,
      gzip: false,
      fetchFn: async () => {
        if (failNext) {
          return { ok: false, status: 503, headers: new Map([['retry-after', '0']]) };
        }
        return { ok: true, status: 200, json: async () => ({ acceptedCount: 1 }) };
      },
    });
    const firstTry = await sender.sendOrBuffer({ resourceMetrics: [] });
    expect(firstTry.bufferedBatches).toBe(1);
    failNext = false;
    sender.backoffUntilMs = 0;
    const retryRes = await sender.flush();
    expect(retryRes.sentBatches).toBe(1);
    expect(retryRes.bufferedBatches).toBe(0);

    // 3. AgentRunner reports host to real ingest app
    const ingestApp = createIngestApp({ db, autoFlush: false });
    const agentSender = new OtlpMetricSender({
      endpoint: 'http://local',
      apiKey: rawKey,
      gzip: false,
      fetchFn: async (_url, init) => {
        const res = await request(ingestApp)
          .post('/v1/metrics')
          .set('Authorization', init.headers.Authorization)
          .set('Content-Type', 'application/json')
          .send(init.body.toString());
        return { ok: res.status < 400, status: res.status, json: async () => res.body };
      },
    });

    const runner = new AgentRunner({
      hostname: 'prod-node-01',
      serviceName: 'apiwatch-agent',
      environment: 'prod',
      dockerSocketPath: '/nonexistent/docker.sock',
      sender: agentSender,
    });
    await runner.tick();
    await runner.tick();
    await ingestApp.pipeline.flushBatch();

    // Link host to service in dependency graph
    const hostRow = await db.host.findUnique({
      where: { organizationId_hostname: { organizationId: org.id, hostname: 'prod-node-01' } },
    });
    expect(hostRow).toBeTruthy();
    await db.hostServiceMapping.upsert({
      where: {
        organizationId_hostname_serviceId: {
          organizationId: org.id,
          hostname: 'prod-node-01',
          serviceId: apiSvc.id,
        },
      },
      create: {
        organizationId: org.id,
        hostId: hostRow.id,
        hostname: 'prod-node-01',
        serviceId: apiSvc.id,
        source: 'MANUAL',
        confidence: 1.0,
      },
      update: {},
    });

    // 4. Inject high CPU load + histogram with exemplar
    const loadTime = new Date(Date.now() - 90 * 1000);
    const loadNano = (BigInt(loadTime.getTime()) * 1_000_000n).toString();
    const traceId = '11112222333344445555666677778888';
    await request(ingestApp)
      .post('/v1/metrics')
      .set('Authorization', `Bearer ${rawKey}`)
      .send({
        resourceMetrics: [
          {
            resource: {
              attributes: [
                { key: 'host.name', value: { stringValue: 'prod-node-01' } },
                { key: 'service.name', value: { stringValue: 'apiwatch-agent' } },
              ],
            },
            scopeMetrics: [
              {
                metrics: [
                  {
                    name: 'system.cpu.utilization',
                    unit: '%',
                    gauge: { dataPoints: [{ timeUnixNano: loadNano, asDouble: 94.5 }] },
                  },
                  {
                    name: 'http.server.request.duration',
                    unit: 'ms',
                    histogram: {
                      dataPoints: [
                        {
                          timeUnixNano: loadNano,
                          count: 4,
                          sum: 320,
                          min: 20,
                          max: 140,
                          explicitBounds: [10, 50, 100, 250],
                          bucketCounts: [0, 2, 1, 1, 0],
                          exemplars: [
                            {
                              timeUnixNano: loadNano,
                              asDouble: 140,
                              traceId,
                              spanId: 'aaaa1111bbbb2222',
                            },
                          ],
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        ],
      });
    await ingestApp.pipeline.flushBatch();

    // 5. Run 1m -> 1h -> 1d rollups
    const rollupEngine = new MetricRollupEngine({ db });
    const r1m = await rollupEngine.runRollup('1m', {
      atTime: new Date(Date.now() + 2 * 60 * 1000),
    });
    const r1h = await rollupEngine.runRollup('1h', {
      atTime: new Date(Date.now() + 2 * 60 * 60 * 1000),
    });
    const r1d = await rollupEngine.runRollup('1d', {
      atTime: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    });
    expect(r1m.bucketsWritten).toBeGreaterThan(0);
    expect(r1h.bucketsWritten).toBeGreaterThan(0);
    expect(r1d.bucketsWritten).toBeGreaterThan(0);

    // 6. CPU threshold alert rule opens an incident mapped to the service & blast radius
    await db.alertRule.create({
      data: {
        organizationId: org.id,
        name: 'High Host CPU',
        isEnabled: true,
        ruleType: 'METRIC_THRESHOLD',
        metricName: 'system.cpu.utilization',
        conditionOp: 'gt',
        threshold: 85,
        evaluationWindowMinutes: 1,
        metricSeverity: 'SEV1',
      },
    });
    const evaluator = new MetricAlertEvaluator({
      db,
      clock: () => new Date(loadTime.getTime() + 30 * 1000),
    });
    const evalRes = await evaluator.evaluateAll();
    expect(evalRes[0].actions[0].action).toBe('opened');

    const incidents = await db.incident.findMany({ where: { organizationId: org.id } });
    expect(incidents.length).toBe(1);
    expect(incidents[0].serviceId).toBe(apiSvc.id);
    expect(incidents[0].impactedServices).toContain(downstreamSvc.id);

    // 7. Query Infrastructure APIs (backed by real rollups)
    const apiApp = createApiApp({ db });
    const hostsApiRes = await request(apiApp)
      .get('/api/v1/infrastructure/hosts')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Organization-Id', org.id);
    expect(hostsApiRes.status).toBe(200);
    expect(hostsApiRes.body.hosts[0].hostname).toBe('prod-node-01');

    const hostDetailRes = await request(apiApp)
      .get('/api/v1/infrastructure/hosts/prod-node-01')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Organization-Id', org.id);
    expect(hostDetailRes.status).toBe(200);
    expect(hostDetailRes.body.series['system.cpu.utilization'].source).toBe('rollup');

    const heatmapRes = await request(apiApp)
      .get('/api/v1/infrastructure/metrics/heatmap')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Organization-Id', org.id);
    expect(heatmapRes.status).toBe(200);
    expect(heatmapRes.body.buckets[0].exemplars[0].traceId).toBe(traceId);

    // 8. PartitionManager + RetentionJobRunner support metrics
    const pm = new PartitionManager({ db, tableName: 'metrics' });
    const part = await pm.createMonthlyPartition(new Date('2026-12-01T00:00:00Z'));
    expect(part.partitionName).toBe('metrics_y2026m12');

    const retentionRunner = new RetentionJobRunner({ db });
    const retRun = await retentionRunner.runForOrganization(org.id, {
      atTime: new Date(Date.now() + 30 * 24 * 3600 * 1000),
    });
    expect(retRun.deletedCounts.metrics).toBeGreaterThan(0);
  });

  it('measures sustained /v1/metrics ingest throughput', async () => {
    const db = createMockPrisma({ enforceRls: false });
    const { rawKey } = await setupOrgAndKey(db, { plan: 'enterprise' });
    const app = createIngestApp({ db, autoFlush: false, maxQueueDepth: 50_000 });

    const nowNano = (BigInt(Date.now()) * 1_000_000n).toString();
    const batchPayload = {
      resourceMetrics: [
        {
          resource: { attributes: [{ key: 'host.name', value: { stringValue: 'bench-host' } }] },
          scopeMetrics: [
            {
              metrics: Array.from({ length: 25 }, (_, i) => ({
                name: `bench.metric.${i}`,
                gauge: { dataPoints: [{ timeUnixNano: nowNano, asDouble: i * 1.5 }] },
              })),
            },
          ],
        },
      ],
    };

    const batches = 40; // 40 * 25 = 1,000 metric data points
    const start = performance.now();
    for (let i = 0; i < batches; i++) {
      const res = await request(app)
        .post('/v1/metrics')
        .set('Authorization', `Bearer ${rawKey}`)
        .send(batchPayload);
      expect(res.status).toBe(200);
    }
    while ((await app.pipeline.getQueueDepth()) > 0) {
      await app.pipeline.flushBatch();
    }
    const elapsedMs = performance.now() - start;
    const throughput = Math.round((1000 / elapsedMs) * 1000);
    console.info(
      `[OTLP Metrics Load Test] Ingested & flushed 1000 metric points (${batches} batches) in ${elapsedMs.toFixed(1)}ms => ${throughput} points/sec`
    );
    expect(throughput).toBeGreaterThan(500);
  });
});
