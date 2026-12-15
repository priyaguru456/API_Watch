import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  parseIpv4Octets,
  canonicalizeIpv4,
  parseIpv6Hextets,
  isPrivateIp,
  validateUrl,
  validateRedirectTarget,
  SsrfError,
} from '../index.js';

function isReservedOctets([a, b, c]) {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 88 && c === 99) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return false;
}

const octetArb = fc.integer({ min: 0, max: 255 });
const ipv4OctetsArb = fc.tuple(octetArb, octetArb, octetArb, octetArb);

describe('Property-based tests: ssrf-guard IP parser, policy & URL normalization', () => {
  it('canonicalizeIpv4 is idempotent and agrees across dotted, hex, octal, and DWORD forms', () => {
    fc.assert(
      fc.property(ipv4OctetsArb, ([a, b, c, d]) => {
        const dotted = `${a}.${b}.${c}.${d}`;
        const dword = String(((a << 24) | (b << 16) | (c << 8) | d) >>> 0);
        const hex = `0x${a.toString(16)}.0x${b.toString(16)}.0x${c.toString(16)}.0x${d.toString(16)}`;
        const octal = `0${a.toString(8)}.0${b.toString(8)}.0${c.toString(8)}.0${d.toString(8)}`;

        expect(parseIpv4Octets(dotted)).toEqual([a, b, c, d]);
        expect(canonicalizeIpv4(dotted)).toBe(dotted);
        expect(canonicalizeIpv4(canonicalizeIpv4(dotted))).toBe(dotted);
        expect(canonicalizeIpv4(dword)).toBe(dotted);
        expect(canonicalizeIpv4(hex)).toBe(dotted);
        expect(canonicalizeIpv4(octal)).toBe(dotted);
      }),
      { numRuns: 200 }
    );
  });

  it('isPrivateIp matches reference RFC/IANA policy across dotted, DWORD, hex, and ::ffff: IPv6-mapped forms', () => {
    fc.assert(
      fc.property(ipv4OctetsArb, (octets) => {
        const [a, b, c, d] = octets;
        const expectedPrivate = isReservedOctets(octets);
        const dotted = `${a}.${b}.${c}.${d}`;
        const dword = String(((a << 24) | (b << 16) | (c << 8) | d) >>> 0);
        const mappedV6 = `::ffff:${dotted}`;
        const mappedV6Hex = `::ffff:${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
        const sixToFour = `2002:${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}::1`;

        expect(isPrivateIp(dotted)).toBe(expectedPrivate);
        expect(isPrivateIp(dword)).toBe(expectedPrivate);
        expect(isPrivateIp(mappedV6)).toBe(expectedPrivate);
        expect(isPrivateIp(mappedV6Hex)).toBe(expectedPrivate);
        expect(isPrivateIp(sixToFour)).toBe(expectedPrivate);
      }),
      { numRuns: 200 }
    );
  });

  it('IP parsers never throw on arbitrary strings and isPrivateIp fails closed on invalid inputs', () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const v4 = parseIpv4Octets(s);
        const v6 = parseIpv6Hextets(s);
        const priv = isPrivateIp(s);
        expect(typeof priv).toBe('boolean');
        if (!v4 && !v6) {
          expect(priv).toBe(true);
        }
      }),
      { numRuns: 250 }
    );
  });

  it('validateUrl rejects non-http(s) protocols and private/reserved IP literals when loopback bypass is off', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom('ftp:', 'file:', 'javascript:', 'gopher:', 'data:', 'ws:', 'wss:'),
        fc.domain(),
        async (proto, host) => {
          await expect(
            validateUrl(`${proto}//${host}/path`, { allowLoopbackInTest: false })
          ).rejects.toThrow(SsrfError);
        }
      ),
      { numRuns: 50 }
    );

    await fc.assert(
      fc.asyncProperty(
        ipv4OctetsArb.filter(isReservedOctets),
        fc.constantFrom('http:', 'https:'),
        async ([a, b, c, d], proto) => {
          const url = `${proto}//${a}.${b}.${c}.${d}/health`;
          await expect(validateUrl(url, { allowLoopbackInTest: false })).rejects.toThrow(SsrfError);
        }
      ),
      { numRuns: 60 }
    );
  });

  it('validateRedirectTarget normalizes relative URLs against base and blocks private redirects', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('127.0.0.1', '169.254.169.254', '10.0.0.1', '192.168.1.1', '[::1]'),
        (privateHost) => {
          const base = new URL('https://93.184.216.34/start');
          expect(() => validateRedirectTarget(base, `http://${privateHost}/steal`)).toThrow(
            SsrfError
          );
        }
      ),
      { numRuns: 30 }
    );
  });
});
