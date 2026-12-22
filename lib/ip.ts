// Pure string helpers: the logger also runs in the browser, so no node:net.

/** The 8 groups of an IPv6 address, `::` written out. Null when it is not one. */
function ipv6Groups(address: string): string[] | null {
  const [head, tail, ...rest] = address.split('::');
  if (!address.includes(':') || rest.length > 0) return null;
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? missing !== 0 : missing < 1) return null;
  const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  return groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))
    ? groups.map((group) => group.replace(/^0+(?=.)/, ''))
    : null;
}

function normalize(ip: string | null | undefined): string {
  // An IPv4 address can arrive written as IPv6: ::ffff:203.0.113.7
  return (ip ?? '').trim().toLowerCase().replace(/%.*$/, '').replace(/^::ffff:(?=\d+\.)/, '');
}

const IPV4 = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/;

/**
 * What may be stored of an address: /24 for IPv4, /48 for IPv6 (the smallest
 * block a provider gets, RFC 6177). A full address is personal data (CJEU,
 * Breyer, 2016); its network is enough to group what comes from one place.
 */
export function truncateIp(ip: string | null | undefined): string | null {
  const address = normalize(ip);
  const ipv4 = IPV4.exec(address);
  if (ipv4) return `${ipv4[1]}.0`;
  const groups = ipv6Groups(address);
  return groups ? `${groups.slice(0, 3).join(':')}::` : null;
}

/**
 * What a rate limit counts by. One IPv6 customer owns a whole /64: counting
 * full addresses would hand out a fresh limit with each of them.
 */
export function rateLimitAddress(ip: string): string {
  const groups = ipv6Groups(normalize(ip));
  return groups ? `${groups.slice(0, 4).join(':')}::/64` : ip;
}
