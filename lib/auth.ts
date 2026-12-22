import { createHmac } from 'node:crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { secureStringCompare } from '@/lib/secure-compare';

// STAND-IN, written for this extract. The product signs people in with
// NextAuth (e-mail and password, Google) and asks every admin for a TOTP code.
// Here one click opens a session on a seeded account (app/demo-actions.ts).
//
// Everything that READS the session (lib/admin.ts, lib/admin-page-guard.ts,
// the API routes) is the product's code and cannot tell the difference.
//
// The cookie holds an account id and its HMAC. Without DEMO_SESSION_SECRET no
// cookie is ever valid, so a deployment that forgets it signs nobody in.

export const DEMO_SESSION_COOKIE = 'demo_session';

export type AuthSession = { user: { id: string; email: string; name: string | null } };

function signature(userId: string, secret: string): string {
  return createHmac('sha256', secret).update(userId).digest('base64url');
}

export function demoSessionValue(userId: string): string | null {
  const secret = process.env.DEMO_SESSION_SECRET;
  return secret ? `${userId}.${signature(userId, secret)}` : null;
}

export async function getAuthSession(): Promise<AuthSession | null> {
  const secret = process.env.DEMO_SESSION_SECRET;
  const value = (await cookies()).get(DEMO_SESSION_COOKIE)?.value;
  if (!secret || !value) return null;

  const separator = value.lastIndexOf('.');
  if (separator < 1) return null;
  const userId = value.slice(0, separator);
  if (!secureStringCompare(value.slice(separator + 1), signature(userId, secret))) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true },
  });
  return user ? { user } : null;
}
