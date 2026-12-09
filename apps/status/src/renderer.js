function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STATUS_DISPLAY = {
  OPERATIONAL: { label: 'All Systems Operational', short: 'Operational', color: '#10b981' },
  DEGRADED_PERFORMANCE: { label: 'Degraded Performance', short: 'Degraded', color: '#f59e0b' },
  PARTIAL_OUTAGE: { label: 'Partial Outage', short: 'Partial Outage', color: '#f97316' },
  MAJOR_OUTAGE: { label: 'Major Outage', short: 'Major Outage', color: '#ef4444' },
  UNDER_MAINTENANCE: { label: 'Under Maintenance', short: 'Maintenance', color: '#6366f1' },
};

function resolveTheme(payload, requestedTheme) {
  if (requestedTheme === 'dark' || requestedTheme === 'light') return requestedTheme;
  const brandTheme = payload?.branding?.theme;
  if (brandTheme === 'dark' || brandTheme === 'light') return brandTheme;
  return 'light';
}

function renderBaseCss(theme, branding = {}) {
  const isDark = theme === 'dark';
  const primary = branding.primaryColor || '#4f46e5';
  const accent = branding.accentColor || '#10b981';

  return `
    :root {
      --primary: ${escapeHtml(primary)};
      --accent: ${escapeHtml(accent)};
      --bg: ${isDark ? '#020617' : '#f8fafc'};
      --card: ${isDark ? '#0f172a' : '#ffffff'};
      --border: ${isDark ? '#1e293b' : '#e2e8f0'};
      --text: ${isDark ? '#f8fafc' : '#0f172a'};
      --muted: ${isDark ? '#94a3b8' : '#64748b'};
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.5; }
    .container { max-width: 900px; margin: 0 auto; padding: 32px 20px; }
    .header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; flex-wrap: wrap; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { height: 36px; width: auto; border-radius: 6px; }
    .brand h1 { margin: 0; font-size: 24px; font-weight: 700; }
    .nav { display: flex; gap: 12px; align-items: center; font-size: 13px; }
    .nav a { color: var(--muted); text-decoration: none; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--border); }
    .nav a:hover { color: var(--text); border-color: var(--primary); }
    .banner { padding: 18px 20px; border-radius: 12px; color: #fff; font-weight: 600; display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px; margin-bottom: 20px; }
    .comp-row { padding: 14px 0; border-bottom: 1px solid var(--border); }
    .comp-row:last-child { border-bottom: none; padding-bottom: 0; }
    .comp-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    .comp-name { font-weight: 600; font-size: 15px; }
    .comp-desc { font-size: 13px; color: var(--muted); margin-top: 2px; }
    .badge { font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 9999px; }
    .bars { display: flex; gap: 2px; height: 24px; margin-top: 10px; align-items: stretch; }
    .bar { flex: 1; border-radius: 2px; min-width: 2px; }
    .bar-meta { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); margin-top: 4px; }
    .ann-card { border-left: 4px solid var(--primary); padding-left: 14px; margin-bottom: 16px; }
    .ann-title { font-weight: 600; font-size: 15px; }
    .ann-meta { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .update-item { margin-top: 8px; font-size: 13px; padding-left: 10px; border-left: 2px solid var(--border); }
    .footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid var(--border); font-size: 12px; color: var(--muted); display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
    .btn { background: var(--primary); color: #fff; border: 0; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 13px; }
    input, select { padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); color: var(--text); font-size: 13px; }
  `;
}

function renderUptimeBarsHtml(days = [], overallUptimePercentage = 100) {
  if (!Array.isArray(days) || days.length === 0) return '';
  const bars = days
    .map((d) => {
      const color =
        d.status === 'MAJOR_OUTAGE'
          ? '#ef4444'
          : d.status === 'PARTIAL_OUTAGE'
            ? '#f97316'
            : d.status === 'DEGRADED_PERFORMANCE'
              ? '#f59e0b'
              : d.status === 'UNDER_MAINTENANCE'
                ? '#6366f1'
                : '#10b981';
      return `<div class="bar" style="background:${color}" title="${escapeHtml(d.date)}: ${Number(d.uptimePercentage).toFixed(2)}%"></div>`;
    })
    .join('');

  return `
    <div class="bars" aria-label="90-day uptime history">${bars}</div>
    <div class="bar-meta">
      <span>90 days ago</span>
      <span>${Number(overallUptimePercentage).toFixed(2)}% uptime</span>
      <span>Today</span>
    </div>
  `;
}

