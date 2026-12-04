function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function renderRssFeed(payload, baseUrl = 'https://status.apiwatch.dev') {
  const pageUrl = `${baseUrl.replace(/\/+$/, '')}/${encodeURIComponent(payload.slug)}`;
  const items = [
    ...(payload.activeAnnouncements || []),
    ...(payload.resolvedAnnouncements || []),
  ]
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .slice(0, 30);

  const itemsXml = items
    .map((ann) => {
      const latestMsg = ann.updates?.[0]?.message || ann.status;
      const pubDate = new Date(ann.updatedAt || ann.createdAt).toUTCString();
      const link = `${pageUrl}#announcement-${encodeURIComponent(ann.id)}`;
      return `    <item>
      <title>${escapeXml(`[${ann.type}] ${ann.title} (${ann.status})`)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="false">${escapeXml(ann.id)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <description>${escapeXml(latestMsg)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(payload.title)} - Status Updates</title>
    <link>${escapeXml(pageUrl)}</link>
    <description>${escapeXml(payload.description || `System status and incident history for ${payload.title}`)}</description>
    <lastBuildDate>${escapeXml(new Date(payload.cachedAt || Date.now()).toUTCString())}</lastBuildDate>
${itemsXml}
  </channel>
</rss>`;
}

export function renderAtomFeed(payload, baseUrl = 'https://status.apiwatch.dev') {
  const pageUrl = `${baseUrl.replace(/\/+$/, '')}/${encodeURIComponent(payload.slug)}`;
  const items = [
    ...(payload.activeAnnouncements || []),
    ...(payload.resolvedAnnouncements || []),
  ]
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .slice(0, 30);

  const entriesXml = items
    .map((ann) => {
      const latestMsg = ann.updates?.[0]?.message || ann.status;
      const updated = new Date(ann.updatedAt || ann.createdAt).toISOString();
      const link = `${pageUrl}#announcement-${encodeURIComponent(ann.id)}`;
      return `  <entry>
    <id>urn:apiwatch:status:${escapeXml(payload.slug)}:${escapeXml(ann.id)}</id>
    <title>${escapeXml(`[${ann.type}] ${ann.title} (${ann.status})`)}</title>
    <link href="${escapeXml(link)}" />
    <updated>${escapeXml(updated)}</updated>
    <summary>${escapeXml(latestMsg)}</summary>
  </entry>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>urn:apiwatch:status:${escapeXml(payload.slug)}</id>
  <title>${escapeXml(payload.title)} - Status Updates</title>
  <link href="${escapeXml(pageUrl)}" />
  <updated>${escapeXml(new Date(payload.cachedAt || Date.now()).toISOString())}</updated>
${entriesXml}
</feed>`;
}
