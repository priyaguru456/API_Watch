import crypto from 'node:crypto';

/**
 * Log Pattern Clustering Engine
 * Groups similar log messages into normalized templates by masking:
 *   - UUIDs -> <UUID>
 *   - Hex IDs (16+ hex chars, traceIds, spanIds, objectIds) -> <HEX>
 *   - IPv4 addresses -> <IP>
 *   - ISO timestamps -> <TS>
 *   - Numbers (ints, floats, ports, durations) -> <NUM>
 *
 * Computes counts, firstSeen, lastSeen, sample message, and time-bucketed trend per pattern.
 */

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const ISO_TS_RE = /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const HEX_ID_RE = /\b[0-9a-f]{12,64}\b/gi;
const NUM_RE = /\b\d+(?:\.\d+)?/g;

export function extractLogTemplate(message) {
  if (typeof message !== 'string') return '';
  return message
    .replace(UUID_RE, '<UUID>')
    .replace(ISO_TS_RE, '<TS>')
    .replace(IPV4_RE, '<IP>')
    .replace(HEX_ID_RE, '<HEX>')
    .replace(NUM_RE, '<NUM>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computePatternHash(template) {
  return crypto
    .createHash('sha1')
    .update(template || '')
    .digest('hex')
    .slice(0, 16);
}

/**
 * Clusters an array of log entries into pattern summaries with trend buckets.
 */
export function clusterLogPatterns(logs = [], { bucketMinutes = 5, bucketCount = 12 } = {}) {
  const clusters = new Map();
  let maxTsMs = 0;

  for (const log of logs) {
    const tsMs = new Date(log.ts || Date.now()).getTime();
    if (tsMs > maxTsMs) maxTsMs = tsMs;
  }
  if (maxTsMs === 0) maxTsMs = Date.now();
  const bucketMs = bucketMinutes * 60 * 1000;
  const windowStartMs = maxTsMs - bucketCount * bucketMs;

  for (const log of logs) {
    const template = extractLogTemplate(log.message || '');
    const patternHash = log.patternHash || computePatternHash(template);
    const tsDate = new Date(log.ts || Date.now());
    const tsMs = tsDate.getTime();

    let entry = clusters.get(patternHash);
    if (!entry) {
      entry = {
        patternHash,
        template,
        count: 0,
        levels: {},
        services: new Set(),
        firstSeen: tsDate.toISOString(),
        lastSeen: tsDate.toISOString(),
        sampleMessage: log.message || '',
        trend: new Array(bucketCount).fill(0),
      };
      clusters.set(patternHash, entry);
    }

    entry.count++;
    const lvl = log.level || 'INFO';
    entry.levels[lvl] = (entry.levels[lvl] || 0) + 1;
    if (log.serviceName) entry.services.add(log.serviceName);

    if (tsDate.toISOString() < entry.firstSeen) entry.firstSeen = tsDate.toISOString();
    if (tsDate.toISOString() > entry.lastSeen) entry.lastSeen = tsDate.toISOString();

    const idx = Math.floor((tsMs - windowStartMs) / bucketMs);
    if (idx >= 0 && idx < bucketCount) {
      entry.trend[idx]++;
    }
  }

  return Array.from(clusters.values())
    .map((c) => {
      const half = Math.floor(c.trend.length / 2);
      const prevSum = c.trend.slice(0, half).reduce((a, b) => a + b, 0);
      const currSum = c.trend.slice(half).reduce((a, b) => a + b, 0);
      const trendDirection = currSum > prevSum ? 'up' : currSum < prevSum ? 'down' : 'flat';
      return {
        patternHash: c.patternHash,
        template: c.template,
        count: c.count,
        levels: c.levels,
        services: Array.from(c.services),
        firstSeen: c.firstSeen,
        lastSeen: c.lastSeen,
        sampleMessage: c.sampleMessage,
        trend: c.trend,
        trendDirection,
      };
    })
    .sort((a, b) => b.count - a.count);
}
