import { NextRequest, NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';

// Break-glass allowlist. Source-of-truth for admin status is the
// AdminMembership table; this env var is only consulted as a fallback when
// the table lookup misses. Two legitimate use-cases:
//   1. Bootstrap of the very first admin (table empty at first deploy).
//   2. Recovery if every admin loses their 2FA at the same time (drop an
//      email into the env, redeploy, regain access).
// Any match through this fallback emits an `ADMIN:break_glass_fallback`
// warning so we can detect prod usage in the audit log.
const ADMIN_BREAK_GLASS_EMAILS: readonly string[] = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

function isAdminByEnvFallback(email: string | null | undefined): boolean {
  if (!email) return false;
  return ADMIN_BREAK_GLASS_EMAILS.includes(email.toLowerCase());
}

/**
 * True when the incoming Host header maps to the admin subdomain
 * (`admin.example.com` in prod, `admin.localhost[:port]` in dev). Checking
 * the leading label keeps the helper environment-agnostic — no env var,
 * no hardcoded domain list. Shared by `proxy.ts` (subdomain routing /
 * rate-limit bucket) and `/api/auth/2fa/trust-device` (admin TTL
 * selection) so both stay aligned.
 */
export function isAdminHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const hostname = host.split(':')[0]?.toLowerCase() ?? '';
  return hostname === 'admin' || hostname.startsWith('admin.');
}

/**
 * Returns true when the given user is recognised as an admin.
 *
 * Lookup order:
 *   1. AdminMembership table (primary source of truth, updated through the
 *      /admin/team UI).
 *   2. ADMIN_EMAILS env var (break-glass — emits a warning when used).
 *
 * Async because the table lookup hits the database. Callers in a tight loop
 * should batch via `prisma.adminMembership.findMany` directly.
 */
export async function isAdmin(userId: string): Promise<boolean> {
  if (!userId) return false;

  const membership = await prisma.adminMembership.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (membership) return true;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerified: true },
  });
  // Defense in depth: the break-glass grant only counts for a PROVEN inbox.
  // Email changes are verify-before-switch so emailVerified should always be
  // set, but any other write path to User.email must not mint an admin.
  if (user?.emailVerified && isAdminByEnvFallback(user.email)) {
    logger.warn(
      'ADMIN:break_glass_fallback',
      `User granted admin via ADMIN_EMAILS env (no AdminMembership row) - userId: ${userId}`,
    );
    return true;
  }

  return false;
}

export type AdminSession = {
  user: {
    id: string;
    email: string;
    name: string | null;
  };
};

/**
 * Resolve the current admin session or null. Used by server components that
 * need to decide between rendering the admin shell vs. redirecting.
 */
export async function requireAdmin(): Promise<AdminSession | null> {
  const session = await getAuthSession();
  if (!session?.user?.email || !session.user.id) return null;
  if (!(await isAdmin(session.user.id))) return null;

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name ?? null,
    },
  };
}

/**
 * Higher-order wrapper for /api/admin/* routes. Returns 403 on non-admin so
 * the route never leaks existence of data behind it.
 *
 * Also enforces the mandatory-2FA policy at the API layer. The admin UI
 * already redirects to /admin/setup-2fa via app/admin/(app)/layout.tsx but
 * that guard only covers HTML requests — a stolen session cookie could call
 * /api/admin/* directly with curl and bypass the interstitiel. Mirroring the
 * check here closes that hole, with a dedicated error code so the front-end
 * can route the user to the enrolment page instead of a flat 403.
 */
export function withAdmin<TContext = unknown>(
  handler: (
    request: NextRequest,
    session: AdminSession,
    context: TContext,
  ) => Promise<NextResponse> | NextResponse,
) {
  return async (request: NextRequest, context: TContext): Promise<NextResponse> => {
    const session = await requireAdmin();
    if (!session) {
      logger.warn('ADMIN:forbidden', `Non-admin access attempt - path: ${request.nextUrl.pathname}`);
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const tfa = await prisma.twoFactorSecret.findUnique({
      where: { userId: session.user.id },
      select: { verifiedAt: true },
    });
    if (!tfa?.verifiedAt) {
      logger.warn(
        'ADMIN:2fa_missing',
        `Admin API call without verified 2FA - userId: ${session.user.id} path: ${request.nextUrl.pathname}`,
      );
      return NextResponse.json({ error: 'admin_2fa_required' }, { status: 403 });
    }

    return handler(request, session, context);
  };
}

/**
 * Returns true when deleting the given user would leave the AdminMembership
 * table empty. Used as a guard before any account-erasure path (self-serve
 * DELETE /api/user/account and admin-triggered POST /api/admin/users/[id]/erase)
 * so we never lose the last admin and have to rely on the ADMIN_EMAILS break-
 * glass + redeploy to regain access.
 *
 * Non-admin users always resolve to false (their deletion is unconstrained).
 */
export async function isOnlyAdmin(userId: string): Promise<boolean> {
  if (!userId) return false;
  const target = await prisma.adminMembership.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!target) return false;
  const total = await prisma.adminMembership.count();
  return total <= 1;
}

// Re-exported so tests / scripts can read the same parsed list without
// re-parsing the env var.
export { ADMIN_BREAK_GLASS_EMAILS };
