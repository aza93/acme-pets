/**
 * True when the incoming Host header maps to the admin subdomain
 * (`admin.example.com` in prod, `admin.localhost[:port]` in dev). Checking
 * the leading label keeps the helper environment-agnostic — no env var,
 * no hardcoded domain list. Shared by `proxy.ts` (subdomain routing /
 * rate-limit bucket) and `/api/auth/2fa/trust-device` (admin TTL
 * selection) so both stay aligned.
 *
 * Dependency-free on purpose: proxy.ts imports it, and importing it from
 * lib/admin pulled lib/auth, Prisma, Stripe and the mail templates into the
 * proxy bundle (≈ 1 900 modules compiled for nothing at build time).
 */
export function isAdminHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const hostname = host.split(':')[0]?.toLowerCase() ?? '';
  return hostname === 'admin' || hostname.startsWith('admin.');
}
