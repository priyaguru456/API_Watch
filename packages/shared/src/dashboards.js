import { z } from 'zod';

export const DASHBOARD_VISIBILITY_VALUES = ['PRIVATE', 'TEAM', 'ORG'];
export const DASHBOARD_TIME_RANGES = ['1h', '6h', '24h', '7d', '30d', '90d'];

export const WIDGET_TYPES = [
  'kpi',
  'time_series',
  'bar_chart',
  'table',
  'incident_list',
  'service_health_grid',
  'slo_gauge',
  'availability_heatmap',
  'deployment_list',
  'top_n',
  'markdown_note',
  'open_action_items',
  'infra_metric',
  'host_list',
  'latency_heatmap',
];

// Typed widget configs
export const kpiConfigSchema = z.object({
  metric: z
    .enum([
      'uptime',
      'latency_p95',
      'latency_avg',
      'error_rate',
      'open_incidents',
      'total_services',
      'slo_compliance',
    ])
    .default('uptime'),
  unit: z.string().max(16).optional(),
  target: z.number().optional(),
  showSparkline: z.boolean().default(true),
  serviceId: z.string().optional(),
});

export const timeSeriesConfigSchema = z.object({
  metric: z
    .enum(['latency_p95', 'latency_avg', 'availability', 'error_rate', 'throughput'])
    .default('latency_p95'),
  chartStyle: z.enum(['area', 'line']).default('area'),
  showDeploymentMarkers: z.boolean().default(true),
  serviceId: z.string().optional(),
});

export const barChartConfigSchema = z.object({
  metric: z
    .enum([
      'incidents_by_severity',
      'services_by_status',
      'deployments_by_status',
      'latency_by_service',
    ])
    .default('services_by_status'),
  orientation: z.enum(['vertical', 'horizontal']).default('vertical'),
  limit: z.number().int().min(1).max(50).default(10),
});

