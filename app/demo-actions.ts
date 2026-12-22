'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { DEMO_ADMIN_EMAIL, DEMO_CUSTOMER_EMAIL } from '@/constants/demo';
import { DEMO_SESSION_COOKIE, demoSessionValue } from '@/lib/auth';
import { normalizeAppLocale } from '@/lib/locales';
import { prisma } from '@/lib/prisma';

// STAND-IN for the sign-in pages (see lib/auth.ts). A server action is a
// public endpoint: each one below opens ONE fixed account, never an address
// received from the browser.

async function openSession(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const value = user ? demoSessionValue(user.id) : null;
  if (!value) throw new Error('Demo account missing: run `yarn setup` and check DEMO_SESSION_SECRET');
  (await cookies()).set(DEMO_SESSION_COOKIE, value, { httpOnly: true, sameSite: 'lax', path: '/' });
}

export async function signInAsCustomer(locale: string): Promise<void> {
  await openSession(DEMO_CUSTOMER_EMAIL);
  redirect(`/${normalizeAppLocale(locale)}`);
}

export async function signInAsAdmin(): Promise<void> {
  await openSession(DEMO_ADMIN_EMAIL);
  redirect('/admin/bug-reports');
}

export async function signOutCustomer(locale: string): Promise<void> {
  (await cookies()).delete(DEMO_SESSION_COOKIE);
  redirect(`/${normalizeAppLocale(locale)}`);
}

export async function signOutAdmin(): Promise<void> {
  (await cookies()).delete(DEMO_SESSION_COOKIE);
  redirect('/admin/login');
}
