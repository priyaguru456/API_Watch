import { recordDomainEvent } from '@apiwatch/db';
import { computeBlastRadius } from '@apiwatch/shared';
import {
  calculateMedian,
  calculateMad,
  calculateRobustZScore,
  SENSITIVITY_CONFIGS,
} from '../anomaly/anomaly-detector.js';
import { logger } from '../logger.js';

export function evaluateThresholdCondition(value, op, threshold) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return false;
  if (threshold === null || threshold === undefined || !Number.isFinite(Number(threshold))) {
    return false;
  }
  const v = Number(value);
  const t = Number(threshold);
  switch (op) {
    case 'gt':
      return v > t;
    case 'gte':
      return v >= t;
    case 'lt':
      return v < t;
    case 'lte':
      return v <= t;
    case 'eq':
      return v === t;
    default:
      return v > t;
  }
}

/**
 * Evaluates metric-based alert rules (METRIC_THRESHOLD and METRIC_ANOMALY)
 * against metric_rollups (with raw metricPoint fallback) and opens/resolves
 * incidents via the Incident & Dependency Graph engine.
 */
export class MetricAlertEvaluator {
  constructor({ db, alertQueue = null, clock = null } = {}) {
    this.db = db;
    this.alertQueue = alertQueue;
    this.clock = clock || (() => new Date());
  }

  async _loadMetricSamples(organizationId, metricName, hostFilter, fromDate, toDate) {
    // Prefer 1m rollups when available; fall back to raw metricPoint for sub-minute responsiveness
    let rows = [];
    if (this.db?.metricRollup?.findMany) {
      rows = await this.db.metricRollup.findMany({
        where: {
          organizationId,
          metricName,
          bucketResolution: '1m',
          ...(hostFilter ? { host: hostFilter } : {}),
          bucketStart: { gte: fromDate, lte: toDate },
        },
        orderBy: { bucketStart: 'asc' },
      });
    }

    if (rows.length > 0) {
      return rows.map((r) => ({
        host: r.host || 'unknown',
        ts: new Date(r.bucketStart),
        value: r.avg ?? r.lastValue ?? 0,
      }));
    }

    if (this.db?.metricPoint?.findMany) {
      const raw = await this.db.metricPoint.findMany({
        where: {
          organizationId,
          metricName,
          ...(hostFilter ? { host: hostFilter } : {}),
          ts: { gte: fromDate, lte: toDate },
        },
        orderBy: { ts: 'asc' },
      });
      return raw.map((p) => ({
        host: p.host || 'unknown',
        ts: new Date(p.ts),
        value: Number(p.value ?? 0),
      }));
    }

    return [];
  }

  async _resolveHostImpact(organizationId, hostname, fallbackServiceIds = []) {
    let mappedServiceIds = [...fallbackServiceIds];
    if (hostname && hostname !== 'unknown' && this.db?.hostServiceMapping?.findMany) {
      const mappings = await this.db.hostServiceMapping.findMany({
        where: { organizationId, hostname },
      });
      for (const m of mappings) {
        if (m.serviceId && !mappedServiceIds.includes(m.serviceId)) {
          mappedServiceIds.push(m.serviceId);
        }
      }
    }

    if (mappedServiceIds.length === 0) {
      return { primaryServiceId: null, impactedServices: [], impactCount: 0 };
    }

    const primaryServiceId = mappedServiceIds[0];
    let impactedServices = [...mappedServiceIds];

    if (this.db?.service?.findMany && this.db?.serviceDependency?.findMany) {
      const [services, deps] = await Promise.all([
        this.db.service.findMany({ where: { organizationId } }),
        this.db.serviceDependency.findMany({ where: { organizationId } }),
      ]);
      const blast = computeBlastRadius(primaryServiceId, services, deps);
      for (const item of blast.impacted || []) {
        if (item.serviceId && !impactedServices.includes(item.serviceId)) {
          impactedServices.push(item.serviceId);
        }
      }
    }

    return {
      primaryServiceId,
      impactedServices,
      impactCount: impactedServices.length,
    };
  }

  async _findOpenMetricIncident(organizationId, ruleId, host) {
    if (!this.db?.incident?.findMany) return null;
    const open = await this.db.incident.findMany({
      where: {
        organizationId,
        status: { in: ['DETECTED', 'ACKNOWLEDGED', 'INVESTIGATING'] },
      },
    });
    const tag = `[metric-rule:${ruleId}:${host}]`;
    return (
      open.find(
        (inc) =>
          (inc.summary && inc.summary.includes(tag)) ||
          (inc.title && inc.title.includes(`(${host})`) && inc.title.includes(ruleId))
      ) || null
    );
  }

