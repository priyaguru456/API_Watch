/**
 * Shared Formatter & Friendly Display Utilities
 * Converts raw enums, slugs, IDs, metrics, dates, bytes, and error objects
 * into clear, human-readable text across all frontend pages.
 */

const TIME_RANGE_LABELS = {
  '1h': 'Last 1 hour',
  '6h': 'Last 6 hours',
  '12h': 'Last 12 hours',
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '14d': 'Last 14 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

const ENVIRONMENT_LABELS = {
  prod: 'Production',
  production: 'Production',
  staging: 'Staging',
  stage: 'Staging',
  dev: 'Development',
  development: 'Development',
  test: 'Test',
  testing: 'Test',
  preview: 'Preview',
  local: 'Local',
};

const REGION_LABELS = {
  'us-east-1': 'US East (N. Virginia)',
  'us-east-2': 'US East (Ohio)',
  'us-west-1': 'US West (California)',
  'us-west-2': 'US West (Oregon)',
  'eu-west-1': 'EU West (Ireland)',
  'eu-west-2': 'EU West (London)',
  'eu-west-3': 'EU West (Paris)',
  'eu-central-1': 'EU Central (Frankfurt)',
  'ap-southeast-1': 'Asia Pacific (Singapore)',
  'ap-southeast-2': 'Asia Pacific (Sydney)',
  'ap-northeast-1': 'Asia Pacific (Tokyo)',
  'ap-northeast-2': 'Asia Pacific (Seoul)',
  'ap-south-1': 'Asia Pacific (Mumbai)',
  'sa-east-1': 'South America (São Paulo)',
  'ca-central-1': 'Canada (Central)',
};

const REGION_SHORT_LABELS = {
  'us-east-1': 'US East',
  'us-east-2': 'US East',
  'us-west-1': 'US West',
  'us-west-2': 'US West',
  'eu-west-1': 'EU West',
  'eu-west-2': 'EU West',
  'eu-west-3': 'EU West',
  'eu-central-1': 'EU Central',
  'ap-southeast-1': 'Asia Pacific',
  'ap-southeast-2': 'Australia',
  'ap-northeast-1': 'Tokyo',
  'ap-northeast-2': 'Seoul',
  'ap-south-1': 'Mumbai',
  'sa-east-1': 'São Paulo',
  'ca-central-1': 'Canada',
};

const STATUS_LABELS = {
  OPERATIONAL: 'Operational',
  DEGRADED: 'Degraded',
  DOWN: 'Down',
  PAUSED: 'Paused',
  ONLINE: 'Online',
  STALE: 'Delayed',
  OFFLINE: 'Offline',
  HEALTHY: 'Healthy',
  UNHEALTHY: 'Unhealthy',
  DETECTED: 'Detected',
  ACKNOWLEDGED: 'Acknowledged',
  INVESTIGATING: 'Investigating',
  IDENTIFIED: 'Identified',
  MONITORING: 'Monitoring',
  RESOLVED: 'Resolved',
  SCHEDULED: 'Scheduled',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  DRAFT: 'Draft',
  IN_REVIEW: 'In Review',
  PUBLISHED: 'Published',
  ARCHIVED: 'Archived',
  SUCCEEDED: 'Succeeded',
  SUCCESS: 'Succeeded',
  STARTED: 'In Progress',
  FAILED: 'Failed',
  FAIL: 'Failed',
  PASS: 'Passed',
  PASSED: 'Passed',
  ROLLED_BACK: 'Rolled Back',
  PENDING: 'Pending',
  PENDING_APPROVAL: 'Pending Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CHANGES_REQUESTED: 'Changes Requested',
  MITIGATED: 'Mitigated',
  ESCALATED: 'Escalated',
  NO_EFFECT: 'No Effect',
  ABANDONED: 'Abandoned',
  MET: 'Met',
  BREACHED: 'Missed',
  ACTIVE: 'Active',
  QUEUED: 'Queued',
  RUNNING: 'Running',
  CANCELLED: 'Canceled',
  CANCELED: 'Canceled',
  DRY_RUN: 'Dry Run',
  OVERRIDDEN: 'Overridden',
  BLOCKED_KILL_SWITCH: 'Paused',
  BLOCKED_LOOP: 'Blocked (Loop Guard)',
  BLOCKED_RATE_LIMIT: 'Rate Limited',
  SKIPPED: 'Skipped',
  MATCHED: 'Matched',
  ALLOW: 'Allow',
  WARN: 'Warning',
  WARNING: 'Warning',
  BLOCK: 'Block',
  IGNORE: 'Ignore',
  OK: 'OK',
  ERROR: 'Error',
  FATAL: 'Fatal',
  INFO: 'Info',
  DEBUG: 'Debug',
  TRACE: 'Trace',
  OVERDUE: 'Overdue',
  IMPROVING: 'Improving',
  DECLINING: 'Declining',
  STABLE: 'Stable',
  INCREASING: 'Rising',
  DECREASING: 'Falling',
  UP: 'Rising',
  FLAT: 'Steady',
  RISING: 'Rising',
  FALLING: 'Falling',
  STEADY: 'Steady',
  UNKNOWN: 'Unknown',
};

const COMPONENT_STATUS_LABELS = {
  OPERATIONAL: 'Operational',
  DEGRADED_PERFORMANCE: 'Degraded Performance',
  PARTIAL_OUTAGE: 'Partial Outage',
  MAJOR_OUTAGE: 'Major Outage',
  UNDER_MAINTENANCE: 'Under Maintenance',
};

const SEVERITY_LABELS = {
  SEV1: 'Critical',
  SEV2: 'High',
  SEV3: 'Medium',
  SEV4: 'Low',
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  MAJOR: 'Major',
  MINOR: 'Minor',
  WARNING: 'Warning',
  WARN: 'Warning',
  INFO: 'Info',
};

const ROLE_LABELS = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  ENGINEER: 'Engineer',
  VIEWER: 'Viewer',
  MEMBER: 'Member',
};

