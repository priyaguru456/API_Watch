import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@apiwatch/db';
import { BadRequestError, NotFoundError } from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';

const HOST_METRIC_NAMES = [
  'system.cpu.utilization',
  'system.cpu.user',
  'system.cpu.system',
  'system.memory.utilization',
  'system.memory.usage',
  'system.swap.utilization',
  'system.load.1m',
  'system.load.5m',
  'system.load.15m',
  'system.disk.utilization',
  'system.disk.io.read_bytes',
  'system.disk.io.write_bytes',
  'system.network.io.rx_bytes',
  'system.network.io.tx_bytes',
  'system.process.count',
];

const CONTAINER_METRIC_NAMES = [
  'container.cpu.utilization',
  'container.memory.usage',
  'container.memory.limit',
  'container.restarts',
  'container.health',
];

function parseTimeRange(req, defaultHours = 1) {
  const now = new Date();
  const from = req.query.from
    ? new Date(String(req.query.from))
    : new Date(now.getTime() - defaultHours * 60 * 60 * 1000);
  const to = req.query.to ? new Date(String(req.query.to)) : now;
  const safeFrom = Number.isNaN(from.getTime())
    ? new Date(now.getTime() - defaultHours * 60 * 60 * 1000)
    : from;
  const safeTo = Number.isNaN(to.getTime()) ? now : to;
  return { from: safeFrom, to: safeTo };
}

function chooseResolution(from, to, requested = 'auto') {
  if (requested === '1m' || requested === '1h' || requested === '1d') return requested;
  const spanHours = (to.getTime() - from.getTime()) / (60 * 60 * 1000);
  if (spanHours <= 6) return '1m';
  if (spanHours <= 168) return '1h';
  return '1d';
}

function getHostStatus(lastSeenAt) {
  if (!lastSeenAt) return 'OFFLINE';
  const ageMs = Date.now() - new Date(lastSeenAt).getTime();
  if (ageMs <= 2 * 60 * 1000) return 'ONLINE';
  if (ageMs <= 15 * 60 * 1000) return 'STALE';
  return 'OFFLINE';
}

function findExemplarBucketIndex(value, explicitBounds = []) {
  if (!Array.isArray(explicitBounds) || explicitBounds.length === 0) return 0;
  for (let i = 0; i < explicitBounds.length; i++) {
    if (value <= explicitBounds[i]) return i;
  }
  return explicitBounds.length;
}

const mapServiceSchema = z.object({
  serviceId: z.string().uuid(),
});