  async evaluateRule(rule) {
    const now = this.clock();
    const evalWinMs = Math.max(1, Number(rule.evaluationWindowMinutes || 5)) * 60 * 1000;
    const evalFrom = new Date(now.getTime() - evalWinMs);

    const lookbackFrom =
      rule.ruleType === 'METRIC_ANOMALY'
        ? new Date(now.getTime() - Math.max(evalWinMs * 6, 60 * 60 * 1000))
        : evalFrom;

    const samples = await this._loadMetricSamples(
      rule.organizationId,
      rule.metricName,
      rule.metricHost || null,
      lookbackFrom,
      now
    );

    // Group by host
    const byHost = new Map();
    for (const s of samples) {
      if (!byHost.has(s.host)) byHost.set(s.host, []);
      byHost.get(s.host).push(s);
    }

    const actions = [];

    for (const [host, hostSamples] of byHost.entries()) {
      const recent = hostSamples.filter((s) => s.ts >= evalFrom);
      if (recent.length === 0) continue;

      const recentAvg = recent.reduce((acc, s) => acc + s.value, 0) / recent.length;
      let breached = false;
      let reason = '';

      if (rule.ruleType === 'METRIC_ANOMALY') {
        const baseline = hostSamples.filter((s) => s.ts < evalFrom).map((s) => s.value);
        const cfg =
          SENSITIVITY_CONFIGS[rule.anomalySensitivity || 'medium'] || SENSITIVITY_CONFIGS.medium;
        if (baseline.length >= cfg.minSampleSize) {
          const med = calculateMedian(baseline);
          const mad = calculateMad(baseline, med);
          const z = calculateRobustZScore(recentAvg, med, mad);
          if (Math.abs(z) >= cfg.zScoreThreshold) {
            breached = true;
            reason = `Anomaly detected on ${rule.metricName} (${recentAvg.toFixed(2)} vs baseline median ${med.toFixed(2)}, z=${z})`;
          }
        }
      } else {
        breached = evaluateThresholdCondition(recentAvg, rule.conditionOp || 'gt', rule.threshold);
        if (breached) {
          reason = `${rule.metricName} = ${recentAvg.toFixed(2)} (${rule.conditionOp || 'gt'} ${rule.threshold})`;
        }
      }

      const existing = await this._findOpenMetricIncident(rule.organizationId, rule.id, host);

      if (breached && !existing) {
        const impact = await this._resolveHostImpact(
          rule.organizationId,
          host,
          rule.serviceIds || []
        );
        const severity = rule.metricSeverity || rule.severities?.[0] || 'SEV2';
        const tag = `[metric-rule:${rule.id}:${host}]`;
        const title = `[Metric Alert] ${rule.name} on ${host}`;
        const summary = `${reason}. ${impact.impactCount > 0 ? `Impacts ${impact.impactCount} mapped service(s). ` : ''}${tag}`;

        const created = await this.db.incident.create({
          data: {
            organizationId: rule.organizationId,
            serviceId: impact.primaryServiceId,
            status: 'DETECTED',
            severity,
            title,
            summary,
            impactedServices: impact.impactedServices,
            impactCount: impact.impactCount,
            probableOriginId: impact.primaryServiceId,
            escalationPolicyId: rule.escalationPolicyId || null,
          },
        });

        if (this.db.incidentEvent?.create) {
          await this.db.incidentEvent.create({
            data: {
              incidentId: created.id,
              organizationId: rule.organizationId,
              type: 'METRIC_ALERT_TRIGGERED',
              message: reason,
              metadata: { ruleId: rule.id, host, metricName: rule.metricName, value: recentAvg },
            },
          });
        }

        if (typeof recordDomainEvent === 'function') {
          await recordDomainEvent(this.db, {
            organizationId: rule.organizationId,
            eventType: 'incident.created',
            aggregateType: 'incident',
            aggregateId: created.id,
            payload: { incident: created, host, metricName: rule.metricName },
          }).catch(() => {});
        }

        if (this.alertQueue?.add) {
          await this.alertQueue
            .add('metric-alert', {
              organizationId: rule.organizationId,
              incidentId: created.id,
              ruleId: rule.id,
              channelIds: rule.channelIds || [],
              severity,
              title,
              summary,
            })
            .catch(() => {});
        }

        actions.push({ action: 'opened', incidentId: created.id, host, value: recentAvg });
        logger.info(
          { ruleId: rule.id, host, incidentId: created.id },
          'Metric alert opened incident'
        );
      } else if (!breached && existing) {
        await this.db.incident.update({
          where: { id: existing.id },
          data: {
            status: 'RESOLVED',
            resolvedAt: now,
            resolutionNotes: `Metric ${rule.metricName} returned to normal (${recentAvg.toFixed(2)})`,
          },
        });
        if (this.db.incidentEvent?.create) {
          await this.db.incidentEvent.create({
            data: {
              incidentId: existing.id,
              organizationId: rule.organizationId,
              type: 'RESOLVED',
              message: `Metric ${rule.metricName} recovered (${recentAvg.toFixed(2)})`,
            },
          });
        }
        actions.push({ action: 'resolved', incidentId: existing.id, host, value: recentAvg });
      }
    }

    return actions;
  }

  async evaluateAll() {
    if (!this.db?.alertRule?.findMany) return [];
    const rules = await this.db.alertRule.findMany({
      where: { isEnabled: true },
    });
    const metricRules = rules.filter(
      (r) => (r.ruleType === 'METRIC_THRESHOLD' || r.ruleType === 'METRIC_ANOMALY') && r.metricName
    );
    const results = [];
    for (const rule of metricRules) {
      const actions = await this.evaluateRule(rule);
      results.push({ ruleId: rule.id, actions });
    }
    return results;
  }
}