const PLAN_LABELS = {
  FREE: 'Free',
  STARTER: 'Starter',
  PRO: 'Pro',
  TEAM: 'Team',
  ENTERPRISE: 'Enterprise',
  VIP: 'VIP',
  STANDARD: 'Standard',
};

const VISIBILITY_LABELS = {
  PRIVATE: 'Private',
  TEAM: 'Team',
  ORG: 'Organization',
  PUBLIC: 'Public',
};

const SOURCE_LABELS = {
  MANUAL: 'Manual',
  AUTO: 'Auto-detected',
  GITHUB: 'GitHub',
  GITLAB: 'GitLab',
  VERCEL: 'Vercel',
  NETLIFY: 'Netlify',
  RENDER: 'Render',
  RAILWAY: 'Railway',
  CIRCLECI: 'CircleCI',
  BITBUCKET: 'Bitbucket',
  CI: 'CI/CD',
  WEBHOOK: 'Webhook',
  OTLP: 'OpenTelemetry',
  API: 'API',
  ALERT: 'Alert',
  INCIDENT: 'Incident',
  DEPLOYMENT: 'Deployment',
};

const DEPENDENCY_TYPE_LABELS = {
  SYNC: 'Synchronous',
  ASYNC: 'Asynchronous',
  DATABASE: 'Database',
  EXTERNAL: 'External',
};

const DEPENDENCY_STRENGTH_LABELS = {
  HARD: 'Required',
  SOFT: 'Optional',
};

const CHANNEL_TYPE_LABELS = {
  SLACK: 'Slack',
  EMAIL: 'Email',
  WEBHOOK: 'Webhook',
  DISCORD: 'Discord',
  TEAMS: 'Microsoft Teams',
  PAGERDUTY: 'PagerDuty',
  SMS: 'SMS',
};

const ANNOUNCEMENT_TYPE_LABELS = {
  INCIDENT: 'Incident',
  MAINTENANCE: 'Scheduled Maintenance',
};

const TIMEZONE_LABELS = {
  UTC: 'UTC',
  'America/New_York': 'New York (EST/EDT)',
  'America/Chicago': 'Chicago (CST/CDT)',
  'America/Denver': 'Denver (MST/MDT)',
  'America/Los_Angeles': 'Los Angeles (PST/PDT)',
  'Europe/London': 'London (GMT/BST)',
  'Europe/Berlin': 'Berlin (CET/CEST)',
  'Europe/Paris': 'Paris (CET/CEST)',
  'Asia/Kolkata': 'Kolkata (IST)',
  'Asia/Singapore': 'Singapore (SGT)',
  'Asia/Tokyo': 'Tokyo (JST)',
  'Australia/Sydney': 'Sydney (AEST/AEDT)',
};

const DEPLOY_GATE_REASON_LABELS = {
  LOW_ERROR_BUDGET: 'Low error budget remaining',
  ERROR_BUDGET_BURNING: 'Error budget burning rapidly',
  ERROR_BUDGET_EXHAUSTED: 'Error budget exhausted',
  OPEN_INCIDENT: 'Active incident in progress',
  ACTIVE_INCIDENT: 'Active incident in progress',
  OPEN_CRITICAL_INCIDENT: 'Critical incident in progress',
  DEPLOYMENT_FREEZE: 'Active deployment freeze',
  FREEZE_ACTIVE: 'Active deployment freeze',
  HIGH_CHANGE_FAILURE_RATE: 'High recent failure rate',
  RECENT_ROLLBACK: 'Recent deployment rollback',
  SERVICE_DEGRADED: 'Service is currently degraded',
  SERVICE_DOWN: 'Service is currently down',
  UNHEALTHY_DEPENDENCY: 'Upstream dependency unhealthy',
};

