import net from 'node:net';

/**
 * Parses an IPv4 string (including decimal DWORD, hex, octal, and shorthand forms)
 * into a 4-element octet array, or returns null if invalid.
 *
 * @param {string} input
 * @returns {number[] | null}
 */
export function parseIpv4Octets(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Reject anything that isn't digits, hex/octal prefixes, or dots
  if (!/^[0-9a-fA-FxX.]+$/.test(trimmed)) return null;

  const parts = trimmed.split('.');
  if (parts.length < 1 || parts.length > 4) return null;
  if (parts.some((p) => p.length === 0)) return null;

  const parsePart = (part) => {
    if (/^0[xX][0-9a-fA-F]+$/.test(part)) {
      return Number.parseInt(part, 16);
    }
    if (/^0[0-7]+$/.test(part)) {
      return Number.parseInt(part, 8);
    }
    if (/^(0|[1-9][0-9]*)$/.test(part)) {
      return Number.parseInt(part, 10);
    }
    return Number.NaN;
  };

  const nums = parts.map(parsePart);
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  // inet_aton style:
  // 1 part: 0 .. 0xffffffff
  // 2 parts: a.b where a <= 255, b <= 0xffffff
  // 3 parts: a.b.c where a,b <= 255, c <= 0xffff
  // 4 parts: a.b.c.d where each <= 255
  if (nums.length === 1) {
    const val = nums[0];
    if (val > 0xffffffff) return null;
    return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
  }
  if (nums.length === 2) {
    const [a, b] = nums;
    if (a > 255 || b > 0xffffff) return null;
    return [a, (b >>> 16) & 0xff, (b >>> 8) & 0xff, b & 0xff];
  }
  if (nums.length === 3) {
    const [a, b, c] = nums;
    if (a > 255 || b > 255 || c > 0xffff) return null;
    return [a, b, (c >>> 8) & 0xff, c & 0xff];
  }
  if (nums.some((n) => n > 255)) return null;
  return nums;
}

/**
 * Canonicalizes an IPv4 string (including decimal, octal, hex, shorthand)
 * into standard dotted-decimal notation, or returns null if invalid.
 *
 * @param {string} input
 * @returns {string | null}
 */
export function canonicalizeIpv4(input) {
  const octets = parseIpv4Octets(input);
  return octets ? octets.join('.') : null;
}

/**
 * Checks whether a 4-octet IPv4 address belongs to a private or reserved range.
 *
 * @param {number[]} octets
 * @returns {boolean}
 */
function isPrivateIpv4Octets(octets) {
  if (!octets || octets.length !== 4) return true;
  const [a, b, c] = octets;

  // 0.0.0.0/8 (Current network)
  if (a === 0) return true;

  // 10.0.0.0/8 (RFC 1918 Private class A)
  if (a === 10) return true;

  // 100.64.0.0/10 (Carrier-grade NAT / Alibaba metadata 100.100.100.200)
  if (a === 100 && b >= 64 && b <= 127) return true;

  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true;

  // 169.254.0.0/16 (Link-local, AWS/GCP/Azure instance metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;

  // 172.16.0.0/12 (RFC 1918 Private class B)
  if (a === 172 && b >= 16 && b <= 31) return true;

  // 192.0.0.0/24 (IETF Protocol Assignments) & 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;

  // 192.88.99.0/24 (6to4 Relay Anycast)
  if (a === 192 && b === 88 && c === 99) return true;

  // 192.168.0.0/16 (RFC 1918 Private class C)
  if (a === 192 && b === 168) return true;

  // 198.18.0.0/15 (Benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;

  // 198.51.100.0/24 (TEST-NET-2)
  if (a === 198 && b === 51 && c === 100) return true;

  // 203.0.113.0/24 (TEST-NET-3)
  if (a === 203 && b === 0 && c === 113) return true;

  // 224.0.0.0/4 (Multicast) and 240.0.0.0/4 (Reserved / Broadcast 255.255.255.255)
  if (a >= 224) return true;

  return false;
}

/**
 * Parses an IPv6 string (including compressed ::, embedded IPv4, and zone IDs)
 * into an 8-element array of 16-bit integers, or null if invalid.
 *
 * @param {string} input
 * @returns {number[] | null}
 */
