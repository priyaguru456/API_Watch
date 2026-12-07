import { prisma } from '@apiwatch/db';
import { BadRequestError, NotFoundError } from '@apiwatch/shared';
import { logger } from '../config/logger.js';

export const REPORT_TYPES = ['RELIABILITY', 'SLA', 'SLO', 'INCIDENT', 'PERFORMANCE', 'SECURITY'];
export const REPORT_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY'];
export const REPORT_SCOPES = ['ORG', 'TEAM', 'SERVICE_GROUP'];
export const REPORT_FORMATS = ['JSON', 'HTML', 'CSV', 'PDF'];

/**
 * Validates an IANA timezone string (e.g. 'UTC', 'America/New_York', 'Asia/Kolkata').
 */
export function validateTimezone(timeZone) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves periodStart and periodEnd for a given frequency.
 */
export function getPeriodForFrequency(frequency = 'WEEKLY', now = new Date()) {
  const end = new Date(now);
  let start;
  switch (frequency) {
    case 'DAILY':
      start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
      break;
    case 'MONTHLY':
      start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
    case 'WEEKLY':
    default:
      start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
  }
  return { periodStart: start, periodEnd: end };
}

/**
 * Computes the next scheduled run timestamp for a frequency.
 */
export function computeNextRunAt(frequency = 'WEEKLY', fromDate = new Date()) {
  const base = new Date(fromDate);
  switch (frequency) {
    case 'DAILY':
      return new Date(base.getTime() + 24 * 60 * 60 * 1000);
    case 'MONTHLY':
      return new Date(base.getTime() + 30 * 24 * 60 * 60 * 1000);
    case 'WEEKLY':
    default:
      return new Date(base.getTime() + 7 * 24 * 60 * 60 * 1000);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapePdfText(str) {
  return String(str ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a valid PDF 1.4 binary Buffer from structured report data.
 * Pure JS, zero external dependencies, deterministic output.
 *
 * @param {object} reportData
 * @returns {Buffer}
 */
export function renderReportPdf(reportData) {
  const lines = [
    `APIWatch ${reportData.reportType} Report (${reportData.frequency})`,
    `Scope: ${reportData.scopeType}${reportData.scopeId ? ` (${reportData.scopeId})` : ''}`,
    `Period: ${reportData.periodStart} to ${reportData.periodEnd}`,
    `Generated: ${reportData.generatedAt}`,
    '------------------------------------------------------------',
    `Total Checks: ${reportData.summary.totalChecks}`,
    `Failed Checks: ${reportData.summary.failedChecks}`,
    `Availability: ${reportData.summary.availability}%`,
    `Error Rate: ${reportData.summary.errorRate}%`,
    `Avg Latency (p50 / p95 / p99): ${reportData.summary.p50Ms}ms / ${reportData.summary.p95Ms}ms / ${reportData.summary.p99Ms}ms`,
    `Incidents: ${reportData.summary.totalIncidents} (Open: ${reportData.summary.openIncidents})`,
    `SLOs: ${reportData.summary.totalSlos} | SLA Reports: ${reportData.summary.totalSlaReports}`,
    `Security Events: ${reportData.summary.totalSecurityEvents}`,
    '------------------------------------------------------------',
    'Services:',
  ];

  for (const svc of (reportData.services || []).slice(0, 20)) {
    lines.push(
      ` - ${svc.serviceName}: avail=${svc.availability}% checks=${svc.totalChecks} failed=${svc.failedChecks}`
    );
  }

  const streamOps = ['BT', '/F1 10 Tf', '50 760 Td', '14 TL'];
  lines.forEach((line, idx) => {
    const escaped = escapePdfText(line);
    if (idx === 0) {
      streamOps.push(`(${escaped}) Tj`);
    } else {
      streamOps.push(`T* (${escaped}) Tj`);
    }
  });
  streamOps.push('ET');
  const contentStream = streamOps.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

/**
 * Renders an HTML representation of a report.
 */
export function renderReportHtml(reportData) {
  const rows = (reportData.services || [])
    .map(
      (s) =>
        `<tr><td>${escapeHtml(s.serviceName)}</td><td>${escapeHtml(s.environment)}</td><td>${s.totalChecks}</td><td>${s.failedChecks}</td><td>${s.availability}%</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>APIWatch ${escapeHtml(reportData.reportType)} Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 32px; }
    h1 { margin-bottom: 4px; }
    .meta { color: #475569; font-size: 14px; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: repeat(4, minmax(140px, 1fr)); gap: 12px; margin-bottom: 24px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; background: #f8fafc; }
    .label { font-size: 12px; color: #64748b; }
    .val { font-size: 20px; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 14px; }
    th { background: #f1f5f9; }
  </style>
</head>
<body>
  <h1>APIWatch ${escapeHtml(reportData.reportType)} Report</h1>
  <div class="meta">Frequency: ${escapeHtml(reportData.frequency)} | Scope: ${escapeHtml(reportData.scopeType)} | Period: ${escapeHtml(reportData.periodStart)} – ${escapeHtml(reportData.periodEnd)}</div>
  <div class="grid">
    <div class="card"><div class="label">Availability</div><div class="val">${reportData.summary.availability}%</div></div>
    <div class="card"><div class="label">Error Rate</div><div class="val">${reportData.summary.errorRate}%</div></div>
    <div class="card"><div class="label">Total Checks</div><div class="val">${reportData.summary.totalChecks}</div></div>
    <div class="card"><div class="label">Incidents</div><div class="val">${reportData.summary.totalIncidents}</div></div>
  </div>
  <table>
    <thead><tr><th>Service</th><th>Environment</th><th>Total Checks</th><th>Failed Checks</th><th>Availability</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="5">No service aggregates for this period.</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}

/**
 * Renders a CSV representation of a report.
 */
export function renderReportCsv(reportData) {
  const header = 'serviceId,serviceName,environment,totalChecks,failedChecks,availability,errorRate';
  const lines = (reportData.services || []).map(
    (s) =>
      `${JSON.stringify(s.serviceId)},${JSON.stringify(s.serviceName)},${JSON.stringify(s.environment)},${s.totalChecks},${s.failedChecks},${s.availability},${s.errorRate}`
  );
  return [header, ...lines].join('\n');
}

/**
 * Builds report snapshot strictly from pre-aggregated tables and snapshots
 * (MetricAggregate, SlaReport, Slo, Incident, SecurityEvent) — NEVER raw CheckResult/LogEntry/TraceSpan rows.
 * Matches analytics.routes.js calculations for the same period.
 */
export async function buildReportData({
  db = prisma,
  organizationId,
  reportType = 'RELIABILITY',
  frequency = 'WEEKLY',
  scopeType = 'ORG',
  scopeId = null,
  periodStart,
  periodEnd,
}) {
  const services = await db.service.findMany({
    where: {
      organizationId,
      ...(scopeType === 'SERVICE_GROUP' && scopeId ? { groupId: scopeId } : {}),
    },
  });

  const serviceIds = new Set(services.map((s) => s.id));
  const servicesMap = new Map(services.map((s) => [s.id, s]));

  // Read MetricAggregate ONLY (never raw CheckResult)
  const allAggregates = await db.metricAggregate.findMany({
    where: {
      organizationId,
      bucketStart: { gte: periodStart },
    },
    orderBy: { bucketStart: 'asc' },
  });

  const aggregates = allAggregates.filter((agg) => {
    const start = new Date(agg.bucketStart);
    if (start > periodEnd) return false;
    if (scopeType === 'SERVICE_GROUP' && scopeId && !serviceIds.has(agg.serviceId)) return false;
    return true;
  });

  let totalChecks = 0;
  let failedChecks = 0;
  let p50Sum = 0;
  let p95Sum = 0;
  let p99Sum = 0;
  const perService = new Map();

  for (const agg of aggregates) {
    totalChecks += agg.totalChecks || 0;
    failedChecks += agg.failedChecks || 0;
    p50Sum += agg.p50Ms || 0;
    p95Sum += agg.p95Ms || 0;
    p99Sum += agg.p99Ms || 0;

    if (!perService.has(agg.serviceId)) {
      const s = servicesMap.get(agg.serviceId);
      perService.set(agg.serviceId, {
        serviceId: agg.serviceId,
        serviceName: s?.name || 'Unknown',
        environment: s?.environment || 'prod',
        totalChecks: 0,
        failedChecks: 0,
      });
    }
    const entry = perService.get(agg.serviceId);
    entry.totalChecks += agg.totalChecks || 0;
    entry.failedChecks += agg.failedChecks || 0;
  }

  const availability =
    totalChecks > 0
      ? Math.round(((totalChecks - failedChecks) / totalChecks) * 10000) / 100
      : 100.0;
  const errorRate =
    totalChecks > 0 ? Math.round((failedChecks / totalChecks) * 10000) / 100 : 0.0;

  const count = aggregates.length || 1;
  const p50Ms = Math.round((p50Sum / count) * 100) / 100;
  const p95Ms = Math.round((p95Sum / count) * 100) / 100;
  const p99Ms = Math.round((p99Sum / count) * 100) / 100;

  const serviceBreakdown = Array.from(perService.values()).map((s) => ({
    ...s,
    availability:
      s.totalChecks > 0
        ? Math.round(((s.totalChecks - s.failedChecks) / s.totalChecks) * 10000) / 100
        : 100.0,
    errorRate:
      s.totalChecks > 0 ? Math.round((s.failedChecks / s.totalChecks) * 10000) / 100 : 0.0,
  }));

  const incidents = db.incident?.findMany
    ? await db.incident.findMany({ where: { organizationId } })
    : [];
  const periodIncidents = incidents.filter((inc) => {
    const t = new Date(inc.startedAt || inc.createdAt);
    if (t < periodStart || t > periodEnd) return false;
    if (scopeType === 'SERVICE_GROUP' && scopeId && !serviceIds.has(inc.serviceId)) return false;
    return true;
  });

  const slos = db.slo?.findMany ? await db.slo.findMany({ where: { organizationId } }) : [];
  const slaReports = db.slaReport?.findMany
    ? await db.slaReport.findMany({ where: { organizationId } })
    : [];
  const securityEvents = db.securityEvent?.findMany
    ? await db.securityEvent.findMany({ where: { organizationId } })
    : [];

  return {
    reportType,
    frequency,
    scopeType,
    scopeId,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    generatedAt: new Date().toISOString(),
    summary: {
      totalChecks,
      failedChecks,
      availability,
      errorRate,
      p50Ms,
      p95Ms,
      p99Ms,
      totalIncidents: periodIncidents.length,
      openIncidents: periodIncidents.filter((i) => i.status !== 'RESOLVED').length,
      totalSlos: slos.length,
      totalSlaReports: slaReports.length,
      totalSecurityEvents: securityEvents.length,
    },
    services: serviceBreakdown,
  };
}

/**
 * Generates and persists a ReportRun record.
 */
export async function generateReport({
  db = prisma,
  organizationId,
  scheduleId = null,
  reportType = 'RELIABILITY',
  frequency = 'WEEKLY',
  scopeType = 'ORG',
  scopeId = null,
  format = 'JSON',
  retentionDays = 90,
  periodStart = null,
  periodEnd = null,
  deliveredTo = null,
}) {
  if (!REPORT_TYPES.includes(reportType)) {
    throw new BadRequestError(`Unsupported reportType: ${reportType}`);
  }
  if (!REPORT_FREQUENCIES.includes(frequency)) {
    throw new BadRequestError(`Unsupported frequency: ${frequency}`);
  }
  if (!REPORT_SCOPES.includes(scopeType)) {
    throw new BadRequestError(`Unsupported scopeType: ${scopeType}`);
  }
  if (!REPORT_FORMATS.includes(format)) {
    throw new BadRequestError(`Unsupported format: ${format}`);
  }

  const period =
    periodStart && periodEnd
      ? { periodStart: new Date(periodStart), periodEnd: new Date(periodEnd) }
      : getPeriodForFrequency(frequency);

  const data = await buildReportData({
    db,
    organizationId,
    reportType,
    frequency,
    scopeType,
    scopeId,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
  });

  const htmlContent = renderReportHtml(data);
  const expiresAt = new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000);

  return db.reportRun.create({
    data: {
      organizationId,
      scheduleId,
      reportType,
      frequency,
      scopeType,
      scopeId,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      format,
      status: 'COMPLETED',
      data,
      htmlContent,
      deliveredTo,
      expiresAt,
    },
  });
}

/**
 * Formats an existing ReportRun into the requested output format (JSON, HTML, CSV, PDF).
 */
export function formatReportOutput(reportRun, format = null) {
  const targetFormat = (format || reportRun.format || 'JSON').toUpperCase();
  switch (targetFormat) {
    case 'HTML':
      return {
        contentType: 'text/html; charset=utf-8',
        body: reportRun.htmlContent || renderReportHtml(reportRun.data),
      };
    case 'CSV':
      return {
        contentType: 'text/csv; charset=utf-8',
        body: renderReportCsv(reportRun.data),
      };
    case 'PDF':
      return {
        contentType: 'application/pdf',
        body: renderReportPdf(reportRun.data),
      };
    case 'JSON':
    default:
      return {
        contentType: 'application/json; charset=utf-8',
        body: reportRun.data,
      };
  }
}

/**
 * Executes a ReportSchedule, renders the report, and delivers it via email.
 */
export async function runReportSchedule({
  db = prisma,
  organizationId,
  scheduleId,
  sendEmailFn = null,
}) {
  const schedule = await db.reportSchedule.findUnique({ where: { id: scheduleId } });
  if (!schedule || schedule.organizationId !== organizationId) {
    throw new NotFoundError('Report schedule not found');
  }

  const run = await generateReport({
    db,
    organizationId,
    scheduleId: schedule.id,
    reportType: schedule.reportType,
    frequency: schedule.frequency,
    scopeType: schedule.scopeType,
    scopeId: schedule.scopeId,
    format: schedule.format,
    retentionDays: schedule.retentionDays,
    deliveredTo: schedule.recipients,
  });

  const formatted = formatReportOutput(run, schedule.format);
  const recipients = Array.isArray(schedule.recipients) ? schedule.recipients : [];

  const emailPayload = {
    to: recipients,
    subject: `[APIWatch] ${schedule.frequency} ${schedule.reportType} Report: ${schedule.name}`,
    text: `Attached is your ${schedule.frequency.toLowerCase()} ${schedule.reportType} report (${schedule.timezone}).`,
    attachments: [
      {
        filename: `apiwatch-${schedule.reportType.toLowerCase()}-${run.id}.${schedule.format.toLowerCase()}`,
        contentType: formatted.contentType,
        content: formatted.body,
      },
    ],
  };

  if (typeof sendEmailFn === 'function') {
    await sendEmailFn(emailPayload);
  } else {
    logger.info(
      {
        scheduleId: schedule.id,
        runId: run.id,
        recipients,
        format: schedule.format,
        bytes: Buffer.isBuffer(formatted.body)
          ? formatted.body.length
          : Buffer.byteLength(String(formatted.body)),
      },
      `[REPORT EMAIL] Dispatched ${schedule.format} report to ${recipients.join(', ')}`
    );
  }

  const now = new Date();
  await db.reportSchedule.update({
    where: { id: schedule.id },
    data: {
      lastRunAt: now,
      nextRunAt: computeNextRunAt(schedule.frequency, now),
    },
  });

  return { run, email: emailPayload };
}

/**
 * Enforces retention policy by deleting expired ReportRun records.
 */
export async function purgeExpiredReports({ db = prisma, organizationId = null } = {}) {
  return db.reportRun.deleteMany({
    where: {
      ...(organizationId ? { organizationId } : {}),
      expiresAt: { lt: new Date() },
    },
  });
}