const ERROR_CODE_LABELS = {
  PROBE_ERROR: 'Connection error',
  TIMEOUT: 'Request timed out',
  ECONNREFUSED: 'Connection refused',
  ENOTFOUND: 'Domain not found',
  DNS_ERROR: 'Domain lookup failed',
  SSL_ERROR: 'SSL certificate error',
  TLS_ERROR: 'Secure connection failed',
  NETWORK_ERROR: 'Network error',
};

const NOTIFICATION_TYPE_LABELS = {
  DEPLOYMENT: 'Deployments',
  INCIDENT: 'Incidents',
  SLO: 'Reliability Alerts',
  SYSTEM: 'System',
  ALERT: 'Alerts',
  ALL: 'All',
};

/**
 * Convert any SCREAMING_SNAKE_CASE or snake_case string into Title Case.
 * @param {string} value
 * @param {string} fallback
 */
export function formatEnumLabel(value, fallback = '—') {
  if (value == null || value === '') return fallback;
  return String(value)
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Format milliseconds into a concise human-readable latency string.
 * @param {number} ms
 */
export function formatResponseTime(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return '—';
  const n = Number(ms);
  if (n > 0 && n < 1) return '<1 ms';
  if (n < 1000) return `${Math.round(n)} ms`;
  return `${(n / 1000).toFixed(2)} s`;
}

export const formatLatency = formatResponseTime;

/**
 * Format percentage (e.g. 99.95%). Returns '—' when missing or invalid.
 * @param {number} percent
 */
export function formatPercentage(percent, decimals = 2) {
  if (percent == null || !Number.isFinite(Number(percent))) return '—';
  return `${Number(percent).toFixed(decimals)}%`;
}

/**
 * Format raw byte count into human-readable units (B, KB, MB, GB, TB).
 * @param {number} bytes
 */
export function formatBytes(bytes) {
  if (bytes == null || !Number.isFinite(Number(bytes))) return '—';
  const n = Math.max(0, Number(bytes));
  if (n === 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = n / 1024;
  let unitIdx = 0;
  while (val >= 1024 && unitIdx < units.length - 1) {
    val /= 1024;
    unitIdx += 1;
  }
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${units[unitIdx]}`;
}

/**
 * Format duration in seconds to a readable string (e.g. 45s, 3m, 1h 2m, 2d 4h).
 * @param {number} seconds
 */
export function formatDuration(seconds) {
  if (seconds == null || !Number.isFinite(Number(seconds))) return '—';
  const total = Math.max(0, Math.round(Number(seconds)));
  if (total < 60) return `${total}s`;
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return secs > 0 && mins < 10 ? `${mins}m ${secs}s` : `${mins}m`;
}

/**
 * Format polling interval in seconds (e.g. "Every 5m", "Every 1h").
 * @param {number} seconds
 */
export function formatInterval(seconds) {
  if (seconds == null || !Number.isFinite(Number(seconds))) return '—';
  const n = Number(seconds);
  if (n >= 3600 && n % 3600 === 0) return `Every ${n / 3600}h`;
  if (n >= 60 && n % 60 === 0) return `Every ${n / 60}m`;
  return `Every ${formatDuration(n)}`;
}

export function formatTimeRange(range) {
  if (!range) return '—';
  return TIME_RANGE_LABELS[String(range).toLowerCase()] || `Last ${range}`;
}

export function formatDateTime(value, opts) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(
    undefined,
    opts || { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
  );
}

export function formatShortDate(value) {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T00:00:00` : value;
  const date = normalized instanceof Date ? normalized : new Date(normalized);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatMonthDay(value) {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T00:00:00` : value;
  const date = normalized instanceof Date ? normalized : new Date(normalized);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatStatus(status, fallback = 'Unknown') {
  if (!status) return fallback;
  const key = String(status).toUpperCase();
  return STATUS_LABELS[key] || formatEnumLabel(status, fallback);
}

export function formatComponentStatus(status, fallback = 'Unknown') {
  if (!status) return fallback;
  const key = String(status).toUpperCase();
  return COMPONENT_STATUS_LABELS[key] || formatStatus(status, fallback);
}

export function formatSeverity(severity, fallback = 'Unspecified') {
  if (!severity) return fallback;
  const key = String(severity).toUpperCase();
  return SEVERITY_LABELS[key] || formatEnumLabel(severity, fallback);
}

export function formatSeverityWithCode(severity, fallback = 'Unspecified') {
  if (!severity) return fallback;
  const key = String(severity).toUpperCase();
  if (/^SEV[1-4]$/.test(key)) {
    return `${SEVERITY_LABELS[key]} (${key})`;
  }
  return formatSeverity(severity, fallback);
}

export function formatEnvironment(env, fallback = '—') {
  if (!env) return fallback;
  const key = String(env).toLowerCase();
  return ENVIRONMENT_LABELS[key] || formatEnumLabel(env, fallback);
}

export function formatRegion(region, fallback = '—') {
  if (!region) return fallback;
  const key = String(region).toLowerCase();
  return REGION_LABELS[key] || String(region);
}

export function formatRegionShort(region, fallback = '—') {
  if (!region) return fallback;
  const key = String(region).toLowerCase();
  return REGION_SHORT_LABELS[key] || formatRegion(region, fallback);
}

export function formatRole(role, fallback = 'Member') {
  if (!role) return fallback;
  const key = String(role).toUpperCase();
  return ROLE_LABELS[key] || formatEnumLabel(role, fallback);
}

export function formatPlan(plan, fallback = 'Free') {
  if (!plan) return fallback;
  const key = String(plan).toUpperCase();
  return PLAN_LABELS[key] || formatEnumLabel(plan, fallback);
}

export function formatVisibility(visibility, fallback = 'Private') {
  if (!visibility) return fallback;
  const key = String(visibility).toUpperCase();
  return VISIBILITY_LABELS[key] || formatEnumLabel(visibility, fallback);
}

export function formatSource(source, fallback = 'Manual') {
  if (!source) return fallback;
  const key = String(source).toUpperCase();
  return SOURCE_LABELS[key] || formatEnumLabel(source, fallback);
}

export function formatDependencyType(type, fallback = 'Service') {
  if (!type) return fallback;
  const key = String(type).toUpperCase();
  return DEPENDENCY_TYPE_LABELS[key] || formatEnumLabel(type, fallback);
}

export function formatDependencyStrength(strength, fallback = 'Optional') {
  if (!strength) return fallback;
  const key = String(strength).toUpperCase();
  return DEPENDENCY_STRENGTH_LABELS[key] || formatEnumLabel(strength, fallback);
}

export function formatChannelType(type, fallback = 'Channel') {
  if (!type) return fallback;
  const key = String(type).toUpperCase();
  return CHANNEL_TYPE_LABELS[key] || formatEnumLabel(type, fallback);
}

export function formatAnnouncementType(type, fallback = 'Update') {
  if (!type) return fallback;
  const key = String(type).toUpperCase();
  return ANNOUNCEMENT_TYPE_LABELS[key] || formatEnumLabel(type, fallback);
}

export function formatTimezone(tz, fallback = 'UTC') {
  if (!tz) return fallback;
  return TIMEZONE_LABELS[tz] || String(tz).replaceAll('_', ' ');
}

export function formatReasonCode(code) {
  if (!code) return '';
  const key = String(code).toUpperCase();
  return DEPLOY_GATE_REASON_LABELS[key] || formatEnumLabel(code);
}

export function formatErrorCode(code, fallback = 'Request error') {
  if (!code) return fallback;
  const key = String(code).toUpperCase();
  return ERROR_CODE_LABELS[key] || formatEnumLabel(code, fallback);
}

export function formatNotificationType(type, fallback = 'All') {
  if (!type) return fallback;
  const key = String(type).toUpperCase();
  return NOTIFICATION_TYPE_LABELS[key] || formatEnumLabel(type, fallback);
}

/**
 * Redact secret path tokens from Slack/Discord/Teams/generic webhook URLs.
 * @param {string} url
 */
export function maskWebhookUrl(url) {
  if (!url || typeof url !== 'string') return 'Configured';
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const prefix = segments.length > 0 ? `/${segments[0]}/` : '/';
    return `${parsed.host}${prefix}••••`;
  } catch {
    return 'Webhook configured';
  }
}

/**
 * Convert an error object or HTTP failure into safe, plain-English text.
 * Avoids exposing raw JS runtime messages, stack traces, or internal details.
 * @param {unknown} err
 * @param {string} fallback
 */
export function getFriendlyErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback;
  if (err.isNetworkError || err.status === 0) {
    return "We couldn't reach the server right now. Check your connection and try again.";
  }
  const status = err.status || err.response?.status;
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return "You don't have permission to perform this action.";
  if (status === 404) return 'The requested item could not be found.';
  if (status === 409) return 'This change conflicts with an existing record.';
  if (status === 429) return 'Too many requests. Please wait a moment and try again.';
  if (status >= 500) return 'The server ran into a problem. Please try again shortly.';
  return fallback;
}