export const tableConfigSchema = z.object({
  dataset: z.enum(['services', 'slos', 'incidents', 'deployments']).default('services'),
  columns: z.array(z.string()).default(['name', 'status', 'environment', 'uptime']),
  pageSize: z.number().int().min(5).max(500).default(50),
  sortBy: z.string().optional(),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export const incidentListConfigSchema = z.object({
  status: z.enum(['ALL', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED']).default('OPEN'),
  severity: z
    .enum(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'SEV1', 'SEV2', 'SEV3', 'SEV4'])
    .default('ALL'),
  limit: z.number().int().min(1).max(200).default(25),
});

export const serviceHealthGridConfigSchema = z.object({
  columns: z.number().int().min(1).max(6).default(3),
  showLatency: z.boolean().default(true),
  statusFilter: z.enum(['ALL', 'DEGRADED_OR_DOWN', 'OPERATIONAL']).default('ALL'),
  limit: z.number().int().min(1).max(200).default(50),
});

export const sloGaugeConfigSchema = z.object({
  sloId: z.string().optional(),
  showBurnRate: z.boolean().default(true),
  showErrorBudget: z.boolean().default(true),
});

export const availabilityHeatmapConfigSchema = z.object({
  days: z.number().int().min(7).max(90).default(30),
  serviceId: z.string().optional(),
});

export const deploymentListConfigSchema = z.object({
  status: z.enum(['ALL', 'STARTED', 'SUCCEEDED', 'FAILED', 'ROLLED_BACK']).default('ALL'),
  limit: z.number().int().min(1).max(100).default(15),
});

export const topNConfigSchema = z.object({
  metric: z
    .enum(['slowest_services', 'most_failing_services', 'highest_burn_slos', 'most_incidents'])
    .default('slowest_services'),
  n: z.number().int().min(1).max(25).default(5),
});

export const markdownNoteConfigSchema = z.object({
  content: z
    .string()
    .max(10000)
    .default('## Dashboard Note\nAdd runbook links, context, or on-call notes here.'),
  tone: z.enum(['neutral', 'info', 'warning']).default('neutral'),
});

export const openActionItemsConfigSchema = z.object({
  team: z.string().optional(),
  priority: z.enum(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).default('ALL'),
  onlyOverdue: z.boolean().default(false),
  limit: z.number().int().min(1).max(100).default(15),
});

export const infraMetricConfigSchema = z.object({
  metricName: z.string().min(1).max(150).default('system.cpu.utilization'),
  host: z.string().optional(),
  chartStyle: z.enum(['area', 'line']).default('area'),
  resolution: z.enum(['auto', '1m', '1h', '1d']).default('auto'),
});

export const hostListConfigSchema = z.object({
  statusFilter: z.enum(['ALL', 'ONLINE', 'STALE', 'OFFLINE']).default('ALL'),
  limit: z.number().int().min(1).max(100).default(20),
});

export const latencyHeatmapConfigSchema = z.object({
  metricName: z.string().min(1).max(150).default('http.server.request.duration'),
  host: z.string().optional(),
  serviceName: z.string().optional(),
});

export const WIDGET_CONFIG_SCHEMAS = {
  kpi: kpiConfigSchema,
  time_series: timeSeriesConfigSchema,
  bar_chart: barChartConfigSchema,
  table: tableConfigSchema,
  incident_list: incidentListConfigSchema,
  service_health_grid: serviceHealthGridConfigSchema,
  slo_gauge: sloGaugeConfigSchema,
  availability_heatmap: availabilityHeatmapConfigSchema,
  deployment_list: deploymentListConfigSchema,
  top_n: topNConfigSchema,
  markdown_note: markdownNoteConfigSchema,
  open_action_items: openActionItemsConfigSchema,
  infra_metric: infraMetricConfigSchema,
  host_list: hostListConfigSchema,
  latency_heatmap: latencyHeatmapConfigSchema,
};

export const widgetLayoutItemSchema = z
  .object({
    i: z.string().min(1).max(100),
    x: z.number().int().min(0).max(24),
    y: z.number().int().min(0).max(500),
    w: z.number().int().min(1).max(12),
    h: z.number().int().min(1).max(30),
    minW: z.number().int().min(1).max(12).optional(),
    minH: z.number().int().min(1).max(30).optional(),
    widgetType: z.enum([
      'kpi',
      'time_series',
      'bar_chart',
      'table',
      'incident_list',
      'service_health_grid',
      'slo_gauge',
      'availability_heatmap',
      'deployment_list',
      'top_n',
      'markdown_note',
      'open_action_items',
      'infra_metric',
      'host_list',
      'latency_heatmap',
    ]),
    title: z.string().min(1).max(120),
    config: z.record(z.any()).default({}),
  })
  .superRefine((item, ctx) => {
    const schema = WIDGET_CONFIG_SCHEMAS[item.widgetType];
    if (schema) {
      const parsed = schema.safeParse(item.config || {});
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['config', ...issue.path],
            message: issue.message,
          });
        }
      }
    }
  });

export const dashboardLayoutSchema = z.array(widgetLayoutItemSchema).max(60);

export const dashboardVariablesSchema = z.object({
  environment: z.string().max(40).optional().default(''),
  group: z.string().max(100).optional().default(''),
  tag: z.string().max(60).optional().default(''),
  service: z.string().max(100).optional().default(''),
});

export const createDashboardSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional().nullable(),
  team: z.string().max(80).optional().nullable(),
  visibility: z.enum(['PRIVATE', 'TEAM', 'ORG']).default('PRIVATE'),
  layout: dashboardLayoutSchema.default([]),
  variables: dashboardVariablesSchema.default({}),
  timeRange: z.enum(['1h', '6h', '24h', '7d', '30d', '90d']).default('24h'),
  refreshInterval: z.number().int().min(0).max(3600).default(0),
  isDefault: z.boolean().optional().default(false),
  templateId: z.enum(['sre', 'executive', 'developer']).optional(),
});

export const updateDashboardSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(500).optional().nullable(),
  team: z.string().max(80).optional().nullable(),
  visibility: z.enum(['PRIVATE', 'TEAM', 'ORG']).optional(),
  layout: dashboardLayoutSchema.optional(),
  variables: dashboardVariablesSchema.optional(),
  timeRange: z.enum(['1h', '6h', '24h', '7d', '30d', '90d']).optional(),
  refreshInterval: z.number().int().min(0).max(3600).optional(),
  isDefault: z.boolean().optional(),
  changeNote: z.string().max(240).optional(),
});

