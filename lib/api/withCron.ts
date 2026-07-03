import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { secureStringCompare } from '@/lib/secure-compare';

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
    logger.error('CRON', 'CRON_SECRET not configured');
    return NextResponse.json({ error: 'Cron not configured' }, { status: 503 });
  }

  const authHeader = request.headers.get('authorization') ?? '';
  if (!secureStringCompare(authHeader, `Bearer ${cronSecret}`)) {
    logger.warn('CRON', 'Unauthorized cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return null;
}
