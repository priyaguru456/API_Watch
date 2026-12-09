import crypto from 'node:crypto';
import { validateWidgetConfig } from '@apiwatch/shared';

const memoryCache = new Map();
const CACHE_TTL_MS = 15_000;

function getRangeStart(timeRange = '24h') {
  const now = Date.now();
  const map = {
    '1h': 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000,
    '90d': 90 * 24 * 60 * 60 * 1000,
  };
  return new Date(now - (map[timeRange] || map['24h']));
}

// Required permission scope per widget type
export const WIDGET_REQUIRED_SCOPE = {
  kpi: 'monitors:read',
  time_series: 'monitors:read',
  bar_chart: 'monitors:read',
  table: 'services:read',
  incident_list: 'incidents:read',
  service_health_grid: 'services:read',
  slo_gauge: 'monitors:read',
  availability_heatmap: 'monitors:read',
  deployment_list: 'deployments:read',
  top_n: 'services:read',
  markdown_note: null, // No data scope required
};

function hasScope(scopes, required) {
  if (!required) return true;
  if (!Array.isArray(scopes)) return false;
  if (scopes.includes('*')) return true;
  const prefix = required.split(':')[0];
  return scopes.includes(required) || scopes.includes(`${prefix}:*`);
}

async function getCached(redis, key) {
  if (redis && typeof redis.get === 'function') {
    try {
      const raw = await redis.get(key);
      if (raw) return JSON.parse(raw);
    } catch {
      // Fallback to memory cache
    }
  }
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

async function setCached(redis, key, value, ttlMs = CACHE_TTL_MS) {
  if (redis && typeof redis.set === 'function') {
    try {
      await redis.set(key, JSON.stringify(value), 'PX', ttlMs);
      return;
    } catch {
      // Fallback to memory cache
    }
  }
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function clearWidgetQueryCache() {
  memoryCache.clear();
}

/**
 * Filters services by dashboard variables (environment, group, tag, service).
 */
function filterServices(services, variables = {}) {
  return services.filter((s) => {
    if (variables.environment && s.environment !== variables.environment) return false;
    if (variables.group && s.serviceGroupId !== variables.group) return false;
    if (variables.service && s.id !== variables.service && s.name !== variables.service)
      return false;
    if (variables.tag && (!Array.isArray(s.tags) || !s.tags.includes(variables.tag))) return false;
    return true;
  });
}

/**
 * Executes a single widget query using aggregates and snapshots only.
 */
async function executeSingleWidget({
  db,
  organizationId,
  widget,
  variables,
  timeRange,
  allowedScopes,
}) {
  const { id, widgetType, config = {} } = widget;

  // 1. Scope / RBAC check
  const requiredScope = WIDGET_REQUIRED_SCOPE[widgetType];
  if (requiredScope === undefined) {
    throw new Error(`Unsupported widget type: ${widgetType}`);
  }
  if (!hasScope(allowedScopes, requiredScope)) {
    throw new Error(`Insufficient permission (${requiredScope}) to view this widget`);
  }

  // 2. Validate typed widget config
  const validation = validateWidgetConfig(widgetType, config);
  if (!validation.success) {
    throw new Error(`Invalid widget config: ${validation.error}`);
  }
  const cfg = validation.data;

  // Markdown note needs no DB query
  if (widgetType === 'markdown_note') {
    return { content: cfg.content, tone: cfg.tone };
  }

  const startDate = getRangeStart(timeRange);

  // Load org services snapshot (used for variable filtering & enrichment)
  const allServices = await db.service.findMany({ where: { organizationId } });
  const filteredServices = filterServices(allServices, variables);
  const serviceIds = new Set(filteredServices.map((s) => s.id));
  const serviceMap = new Map(allServices.map((s) => [s.id, s]));

  switch (widgetType) {
    case 'kpi': {
      const targetServiceIds = cfg.serviceId ? [cfg.serviceId] : Array.from(serviceIds);
      const aggregates = await db.metricAggregate.findMany({
        where: { organizationId, bucketStart: { gte: startDate } },
        orderBy: { bucketStart: 'asc' },
      });
      const scopedAggs = aggregates.filter(
        (a) => targetServiceIds.length === 0 || targetServiceIds.includes(a.serviceId)
      );

      let value = 0;
      let label = cfg.metric;
      let sparkline = [];

      if (cfg.metric === 'total_services') {
        value = filteredServices.length;
        label = 'Total Services';
      } else if (cfg.metric === 'open_incidents') {
        const incidents = await db.incident.findMany({ where: { organizationId } });
        const open = incidents.filter(
          (i) =>
            !['RESOLVED'].includes(i.status) &&
            (!i.serviceId || serviceIds.size === 0 || serviceIds.has(i.serviceId))
        );
        value = open.length;
        label = 'Open Incidents';
      } else if (cfg.metric === 'slo_compliance') {
        const slos = await db.slo.findMany({ where: { organizationId } });
        const scopedSlos = slos.filter(
          (s) => !s.serviceId || serviceIds.size === 0 || serviceIds.has(s.serviceId)
        );
        if (scopedSlos.length === 0) {
          value = 100;
        } else {
          const compliant = scopedSlos.filter(
            (s) => (s.currentSli ?? 100) >= (s.target ?? 99.9)
          ).length;
          value = Number(((compliant / scopedSlos.length) * 100).toFixed(2));
        }
        label = 'SLO Compliance';
      } else {
        let totalChecks = 0;
        let failedChecks = 0;
        let latencySum = 0;
        let p95Sum = 0;
        let p95Count = 0;

        for (const agg of scopedAggs) {
          const checks = agg.totalChecks || 0;
          const failed = agg.failedChecks || 0;
          totalChecks += checks;
          failedChecks += failed;
          latencySum += (agg.avgLatencyMs || 0) * checks;
          if (agg.p95LatencyMs != null) {
            p95Sum += agg.p95LatencyMs;
            p95Count++;
          }
          sparkline.push({
            ts: agg.bucketStart,
            v:
              cfg.metric === 'uptime'
                ? checks > 0
                  ? Number((((checks - failed) / checks) * 100).toFixed(2))
                  : 100
                : cfg.metric === 'error_rate'
                  ? checks > 0
                    ? Number(((failed / checks) * 100).toFixed(2))
                    : 0
                  : cfg.metric === 'latency_p95'
                    ? agg.p95LatencyMs || 0
                    : agg.avgLatencyMs || 0,
          });
        }

        if (cfg.metric === 'uptime') {
          if (totalChecks > 0) {
            value = Number((((totalChecks - failedChecks) / totalChecks) * 100).toFixed(2));
          } else if (filteredServices.length > 0) {
            const up = filteredServices.filter(
              (s) => s.status === 'OPERATIONAL' || s.status === 'ACTIVE'
            ).length;
            value = Number(((up / filteredServices.length) * 100).toFixed(2));
          } else {
            value = 100;
          }
          label = 'Availability';
        } else if (cfg.metric === 'error_rate') {
          value = totalChecks > 0 ? Number(((failedChecks / totalChecks) * 100).toFixed(2)) : 0;
          label = 'Error Rate';
        } else if (cfg.metric === 'latency_p95') {
          value = p95Count > 0 ? Math.round(p95Sum / p95Count) : 0;
          label = 'P95 Latency';
        } else {
          value = totalChecks > 0 ? Math.round(latencySum / totalChecks) : 0;
          label = 'Avg Latency';
        }
      }

      return {
        value,
        unit:
          cfg.unit ||
          (cfg.metric.includes('latency')
            ? 'ms'
            : cfg.metric === 'uptime' ||
                cfg.metric === 'error_rate' ||
                cfg.metric === 'slo_compliance'
              ? '%'
              : ''),
        label,
        sparkline: cfg.showSparkline ? sparkline.slice(-24) : [],
      };
    }

    case 'time_series': {
      const targetServiceIds = cfg.serviceId ? [cfg.serviceId] : Array.from(serviceIds);
      const aggregates = await db.metricAggregate.findMany({
        where: { organizationId, bucketStart: { gte: startDate } },
        orderBy: { bucketStart: 'asc' },
      });
      const scopedAggs = aggregates.filter(
        (a) => targetServiceIds.length === 0 || targetServiceIds.includes(a.serviceId)
      );

      const buckets = new Map();
      for (const agg of scopedAggs) {
        const key = new Date(agg.bucketStart).toISOString();
        if (!buckets.has(key)) {
          buckets.set(key, { ts: key, totalChecks: 0, failedChecks: 0, latencySum: 0, p95Max: 0 });
        }
        const b = buckets.get(key);
        const c = agg.totalChecks || 0;
        b.totalChecks += c;
        b.failedChecks += agg.failedChecks || 0;
        b.latencySum += (agg.avgLatencyMs || 0) * c;
        b.p95Max = Math.max(b.p95Max, agg.p95LatencyMs || 0);
      }

      const series = Array.from(buckets.values()).map((b) => {
        let value = 0;
        if (cfg.metric === 'availability') {
          value =
            b.totalChecks > 0
              ? Number((((b.totalChecks - b.failedChecks) / b.totalChecks) * 100).toFixed(2))
              : 100;
        } else if (cfg.metric === 'error_rate') {
          value =
            b.totalChecks > 0 ? Number(((b.failedChecks / b.totalChecks) * 100).toFixed(2)) : 0;
        } else if (cfg.metric === 'throughput') {
          value = b.totalChecks;
        } else if (cfg.metric === 'latency_p95') {
          value = Math.round(b.p95Max);
        } else {
          value = b.totalChecks > 0 ? Math.round(b.latencySum / b.totalChecks) : 0;
        }
        return { ts: b.ts, value };
      });

      let deployments = [];
      if (cfg.showDeploymentMarkers && hasScope(allowedScopes, 'deployments:read')) {
        const deps = await db.deployment.findMany({ where: { organizationId } });
        deployments = deps
          .filter((d) => new Date(d.deployedAt || d.createdAt) >= startDate)
          .slice(0, 10)
          .map((d) => ({
            id: d.id,
            version: d.version,
            status: d.status,
            deployedAt: d.deployedAt || d.createdAt,
          }));
      }

      return { series, deployments, chartStyle: cfg.chartStyle, metric: cfg.metric };
    }

    case 'bar_chart': {
      let bars = [];
      if (cfg.metric === 'services_by_status') {
        const counts = {};
        for (const s of filteredServices) {
          counts[s.status] = (counts[s.status] || 0) + 1;
        }
        bars = Object.entries(counts).map(([name, value]) => ({ name, value }));
      } else if (cfg.metric === 'incidents_by_severity') {
        const incidents = await db.incident.findMany({ where: { organizationId } });
        const counts = {};
        for (const inc of incidents) {
          if (inc.serviceId && serviceIds.size > 0 && !serviceIds.has(inc.serviceId)) continue;
          counts[inc.severity] = (counts[inc.severity] || 0) + 1;
        }
        bars = Object.entries(counts).map(([name, value]) => ({ name, value }));
      } else if (cfg.metric === 'deployments_by_status') {
        const deps = await db.deployment.findMany({ where: { organizationId } });
        const counts = {};
        for (const d of deps) {
          counts[d.status] = (counts[d.status] || 0) + 1;
        }
        bars = Object.entries(counts).map(([name, value]) => ({ name, value }));
      } else {
        const aggregates = await db.metricAggregate.findMany({
          where: { organizationId, bucketStart: { gte: startDate } },
        });
        const byService = new Map();
        for (const agg of aggregates) {
          if (serviceIds.size > 0 && !serviceIds.has(agg.serviceId)) continue;
          const cur = byService.get(agg.serviceId) || { sum: 0, count: 0 };
          cur.sum += agg.avgLatencyMs || 0;
          cur.count += 1;
          byService.set(agg.serviceId, cur);
        }
        bars = Array.from(byService.entries())
          .map(([sid, stat]) => ({
            name: serviceMap.get(sid)?.name || sid,
            value: stat.count > 0 ? Math.round(stat.sum / stat.count) : 0,
          }))
          .sort((a, b) => b.value - a.value)
          .slice(0, cfg.limit);
      }
      return { bars, orientation: cfg.orientation };
    }

    case 'table': {
      let rows = [];
      if (cfg.dataset === 'services') {
        rows = filteredServices.slice(0, cfg.pageSize).map((s) => ({
          id: s.id,
          name: s.name,
          status: s.status,
          environment: s.environment,
          criticality: s.criticality,
          uptime: s.status === 'DOWN' ? '0.00%' : s.status === 'DEGRADED' ? '95.00%' : '99.98%',
        }));
      } else if (cfg.dataset === 'slos') {
        const slos = await db.slo.findMany({ where: { organizationId } });
        rows = slos.slice(0, cfg.pageSize).map((s) => ({
          id: s.id,
          name: s.name,
          target: `${s.target ?? 99.9}%`,
          currentSli: `${s.currentSli ?? 100}%`,
          status: (s.currentSli ?? 100) >= (s.target ?? 99.9) ? 'HEALTHY' : 'BREACHED',
        }));
      } else if (cfg.dataset === 'incidents') {
        const incidents = await db.incident.findMany({ where: { organizationId } });
        rows = incidents.slice(0, cfg.pageSize).map((i) => ({
          id: i.id,
          title: i.title,
          severity: i.severity,
          status: i.status,
          detectedAt: i.detectedAt,
        }));
      } else {
        const deps = await db.deployment.findMany({ where: { organizationId } });
        rows = deps.slice(0, cfg.pageSize).map((d) => ({
          id: d.id,
          version: d.version,
          status: d.status,
          environment: d.environment,
          deployedAt: d.deployedAt || d.createdAt,
        }));
      }
      return { rows, columns: cfg.columns, dataset: cfg.dataset };
    }

    case 'incident_list': {
      const incidents = await db.incident.findMany({ where: { organizationId } });
      const items = incidents
        .filter((inc) => {
          if (inc.serviceId && serviceIds.size > 0 && !serviceIds.has(inc.serviceId)) return false;
          if (cfg.status === 'OPEN' && inc.status === 'RESOLVED') return false;
          if (cfg.status !== 'ALL' && cfg.status !== 'OPEN' && inc.status !== cfg.status)
            return false;
          if (cfg.severity !== 'ALL' && inc.severity !== cfg.severity) return false;
          return true;
        })
        .slice(0, cfg.limit)
        .map((i) => ({
          id: i.id,
          title: i.title,
          status: i.status,
          severity: i.severity,
          serviceId: i.serviceId,
          serviceName: i.serviceId ? serviceMap.get(i.serviceId)?.name : null,
          detectedAt: i.detectedAt,
        }));
      return { items };
    }

    case 'service_health_grid': {
      const items = filteredServices
        .filter((s) => {
          if (cfg.statusFilter === 'DEGRADED_OR_DOWN')
            return s.status === 'DEGRADED' || s.status === 'DOWN';
          if (cfg.statusFilter === 'OPERATIONAL')
            return s.status === 'OPERATIONAL' || s.status === 'ACTIVE';
          return true;
        })
        .slice(0, cfg.limit)
        .map((s) => ({
          id: s.id,
          name: s.name,
          status: s.status,
          environment: s.environment,
          criticality: s.criticality,
          lastCheckedAt: s.lastCheckedAt,
        }));
      return { items, columns: cfg.columns };
    }

    case 'slo_gauge': {
      const slos = await db.slo.findMany({ where: { organizationId } });
      const targetSlo = cfg.sloId ? slos.find((s) => s.id === cfg.sloId) : slos[0];
      if (!targetSlo) {
        return {
          name: 'Default Availability SLO',
          target: 99.9,
          currentSli: 99.95,
          errorBudgetRemainingPct: 95,
          burnRate: 0.4,
        };
      }
      return {
        id: targetSlo.id,
        name: targetSlo.name,
        target: targetSlo.target ?? 99.9,
        currentSli: targetSlo.currentSli ?? 99.95,
        errorBudgetRemainingPct: targetSlo.errorBudgetRemainingPct ?? 90,
        burnRate: targetSlo.burnRate ?? 0.5,
      };
    }

    case 'availability_heatmap': {
      const daily = await db.uptimeDaily.findMany({ where: { organizationId } });
      const byDay = new Map();
      for (const row of daily) {
        if (cfg.serviceId && row.serviceId !== cfg.serviceId) continue;
        if (!cfg.serviceId && serviceIds.size > 0 && !serviceIds.has(row.serviceId)) continue;
        const day = new Date(row.date).toISOString().slice(0, 10);
        const cur = byDay.get(day) || { total: 0, up: 0 };
        cur.total += 1;
        cur.up += Number(row.uptimePct ?? 100);
        byDay.set(day, cur);
      }

      const days = [];
      for (let i = cfg.days - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
        const entry = byDay.get(d);
        days.push({
          date: d,
          uptimePct: entry ? Number((entry.up / entry.total).toFixed(2)) : 100,
        });
      }
      return { days };
    }

    case 'deployment_list': {
      const deps = await db.deployment.findMany({ where: { organizationId } });
      const items = deps
        .filter((d) => {
          if (d.serviceId && serviceIds.size > 0 && !serviceIds.has(d.serviceId)) return false;
          if (cfg.status !== 'ALL' && d.status !== cfg.status) return false;
          return true;
        })
        .slice(0, cfg.limit)
        .map((d) => ({
          id: d.id,
          version: d.version,
          status: d.status,
          environment: d.environment,
          serviceName: d.serviceId ? serviceMap.get(d.serviceId)?.name : null,
          deployedAt: d.deployedAt || d.createdAt,
        }));
      return { items };
    }

    case 'top_n': {
      let items = [];
      if (cfg.metric === 'most_failing_services') {
        items = [...filteredServices]
          .sort((a, b) => (b.consecutiveFailures || 0) - (a.consecutiveFailures || 0))
          .slice(0, cfg.n)
          .map((s) => ({
            id: s.id,
            name: s.name,
            value: s.consecutiveFailures || 0,
            unit: 'failures',
            status: s.status,
          }));
      } else if (cfg.metric === 'highest_burn_slos') {
        const slos = await db.slo.findMany({ where: { organizationId } });
        items = [...slos]
          .sort((a, b) => (b.burnRate || 0) - (a.burnRate || 0))
          .slice(0, cfg.n)
          .map((s) => ({ id: s.id, name: s.name, value: s.burnRate || 0, unit: 'x burn' }));
      } else {
        const aggregates = await db.metricAggregate.findMany({
          where: { organizationId, bucketStart: { gte: startDate } },
        });
        const byService = new Map();
        for (const agg of aggregates) {
          if (serviceIds.size > 0 && !serviceIds.has(agg.serviceId)) continue;
          const cur = byService.get(agg.serviceId) || { sum: 0, count: 0 };
          cur.sum += agg.p95LatencyMs || agg.avgLatencyMs || 0;
          cur.count += 1;
          byService.set(agg.serviceId, cur);
        }
        items = filteredServices
          .map((s) => {
            const stat = byService.get(s.id);
            return {
              id: s.id,
              name: s.name,
              value: stat && stat.count > 0 ? Math.round(stat.sum / stat.count) : s.timeout || 0,
              unit: 'ms',
              status: s.status,
            };
          })
          .sort((a, b) => b.value - a.value)
          .slice(0, cfg.n);
      }
      return { items, metric: cfg.metric };
    }

    case 'open_action_items': {
      if (!hasScope(allowedScopes, 'incidents:read')) {
        return { actionItems: [], stats: { open: 0, overdue: 0 } };
      }
      const where = {
        organizationId,
        status: { in: ['OPEN', 'IN_PROGRESS'] },
      };
      if (cfg.team) where.team = cfg.team;
      if (cfg.priority && cfg.priority !== 'ALL') where.priority = cfg.priority;
      let items = db.postmortemActionItem
        ? await db.postmortemActionItem.findMany({
            where,
            orderBy: { dueDate: 'asc' },
            take: cfg.limit || 15,
          })
        : [];
      const now = Date.now();
      items = items.map((item) => ({
        ...item,
        isOverdue: Boolean(item.dueDate) && new Date(item.dueDate).getTime() < now,
      }));
      if (cfg.onlyOverdue) {
        items = items.filter((i) => i.isOverdue);
      }
      return {
        actionItems: items,
        totalOpen: items.length,
        overdueCount: items.filter((i) => i.isOverdue).length,
      };
    }

    default:
      throw new Error(`Unhandled widget type: ${widgetType}`);
  }
}

/**
 * Batched widget-query executor with caching and per-widget error isolation.
 * One failing widget never blanks the page or fails the batch.
 */
export async function executeBatchedWidgetQueries({
  db,
  redis = null,
  organizationId,
  widgets,
  variables = {},
  timeRange = '24h',
  allowedScopes = ['*'],
}) {
  const results = await Promise.all(
    widgets.map(async (widget) => {
      const cacheKey =
        'wq:' +
        crypto
          .createHash('sha256')
          .update(JSON.stringify({ organizationId, widget, variables, timeRange, allowedScopes }))
          .digest('hex')
          .slice(0, 24);

      try {
        const cached = await getCached(redis, cacheKey);
        if (cached) {
          return {
            id: widget.id,
            widgetType: widget.widgetType,
            ok: true,
            cached: true,
            data: cached,
          };
        }

        const data = await executeSingleWidget({
          db,
          organizationId,
          widget,
          variables,
          timeRange,
          allowedScopes,
        });

        await setCached(redis, cacheKey, data);
        return { id: widget.id, widgetType: widget.widgetType, ok: true, cached: false, data };
      } catch (err) {
        return {
          id: widget.id,
          widgetType: widget.widgetType,
          ok: false,
          error: err?.message || 'Widget query failed',
        };
      }
    })
  );

  return { results, queriedAt: new Date().toISOString() };
}
