import { logger } from '../logger.js';
import { calculatePercentile, RESOLUTION_INTERVALS } from './rollup-engine.js';

export function mergeHistogramBuckets(histograms = []) {
  const valid = histograms.filter((h) => h && Array.isArray(h.bucketCounts));
  if (valid.length === 0) return null;

  const explicitBounds = valid[0].explicitBounds || [];
  const len = valid.reduce((m, h) => Math.max(m, h.bucketCounts.length), 0);
  const bucketCounts = new Array(len).fill(0);
  let count = 0;
  let sum = 0;
  let min = null;
  let max = null;

  for (const h of valid) {
    count += Number(h.count || 0);
    sum += Number(h.sum || 0);
    if (h.min !== null && h.min !== undefined) {
      min = min === null ? Number(h.min) : Math.min(min, Number(h.min));
    }
    if (h.max !== null && h.max !== undefined) {
      max = max === null ? Number(h.max) : Math.max(max, Number(h.max));
    }
    for (let i = 0; i < h.bucketCounts.length; i++) {
      bucketCounts[i] += Number(h.bucketCounts[i] || 0);
    }
  }

  return { count, sum, min, max, bucketCounts, explicitBounds };
}

export function mergeExemplars(exemplarArrays = [], maxCount = 20) {
  const flat = [];
  const seen = new Set();
  for (const arr of exemplarArrays) {
    if (!Array.isArray(arr)) continue;
    for (const ex of arr) {
      if (!ex) continue;
      const key = `${ex.traceId || ''}:${ex.spanId || ''}:${ex.ts || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      flat.push(ex);
      if (flat.length >= maxCount) return flat;
    }
  }
  return flat.length > 0 ? flat : null;
}

/**
 * Downsampling Rollup Engine for Infrastructure & Application Metrics.
 * Aggregates raw `metrics` into `1m` rollups, and hierarchically rolls up `1m` -> `1h` -> `1d`.
 */
export class MetricRollupEngine {
  constructor({ db, redis = null } = {}) {
    this.db = db;
    this.redis = redis;
    this.watermarks = new Map();
  }

  getClosedBucketWatermark(resolution, atTime = new Date()) {
    const intervalMs = RESOLUTION_INTERVALS[resolution] || RESOLUTION_INTERVALS['1m'];
    const flooredMs = Math.floor(atTime.getTime() / intervalMs) * intervalMs;
    return new Date(flooredMs);
  }

  async getWatermark(resolution) {
    if (this.redis) {
      try {
        const val = await this.redis.get(`metric_rollup:watermark:${resolution}`);
        if (val) return new Date(val);
      } catch (err) {
        logger.warn({ err }, 'Failed to read metric rollup watermark from Redis');
      }
    }
    return this.watermarks.get(resolution) || null;
  }

  async setWatermark(resolution, watermark) {
    this.watermarks.set(resolution, watermark);
    if (this.redis) {
      try {
        await this.redis.set(`metric_rollup:watermark:${resolution}`, watermark.toISOString());
      } catch (err) {
        logger.warn({ err }, 'Failed to persist metric rollup watermark in Redis');
      }
    }
  }

  /**
   * Runs downsampling rollup for a given resolution ('1m' | '1h' | '1d').
   */
  async runRollup(resolution, { atTime = new Date(), lookbackMs = null } = {}) {
    const intervalMs = RESOLUTION_INTERVALS[resolution];
    if (!intervalMs) {
      throw new Error(`Unsupported metric rollup resolution: ${resolution}`);
    }

    const toWatermark = this.getClosedBucketWatermark(resolution, atTime);
    let fromWatermark = await this.getWatermark(resolution);
    if (!fromWatermark) {
      const defaultLookback =
        resolution === '1m'
          ? 60 * 60 * 1000
          : resolution === '1h'
            ? 24 * 60 * 60 * 1000
            : 7 * 24 * 60 * 60 * 1000;
      fromWatermark = new Date(toWatermark.getTime() - (lookbackMs || defaultLookback));
    }

    if (fromWatermark >= toWatermark) {
      return { resolution, bucketsWritten: 0, skipped: true };
    }

    let bucketsWritten = 0;
    if (resolution === '1m') {
      bucketsWritten = await this._rollupRawTo1m(fromWatermark, toWatermark, intervalMs);
    } else {
      const sourceRes = resolution === '1h' ? '1m' : '1h';
      bucketsWritten = await this._rollupHierarchical(
        sourceRes,
        resolution,
        fromWatermark,
        toWatermark,
        intervalMs
      );
    }

    await this.setWatermark(resolution, toWatermark);
    return {
      resolution,
      from: fromWatermark.toISOString(),
      to: toWatermark.toISOString(),
      bucketsWritten,
    };
  }

  async _rollupRawTo1m(fromTime, toTime, intervalMs) {
    if (!this.db?.metricPoint?.findMany || !this.db?.metricRollup?.upsert) return 0;

    const points = await this.db.metricPoint.findMany({
      where: {
        ts: { gte: fromTime, lt: toTime },
      },
      orderBy: { ts: 'asc' },
    });

    if (points.length === 0) return 0;

    const groups = new Map();
    for (const pt of points) {
      const tsMs = new Date(pt.ts).getTime();
      const bucketStartMs = Math.floor(tsMs / intervalMs) * intervalMs;
      const key = `${pt.organizationId}:${pt.seriesHash}:${bucketStartMs}`;
      if (!groups.has(key)) {
        groups.set(key, {
          organizationId: pt.organizationId,
          metricName: pt.metricName,
          metricType: pt.metricType || 'GAUGE',
          unit: pt.unit || null,
          host: pt.host || null,
          serviceName: pt.serviceName || 'unknown',
          environment: pt.environment || 'prod',
          seriesHash: pt.seriesHash,
          attributes: pt.attributes || {},
          bucketStart: new Date(bucketStartMs),
          bucketEnd: new Date(bucketStartMs + intervalMs),
          values: [],
          histograms: [],
          exemplarArrays: [],
        });
      }
      const g = groups.get(key);
      if (pt.value !== null && pt.value !== undefined && Number.isFinite(Number(pt.value))) {
        g.values.push(Number(pt.value));
      }
      if (pt.histogramData) g.histograms.push(pt.histogramData);
      if (pt.exemplars) g.exemplarArrays.push(pt.exemplars);
    }

    let written = 0;
    for (const g of groups.values()) {
      const sorted = [...g.values].sort((a, b) => a - b);
      const count = g.values.length || g.histograms.reduce((a, h) => a + Number(h.count || 0), 0);
      const sum =
        g.values.length > 0
          ? g.values.reduce((a, b) => a + b, 0)
          : g.histograms.reduce((a, h) => a + Number(h.sum || 0), 0);
      const avg = g.values.length > 0 ? sum / g.values.length : count > 0 ? sum / count : null;
      const min = sorted.length > 0 ? sorted[0] : null;
      const max = sorted.length > 0 ? sorted[sorted.length - 1] : null;
      const lastValue = g.values.length > 0 ? g.values[g.values.length - 1] : avg;

      const payload = {
        organizationId: g.organizationId,
        metricName: g.metricName,
        metricType: g.metricType,
        unit: g.unit,
        host: g.host,
        serviceName: g.serviceName,
        environment: g.environment,
        seriesHash: g.seriesHash,
        attributes: g.attributes,
        bucketResolution: '1m',
        bucketStart: g.bucketStart,
        bucketEnd: g.bucketEnd,
        sampleCount: count,
        sum,
        min,
        max,
        avg,
        lastValue,
        p50: sorted.length > 0 ? calculatePercentile(sorted, 0.5) : null,
        p95: sorted.length > 0 ? calculatePercentile(sorted, 0.95) : null,
        p99: sorted.length > 0 ? calculatePercentile(sorted, 0.99) : null,
        histogramBuckets: mergeHistogramBuckets(g.histograms),
        exemplars: mergeExemplars(g.exemplarArrays),
      };

      await this.db.metricRollup.upsert({
        where: {
          organizationId_seriesHash_bucketResolution_bucketStart: {
            organizationId: g.organizationId,
            seriesHash: g.seriesHash,
            bucketResolution: '1m',
            bucketStart: g.bucketStart,
          },
        },
        create: payload,
        update: payload,
      });
      written++;
    }

    return written;
  }

  async _rollupHierarchical(sourceRes, targetRes, fromTime, toTime, intervalMs) {
    if (!this.db?.metricRollup?.findMany || !this.db?.metricRollup?.upsert) return 0;

    const sourceRows = await this.db.metricRollup.findMany({
      where: {
        bucketResolution: sourceRes,
        bucketStart: { gte: fromTime, lt: toTime },
      },
      orderBy: { bucketStart: 'asc' },
    });

    if (sourceRows.length === 0) return 0;

    const groups = new Map();
    for (const r of sourceRows) {
      const startMs = new Date(r.bucketStart).getTime();
      const bucketStartMs = Math.floor(startMs / intervalMs) * intervalMs;
      const key = `${r.organizationId}:${r.seriesHash}:${bucketStartMs}`;
      if (!groups.has(key)) {
        groups.set(key, {
          organizationId: r.organizationId,
          metricName: r.metricName,
          metricType: r.metricType,
          unit: r.unit,
          host: r.host,
          serviceName: r.serviceName,
          environment: r.environment,
          seriesHash: r.seriesHash,
          attributes: r.attributes,
          bucketStart: new Date(bucketStartMs),
          bucketEnd: new Date(bucketStartMs + intervalMs),
          sampleCount: 0,
          sum: 0,
          min: null,
          max: null,
          lastValue: null,
          p50s: [],
          p95s: [],
          p99s: [],
          histograms: [],
          exemplarArrays: [],
        });
      }
      const g = groups.get(key);
      g.sampleCount += Number(r.sampleCount || 0);
      g.sum += Number(r.sum || 0);
      if (r.min !== null && r.min !== undefined) {
        g.min = g.min === null ? Number(r.min) : Math.min(g.min, Number(r.min));
      }
      if (r.max !== null && r.max !== undefined) {
        g.max = g.max === null ? Number(r.max) : Math.max(g.max, Number(r.max));
      }
      if (r.lastValue !== null && r.lastValue !== undefined) g.lastValue = Number(r.lastValue);
      if (r.p50 !== null && r.p50 !== undefined) g.p50s.push(Number(r.p50));
      if (r.p95 !== null && r.p95 !== undefined) g.p95s.push(Number(r.p95));
      if (r.p99 !== null && r.p99 !== undefined) g.p99s.push(Number(r.p99));
      if (r.histogramBuckets) g.histograms.push(r.histogramBuckets);
      if (r.exemplars) g.exemplarArrays.push(r.exemplars);
    }

    let written = 0;
    for (const g of groups.values()) {
      const avg = g.sampleCount > 0 ? g.sum / g.sampleCount : g.lastValue;
      const payload = {
        organizationId: g.organizationId,
        metricName: g.metricName,
        metricType: g.metricType,
        unit: g.unit,
        host: g.host,
        serviceName: g.serviceName,
        environment: g.environment,
        seriesHash: g.seriesHash,
        attributes: g.attributes,
        bucketResolution: targetRes,
        bucketStart: g.bucketStart,
        bucketEnd: g.bucketEnd,
        sampleCount: g.sampleCount,
        sum: g.sum,
        min: g.min,
        max: g.max,
        avg,
        lastValue: g.lastValue,
        p50:
          g.p50s.length > 0
            ? calculatePercentile(
                [...g.p50s].sort((a, b) => a - b),
                0.5
              )
            : null,
        p95:
          g.p95s.length > 0
            ? calculatePercentile(
                [...g.p95s].sort((a, b) => a - b),
                0.95
              )
            : null,
        p99:
          g.p99s.length > 0
            ? calculatePercentile(
                [...g.p99s].sort((a, b) => a - b),
                0.99
              )
            : null,
        histogramBuckets: mergeHistogramBuckets(g.histograms),
        exemplars: mergeExemplars(g.exemplarArrays),
      };

      await this.db.metricRollup.upsert({
        where: {
          organizationId_seriesHash_bucketResolution_bucketStart: {
            organizationId: g.organizationId,
            seriesHash: g.seriesHash,
            bucketResolution: targetRes,
            bucketStart: g.bucketStart,
          },
        },
        create: payload,
        update: payload,
      });
      written++;
    }

    return written;
  }

  async runAll({ atTime = new Date() } = {}) {
    const r1m = await this.runRollup('1m', { atTime });
    const r1h = await this.runRollup('1h', { atTime });
    const r1d = await this.runRollup('1d', { atTime });
    return { '1m': r1m, '1h': r1h, '1d': r1d };
  }
}
