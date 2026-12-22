import { describe, expect, it } from 'vitest';
import { rateLimitAddress, truncateIp } from '@/lib/ip';

describe('truncateIp', () => {
  it.each([
    ['203.0.113.7', '203.0.113.0'],
    ['::ffff:203.0.113.7', '203.0.113.0'],
    ['2001:db8:85a3:8d3:1319:8a2e:370:7348', '2001:db8:85a3::'],
    // Written short, they used to be stored almost whole.
    ['2001:db8::1', '2001:db8:0::'],
    ['2a01::5', '2a01:0:0::'],
    ['::1', '0:0:0::'],
    ['fe80::1ff:fe23:4567:890a%en0', 'fe80:0:0::'],
    ['2001:0DB8:0000:0001::1', '2001:db8:0::'],
  ])('keeps the network of %s', (ip, stored) => {
    expect(truncateIp(ip)).toBe(stored);
  });

  it.each([null, undefined, '', ' ', 'unknown', '1.2.3', '1:2:3', '1::2::3', '12345::1'])('stores nothing for %j', (ip) => {
    expect(truncateIp(ip)).toBeNull();
  });
});

describe('rateLimitAddress', () => {
  it('counts two addresses of the same /64 together', () => {
    expect(rateLimitAddress('2001:db8:85a3:8d3:1319:8a2e:370:7348')).toBe('2001:db8:85a3:8d3::/64');
    expect(rateLimitAddress('2001:db8:85a3:8d3::1')).toBe('2001:db8:85a3:8d3::/64');
  });

  it('counts an IPv4 address, or an unknown caller, as it is', () => {
    expect(rateLimitAddress('203.0.113.7')).toBe('203.0.113.7');
    expect(rateLimitAddress('unknown')).toBe('unknown');
  });
});
