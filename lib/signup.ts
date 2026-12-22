import { createHash, randomBytes } from 'node:crypto';
import { auditLog } from '@/lib/audit';
import { ONE_DAY_MS } from '@/lib/constants';
import { sendAccountExistsEmail, sendVerificationEmail } from '@/lib/email';
import { Prisma, type PlanType } from '@/lib/generated/prisma/client';
import { canonicalInboxKey } from '@/lib/inbox-key';
import type { AppLocale } from '@/lib/locales';
import { hashPassword } from '@/lib/password';
import { TRIAL_DAYS } from '@/lib/pricing';
import { prisma } from '@/lib/prisma';
import { VERIFICATION_LINK_DAYS } from '@/lib/signup-link';

// SHA-256 is enough for 32 random bytes: there is nothing to guess. A copy of
// the table opens no account.
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Step 1: an address, and nothing else. Anyone can type any address, so no
 * password is asked, stored or compared before the mailbox is proven.
 *
 * Both branches do the same work (one write, one mail) and return nothing: the
 * caller cannot tell a free address from a customer's.
 */
export async function requestSignup({ email, locale, plan }: { email: string; locale: AppLocale; plan: PlanType }): Promise<void> {
  const canonicalEmail = canonicalInboxKey(email);
  const account = await prisma.user.findUnique({ where: { canonicalEmail }, select: { id: true, email: true, locale: true } });
  if (account) {
    await prisma.pendingUser.deleteMany({ where: { canonicalEmail } });
    await sendAccountExistsEmail({ to: account.email, locale: account.locale, userId: account.id });
    return;
  }

  // One row per mail: asking twice must not kill the link of the first mail.
  const token = randomBytes(32).toString('base64url');
  const pending = await prisma.pendingUser.create({
    data: {
      email,
      canonicalEmail,
      tokenHash: hashToken(token),
      locale,
      plan,
      expiresAt: new Date(Date.now() + VERIFICATION_LINK_DAYS * ONE_DAY_MS),
    },
  });
  try {
    await sendVerificationEmail({ to: email, token, locale });
  } catch (error) {
    await prisma.pendingUser.delete({ where: { id: pending.id } });
    throw error;
  }
}

/** The address behind a link, or null when it is unknown, used or out of date. Writes nothing: mail scanners open links too. */
export async function findPendingSignup(token: string): Promise<{ email: string } | null> {
  return prisma.pendingUser.findFirst({
    where: { tokenHash: hashToken(token), expiresAt: { gt: new Date() } },
    select: { email: true },
  });
}

/** Step 2: the link and a password create the account. False when the link no longer works. */
export async function activateSignup(token: string, password: string): Promise<boolean> {
  // A quarter of a second of CPU: never for a link that does not exist, and
  // never inside the transaction, where it would hold a connection.
  if (!(await findPendingSignup(token))) return false;
  const passwordHash = await hashPassword(password);
  const now = new Date();

  let user: { id: string; plan: PlanType } | null;
  try {
    user = await prisma.$transaction(async (tx) => {
      const pending = await tx.pendingUser.findFirst({ where: { tokenHash: hashToken(token), expiresAt: { gt: now } } });
      if (!pending) return null;
      // Every link of the mailbox dies with the first one used. A second click
      // running at the same time waits here, then finds nothing to delete.
      const { count } = await tx.pendingUser.deleteMany({ where: { canonicalEmail: pending.canonicalEmail } });
      if (count === 0) return null;

      const { email, canonicalEmail, locale, plan } = pending;
      const created = await tx.user.create({
        data: {
          email,
          canonicalEmail,
          password: passwordHash,
          emailVerified: now,
          locale,
          lastSeenAt: now,
          settings: { create: {} },
          subscription: { create: { plan, status: 'trialing', trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * ONE_DAY_MS) } },
        },
      });
      // The team marks its testers by address, sometimes before they sign up.
      await tx.statsExclusion.updateMany({ where: { email }, data: { userId: created.id } });
      return { id: created.id, plan };
    });
  } catch (error) {
    // A new link was asked for while the account was being created: the mailbox
    // already has its account, and the unique key says so.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
    throw error;
  }
  if (!user) return false;

  await auditLog({ userId: user.id, action: 'account.activated', metadata: { provider: 'credentials', plan: user.plan } });
  return true;
}
