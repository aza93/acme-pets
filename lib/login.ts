import { after } from 'next/server';
import { auditLog } from '@/lib/audit';
import { inboxHash, canonicalInboxKey } from '@/lib/inbox-key';
import { rateLimitAddress } from '@/lib/ip';
import { logger } from '@/lib/logger';
import { verifyPassword } from '@/lib/password';
import { prisma } from '@/lib/prisma';
import { checkRateLimitRedis, RATE_LIMIT_PROFILES, resetRateLimit } from '@/lib/rate-limit';

export type LoginResult =
  | { ok: true; userId: string }
  // `unavailable`: the limiter is down, and nothing is checked without it.
  | { ok: false; error: 'invalid' | 'unavailable' }
  | { ok: false; error: 'rate_limited'; retryMinutes: number };

/**
 * E-mail and password. An unknown address, a wrong password and an account that
 * cannot sign in this way read the same; the audit log keeps the real reason.
 */
export async function checkCredentials({ email, password, ip }: { email: string; password: string; ip: string }): Promise<LoginResult> {
  // Three counters. Per network, against someone trying many addresses. Per
  // inbox and network, against someone guessing one password: it stops them and
  // not the owner, who is somewhere else, and a successful sign-in clears it.
  // Per inbox alone, ten times higher, against guesses that come from everywhere.
  const network = rateLimitAddress(ip);
  const inbox = inboxHash(email);
  const failuresFromHere = `login-failure:${inbox}:${network}`;
  for (const [key, profile] of [
    [`login-ip:${network}`, RATE_LIMIT_PROFILES.loginIp],
    [failuresFromHere, RATE_LIMIT_PROFILES.loginFailure],
    [`login-inbox:${inbox}`, RATE_LIMIT_PROFILES.loginInbox],
  ] as const) {
    const limit = await checkRateLimitRedis(key, profile);
    if (limit.serviceUnavailable) return { ok: false, error: 'unavailable' };
    if (!limit.allowed) {
      return { ok: false, error: 'rate_limited', retryMinutes: Math.max(1, Math.ceil(limit.retryAfterMs / 60_000)) };
    }
  }

  const user = await prisma.user.findUnique({
    where: { canonicalEmail: canonicalInboxKey(email) },
    select: { id: true, password: true, twoFactorSecret: { select: { verifiedAt: true } } },
  });

  const passwordMatches = await verifyPassword(password, user?.password);
  if (!user || !passwordMatches) {
    if (user) refused(user.id, user.password ? 'invalid_password' : 'no_password', ip);
    return { ok: false, error: 'invalid' };
  }

  // An account with a second factor never signs in with its password alone. The
  // step that asks for the code is not in this extract, so it stops here.
  if (user.twoFactorSecret?.verifiedAt) {
    refused(user.id, 'two_factor_required', ip);
    return { ok: false, error: 'invalid' };
  }

  await resetRateLimit(failuresFromHere);
  return { ok: true, userId: user.id };
}

/** Written once the answer is out: only a known address has a row, and waiting for it would say so. */
function refused(userId: string, reason: string, ip: string): void {
  logger.warn('AUTH:login', `Refused - ${reason}`, { userId });
  after(() => auditLog({ userId, action: 'account.login_failed', metadata: { provider: 'credentials', reason, ip } }));
}
