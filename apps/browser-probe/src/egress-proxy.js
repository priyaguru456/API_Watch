import http from 'node:http';
import net from 'node:net';
import { URL } from 'node:url';
import { validateUrl, SsrfError } from '@apiwatch/ssrf-guard';

/**
 * Creates a locked-down HTTP/CONNECT egress proxy for Playwright browsers.
 * Every page load, subresource, redirect, and WebSocket tunnel passes through
 * validateUrl() (SSRF IP policy + DNS resolution) and connects directly to the
 * pinned IP address to prevent DNS rebinding.
 *
 * @param {object} [options]
 * @param {boolean} [options.allowLoopbackInTest=false]
 * @param {number} [options.maxRequests=250]
 * @param {(hostname: string) => Promise<Array<{ address: string }>>} [options.lookup]
 * @returns {Promise<{ server: http.Server, port: number, url: string, getAudit: () => object, close: () => Promise<void> }>}
 */
export async function createEgressProxy(options = {}) {
  const allowLoopbackInTest = Boolean(options.allowLoopbackInTest);
  const maxRequests = Math.max(1, Number(options.maxRequests || 250));
  const lookup = typeof options.lookup === 'function' ? options.lookup : undefined;

  const auditEntries = [];
  let totalRequests = 0;
  let blockedRequests = 0;
  const activeSockets = new Set();

  function recordAudit(entry) {
    if (auditEntries.length < 1000) {
      auditEntries.push({
        timestamp: new Date().toISOString(),
        ...entry,
      });
    }
  }

  async function validateAndPin(rawUrl) {
    totalRequests += 1;
    if (totalRequests > maxRequests) {
      blockedRequests += 1;
      const err = new SsrfError(
        `Browser egress request limit exceeded (${maxRequests})`,
        'EGRESS_LIMIT_EXCEEDED'
      );
      recordAudit({
        target: rawUrl,
        allowed: false,
        reason: err.message,
      });
      throw err;
    }

    try {
      const { parsedUrl, resolvedIps } = await validateUrl(rawUrl, {
        allowLoopbackInTest,
        lookup,
      });
      const pinnedIp = resolvedIps[0];
      recordAudit({
        target: parsedUrl.href,
        hostname: parsedUrl.hostname,
        pinnedIp,
        allowed: true,
      });
      return { parsedUrl, pinnedIp };
    } catch (err) {
      blockedRequests += 1;
      recordAudit({
        target: rawUrl,
        allowed: false,
        reason: err?.message || 'Blocked by egress policy',
      });
      throw err;
    }
  }

  const server = http.createServer(async (req, res) => {
    const targetUrl = req.url;
    if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://'))) {
      blockedRequests += 1;
      recordAudit({ target: targetUrl || '', allowed: false, reason: 'Unsupported proxy URL' });
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden: only http:// and https:// targets are permitted');
      return;
    }

    let pinned;
    try {
      pinned = await validateAndPin(targetUrl);
    } catch (err) {
      res.writeHead(403, { 'Content-Type': 'text/plain', 'X-Egress-Blocked': 'true' });
      res.end(`SSRF/Egress Blocked: ${err.message}`);
      return;
    }

    const { parsedUrl, pinnedIp } = pinned;
    const port = parsedUrl.port
      ? Number(parsedUrl.port)
      : parsedUrl.protocol === 'https:'
        ? 443
        : 80;
    const forwardHeaders = { ...req.headers, host: parsedUrl.host };
    delete forwardHeaders['proxy-connection'];
    delete forwardHeaders['proxy-authorization'];

    const upstreamReq = http.request(
      {
        host: pinnedIp,
        port,
        method: req.method,
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        headers: forwardHeaders,
        timeout: 15_000,
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      }
    );

    upstreamReq.on('timeout', () => {
      upstreamReq.destroy(new Error('Upstream request timed out'));
    });

    upstreamReq.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
      }
      res.end(`Bad Gateway: ${err.message}`);
    });

    req.pipe(upstreamReq);
  });

  // Handle HTTPS and WebSocket CONNECT tunnels
  server.on('connect', async (req, clientSocket, head) => {
    activeSockets.add(clientSocket);
    clientSocket.on('close', () => activeSockets.delete(clientSocket));

    const authority = req.url || '';
    const lastColon = authority.lastIndexOf(':');
    const rawHost = lastColon > 0 ? authority.slice(0, lastColon) : authority;
    const portStr = lastColon > 0 ? authority.slice(lastColon + 1) : '443';
    const port = Number(portStr) || 443;

    // Validate host against SSRF policy & pin IP
    const syntheticUrl = `https://${rawHost}:${port}`;
    let pinned;
    try {
      pinned = await validateAndPin(syntheticUrl);
    } catch (err) {
      clientSocket.write(
        `HTTP/1.1 403 Forbidden\r\nX-Egress-Blocked: true\r\nContent-Type: text/plain\r\n\r\nSSRF/Egress Blocked: ${err.message}`
      );
      clientSocket.destroy();
      return;
    }

    const upstreamSocket = net.connect({ host: pinned.pinnedIp, port }, () => {
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head && head.length > 0) {
        upstreamSocket.write(head);
      }
      upstreamSocket.pipe(clientSocket);
      clientSocket.pipe(upstreamSocket);
    });

    activeSockets.add(upstreamSocket);
    upstreamSocket.on('close', () => activeSockets.delete(upstreamSocket));

    upstreamSocket.on('error', () => {
      if (!clientSocket.destroyed) {
        clientSocket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n');
        clientSocket.destroy();
      }
    });

    clientSocket.on('error', () => {
      if (!upstreamSocket.destroyed) {
        upstreamSocket.destroy();
      }
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  return {
    server,
    port,
    url: `http://127.0.0.1:${port}`,
    getAudit() {
      return {
        totalRequests,
        blockedRequests,
        entries: [...auditEntries],
      };
    },
    async close() {
      for (const sock of activeSockets) {
        try {
          sock.destroy();
        } catch {
          // ignore
        }
      }
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// Re-export URL for convenience in tests
export { URL };