export const batchWidgetQuerySchema = z.object({
  widgets: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        widgetType: z.string().min(1).max(50),
        config: z.record(z.any()).default({}),
      })
    )
    .min(1)
    .max(60),
  variables: dashboardVariablesSchema.default({}),
  timeRange: z.enum(['1h', '6h', '24h', '7d', '30d', '90d']).default('24h'),
});

export const createShareTokenSchema = z.object({
  label: z.string().max(100).optional(),
  expiresInHours: z.number().int().min(1).max(8760).optional().default(168), // 7 days default
  allowedScopes: z
    .array(z.enum(['monitors:read', 'services:read', 'incidents:read', 'deployments:read']))
    .min(1)
    .default(['monitors:read', 'services:read', 'incidents:read', 'deployments:read']),
});

export const dashboardImportSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional().nullable(),
  visibility: z.enum(['PRIVATE', 'TEAM', 'ORG']).optional().default('PRIVATE'),
  layout: dashboardLayoutSchema,
  variables: dashboardVariablesSchema.optional().default({}),
  timeRange: z.enum(['1h', '6h', '24h', '7d', '30d', '90d']).optional().default('24h'),
  refreshInterval: z.number().int().min(0).max(3600).optional().default(0),
});

// Built-in Dashboard Templates: SRE, Executive, Developer
export const DASHBOARD_TEMPLATES = {
  sre: {
    id: 'sre',
    name: 'SRE Reliability Command',
    description: 'Real-time SLO burn, active incidents, latency P95, and service health grid.',
    timeRange: '24h',
    refreshInterval: 30,
    variables: { environment: '', group: '', tag: '', service: '' },
    layout: [
      {
        i: 'sre-kpi-uptime',
        x: 0,
        y: 0,
        w: 3,
        h: 2,
        minW: 2,
        minH: 2,
        widgetType: 'kpi',
        title: 'Fleet Availability',
        config: { metric: 'uptime', unit: '%', showSparkline: true },
      },
      {
        i: 'sre-kpi-p95',
        x: 3,
        y: 0,
        w: 3,
        h: 2,
        minW: 2,
        minH: 2,
        widgetType: 'kpi',
        title: 'P95 Latency',
        config: { metric: 'latency_p95', unit: 'ms', showSparkline: true },
      },
      {
        i: 'sre-kpi-inc',
        x: 6,
        y: 0,
        w: 3,
        h: 2,
        minW: 2,
        minH: 2,
        widgetType: 'kpi',
        title: 'Open Incidents',
        config: { metric: 'open_incidents', showSparkline: false },
      },
      {
        i: 'sre-slo-gauge',
        x: 9,
        y: 0,
        w: 3,
        h: 2,
        minW: 2,
        minH: 2,
        widgetType: 'slo_gauge',
        title: 'SLO Error Budget',
        config: { showBurnRate: true, showErrorBudget: true },
      },
      {
        i: 'sre-ts-latency',
        x: 0,
        y: 2,
        w: 8,
        h: 4,
        minW: 4,
        minH: 3,
        widgetType: 'time_series',
        title: 'Latency & Availability Trend',
        config: { metric: 'latency_p95', chartStyle: 'area', showDeploymentMarkers: true },
      },
      {
        i: 'sre-incidents',
        x: 8,
        y: 2,
        w: 4,
        h: 4,
        minW: 3,
        minH: 3,
        widgetType: 'incident_list',
        title: 'Active Incidents',
        config: { status: 'OPEN', severity: 'ALL', limit: 25 },
      },
      {
        i: 'sre-health-grid',
        x: 0,
        y: 6,
        w: 6,
        h: 4,
        minW: 4,
        minH: 3,
        widgetType: 'service_health_grid',
        title: 'Service Health Grid',
        config: { columns: 3, showLatency: true, statusFilter: 'ALL', limit: 30 },
      },
      {
        i: 'sre-heatmap',
        x: 6,
        y: 6,
        w: 6,
        h: 4,
        minW: 4,
        minH: 3,
        widgetType: 'availability_heatmap',
        title: '30-Day Availability Heatmap',
        config: { days: 30 },
      },
    ],
  },
  executive: {
    id: 'executive',
    name: 'Executive Reliability Summary',
    description: 'High-level SLA compliance, fleet health distribution, and incident trends.',
    timeRange: '30d',
    refreshInterval: 60,
    variables: { environment: 'prod', group: '', tag: '', service: '' },
    layout: [
      {
        i: 'exec-kpi-uptime',
        x: 0,
        y: 0,
        w: 4,
        h: 2,
        minW: 2,
        minH: 2,
        widgetType: 'kpi',
        title: '30-Day SLA Uptime',
        config: { metric: 'uptime', unit: '%', showSparkline: true },
      },
      {
        i: 'exec-kpi-slo',
        x: 4,
        y: 0,
        w: 4,
        h: 2,
        minW: 2,
        minH: 2,
        widgetType: 'kpi',
        title: 'SLO Compliance',
        config: { metric: 'slo_compliance', unit: '%', showSparkline: true },
      },
      {
        i: 'exec-kpi-services',
        x: 8,
        y: 0,
        w: 4,
        h: 2,
        minW: 2,
        minH: 2,
        widgetType: 'kpi',
        title: 'Monitored Services',
        config: { metric: 'total_services', showSparkline: false },
      },
      {
        i: 'exec-heatmap',
        x: 0,
        y: 2,
        w: 7,
        h: 4,
        minW: 4,
        minH: 3,
        widgetType: 'availability_heatmap',
        title: 'Monthly Availability',
        config: { days: 30 },
      },
      {
        i: 'exec-bar-status',
        x: 7,
        y: 2,
        w: 5,
        h: 4,
        minW: 3,
        minH: 3,
        widgetType: 'bar_chart',
        title: 'Incidents by Severity',
        config: { metric: 'incidents_by_severity', orientation: 'vertical', limit: 10 },
      },
      {
        i: 'exec-note',
        x: 0,
        y: 6,
        w: 12,
        h: 2,
        minW: 3,
        minH: 2,
        widgetType: 'markdown_note',
        title: 'Executive Brief',
        config: {
          content:
            '### Monthly Reliability Overview\nAll production SLOs are tracked against a 99.9% availability target. Review burn-rate alerts before major release windows.',
          tone: 'info',
        },
      },
    ],
  },
  developer: {
    id: 'developer',
    name: 'Developer Service & Deploy View',
    description: 'Recent deployments, slowest endpoints, error rates, and service table.',
    timeRange: '24h',
    refreshInterval: 30,
    variables: { environment: '', group: '', tag: '', service: '' },
    layout: [
      {
        i: 'dev-ts-err',
        x: 0,
        y: 0,
        w: 8,
        h: 4,
        minW: 4,
        minH: 3,
        widgetType: 'time_series',
        title: 'Error Rate & Latency',
        config: { metric: 'error_rate', chartStyle: 'line', showDeploymentMarkers: true },
      },
      {
        i: 'dev-deploys',
        x: 8,
        y: 0,
        w: 4,
        h: 4,
        minW: 3,
        minH: 3,
        widgetType: 'deployment_list',
        title: 'Recent Deployments',
        config: { status: 'ALL', limit: 15 },
      },
      {
        i: 'dev-topn',
        x: 0,
        y: 4,
        w: 5,
        h: 4,
        minW: 3,
        minH: 3,
        widgetType: 'top_n',
        title: 'Top 5 Slowest Services',
        config: { metric: 'slowest_services', n: 5 },
      },
      {
        i: 'dev-table',
        x: 5,
        y: 4,
        w: 7,
        h: 4,
        minW: 4,
        minH: 3,
        widgetType: 'table',
        title: 'Services Inventory',
        config: {
          dataset: 'services',
          columns: ['name', 'status', 'environment', 'uptime'],
          pageSize: 50,
          sortDir: 'desc',
        },
      },
    ],
  },
};

export function validateWidgetConfig(widgetType, config) {
  const schema = WIDGET_CONFIG_SCHEMAS[widgetType];
  if (!schema) {
    return { success: false, error: `Unknown widget type: ${widgetType}` };
  }
  const result = schema.safeParse(config || {});
  if (!result.success) {
    return {
      success: false,
      error: result.error.issues
        .map((i) => `${i.path.join('.') || 'config'}: ${i.message}`)
        .join('; '),
    };
  }
  return { success: true, data: result.data };
}
