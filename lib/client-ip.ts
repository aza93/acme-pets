// Edge-safe client IP extraction. Lives in its own file (no Node-only deps)
// so both `proxy.ts` (Edge runtime) and server-side helpers in `lib/rate-limit`
// can import it without dragging in Redis/ioredis.
//
// Security: a remote client can prepend arbitrary values to `x-forwarded-for`
// (Vercel passes the client-supplied header through), so the FIRST entry is
// attacker-controlled and using it as a rate-limit key lets one bypass the
// limit by rotating fake IPs. Trust order:
//   1. `x-vercel-forwarded-for` — Vercel overrides anything the client sent.
//   2. `x-real-ip` — set by Vercel/nginx/Cloudflare with the peer IP they
//      directly observed; client-supplied value is overwritten.
//   3. Last entry of `x-forwarded-for` — the hop immediately in front of the
//      app, which the client cannot forge (it's appended by our own proxy).
//      The leftmost entries are client-controlled and ignored.
//   4. `unknown` — best-effort fallback shared across all unidentified
//      callers (rate-limit becomes global rather than per-IP).
export function getClientIpFromRequest(request: Request): string {
  const vercelForwarded = request.headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);

  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const parts = forwardedFor.split(',').map((s) => s.trim()).filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last.slice(0, 64);
  }

  return 'unknown';
}
