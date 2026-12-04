/**
 * Strict allowlist serializer for public status pages.
 * Only fields explicitly marked public are ever included in the output DTO.
 */

const ALLOWED_BRANDING_KEYS = [
  'logoUrl',
  'faviconUrl',
  'primaryColor',
  'accentColor',
  'headerText',
  'footerText',
  'theme',
];

export function serializeBranding(rawBranding) {
  const safe = {
    primaryColor: '#4f46e5',
    accentColor: '#10b981',
    theme: 'auto',
  };
  if (!rawBranding || typeof rawBranding !== 'object') return safe;

  for (const key of ALLOWED_BRANDING_KEYS) {
    if (rawBranding[key] !== undefined && rawBranding[key] !== null) {
      safe[key] = String(rawBranding[key]);
    }
  }
  return safe;
}

export function serializeUptimeBars(uptime) {
  if (!uptime || !Array.isArray(uptime.days)) return null;
  return {
    overallUptimePercentage: Number(uptime.overallUptimePercentage ?? 100),
    days: uptime.days.map((d) => ({
      date: String(d.date),
      uptimePercentage: Number(d.uptimePercentage ?? 100),
      status: String(d.status || 'OPERATIONAL'),
      hasData: Boolean(d.hasData),
    })),
  };
}

export function serializeComponent(comp, uptimeBars = null) {
  return {
    id: String(comp.id),
    name: String(comp.name),
    description: comp.description ? String(comp.description) : null,
    status: String(comp.status || 'OPERATIONAL'),
    order: Number(comp.order ?? 0),
    showUptime: comp.showUptime !== false,
    uptime: comp.showUptime !== false ? serializeUptimeBars(uptimeBars) : null,
  };
}

export function serializeAnnouncementUpdate(u) {
  return {
    id: String(u.id),
    status: String(u.status),
    message: String(u.message),
    createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt),
  };
}

export function serializeAnnouncement(ann) {
  const updates = Array.isArray(ann.updates)
    ? [...ann.updates]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map(serializeAnnouncementUpdate)
    : [];

  return {
    id: String(ann.id),
    type: String(ann.type || 'INCIDENT'),
    title: String(ann.title),
    status: String(ann.status),
    severity: String(ann.severity || 'MINOR'),
    scheduledStart: ann.scheduledStart
      ? ann.scheduledStart instanceof Date
        ? ann.scheduledStart.toISOString()
        : String(ann.scheduledStart)
      : null,
    scheduledEnd: ann.scheduledEnd
      ? ann.scheduledEnd instanceof Date
        ? ann.scheduledEnd.toISOString()
        : String(ann.scheduledEnd)
      : null,
    affectedComponentIds: Array.isArray(ann.affectedComponentIds)
      ? ann.affectedComponentIds.map(String)
      : [],
    createdAt: ann.createdAt instanceof Date ? ann.createdAt.toISOString() : String(ann.createdAt),
    updatedAt: ann.updatedAt instanceof Date ? ann.updatedAt.toISOString() : String(ann.updatedAt),
    updates,
  };
}

export function serializePublicStatusPage({
  statusPage,
  systemStatus,
  systemUptimeBars,
  componentGroups,
  ungroupedComponents,
  activeAnnouncements,
  resolvedAnnouncements,
  subscriberCount,
}) {
  const branding = serializeBranding(statusPage.branding);

  return {
    title: String(statusPage.title),
    slug: String(statusPage.slug),
    description: statusPage.description ? String(statusPage.description) : null,
    visibility: String(statusPage.visibility || 'PUBLIC'),
    timezone: String(statusPage.timezone || 'UTC'),
    branding,
    statusPage: {
      title: String(statusPage.title),
      slug: String(statusPage.slug),
      description: statusPage.description ? String(statusPage.description) : null,
      visibility: String(statusPage.visibility || 'PUBLIC'),
      timezone: String(statusPage.timezone || 'UTC'),
      isPasswordProtected: Boolean(
        (statusPage.visibility === 'PASSWORD' || statusPage.visibility === 'PRIVATE') &&
          statusPage.passwordHash
      ),
      customDomain: statusPage.customDomain ? String(statusPage.customDomain) : null,
      domainVerified: Boolean(statusPage.domainVerified || statusPage.domainVerifiedAt),
      branding,
    },
    systemStatus: String(systemStatus || 'OPERATIONAL'),
    uptimeBars: (systemUptimeBars?.days || []).map((d) => ({
      date: String(d.date),
      uptimePercentage: Number(d.uptimePercentage ?? 100),
      status: String(d.status || 'OPERATIONAL'),
      hasData: Boolean(d.hasData),
    })),
    overallUptimePercentage: Number(systemUptimeBars?.overallUptimePercentage ?? 100),
    componentGroups: componentGroups.map((g) => ({
      id: String(g.id),
      name: String(g.name),
      order: Number(g.order ?? 0),
      components: g.components,
    })),
    ungroupedComponents,
    activeAnnouncements,
    resolvedAnnouncements: resolvedAnnouncements.slice(0, 20),
    subscriberCount: Number(subscriberCount || 0),
    cachedAt: new Date().toISOString(),
  };
}