function renderComponentHtml(comp) {
  const meta = STATUS_DISPLAY[comp.status] || STATUS_DISPLAY.OPERATIONAL;
  const uptimeHtml =
    comp.showUptime !== false && comp.uptime?.days
      ? renderUptimeBarsHtml(comp.uptime.days, comp.uptime.overallUptimePercentage)
      : '';

  return `
    <div class="comp-row">
      <div class="comp-head">
        <div>
          <div class="comp-name">${escapeHtml(comp.name)}</div>
          ${comp.description ? `<div class="comp-desc">${escapeHtml(comp.description)}</div>` : ''}
        </div>
        <span class="badge" style="color:${meta.color};background:${meta.color}20">${escapeHtml(meta.short)}</span>
      </div>
      ${uptimeHtml}
    </div>
  `;
}

function renderAnnouncementsHtml(
  announcements = [],
  emptyText = 'No active incidents or scheduled maintenance.'
) {
  if (!announcements || announcements.length === 0) {
    return `<p style="color:var(--muted);margin:0;font-size:14px;">${escapeHtml(emptyText)}</p>`;
  }

  return announcements
    .map((ann) => {
      const updatesHtml = (ann.updates || [])
        .map(
          (u) => `<div class="update-item">
            <strong>${escapeHtml(u.status)}</strong> &mdash; ${escapeHtml(u.message)}
            <div class="ann-meta">${escapeHtml(u.createdAt)}</div>
          </div>`
        )
        .join('');

      return `
        <div class="ann-card" id="announcement-${escapeHtml(ann.id)}">
          <div class="ann-title">[${escapeHtml(ann.type)}] ${escapeHtml(ann.title)}</div>
          <div class="ann-meta">Status: ${escapeHtml(ann.status)} &bull; Impact: ${escapeHtml(ann.severity)} &bull; ${escapeHtml(ann.createdAt)}</div>
          ${updatesHtml}
        </div>
      `;
    })
    .join('');
}

