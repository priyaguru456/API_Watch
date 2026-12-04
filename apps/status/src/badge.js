function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STATUS_META = {
  OPERATIONAL: { label: 'All Systems Operational', short: 'Operational', color: '#10b981' },
  DEGRADED_PERFORMANCE: { label: 'Degraded Performance', short: 'Degraded', color: '#f59e0b' },
  PARTIAL_OUTAGE: { label: 'Partial Outage', short: 'Partial Outage', color: '#f97316' },
  MAJOR_OUTAGE: { label: 'Major Outage', short: 'Major Outage', color: '#ef4444' },
  UNDER_MAINTENANCE: { label: 'Under Maintenance', short: 'Maintenance', color: '#6366f1' },
};

export function renderStatusBadgeSvg(payload) {
  const meta = STATUS_META[payload.systemStatus] || STATUS_META.OPERATIONAL;
  const labelText = 'status';
  const valueText = meta.short;
  const labelWidth = 52;
  const valueWidth = Math.max(78, valueText.length * 7 + 16);
  const totalWidth = labelWidth + valueWidth;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" role="img" aria-label="${escapeHtml(labelText)}: ${escapeHtml(valueText)}">
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r">
    <rect width="${totalWidth}" height="20" rx="3" fill="#fff"/>
  </clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelWidth}" height="20" fill="#334155"/>
    <rect x="${labelWidth}" width="${valueWidth}" height="20" fill="${meta.color}"/>
    <rect width="${totalWidth}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
    <text x="${labelWidth / 2}" y="14">${escapeHtml(labelText)}</text>
    <text x="${labelWidth + valueWidth / 2}" y="14">${escapeHtml(valueText)}</text>
  </g>
</svg>`;
}

export function renderEmbedHtml(payload, { theme = 'light' } = {}) {
  const meta = STATUS_META[payload.systemStatus] || STATUS_META.OPERATIONAL;
  const isDark = theme === 'dark';
  const bg = isDark ? '#0f172a' : '#ffffff';
  const fg = isDark ? '#f8fafc' : '#0f172a';
  const border = isDark ? '#1e293b' : '#e2e8f0';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(payload.title)} Status Widget</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: transparent; color: ${fg}; }
    .widget { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-radius: 8px; background: ${bg}; border: 1px solid ${border}; font-size: 13px; }
    .dot { width: 10px; height: 10px; border-radius: 9999px; background: ${meta.color}; display: inline-block; margin-right: 8px; }
    .title { font-weight: 600; }
    .uptime { opacity: 0.75; font-size: 12px; }
  </style>
</head>
<body>
  <div class="widget">
    <div><span class="dot"></span><span class="title">${escapeHtml(payload.title)}</span>: ${escapeHtml(meta.label)}</div>
    <div class="uptime">${Number(payload.overallUptimePercentage ?? 100).toFixed(2)}% uptime</div>
  </div>
</body>
</html>`;
}

export function renderEmbedWidgetJs(slug, baseUrl = '') {
  const safeSlug = encodeURIComponent(slug);
  const origin = baseUrl.replace(/\/+$/, '');
  return `(function(){
  var target = document.currentScript && document.currentScript.parentNode;
  if (!target) return;
  var iframe = document.createElement('iframe');
  iframe.src = '${origin}/${safeSlug}/embed';
  iframe.style.border = '0';
  iframe.style.width = '100%';
  iframe.style.height = '54px';
  iframe.setAttribute('title', 'Service Status');
  iframe.setAttribute('loading', 'lazy');
  target.appendChild(iframe);
})();`;
}
