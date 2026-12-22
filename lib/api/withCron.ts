import { after, NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { secureStringCompare } from '@/lib/secure-compare';
import { reportChannelDisabled } from '@/lib/channel-alarm';

/**
 * Verify cron job authentication.
 * In production, Vercel sends the CRON_SECRET as Authorization Bearer header.
 * In dev, we accept requests without secret for local testing via curl.
 */
export function verifyCronSecret(request: NextRequest): NextResponse | null {
  const isDev = process.env.NODE_ENV !== 'production';
  const cronSecret = process.env.CRON_SECRET;

  // In dev without CRON_SECRET configured, allow all requests
  if (isDev && !cronSecret) {
    return null;
  }

  if (!cronSecret) {
    // A dropped CRON_SECRET kills every scheduled job at once — reminders,
    // trial warnings, GDPR purges — and `logger.error` announces it
    // on a transport that creates no Sentry Issue and is never flushed before
    // the lambda freezes. The single most consequential misconfiguration in
    // the app used to be its quietest. `after` keeps the function alive until
    // the alert has left; a bare promise could be frozen with it.
    after(() =>
      reportChannelDisabled(
        'CRON',
        'missing_secret',
        'CRON_SECRET is unset, every scheduled job is refused',
      ),
    );
    return NextResponse.json({ error: 'Cron not configured' }, { status: 503 });
  }

  const authHeader = request.headers.get('authorization') ?? '';
  if (!secureStringCompare(authHeader, `Bearer ${cronSecret}`)) {
    logger.warn('CRON', 'Unauthorized cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return null;
}
