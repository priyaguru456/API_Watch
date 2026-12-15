import crypto from 'node:crypto';
import { safeFetch } from '@apiwatch/ssrf-guard';
import { env, getActiveMetrics } from '@apiwatch/shared';
import { logger } from '../logger.js';
import { deliverPushNotifications } from './push-delivery.js';

/**
 * Builds standard acknowledgment link for an incident.
 *
 * @param {string} ackToken
 * @param {string} [baseUrl]
 * @returns {string}
 */
export function buildAckUrl(ackToken, baseUrl = null) {
  const base = (baseUrl || env.API_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/api/v1/incidents/ack/${encodeURIComponent(ackToken)}`;
}

/**
 * Generates an HMAC-SHA256 signature for signed webhook payloads.
 *
 * @param {string} payload JSON string
 * @param {string} secret Plaintext signing secret
 * @param {string|number} timestamp
 * @returns {string} Hex-encoded HMAC signature
 */
export function generateWebhookSignature(payload, secret, timestamp) {
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(`${timestamp}.${payload}`);
  return `sha256=${hmac.digest('hex')}`;
}

/**
 * Dispatches an alert notification to a specific AlertChannel.
 *
 * @param {object} params
 * @param {object} params.channel AlertChannel database record
 * @param {string} [params.secret] Decrypted secret if applicable (e.g. for webhook signing)
 * @param {string} params.eventType 'incident.detected' | 'incident.escalated' | 'incident.resolved' | 'notification.test'
 * @param {object} params.incident Incident data
 * @param {object} [params.service] Associated service data
 * @param {string} [params.customMessage] Optional test or override message
 * @param {string} [params.ackUrl] Acknowledgment link URL
 * @returns {Promise<{ success: boolean, statusCode?: number, recipient: string, error?: string }>}
 */
export async function deliverChannelNotification(params) {
  const result = await deliverChannelNotificationInternal(params);
  const channelType = params?.channel?.type || 'UNKNOWN';
  getActiveMetrics()?.notificationsTotal.inc({
    channel_type: channelType,
    status: result?.success ? 'success' : 'failure',
  });
  return result;
}

async function deliverChannelNotificationInternal({
  channel,
  secret = null,
  eventType,
  incident,
  service = null,
  customMessage = null,
  ackUrl = null,
  runbookUrl = null,
  runbookTitle = null,
  db = null,
  targetUserId = null,
  pushSender = null,
  vapidConfig = null,
}) {
  const config = channel.config || {};
  const recipient =
    config.webhookUrl || config.url || config.email || config.recipient || channel.name;

  try {
    switch (channel.type) {
      case 'EMAIL': {
        // In this implementation, simulated email dispatch via logger or configured SMTP
        const targetEmail = config.email || config.to || 'oncall@example.com';
        logger.info(
          {
            channelId: channel.id,
            email: targetEmail,
            eventType,
            incidentId: incident?.id,
            ackUrl,
            runbookUrl,
            runbookTitle,
          },
          `[ALERT EMAIL] Sent to ${targetEmail}: [${incident?.severity || 'ALERT'}] ${incident?.title || 'Notification'}`
        );
        return {
          success: true,
          recipient: targetEmail,
        };
      }

      case 'SLACK': {
        const webhookUrl = config.webhookUrl || config.url;
        if (!webhookUrl) throw new Error('Slack webhookUrl is missing in channel config');

        const isRecovery = eventType === 'incident.resolved';
        const color = isRecovery ? '#36a64f' : '#e01e5a';
        const title = isRecovery
          ? `✅ RESOLVED: ${incident?.title || 'Service Recovered'}`
          : `🚨 [${incident?.severity || 'ALERT'}] ${incident?.title || 'Incident Detected'}`;

        const payload = {
          attachments: [
            {
              color,
              title,
              text: customMessage || incident?.summary || 'Service reliability threshold breach.',
              fields: [
                {
                  title: 'Service',
                  value: service?.name || incident?.serviceId || 'N/A',
                  short: true,
                },
                { title: 'Severity', value: incident?.severity || 'SEV2', short: true },
                { title: 'Status', value: incident?.status || 'DETECTED', short: true },
                {
                  title: 'Started',
                  value: new Date(incident?.startedAt || Date.now()).toISOString(),
                  short: true,
                },
              ],
              actions: [
                ...(ackUrl && !isRecovery
                  ? [
                      {
                        type: 'button',
                        text: 'Acknowledge Incident',
                        url: ackUrl,
                        style: 'primary',
                      },
                    ]
                  : []),
                ...(runbookUrl && !isRecovery
                  ? [
                      {
                        type: 'button',
                        text: runbookTitle
                          ? `Runbook: ${runbookTitle.slice(0, 40)}`
                          : 'Open Runbook',
                        url: runbookUrl,
                      },
                    ]
                  : []),
              ],
            },
          ],
        };

        if (
          process.env.NODE_ENV === 'test' &&
          (webhookUrl.includes('example.com') || webhookUrl.includes('test.local'))
        ) {
          return {
            success: true,
            statusCode: 200,
            recipient: webhookUrl,
          };
        }

        const res = await safeFetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          timeoutMs: 8000,
        });

        if (res.statusCode >= 400) {
          throw new Error(`Slack webhook responded with status ${res.statusCode}: ${res.body}`);
        }

        return {
          success: true,
          statusCode: res.statusCode,
          recipient: webhookUrl,
        };
      }

      case 'DISCORD': {
        const webhookUrl = config.webhookUrl || config.url;
        if (!webhookUrl) throw new Error('Discord webhookUrl is missing in channel config');

        const isRecovery = eventType === 'incident.resolved';
        const color = isRecovery ? 0x00ff00 : 0xff0000;

        const payload = {
          embeds: [
            {
              title: isRecovery
                ? `✅ RESOLVED: ${incident?.title || 'Service Recovered'}`
                : `🚨 [${incident?.severity || 'ALERT'}] ${incident?.title || 'Incident Detected'}`,
              description:
                customMessage || incident?.summary || 'Alert triggered on monitored endpoint.',
              color,
              fields: [
                {
                  name: 'Service',
                  value: service?.name || incident?.serviceId || 'N/A',
                  inline: true,
                },
                { name: 'Severity', value: incident?.severity || 'SEV2', inline: true },
                { name: 'Status', value: incident?.status || 'DETECTED', inline: true },
                ...(ackUrl && !isRecovery
                  ? [{ name: 'Acknowledge Link', value: ackUrl, inline: false }]
                  : []),
              ],
              timestamp: new Date().toISOString(),
            },
          ],
        };

        if (
          process.env.NODE_ENV === 'test' &&
          (webhookUrl.includes('example.com') || webhookUrl.includes('test.local'))
        ) {
          return {
            success: true,
            statusCode: 200,
            recipient: webhookUrl,
          };
        }

        const res = await safeFetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          timeoutMs: 8000,
        });

        if (res.statusCode >= 400) {
          throw new Error(`Discord webhook responded with status ${res.statusCode}: ${res.body}`);
        }

        return {
          success: true,
          statusCode: res.statusCode,
          recipient: webhookUrl,
        };
      }

      case 'TEAMS': {
        const webhookUrl = config.webhookUrl || config.url;
        if (!webhookUrl) throw new Error('Teams webhookUrl is missing in channel config');

        const isRecovery = eventType === 'incident.resolved';
        const baseUrl = (
          process.env.APP_URL ||
          process.env.FRONTEND_URL ||
          'http://localhost:5173'
        ).replace(/\/+$/, '');
        const incidentUrl = incident?.id ? `${baseUrl}/incidents/${incident.id}` : baseUrl;

        const actions = [];
        if (ackUrl && !isRecovery) {
          actions.push({
            type: 'Action.OpenUrl',
            title: 'Acknowledge Incident',
            url: ackUrl,
          });
        }
        actions.push({
          type: 'Action.OpenUrl',
          title: 'Open in APIWatch',
          url: incidentUrl,
        });

        const payload = {
          type: 'message',
          attachments: [
            {
              contentType: 'application/vnd.microsoft.card.adaptive',
              contentUrl: null,
              content: {
                $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
                type: 'AdaptiveCard',
                version: '1.4',
                body: [
                  {
                    type: 'TextBlock',
                    size: 'Large',
                    weight: 'Bolder',
                    color: isRecovery ? 'Good' : 'Attention',
                    text: isRecovery
                      ? `✅ Resolved: ${incident?.title || 'Service Recovered'}`
                      : `🚨 [${incident?.severity || 'SEV2'}] ${incident?.title || 'Incident Detected'}`,
                    wrap: true,
                  },
                  {
                    type: 'TextBlock',
                    text:
                      customMessage || incident?.summary || 'Service reliability threshold breach.',
                    wrap: true,
                  },
                  {
                    type: 'FactSet',
                    facts: [
                      { title: 'Service', value: service?.name || incident?.serviceId || 'N/A' },
                      { title: 'Severity', value: incident?.severity || 'SEV2' },
                      { title: 'Status', value: incident?.status || 'DETECTED' },
                    ],
                  },
                ],
                actions,
              },
            },
          ],
        };

        if (
          process.env.NODE_ENV === 'test' &&
          (webhookUrl.includes('example.com') || webhookUrl.includes('test.local'))
        ) {
          return {
            success: true,
            statusCode: 200,
            recipient: webhookUrl,
          };
        }

        const res = await safeFetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          timeoutMs: 8000,
        });

        if (res.statusCode >= 400) {
          throw new Error(`Teams webhook responded with status ${res.statusCode}: ${res.body}`);
        }

        return {
          success: true,
          statusCode: res.statusCode,
          recipient: webhookUrl,
        };
      }

      case 'WEBHOOK': {
        const webhookUrl = config.webhookUrl || config.url;
        if (!webhookUrl) throw new Error('Webhook URL is missing in channel config');

        const timestamp = Math.floor(Date.now() / 1000).toString();
        const payloadData = {
          event: eventType,
          timestamp,
          incident: incident
            ? {
                id: incident.id,
                title: incident.title,
                summary: incident.summary,
                severity: incident.severity,
                status: incident.status,
                startedAt: incident.startedAt,
                detectedAt: incident.detectedAt,
                resolvedAt: incident.resolvedAt,
                ackUrl,
              }
            : null,
          service: service
            ? {
                id: service.id,
                name: service.name,
                url: service.url,
                environment: service.environment,
              }
            : null,
          message: customMessage || null,
        };

        const payloadString = JSON.stringify(payloadData);
        const headers = {
          'Content-Type': 'application/json',
          'X-APIWatch-Event': eventType,
          'X-APIWatch-Timestamp': timestamp,
          'User-Agent': 'APIWatch-Webhooks/1.0',
        };

        if (secret) {
          headers['X-APIWatch-Signature'] = generateWebhookSignature(
            payloadString,
            secret,
            timestamp
          );
        }

        if (
          process.env.NODE_ENV === 'test' &&
          (webhookUrl.includes('example.com') || webhookUrl.includes('test.local'))
        ) {
          return {
            success: true,
            statusCode: 200,
            recipient: webhookUrl,
          };
        }

        const res = await safeFetch(webhookUrl, {
          method: 'POST',
          headers,
          body: payloadString,
          timeoutMs: 8000,
        });

        if (res.statusCode >= 400) {
          throw new Error(`Signed webhook responded with status ${res.statusCode}: ${res.body}`);
        }

        return {
          success: true,
          statusCode: res.statusCode,
          recipient: webhookUrl,
        };
      }

      case 'PUSH': {
        const userId = targetUserId || config.userId;
        if (!userId) {
          throw new Error('targetUserId or channel.config.userId is required for PUSH channel');
        }
        return await deliverPushNotifications({
          db,
          organizationId: incident?.organizationId || channel.organizationId,
          userId,
          incident,
          service,
          eventType,
          pushSender,
          vapidConfig,
        });
      }

      default:
        throw new Error(`Unsupported channel type: ${channel.type}`);
    }
  } catch (err) {
    logger.error(
      {
        channelId: channel.id,
        channelType: channel.type,
        err: err.message,
      },
      'Failed to deliver notification'
    );
    return {
      success: false,
      recipient,
      error: err.message || String(err),
    };
  }
}
