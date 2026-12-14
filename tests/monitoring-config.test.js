import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { createWebhookServer } from '../monitoring/webhook-receiver/server.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');

describe('Local Monitoring Stack Configuration', () => {
  it('provisions all 8 required Prometheus alert rules', () => {
    const raw = fs.readFileSync(
      path.join(rootDir, 'monitoring', 'prometheus', 'alerts.yml'),
      'utf8'
    );
    const parsed = yaml.load(raw);
    const rules = parsed.groups?.[0]?.rules || [];
    const names = rules.map((r) => r.alert);

    expect(names).toEqual(
      expect.arrayContaining([
        'ApiWatchQueueBacklog',
        'ApiWatchSchedulerLag',
        'ApiWatchMissingHeartbeat',
        'ApiWatchHighErrorRate',
        'ApiWatchDatabaseSaturation',
        'ApiWatchPartitionJobFailure',
        'ApiWatchNotificationFailures',
        'ApiWatchCertificateExpirySoon',
      ])
    );
  });

  it('provisions Grafana datasource and dashboard JSON', () => {
    const ds = yaml.load(
      fs.readFileSync(
        path.join(
          rootDir,
          'monitoring',
          'grafana',
          'provisioning',
          'datasources',
          'prometheus.yml'
        ),
        'utf8'
      )
    );
    expect(ds.datasources[0].url).toBe('http://prometheus:9090');

    const dash = JSON.parse(
      fs.readFileSync(
        path.join(rootDir, 'monitoring', 'grafana', 'dashboards', 'apiwatch-overview.json'),
        'utf8'
      )
    );
    expect(dash.panels.length).toBeGreaterThanOrEqual(8);
  });

  it('receives and records Alertmanager webhook payloads', async () => {
    const server = createWebhookServer();
    await request(server)
      .post('/webhook')
      .send({
        status: 'firing',
        alerts: [{ status: 'firing', labels: { alertname: 'ApiWatchQueueBacklog' } }],
      })
      .expect(200);

    const res = await request(server).get('/alerts').expect(200);
    expect(res.body.count).toBeGreaterThanOrEqual(1);
    expect(res.body.events[res.body.events.length - 1].alerts[0].labels.alertname).toBe(
      'ApiWatchQueueBacklog'
    );
  });
});
