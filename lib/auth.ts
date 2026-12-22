import { cache } from 'react';
import { getServerSession, type NextAuthOptions, type Session } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { DEMO_ADMIN_EMAIL, DEMO_CUSTOMER_EMAIL } from '@/constants/demo';
import { touchAccountPresence } from '@/lib/account-presence';
import { auditLog } from '@/lib/audit';
import { getClientIpFromRequest } from '@/lib/client-ip';
import { DEFAULT_APP_LOCALE } from '@/lib/locales';
import { logger } from '@/lib/logger';
import { checkCredentials } from '@/lib/login';
import { LOGIN_UNAVAILABLE, rateLimitedError } from '@/lib/login-errors';
import { prisma } from '@/lib/prisma';

// The product also offers Google, asks accounts with two-factor authentication
// for their code, and lets a forgotten password be replaced. None of the three
// is in this extract.

const SESSION_MAX_AGE_S = 7 * 24 * 60 * 60;

/**
 * EXTRACT ONLY: one click opens one of the two seeded accounts, without a
 * password or a code. Off unless the environment asks for it.
 */
export const isDemoSignInEnabled = () => process.env.DEMO_SIGN_IN === 'true';

/**
 * What `authorize` throws ends up in an address of the browser, and a database
 * error carries the name of its server. It is logged here; the browser only
 * learns that nothing could be checked.
 */
async function withoutLeaks<T>(check: Promise<T>): Promise<T> {
  try {
    return await check;
  } catch (error) {
    logger.error('AUTH:login', 'Sign-in not checked', error);
    throw new Error(LOGIN_UNAVAILABLE);
  }
}

const demoProvider = CredentialsProvider({
  id: 'demo',
  name: 'Demo accounts',
  credentials: { account: {} },
  async authorize(credentials) {
    // Never an address received from the browser.
    const email = credentials?.account === 'admin' ? DEMO_ADMIN_EMAIL : DEMO_CUSTOMER_EMAIL;
    return withoutLeaks(prisma.user.findUnique({ where: { email }, select: { id: true } }));
  },
});

export const authOptions: NextAuthOptions = {
  session: { strategy: 'jwt', maxAge: SESSION_MAX_AGE_S },
  pages: { signIn: `/${DEFAULT_APP_LOCALE}/login`, error: `/${DEFAULT_APP_LOCALE}/login` },
  providers: [
    CredentialsProvider({
      credentials: { email: {}, password: {} },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials.password) return null;
        // NextAuth hands over a plain record of headers, not a Request.
        const ip = getClientIpFromRequest(new Request('http://localhost', { headers: req.headers }));
        const result = await withoutLeaks(checkCredentials({ email: credentials.email, password: credentials.password, ip }));
        if (result.ok) return { id: result.userId };
        if (result.error === 'rate_limited') throw new Error(rateLimitedError(result.retryMinutes));
        if (result.error === 'unavailable') throw new Error(LOGIN_UNAVAILABLE);
        return null;
      },
    }),
    ...(isDemoSignInEnabled() ? [demoProvider] : []),
  ],
  callbacks: {
    // The cookie carries the account id and nothing else. Name and address are
    // read each time, so an account that is erased is signed out everywhere at
    // once: an empty session reads as "nobody".
    async session({ session, token }) {
      const nobody = {} as Session;
      if (!token.sub) return nobody;
      try {
        const account = await prisma.user.findUnique({
          where: { id: token.sub },
          select: { id: true, email: true, name: true, lastSeenAt: true },
        });
        if (!account) return nobody;
        const { lastSeenAt, ...user } = account;
        await touchAccountPresence(user.id, lastSeenAt);
        return { ...session, user };
      } catch (error) {
        // NextAuth answers an error thrown here by erasing the cookie. Every
        // customer who opens a page while the database restarts would be signed
        // out for good: this way they are nobody for one page.
        logger.error('AUTH:session', 'Account not read', error);
        return nobody;
      }
    },
  },
  events: {
    async signIn({ user, account }) {
      await auditLog({ userId: user.id, action: 'account.logged_in', metadata: { provider: account?.provider } });
    },
  },
};

/** One read per request, however many layouts, pages and guards ask. */
export const getAuthSession = cache((): Promise<Session | null> => getServerSession(authOptions));
