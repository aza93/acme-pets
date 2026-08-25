// Cron (vercel.json): "0 6 * * *" — every day at 06:00 UTC.
// Pings the database (SELECT 1) to prevent Supabase from pausing an idle project.
//
// Only needed while Supabase runs on the free tier (7-day inactivity pause).
// Paid Supabase tiers never pause, so this cron becomes redundant — drop it
// from vercel.json the day the project upgrades to keep the Vercel cron quota
// available for the other 15 scheduled jobs.
import { NextRequest, NextResponse } from 'next/server';
import { verifyCronSecret } from '@/lib/api/withCron';
import { prisma } from '@/lib/prisma';
import { logger } from '@/lib/logger';
import { startCronRun } from '@/lib/cron-run';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const authError = verifyCronSecret(request);
  if (authError) return authError;

  const run = startCronRun('keepalive');
  try {
    await prisma.$queryRaw`SELECT 1 as alive`;
    logger.info('CRON:keepalive', 'Database keepalive ping successful');
    return NextResponse.json({ ok: true, timestamp: new Date().toISOString() });
  } catch (error) {
    run.markFailed(error);
    // `logger.error` only enqueues its Sentry event, and this lambda freezes
    // the instant the response returns — the event never left. `cronError`
    // flushes. The irony was total: the job whose whole purpose is to prove
    // the database is reachable could not report that it was not.
    await logger.cronError('keepalive', 'Database keepalive ping failed', error);
    return NextResponse.json({ ok: false, error: 'Database unreachable' }, { status: 500 });
  } finally {
    await run.finish();
  }
}
