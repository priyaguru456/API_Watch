/**
 * Formats an incident's human-friendly short code (e.g. INC-12 or INC-<8-char>).
 */
export function formatIncidentCode(incident) {
  if (!incident) return 'INC-UNKNOWN';
  if (incident.incidentNumber !== null && incident.incidentNumber !== undefined) {
    return `INC-${incident.incidentNumber}`;
  }
  return `INC-${String(incident.id).slice(0, 8)}`;
}

const STATUS_OPTIONS = [
  { text: { type: 'plain_text', text: 'Detected' }, value: 'DETECTED' },
  { text: { type: 'plain_text', text: 'Acknowledged' }, value: 'ACKNOWLEDGED' },
  { text: { type: 'plain_text', text: 'Investigating' }, value: 'INVESTIGATING' },
  { text: { type: 'plain_text', text: 'Identified' }, value: 'IDENTIFIED' },
  { text: { type: 'plain_text', text: 'Monitoring' }, value: 'MONITORING' },
  { text: { type: 'plain_text', text: 'Resolved' }, value: 'RESOLVED' },
];

/**
 * Builds Slack Block Kit interactive message for an incident alert.
 * Updates cleanly in place as incident status/assignee changes.
 */
export function buildIncidentSlackBlocks({
  incident,
  service = null,
  assigneeName = null,
  matchedRunbooks = [],
  appBaseUrl = process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173',
}) {
  const code = formatIncidentCode(incident);
  const isResolved = incident.status === 'RESOLVED';
  const emoji = isResolved ? '✅' : incident.severity === 'SEV1' ? '🔥' : '🚨';
  const baseUrl = String(appBaseUrl).replace(/\/+$/, '');
  const incidentUrl = `${baseUrl}/incidents/${incident.id}`;

  const headerText = isResolved
    ? `${emoji} RESOLVED [${code}]: ${incident.title}`
    : `${emoji} [${incident.severity || 'SEV2'}] ${code}: ${incident.title}`;

  const currentStatusOption =
    STATUS_OPTIONS.find((opt) => opt.value === incident.status) || STATUS_OPTIONS[0];

  const actionElements = [];
  if (!isResolved && incident.status === 'DETECTED') {
    actionElements.push({
      type: 'button',
      action_id: 'incident_ack',
      text: { type: 'plain_text', text: 'Acknowledge' },
      style: 'primary',
      value: incident.id,
    });
  }
  if (!isResolved) {
    actionElements.push({
      type: 'button',
      action_id: 'incident_escalate',
      text: { type: 'plain_text', text: 'Escalate' },
      style: 'danger',
      value: incident.id,
    });
    actionElements.push({
      type: 'button',
      action_id: 'incident_assign_me',
      text: { type: 'plain_text', text: 'Assign to me' },
      value: incident.id,
    });
  }
  actionElements.push({
    type: 'button',
    action_id: 'incident_open_app',
    text: { type: 'plain_text', text: 'Open in app' },
    url: incidentUrl,
  });
  actionElements.push({
    type: 'static_select',
    action_id: 'incident_status_select',
    placeholder: { type: 'plain_text', text: 'Change status' },
    initial_option: currentStatusOption,
    options: STATUS_OPTIONS,
  });

  const blocks = [
    {
      type: 'header',
      text: { type: 'plain_text', text: headerText.slice(0, 150) },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: incident.summary || 'Service reliability threshold breach detected.',
      },
    },
    {
      type: 'section',
      fields: [
        { type: 'mrkdwn', text: `*Incident:*\n${code}` },
        { type: 'mrkdwn', text: `*Status:*\n${incident.status}` },
        { type: 'mrkdwn', text: `*Severity:*\n${incident.severity || 'SEV2'}` },
        { type: 'mrkdwn', text: `*Service:*\n${service?.name || incident.serviceId || 'N/A'}` },
        {
          type: 'mrkdwn',
          text: `*Assignee:*\n${assigneeName || incident.assignedTo || 'Unassigned'}`,
        },
        {
          type: 'mrkdwn',
          text: `*Impact Score:*\n${incident.impactScore ?? 0} (${incident.affectedCustomerCount ?? 0} customers, ${incident.impactCount ?? 0} services)`,
        },
      ],
    },
    ...(Array.isArray(incident.affectedCustomers) && incident.affectedCustomers.length > 0
      ? [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*Top Affected Customers:*\n${incident.affectedCustomers
                .slice(0, 5)
                .map((c) => `• *${c.name}* (${c.tier}) — score ${c.score}`)
                .join('\n')}`,
            },
          },
        ]
      : []),
    {
      type: 'actions',
      block_id: `incident_actions_${incident.id}`,
      elements: actionElements,
    },
  ];

  if (Array.isArray(matchedRunbooks) && matchedRunbooks.length > 0) {
    const top = matchedRunbooks[0];
    const rb = top.runbook || top;
    const rbUrl = `${baseUrl}/incidents/${incident.id}?runbook=${rb.id}`;
    blocks.push({
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `📘 *Suggested Runbook:* <${rbUrl}|${rb.title}>${top.reasons?.length ? ` _(matched by ${top.reasons.join(', ')})_` : ''}`,
        },
      ],
    });
  }

  return {
    text: headerText,
    blocks,
  };
}

/**
 * Formats D4 AI `explain` investigation output with citations for Slack.
 */
export function buildExplainBlocks({ incident, investigation }) {
  const code = formatIncidentCode(incident);

  if (investigation?.fallback) {
    const ev = investigation.evidencePack || {};
    const citations = [
      `incident:${ev.incident?.id || incident.id}`,
      ...(Array.isArray(ev.recentDeployments)
        ? ev.recentDeployments.slice(0, 3).map((d) => `deploy:${d.id || d.version}`)
        : []),
      ...(Array.isArray(ev.recentFailures)
        ? ev.recentFailures.slice(0, 3).map((f) => `check:${f.id || f.statusCode}`)
        : []),
    ].filter(Boolean);

    return {
      text: `AI Explain (${code}) — Plain Evidence Fallback`,
      blocks: [
        {
          type: 'header',
          text: { type: 'plain_text', text: `🔍 ${code} — Evidence Summary (Fallback)` },
        },
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `_${investigation.fallbackMessage || 'AI disabled or unavailable; showing grounded evidence.'}_`,
          },
        },
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*Citations:* ${citations.length ? citations.map((c) => `\`${c}\``).join(', ') : 'None available'}`,
          },
        },
      ],
    };
  }

  const result = investigation?.result || {};
  const hypotheses = Array.isArray(result.rootCauseHypotheses) ? result.rootCauseHypotheses : [];
  const actions = Array.isArray(result.recommendedActions) ? result.recommendedActions : [];
  const citations = Array.isArray(result.citations)
    ? result.citations
    : Array.isArray(result.evidenceRefs)
      ? result.evidenceRefs
      : [];

  const hypothesisText = hypotheses.length
    ? hypotheses
        .slice(0, 3)
        .map(
          (h, i) =>
            `${i + 1}. *${h.hypothesis || h.title || h}* (${Math.round((h.confidence ?? 0.5) * 100)}%)`
        )
        .join('\n')
    : 'No root cause hypotheses generated.';

  const actionsText = actions.length
    ? actions
        .slice(0, 3)
        .map((a) => `• ${a.action || a.description || a}`)
        .join('\n')
    : 'No immediate actions recommended.';

  const citationText = citations.length
    ? citations
        .map((c) =>
          typeof c === 'string'
            ? `\`${c}\``
            : `\`${c.id || c.ref || c.source || JSON.stringify(c)}\``
        )
        .join(', ')
    : '`incident:' + incident.id + '`';

  return {
    text: `AI Explain (${code}): ${result.summary || incident.title}`,
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: `🤖 AI Explain — ${code}` },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Summary:*\n${result.summary || 'No summary provided.'}`,
        },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Top Hypotheses:*\n${hypothesisText}`,
        },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Recommended Actions:*\n${actionsText}`,
        },
      },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `*Citations:* ${citationText}`,
          },
        ],
      },
    ],
  };
}