export function parseIpv6Hextets(input) {
  if (!input || typeof input !== 'string') return null;
  // Strip brackets and zone index if present
  let addr = input.trim();
  if (addr.startsWith('[') && addr.endsWith(']')) {
    addr = addr.slice(1, -1);
  }
  const zoneIdx = addr.indexOf('%');
  if (zoneIdx !== -1) {
    addr = addr.slice(0, zoneIdx);
  }
  if (!addr || net.isIPv6(addr) === false) return null;

  // Handle embedded IPv4 in the last 32 bits (e.g. ::ffff:127.0.0.1)
  let embeddedV4Hextets = null;
  const lastColon = addr.lastIndexOf(':');
  if (lastColon !== -1 && addr.slice(lastColon + 1).includes('.')) {
    const v4Part = addr.slice(lastColon + 1);
    const octets = parseIpv4Octets(v4Part);
    if (!octets) return null;
    embeddedV4Hextets = [(octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]];
    addr = addr.slice(0, lastColon);
    if (addr.endsWith(':')) {
      // e.g. ::127.0.0.1 -> addr became ':' -> needs '::'
      addr = `${addr}:`;
    } else if (!addr.includes('::')) {
      // e.g. 0:0:0:0:0:ffff
      addr = `${addr}`;
    }
  }

  const targetCount = embeddedV4Hextets ? 6 : 8;
  const doubleColonParts = addr.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseGroup = (group) => {
    if (!group) return [];
    return group.split(':').map((h) => Number.parseInt(h, 16));
  };

  let hextets;
  if (doubleColonParts.length === 2) {
    const left = parseGroup(doubleColonParts[0]);
    const right = parseGroup(doubleColonParts[1]);
    const missing = targetCount - (left.length + right.length);
    if (missing < 0) return null;
    hextets = [...left, ...new Array(missing).fill(0), ...right];
  } else {
    hextets = parseGroup(addr);
    if (hextets.length !== targetCount) return null;
  }

  if (embeddedV4Hextets) {
    hextets = [...hextets, ...embeddedV4Hextets];
  }

  if (hextets.length !== 8 || hextets.some((h) => !Number.isInteger(h) || h < 0 || h > 0xffff)) {
    return null;
  }
  return hextets;
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to private, loopback,
 * link-local, multicast, or reserved ranges.
 *
 * @param {string} ip
 * @returns {boolean} true if private/reserved/unroutable, false if public
 */
export function isPrivateIp(ip) {
  if (!ip || typeof ip !== 'string') return true;

  // Try IPv4 first (including decimal, hex, octal, and shorthand forms)
  const v4Octets = parseIpv4Octets(ip);
  if (v4Octets) {
    return isPrivateIpv4Octets(v4Octets);
  }

  // Try IPv6
  const h = parseIpv6Hextets(ip);
  if (!h) return true; // Invalid IP -> fail closed

  // ::/128 (Unspecified)
  if (h.every((x) => x === 0)) return true;

  // ::1/128 (Loopback)
  if (h.slice(0, 7).every((x) => x === 0) && h[7] === 1) return true;

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff) {
    return isPrivateIpv4Octets([h[6] >> 8, h[6] & 0xff, h[7] >> 8, h[7] & 0xff]);
  }

  // ::/96 (Deprecated IPv4-compatible IPv6)
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    return isPrivateIpv4Octets([h[6] >> 8, h[6] & 0xff, h[7] >> 8, h[7] & 0xff]);
  }

  // 64:ff9b::/96 (NAT64 Well-Known Prefix)
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    return isPrivateIpv4Octets([h[6] >> 8, h[6] & 0xff, h[7] >> 8, h[7] & 0xff]);
  }

  // 64:ff9b:1::/48 (NAT64 Local-Use Prefix)
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0x0001) return true;

  // 100::/64 (Discard-Only Address Block)
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;

  // 2001::/32 (Teredo)
  if (h[0] === 0x2001 && h[1] === 0x0000) return true;

  // 2001:2::/48 (Benchmarking)
  if (h[0] === 0x2001 && h[1] === 0x0002 && h[2] === 0) return true;

  // 2001:db8::/32 (Documentation)
  if (h[0] === 0x2001 && h[1] === 0x0db8) return true;

  // 2002::/16 (6to4 - embedded IPv4 in hextets 1 and 2)
  if (h[0] === 0x2002) {
    return isPrivateIpv4Octets([h[1] >> 8, h[1] & 0xff, h[2] >> 8, h[2] & 0xff]);
  }

  // fc00::/7 (Unique Local Address)
  if ((h[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (Link-Local)
  if ((h[0] & 0xffc0) === 0xfe80) return true;

  // fec0::/10 (Deprecated Site-Local)
  if ((h[0] & 0xffc0) === 0xfec0) return true;

  // ff00::/8 (Multicast)
  if ((h[0] & 0xff00) === 0xff00) return true;

  return false;
}
