import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = parseInt(process.env.ALERT_WEBHOOK_PORT || '9095', 10);
const LOG_FILE = process.env.ALERT_LOG_FILE || '';
const receivedAlerts = [];
const MAX_STORED = 500;

function recordPayload(payload) {
  const entry = {
    receivedAt: new Date().toISOString(),
    status: payload.status || 'unknown',
    alerts: Array.isArray(payload.alerts) ? payload.alerts : [],
    raw: payload,
  };
  receivedAlerts.push(entry);
  if (receivedAlerts.length > MAX_STORED) {
    receivedAlerts.shift();
  }
  if (LOG_FILE) {
    try {
      fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
      fs.appendFileSync(LOG_FILE, `${JSON.stringify(entry)}\n`);
    } catch {
      // Best-effort log append
    }
  }
  const names = entry.alerts.map(
    (a) => `${a.labels?.alertname || 'unknown'}:${a.status || entry.status}`
  );
  console.info(`[AlertWebhook] Received ${entry.alerts.length} alert(s): ${names.join(', ')}`);
}

export function createWebhookServer() {
  return http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', count: receivedAlerts.length }));
      return;
    }

    if (req.method === 'GET' && urlPath === '/alerts') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ count: receivedAlerts.length, events: receivedAlerts }));
      return;
    }

    if (req.method === 'POST' && urlPath === '/webhook') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          recordPayload(parsed);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ accepted: true }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('server.mjs')) {
  const server = createWebhookServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.info(`[AlertWebhook] Listening on http://0.0.0.0:${PORT}`);
  });
}
