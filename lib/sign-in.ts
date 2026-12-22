import { signIn } from 'next-auth/react';

/**
 * Every sign-in of the site goes through here, without leaving the page.
 *
 * NextAuth answers a refused CSRF token with HTTP 200 and the address of its
 * sign-in page, so `ok` alone reads a refusal as a success. It happens in a
 * browser that has no CSRF cookie yet: the page asks for its session while the
 * person signs in, and the cookie of one answer replaces the token of the
 * other. By then the cookie is there, and another try goes through.
 */
async function openSession(provider: 'credentials' | 'demo', credentials: Record<string, string>): Promise<{ ok: boolean; error: string | null }> {
  for (let tries = 0; tries < 3; tries += 1) {
    const result = await signIn(provider, { ...credentials, redirect: false });
    if (result?.url && new URL(result.url, 'http://localhost').searchParams.get('csrf') === 'true') continue;
    return { ok: result?.ok === true && !result.error, error: result?.error ?? null };
  }
  return { ok: false, error: null };
}

export const signInWithPassword = (email: string, password: string) => openSession('credentials', { email, password });

/** EXTRACT ONLY: one of the two seeded accounts (see lib/auth.ts). */
export const signInAsDemo = (account: 'customer' | 'admin') => openSession('demo', { account });
