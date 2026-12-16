import { describe, it, expect } from 'vitest';
import { parseIpv4Octets, canonicalizeIpv4, parseIpv6Hextets, isPrivateIp } from '../ip.js';

describe('ssrf-guard ip.js mutant-killing boundary tests', () => {
  it('rejects non-string, empty, whitespace, and malformed IPv4 inputs', () => {
    for (const bad of [
      null,
      undefined,
      123,
      '',
      '   ',
      '127.0.0.1abc',
      'abc127.0.0.1',
      '1.2.3.4.5',
      '1..2.3',
      '256.0.0.1',
      '0x100000000',
      '10.16777216',
      '10.0.65536',
    ]) {
      expect(parseIpv4Octets(bad)).toBeNull();
      expect(canonicalizeIpv4(bad)).toBeNull();
      expect(isPrivateIp(bad)).toBe(true);
    }
  });

  it('parses bracketed IPv6 and zone IDs and rejects malformed IPv6', () => {
    expect(parseIpv6Hextets('[::1]')).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(parseIpv6Hextets('[fe80::1%eth0]')).toEqual([0xfe80, 0, 0, 0, 0, 0, 0, 1]);
    expect(parseIpv6Hextets('2001:db8::1::2')).toBeNull();
    expect(parseIpv6Hextets('1:2:3:4:5:6:7:8:9')).toBeNull();
    expect(parseIpv6Hextets(null)).toBeNull();
    expect(parseIpv6Hextets('')).toBeNull();
  });

  it('enforces reserved IPv6 blocks (Benchmarking 2001:2::/48, Site-Local fec0::/10, NAT64 local, Discard, Teredo, ::/96)', () => {
    expect(isPrivateIp('2001:2::1')).toBe(true);
    expect(isPrivateIp('2001:2:0:1::1')).toBe(true);
    expect(isPrivateIp('2001:2:1::1')).toBe(false);

    expect(isPrivateIp('fec0::1')).toBe(true);
    expect(isPrivateIp('64:ff9b:1::1')).toBe(true);
    expect(isPrivateIp('100::1')).toBe(true);
    expect(isPrivateIp('2001::1')).toBe(true);
    expect(isPrivateIp('::10.0.0.1')).toBe(true);
    expect(isPrivateIp('::8.8.8.8')).toBe(false);
  });
});
