import http from 'node:http';
import zlib from 'node:zlib';
import fc from 'fast-check';
import { describe, it, expect, afterEach } from 'vitest';
import {
  isPrivateIp,
  canonicalizeIpv4,
  parseIpv4Octets,
  parseIpv6Hextets,
  validateUrl,
  validateRedirectTarget,
  safeFetch,
  SsrfError,
} from '../index.js';

const servers = [];

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    servers.push(server);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (srv) =>
        new Promise((resolve) => {
          srv.close(() => resolve());
        })
    )
  );
});

describe('SSRF Guard (@apiwatch/ssrf-guard)', () => {
  describe('isPrivateIp — comprehensive adversarial IPv4 & IPv6 coverage', () => {
    it('blocks private, loopback, link-local, metadata, CGNAT, and reserved IPv4 ranges', () => {
      const blocked = [
        '0.0.0.0',
        '0.1.2.3',
        '10.0.0.1',
        '10.255.255.254',
        '100.64.0.1',
        '100.100.100.200', // Alibaba metadata
        '100.127.255.254',
        '127.0.0.1',
        '127.255.255.254',
        '169.254.0.1',
        '169.254.169.254', // AWS/GCP/Azure metadata
        '172.16.0.1',
        '172.31.255.255',
        '192.0.0.1',
        '192.0.2.1',
        '192.88.99.1',
        '192.168.0.1',
        '192.168.255.254',
        '198.18.0.1',
        '198.51.100.1',
        '203.0.113.1',
        '224.0.0.1',
        '240.0.0.1',
        '255.255.255.255',
      ];
      for (const ip of blocked) {
        expect(isPrivateIp(ip), `Expected ${ip} to be blocked`).toBe(true);
      }
    });

    it('blocks decimal DWORD, hex, octal, and shorthand IPv4 encodings', () => {
      const obfuscated = [
        '2130706433', // 127.0.0.1 decimal
        '2852039166', // 169.254.169.254 decimal
        '167772161', // 10.0.0.1 decimal
        '0x7f000001', // 127.0.0.1 hex
        '0x7f.0.0.1', // 127.0.0.1 mixed hex
        '0xa9.0xfe.0xa9.0xfe', // 169.254.169.254 hex
        '0177.0.0.1', // 127.0.0.1 octal
        '0177.0000.0000.0001', // 127.0.0.1 padded octal
        '017700000001', // 127.0.0.1 single octal
        '127.1', // shorthand 127.0.0.1
        '10.1', // shorthand 10.0.0.1
        '192.168.1', // shorthand 192.168.0.1
      ];
      for (const ip of obfuscated) {
        expect(isPrivateIp(ip), `Expected obfuscated IP ${ip} to be blocked`).toBe(true);
      }
    });

    it('allows legitimate public IPv4 addresses', () => {
      const publicIps = ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.32.0.1', '100.128.0.1'];
      for (const ip of publicIps) {
        expect(isPrivateIp(ip), `Expected ${ip} to be public`).toBe(false);
      }
    });

    it('blocks private/reserved IPv6 forms, IPv4-mapped, IPv4-compatible, NAT64, 6to4, Teredo', () => {
      const blockedV6 = [
        '::',
        '::1',
        '0:0:0:0:0:0:0:1',
        '0000:0000:0000:0000:0000:0000:0000:0001',
        'fc00::1',
        'fd12:3456:789a:1::1',
        'fe80::1',
        'fe80::1%eth0',
        'ff02::1',
        '100::1', // Discard-only
        '2001::1', // Teredo
        '2001:db8::1', // Documentation
        '::ffff:127.0.0.1',
        '::ffff:7f00:1',
        '0:0:0:0:0:ffff:169.254.169.254',
        '::127.0.0.1', // IPv4-compatible
        '64:ff9b::127.0.0.1', // NAT64 loopback
        '64:ff9b::10.0.0.1', // NAT64 RFC1918
        '64:ff9b::169.254.169.254', // NAT64 metadata
        '64:ff9b:1::1', // NAT64 local-use
        '2002:7f00:0001::', // 6to4 embedding 127.0.0.1
      ];
      for (const ip of blockedV6) {
        expect(isPrivateIp(ip), `Expected IPv6 ${ip} to be blocked`).toBe(true);
      }
    });

    it('allows public IPv6 and public NAT64 addresses', () => {
      expect(isPrivateIp('2606:4700:4700::1111')).toBe(false);
      expect(isPrivateIp('2001:4860:4860::8888')).toBe(false);
      expect(isPrivateIp('64:ff9b::8.8.8.8')).toBe(false);
    });
  });

  describe('validateUrl', () => {
    it('rejects unsupported protocols', async () => {
      await expect(validateUrl('ftp://example.com')).rejects.toThrow(SsrfError);
      await expect(validateUrl('file:///etc/passwd')).rejects.toThrow(SsrfError);
      await expect(validateUrl('gopher://example.com')).rejects.toThrow(SsrfError);
    });

    it('blocks direct private IPs, metadata hostnames, and obfuscated URLs', async () => {
      const blockedUrls = [
        'http://127.0.0.1:8080/admin',
        'http://169.254.169.254/latest/meta-data',
        'http://metadata.google.internal/computeMetadata/v1/',
        'http://metadata.goog/computeMetadata/v1/',
        'http://localhost:3000',
        'http://sub.localhost:3000',
        'http://10.0.0.5/api',
        'http://[::1]:3000',
        'http://[::ffff:127.0.0.1]:3000',
        'http://[64:ff9b::169.254.169.254]/',
        'http://2130706433/',
        'http://0177.0.0.1/',
        'http://0x7f.0.0.1/',
      ];
      for (const u of blockedUrls) {
        await expect(validateUrl(u), `Expected ${u} to be rejected`).rejects.toThrow(SsrfError);
      }
    });

    it('allows loopback in test mode when SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST=true and throws in production', async () => {
      const prevNodeEnv = process.env.NODE_ENV;
      const prevFlag = process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST;
      try {
        process.env.NODE_ENV = 'test';
        process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST = 'true';
        const res = await validateUrl('http://127.0.0.1:4123/webhook');
        expect(res.resolvedIps).toEqual(['127.0.0.1']);
        await expect(validateUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow(
          /private or reserved/
        );

        process.env.NODE_ENV = 'production';
        await expect(validateUrl('http://127.0.0.1:4123/webhook')).rejects.toThrow(
          /forbidden in production/i
        );
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
        if (prevFlag === undefined) {
          delete process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST;
        } else {
          process.env.SSRF_GUARD_ALLOW_LOOPBACK_IN_TEST = prevFlag;
        }
      }
    });
  });

  describe('safeFetch — DNS rebinding, redirects, size/time/compression limits', () => {
    it('prevents DNS rebinding by pinning the first resolved IP and rejecting mixed private answers', async () => {
      // Case 1: Resolver returns public + private IP -> rejected immediately
      await expect(
        validateUrl('http://rebind.example.org', {
          lookup: async () => [{ address: '93.184.216.34' }, { address: '127.0.0.1' }],
        })
      ).rejects.toThrow(/forbidden private or reserved IP/);

      // Case 2: Resolver returns loopback on 1st call (allowed in test) then metadata on 2nd call;
      // safeFetch only calls lookup once per hop and pins that IP.
      const { port } = await startServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(`ok:${req.headers.host}`);
      });

      let calls = 0;
      const fakeLookup = async () => {
        calls += 1;
        if (calls === 1) return [{ address: '127.0.0.1' }];
        return [{ address: '169.254.169.254' }];
      };

      const result = await safeFetch(`http://rebind-test.example.org:${port}/hello`, {
        allowLoopbackInTest: true,
        lookup: fakeLookup,
      });
      expect(calls).toBe(1);
      expect(result.statusCode).toBe(200);
      expect(result.resolvedIp).toBe('127.0.0.1');
      expect(result.body).toBe(`ok:rebind-test.example.org:${port}`);
    });

    it('blocks redirects to internal/metadata endpoints', async () => {
      const { url } = await startServer((_req, res) => {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
      });

      await expect(safeFetch(url, { allowLoopbackInTest: true })).rejects.toThrow(
        /private or reserved/
      );
    });

    it('detects redirect loops and enforces maxRedirects', async () => {
      const { url } = await startServer((req, res) => {
        if (req.url === '/a') {
          res.writeHead(302, { Location: '/b' });
        } else {
          res.writeHead(302, { Location: '/a' });
        }
        res.end();
      });

      await expect(safeFetch(`${url}/a`, { allowLoopbackInTest: true })).rejects.toThrow(
        /Redirect loop detected/
      );

      let hop = 0;
      const chain = await startServer((_req, res) => {
        hop += 1;
        res.writeHead(302, { Location: `/step-${hop}` });
        res.end();
      });

      await expect(
        safeFetch(`${chain.url}/start`, { allowLoopbackInTest: true, maxRedirects: 3 })
      ).rejects.toThrow(/Exceeded maximum redirect count/);
    });

    it('blocks HTTPS to HTTP downgrade redirects', async () => {
      expect(() =>
        validateRedirectTarget(new URL('https://example.com/secure'), 'http://example.com/plain')
      ).toThrow(/HTTPS to HTTP downgrade redirect is forbidden/);

      const { url } = await startServer((_req, res) => {
        res.writeHead(302, { Location: 'ftp://example.com/file' });
        res.end();
      });
      await expect(safeFetch(url, { allowLoopbackInTest: true })).rejects.toThrow(
        /Unsupported protocol/
      );
    });

    it('rejects oversized responses (both Content-Length and chunked streaming)', async () => {
      const declaredSrv = await startServer((_req, res) => {
        res.writeHead(200, { 'Content-Length': '50000' });
        res.end('x'.repeat(50000));
      });

      await expect(
        safeFetch(declaredSrv.url, { allowLoopbackInTest: true, maxResponseBytes: 1024 })
      ).rejects.toThrow(/exceeds maximum allowed/);

      const chunkedSrv = await startServer((_req, res) => {
        res.writeHead(200, { 'Transfer-Encoding': 'chunked' });
        for (let i = 0; i < 10; i += 1) {
          res.write('a'.repeat(512));
        }
        res.end();
      });

      await expect(
        safeFetch(chunkedSrv.url, { allowLoopbackInTest: true, maxResponseBytes: 1024 })
      ).rejects.toThrow(/exceeded maximum allowed/);
    });

    it('aborts slow responses that exceed timeoutMs', async () => {
      const slowSrv = await startServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.write('partial');
        // Never end within timeout
      });

      await expect(
        safeFetch(slowSrv.url, { allowLoopbackInTest: true, timeoutMs: 150 })
      ).rejects.toThrow(/timed out/i);
    });

    it('blocks gzip bombs exceeding maxDecompressedBytes', async () => {
      // 512 KB of zeros compresses to < 1 KB with gzip, but exceeds a 16 KB decompressed limit
      const rawPayload = Buffer.alloc(512 * 1024, 'A');
      const compressed = zlib.gzipSync(rawPayload);

      const bombSrv = await startServer((_req, res) => {
        res.writeHead(200, {
          'Content-Type': 'text/plain',
          'Content-Encoding': 'gzip',
        });
        res.end(compressed);
      });

      await expect(
        safeFetch(bombSrv.url, {
          allowLoopbackInTest: true,
          maxResponseBytes: 1024 * 1024,
          maxDecompressedBytes: 16 * 1024,
        })
      ).rejects.toThrow(/Decompressed response exceeded maximum allowed/);
    });
  });

  describe('Property-based tests (fast-check) for IP parser & SSRF policy', () => {
    it('canonicalizes decimal, hex, and octal IPv4 representations identically', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          (a, b, c, d) => {
            const dotted = `${a}.${b}.${c}.${d}`;
            const dword = String(((a << 24) | (b << 16) | (c << 8) | d) >>> 0);
            const hex = `0x${a.toString(16)}.0x${b.toString(16)}.0x${c.toString(16)}.0x${d.toString(16)}`;
            const octal = `0${a.toString(8)}.0${b.toString(8)}.0${c.toString(8)}.0${d.toString(8)}`;

            expect(canonicalizeIpv4(dotted)).toBe(dotted);
            expect(canonicalizeIpv4(dword)).toBe(dotted);
            expect(canonicalizeIpv4(hex)).toBe(dotted);
            expect(canonicalizeIpv4(octal)).toBe(dotted);

            const expectedPrivate = isPrivateIp(dotted);
            expect(isPrivateIp(dword)).toBe(expectedPrivate);
            expect(isPrivateIp(hex)).toBe(expectedPrivate);
            expect(isPrivateIp(octal)).toBe(expectedPrivate);
          }
        ),
        { numRuns: 200 }
      );
    });

    it('preserves IPv4 privacy classification across IPv4-mapped IPv6 and NAT64 embeddings', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          (a, b, c, d) => {
            const v4 = `${a}.${b}.${c}.${d}`;
            const mapped = `::ffff:${v4}`;
            const nat64 = `64:ff9b::${v4}`;
            const expected = isPrivateIp(v4);

            expect(isPrivateIp(mapped)).toBe(expected);
            expect(isPrivateIp(nat64)).toBe(expected);
            expect(parseIpv4Octets(v4)).toEqual([a, b, c, d]);
            expect(parseIpv6Hextets(mapped)?.length).toBe(8);
          }
        ),
        { numRuns: 200 }
      );
    });

    it('always blocks RFC1918, loopback, and link-local IPv4 ranges', () => {
      const privateArb = fc.oneof(
        fc.tuple(
          fc.constant(10),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 })
        ),
        fc.tuple(
          fc.constant(127),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 })
        ),
        fc.tuple(
          fc.constant(169),
          fc.constant(254),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 })
        ),
        fc.tuple(
          fc.constant(172),
          fc.integer({ min: 16, max: 31 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 })
        ),
        fc.tuple(
          fc.constant(192),
          fc.constant(168),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 })
        )
      );

      fc.assert(
        fc.property(privateArb, ([a, b, c, d]) => {
          expect(isPrivateIp(`${a}.${b}.${c}.${d}`)).toBe(true);
        }),
        { numRuns: 200 }
      );
    });

    it('fails closed on arbitrary malformed non-IP strings', () => {
      fc.assert(
        fc.property(
          fc.string().filter((s) => !/^[0-9a-fA-FxX.:[\]%]+$/.test(s)),
          (malformed) => {
            expect(isPrivateIp(malformed)).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