export function createInfrastructureRouter({ db = prisma } = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth, resolveOrg);

  async function querySeriesPoints(
    organizationId,
    { metricName, host, serviceName, from, to, resolution }
  ) {
    const res = chooseResolution(from, to, resolution);
    if (db?.metricRollup?.findMany) {
      const rollups = await db.metricRollup.findMany({
        where: {
          organizationId,
          metricName,
          bucketResolution: res,
          ...(host ? { host } : {}),
          ...(serviceName ? { serviceName } : {}),
          bucketStart: { gte: from, lte: to },
        },
        orderBy: { bucketStart: 'asc' },
      });
      if (rollups.length > 0) {
        return {
          resolution: res,
          source: 'rollup',
          points: rollups.map((r) => ({
            ts: new Date(r.bucketStart).toISOString(),
            avg: r.avg,
            min: r.min,
            max: r.max,
            p50: r.p50,
            p95: r.p95,
            p99: r.p99,
            lastValue: r.lastValue,
            sampleCount: r.sampleCount,
          })),
        };
      }
    }

    if (db?.metricPoint?.findMany) {
      const raw = await db.metricPoint.findMany({
        where: {
          organizationId,
          metricName,
          ...(host ? { host } : {}),
          ...(serviceName ? { serviceName } : {}),
          ts: { gte: from, lte: to },
        },
        orderBy: { ts: 'asc' },
        take: 1000,
      });
      return {
        resolution: 'raw',
        source: 'raw',
        points: raw.map((p) => ({
          ts: new Date(p.ts).toISOString(),
          avg: p.value,
          min: p.value,
          max: p.value,
          p50: p.value,
          p95: p.value,
          p99: p.value,
          lastValue: p.value,
          sampleCount: 1,
        })),
      };
    }

    return { resolution: res, source: 'empty', points: [] };
  }

  // GET /hosts - List discovered infrastructure hosts with latest snapshot & mapped services
  router.get('/hosts', requirePermission('services:read'), async (req, res, next) => {
    try {
      const orgId = req.organizationId;
      const hosts = db?.host?.findMany
        ? await db.host.findMany({
            where: { organizationId: orgId },
            include: { serviceMappings: true },
            orderBy: { lastSeenAt: 'desc' },
          })
        : [];

      const since = new Date(Date.now() - 15 * 60 * 1000);
      const summaryMetrics = [
        'system.cpu.utilization',
        'system.memory.utilization',
        'system.load.1m',
        'system.disk.utilization',
      ];
      const latestByHost = new Map();

      for (const metricName of summaryMetrics) {
        let rows = db?.metricRollup?.findMany
          ? await db.metricRollup.findMany({
              where: {
                organizationId: orgId,
                metricName,
                bucketResolution: '1m',
                bucketStart: { gte: since },
              },
              orderBy: { bucketStart: 'desc' },
            })
          : [];

        if (rows.length === 0 && db?.metricPoint?.findMany) {
          rows = await db.metricPoint.findMany({
            where: { organizationId: orgId, metricName, ts: { gte: since } },
            orderBy: { ts: 'desc' },
            take: 200,
          });
        }

        for (const r of rows) {
          if (!r.host) continue;
          if (!latestByHost.has(r.host)) latestByHost.set(r.host, {});
          const entry = latestByHost.get(r.host);
          if (entry[metricName] === undefined) {
            entry[metricName] = r.lastValue ?? r.avg ?? r.value ?? null;
          }
        }
      }

      const items = hosts.map((h) => {
        const snap = latestByHost.get(h.hostname) || {};
        return {
          id: h.id,
          hostname: h.hostname,
          environment: h.environment,
          os: h.os,
          arch: h.arch,
          cpuCores: h.cpuCores,
          memoryBytes: h.memoryBytes ? Number(h.memoryBytes) : null,
          agentVersion: h.agentVersion,
          lastSeenAt: h.lastSeenAt,
          status: getHostStatus(h.lastSeenAt),
          cpuUtilization: snap['system.cpu.utilization'] ?? null,
          memoryUtilization: snap['system.memory.utilization'] ?? null,
          load1m: snap['system.load.1m'] ?? null,
          diskUtilization: snap['system.disk.utilization'] ?? null,
          mappedServices: (h.serviceMappings || []).map((m) => ({
            serviceId: m.serviceId,
            serviceName: m.service?.name || null,
            source: m.source,
            confidence: m.confidence,
          })),
        };
      });

      res.json({ success: true, hosts: items });
    } catch (err) {
      next(err);
    }
  });

  // GET /hosts/:hostname - Host detail charts (from rollups), containers, and mapped services
  router.get('/hosts/:hostname', requirePermission('services:read'), async (req, res, next) => {
    try {
      const orgId = req.organizationId;
      const hostname = decodeURIComponent(req.params.hostname);
      const { from, to } = parseTimeRange(req, 1);
      const resolution = chooseResolution(from, to, String(req.query.resolution || 'auto'));

      const host = db?.host?.findUnique
        ? await db.host.findUnique({
            where: { organizationId_hostname: { organizationId: orgId, hostname } },
            include: { serviceMappings: true },
          })
        : null;

      if (!host) {
        throw new NotFoundError(`Host ${hostname} not found`);
      }

      const series = {};
      for (const metricName of HOST_METRIC_NAMES) {
        series[metricName] = await querySeriesPoints(orgId, {
          metricName,
          host: hostname,
          from,
          to,
          resolution,
        });
      }

      // Latest container metrics on this host
      const containerMap = new Map();
      const since = new Date(Math.max(from.getTime(), Date.now() - 15 * 60 * 1000));
      if (db?.metricPoint?.findMany) {
        for (const metricName of CONTAINER_METRIC_NAMES) {
          const pts = await db.metricPoint.findMany({
            where: {
              organizationId: orgId,
              host: hostname,
              metricName,
              ts: { gte: since, lte: to },
            },
            orderBy: { ts: 'desc' },
            take: 200,
          });
          for (const pt of pts) {
            const attrs = pt.attributes || {};
            const cid = attrs['container.id'] || attrs['container.name'];
            if (!cid) continue;
            if (!containerMap.has(cid)) {
              containerMap.set(cid, {
                containerId: cid,
                name: attrs['container.name'] || cid,
                image: attrs['container.image'] || 'unknown',
                state: attrs['container.state'] || 'unknown',
                healthStatus: attrs['container.health.status'] || 'unknown',
                cpuUtilization: null,
                memoryUsageBytes: null,
                memoryLimitBytes: null,
                restarts: null,
                lastSeenAt: pt.ts,
              });
            }
            const c = containerMap.get(cid);
            if (metricName === 'container.cpu.utilization' && c.cpuUtilization === null) {
              c.cpuUtilization = pt.value;
            } else if (metricName === 'container.memory.usage' && c.memoryUsageBytes === null) {
              c.memoryUsageBytes = pt.value;
            } else if (metricName === 'container.memory.limit' && c.memoryLimitBytes === null) {
              c.memoryLimitBytes = pt.value;
            } else if (metricName === 'container.restarts' && c.restarts === null) {
              c.restarts = pt.value;
            }
          }
        }
      }

      res.json({
        success: true,
        host: {
          id: host.id,
          hostname: host.hostname,
          environment: host.environment,
          os: host.os,
          arch: host.arch,
          cpuCores: host.cpuCores,
          memoryBytes: host.memoryBytes ? Number(host.memoryBytes) : null,
          agentVersion: host.agentVersion,
          lastSeenAt: host.lastSeenAt,
          status: getHostStatus(host.lastSeenAt),
        },
        resolution,
        from: from.toISOString(),
        to: to.toISOString(),
        series,
        containers: [...containerMap.values()],
        mappedServices: (host.serviceMappings || []).map((m) => ({
          serviceId: m.serviceId,
          serviceName: m.service?.name || null,
          source: m.source,
          confidence: m.confidence,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /hosts/:hostname/services - Manually map a host to a service
  router.post(
    '/hosts/:hostname/services',
    requirePermission('services:write'),
    async (req, res, next) => {
      try {
        const orgId = req.organizationId;
        const hostname = decodeURIComponent(req.params.hostname);
        const parsed = mapServiceSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Validation failed', parsed.error.format());
        }

        const host = await db.host.findUnique({
          where: { organizationId_hostname: { organizationId: orgId, hostname } },
        });
        if (!host) throw new NotFoundError(`Host ${hostname} not found`);

        const svc = await db.service.findUnique({ where: { id: parsed.data.serviceId } });
        if (!svc || svc.organizationId !== orgId) {
          throw new NotFoundError(`Service ${parsed.data.serviceId} not found`);
        }

        const mapping = await db.hostServiceMapping.upsert({
          where: {
            organizationId_hostname_serviceId: {
              organizationId: orgId,
              hostname,
              serviceId: svc.id,
            },
          },
          create: {
            organizationId: orgId,
            hostId: host.id,
            hostname,
            serviceId: svc.id,
            source: 'MANUAL',
            confidence: 1.0,
            lastSeenAt: new Date(),
          },
          update: {
            source: 'MANUAL',
            confidence: 1.0,
            lastSeenAt: new Date(),
          },
        });

        res.status(201).json({ success: true, mapping });
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /hosts/:hostname/services/:serviceId - Remove host-to-service mapping
  router.delete(
    '/hosts/:hostname/services/:serviceId',
    requirePermission('services:write'),
    async (req, res, next) => {
      try {
        const orgId = req.organizationId;
        const hostname = decodeURIComponent(req.params.hostname);
        await db.hostServiceMapping.deleteMany({
          where: {
            organizationId: orgId,
            hostname,
            serviceId: req.params.serviceId,
          },
        });
        res.json({ success: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /metrics/query - Query metric rollups or raw series
  router.get('/metrics/query', requirePermission('services:read'), async (req, res, next) => {
    try {
      const metricName = String(req.query.metricName || '').trim();
      if (!metricName) {
        throw new BadRequestError('metricName query parameter is required');
      }
      const { from, to } = parseTimeRange(req, 1);
      const result = await querySeriesPoints(req.organizationId, {
        metricName,
        host: req.query.host ? String(req.query.host) : undefined,
        serviceName: req.query.serviceName ? String(req.query.serviceName) : undefined,
        from,
        to,
        resolution: String(req.query.resolution || 'auto'),
      });
      res.json({ success: true, metricName, ...result });
    } catch (err) {
      next(err);
    }
  });

  // GET /metrics/heatmap - Histogram latency distribution heatmap + exemplars with trace links
  router.get('/metrics/heatmap', requirePermission('services:read'), async (req, res, next) => {
    try {
      const orgId = req.organizationId;
      const metricName = String(req.query.metricName || 'http.server.request.duration').trim();
      const { from, to } = parseTimeRange(req, 1);
      const resolution = chooseResolution(from, to, String(req.query.resolution || 'auto'));
      const host = req.query.host ? String(req.query.host) : undefined;
      const serviceName = req.query.serviceName ? String(req.query.serviceName) : undefined;

      let rows = db?.metricRollup?.findMany
        ? await db.metricRollup.findMany({
            where: {
              organizationId: orgId,
              metricName,
              metricType: 'HISTOGRAM',
              bucketResolution: resolution,
              ...(host ? { host } : {}),
              ...(serviceName ? { serviceName } : {}),
              bucketStart: { gte: from, lte: to },
            },
            orderBy: { bucketStart: 'asc' },
          })
        : [];

      let source = 'rollup';
      if (rows.length === 0 && db?.metricPoint?.findMany) {
        source = 'raw';
        const raw = await db.metricPoint.findMany({
          where: {
            organizationId: orgId,
            metricName,
            metricType: 'HISTOGRAM',
            ...(host ? { host } : {}),
            ...(serviceName ? { serviceName } : {}),
            ts: { gte: from, lte: to },
          },
          orderBy: { ts: 'asc' },
          take: 500,
        });
        rows = raw.map((p) => ({
          bucketStart: p.ts,
          histogramBuckets: p.histogramData,
          exemplars: p.exemplars,
        }));
      }

      let explicitBounds = [];
      const buckets = [];
      for (const r of rows) {
        const hb = r.histogramBuckets;
        if (!hb) continue;
        if (explicitBounds.length === 0 && Array.isArray(hb.explicitBounds)) {
          explicitBounds = hb.explicitBounds;
        }
        const exemplars = Array.isArray(r.exemplars)
          ? r.exemplars.map((ex) => ({
              ...ex,
              bucketIndex: findExemplarBucketIndex(Number(ex.value ?? 0), explicitBounds),
            }))
          : [];
        buckets.push({
          ts: new Date(r.bucketStart).toISOString(),
          counts: hb.bucketCounts || [],
          totalCount: hb.count || 0,
          sum: hb.sum || 0,
          min: hb.min ?? null,
          max: hb.max ?? null,
          exemplars,
        });
      }

      res.json({
        success: true,
        metricName,
        resolution: source === 'raw' ? 'raw' : resolution,
        source,
        explicitBounds,
        buckets,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
