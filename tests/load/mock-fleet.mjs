import http from 'node:http';
import { URL } from 'node:url';

/**
 * Lightweight mock target fleet HTTP server for load tests & worker benchmarks.
 * Supports:
 *   GET /fleet/:serviceId?status=200&delayMs=5
 *   GET /health
 *   GET /__stats (returns request counts & status breakdown)
 *   POST /__reset (resets counters)
 */
export function createMockFleetServer({ port = 18080, host = '127.0.0.1' } = {}) {
  const stats = {
    totalRequests: 0,
    byStatus: {},
    startedAt: Date.now(),
  };

  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);

    if (parsed.pathname === '/__stats') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ...stats,
          uptimeMs: Date.now() - stats.startedAt,
        })
      );
      return;
    }

    if (parsed.pathname === '/__reset' && req.method === 'POST') {
      stats.totalRequests = 0;
      stats.byStatus = {};
      stats.startedAt = Date.now();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const statusCode = Math.min(
      599,
      Math.max(100, parseInt(parsed.searchParams.get('status') || '200', 10) || 200)
    );
    const delayMs = Math.min(
      10_000,
      Math.max(0, parseInt(parsed.searchParams.get('delayMs') || '2', 10) || 0)
    );

    const respond = () => {
      stats.totalRequests += 1;
      stats.byStatus[statusCode] = (stats.byStatus[statusCode] || 0) + 1;

      const body = JSON.stringify({
        ok: statusCode < 400,
        path: parsed.pathname,
        timestamp: new Date().toISOString(),
      });
      res.writeHead(statusCode, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      });
      res.end(body);
    };

    if (delayMs > 0) {
      setTimeout(respond, delayMs);
    } else {
      respond();
    }
  });

  return {
    server,
    stats,
    start() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          const addr = server.address();
          resolve({
            host,
            port: typeof addr === 'object' && addr ? addr.port : port,
          });
        });
      });
    },
    stop() {
      return new Promise((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  const port = parseInt(process.env.MOCK_FLEET_PORT || '18080', 10);
  const host = process.env.MOCK_FLEET_HOST || '127.0.0.1';
  const fleet = createMockFleetServer({ port, host });
  const info = await fleet.start();
  console.info(`Mock target fleet listening on http://${info.host}:${info.port}`);
}
