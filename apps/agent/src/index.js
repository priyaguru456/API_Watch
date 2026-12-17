#!/usr/bin/env node
import os from 'node:os';
import {
  collectCpuMetrics,
  collectLoadMetrics,
  collectMemoryAndSwapMetrics,
  collectDiskMetrics,
  collectNetworkMetrics,
  collectProcessMetrics,
  getHostResourceAttributes,
} from './collectors/host.js';
import { collectDockerMetrics } from './collectors/docker.js';
import { buildOtlpMetricsPayload, OtlpMetricSender } from './otlp-sender.js';

export class AgentRunner {
  constructor({
    endpoint = process.env.APIWATCH_ENDPOINT || 'http://localhost:5001',
    apiKey = process.env.APIWATCH_INGEST_KEY || '',
    hostname = process.env.APIWATCH_HOST || os.hostname(),
    serviceName = process.env.APIWATCH_SERVICE_NAME || 'apiwatch-agent',
    environment = process.env.APIWATCH_ENV || 'prod',
    intervalMs = Number(process.env.APIWATCH_INTERVAL_MS || 10_000),
    procPrefix = process.env.HOST_PROC_PREFIX || '/proc',
    dockerSocketPath = process.env.DOCKER_SOCKET_PATH || '/var/run/docker.sock',
    sender = null,
  } = {}) {
    this.hostname = hostname;
    this.serviceName = serviceName;
    this.environment = environment;
    this.intervalMs = intervalMs;
    this.procPrefix = procPrefix;
    this.dockerSocketPath = dockerSocketPath;
    this.prevCpuSnapshot = null;
    this.timer = null;

    this.sender =
      sender ||
      new OtlpMetricSender({
        endpoint,
        apiKey,
      });
  }

  async collectOnce() {
    const cpuRes = collectCpuMetrics(this.prevCpuSnapshot);
    this.prevCpuSnapshot = cpuRes.snapshot;

    const hostMetrics = [
      ...cpuRes.metrics,
      ...collectLoadMetrics(),
      ...collectMemoryAndSwapMetrics(this.procPrefix),
      ...collectDiskMetrics(this.procPrefix),
      ...collectNetworkMetrics(this.procPrefix),
      ...collectProcessMetrics(this.procPrefix),
    ];

    const dockerMetrics = await collectDockerMetrics({
      socketPath: this.dockerSocketPath,
    });

    const resourceAttributes = getHostResourceAttributes({
      hostname: this.hostname,
      serviceName: this.serviceName,
      environment: this.environment,
    });

    return buildOtlpMetricsPayload({
      resourceAttributes,
      metrics: [...hostMetrics, ...dockerMetrics],
    });
  }

  async tick() {
    const payload = await this.collectOnce();
    return this.sender.sendOrBuffer(payload);
  }

  start() {
    if (this.timer) return;
    // Prime CPU snapshot immediately, then run on interval
    this.tick().catch(() => {});
    this.timer = setInterval(() => {
      this.tick().catch(() => {});
    }, this.intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isDirectRun) {
  const runner = new AgentRunner();
  console.info(
    `[apiwatch-agent] Reporting host "${runner.hostname}" to ${runner.sender.endpoint} every ${runner.intervalMs}ms`
  );
  runner.start();
  const shutdown = () => {
    runner.stop();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