export function renderStatusPageHtml(payload, { theme: requestedTheme = null } = {}) {
  const theme = resolveTheme(payload, requestedTheme);
  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const branding = payload.branding || {};
  const meta = STATUS_DISPLAY[payload.systemStatus] || STATUS_DISPLAY.OPERATIONAL;
  const slug = encodeURIComponent(payload.slug);

  const groupsHtml = (payload.componentGroups || [])
    .map(
      (g) => `
      <div class="card">
        <h2 style="margin:0 0 12px 0;font-size:17px;">${escapeHtml(g.name)}</h2>
        ${(g.components || []).map(renderComponentHtml).join('')}
      </div>`
    )
    .join('');

  const ungroupedHtml =
    payload.ungroupedComponents && payload.ungroupedComponents.length > 0
      ? `<div class="card">
          <h2 style="margin:0 0 12px 0;font-size:17px;">Components</h2>
          ${payload.ungroupedComponents.map(renderComponentHtml).join('')}
        </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en" data-theme="${escapeHtml(theme)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(payload.title)} - Status</title>
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(payload.title)} RSS" href="/${slug}/rss.xml" />
  <link rel="alternate" type="application/atom+xml" title="${escapeHtml(payload.title)} Atom" href="/${slug}/atom.xml" />
  <style>${renderBaseCss(theme, branding)}</style>
</head>
<body>
  <div class="container">
    <header class="header">
      <div class="brand">
        ${branding.logoUrl ? `<img src="${escapeHtml(branding.logoUrl)}" alt="${escapeHtml(payload.title)} logo" />` : ''}
        <div>
          <h1>${escapeHtml(payload.title)}</h1>
          ${payload.description ? `<div style="font-size:13px;color:var(--muted)">${escapeHtml(payload.description)}</div>` : ''}
          ${branding.headerText ? `<div style="font-size:13px;color:var(--muted)">${escapeHtml(branding.headerText)}</div>` : ''}
        </div>
      </div>
      <nav class="nav">
        <a href="/${slug}?theme=${nextTheme}">${nextTheme === 'dark' ? 'Dark' : 'Light'} Theme</a>
        <a href="/${slug}/history?theme=${theme}">History</a>
        <a href="/${slug}/rss.xml">RSS</a>
        <a href="/${slug}/atom.xml">Atom</a>
        <a href="/${slug}/status.json">JSON</a>
      </nav>
    </header>

    <div class="banner" style="background:${meta.color}">
      <span>${escapeHtml(meta.label)}</span>
      <span style="font-size:13px;opacity:0.9">${Number(payload.overallUptimePercentage ?? 100).toFixed(2)}% 90-day uptime</span>
    </div>

    <div class="card">
      <h2 style="margin:0 0 12px 0;font-size:17px;">Overall System Uptime (90 Days)</h2>
      ${renderUptimeBarsHtml(payload.uptimeBars, payload.overallUptimePercentage)}
    </div>

    <div class="card">
      <h2 style="margin:0 0 12px 0;font-size:17px;">Current Incidents &amp; Maintenance</h2>
      ${renderAnnouncementsHtml(payload.activeAnnouncements)}
    </div>

    ${groupsHtml}
    ${ungroupedHtml}

    <div class="card">
      <h2 style="margin:0 0 10px 0;font-size:17px;">Subscribe to Updates</h2>
      <form method="POST" action="/${slug}/subscribe" style="display:flex;gap:8px;flex-wrap:wrap;">
        <select name="type" aria-label="Subscription type">
          <option value="EMAIL">Email</option>
          <option value="WEBHOOK">Webhook</option>
        </select>
        <input type="text" name="destination" placeholder="you@example.com or https://..." required style="flex:1;min-width:200px;" />
        <button class="btn" type="submit">Subscribe</button>
      </form>
    </div>

    <footer class="footer">
      <span>${escapeHtml(branding.footerText || `${payload.title} Status`)}</span>
      <span>Timezone: ${escapeHtml(payload.timezone || 'UTC')}</span>
    </footer>
  </div>
</body>
</html>`;
}

export function renderHistoryHtml(payload, { theme: requestedTheme = null } = {}) {
  const theme = resolveTheme(payload, requestedTheme);
  const branding = payload.branding || {};
  const slug = encodeURIComponent(payload.slug);
  const all = [...(payload.activeAnnouncements || []), ...(payload.resolvedAnnouncements || [])];

  return `<!DOCTYPE html>
<html lang="en" data-theme="${escapeHtml(theme)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(payload.title)} - Incident History</title>
  <style>${renderBaseCss(theme, branding)}</style>
</head>
<body>
  <div class="container">
    <header class="header">
      <div class="brand"><h1>${escapeHtml(payload.title)} &mdash; History</h1></div>
      <nav class="nav"><a href="/${slug}?theme=${theme}">Back to Status</a></nav>
    </header>
    <div class="card">
      ${renderAnnouncementsHtml(all, 'No past incidents or maintenance recorded.')}
    </div>
  </div>
</body>
</html>`;
}

export function renderPasswordGateHtml(rawPage, { error = null } = {}) {
  const slug = encodeURIComponent(rawPage.slug);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(rawPage.title)} - Protected Status Page</title>
  <style>${renderBaseCss('light', rawPage.branding || {})}</style>
</head>
<body>
  <div class="container" style="max-width:440px;margin-top:60px;">
    <div class="card">
      <h1 style="margin:0 0 8px 0;font-size:20px;">${escapeHtml(rawPage.title)}</h1>
      <p style="color:var(--muted);font-size:14px;margin:0 0 16px 0;">This status page is password protected.</p>
      ${error ? `<p style="color:#ef4444;font-size:13px;margin:0 0 12px 0;">${escapeHtml(error)}</p>` : ''}
      <form method="POST" action="/${slug}/verify-password" style="display:flex;flex-direction:column;gap:10px;">
        <input type="password" name="password" placeholder="Enter status page password" required />
        <button class="btn" type="submit">Unlock Status Page</button>
      </form>
    </div>
  </div>
</body>
</html>`;
}
