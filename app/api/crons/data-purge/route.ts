// Cron (vercel.json): "0 3 * * *" — every day at 03:00 UTC.
// Deletes what the privacy policy says is deleted. The product's version runs 23
// deletions; this one keeps the audit log, the e-mail retry queue, the bug
// reports and the sign-ups nobody confirmed.
import { NextRequest, NextResponse } from 'next/server';
import { verifyCronSecret } from '@/lib/api/withCron';
import { ONE_DAY_MS } from '@/lib/constants';
import { startCronRun } from '@/lib/cron-run';
import { EMAIL_DLQ_MAX_ATTEMPTS } from '@/lib/email/types';
import { prisma } from '@/lib/prisma';
import { logger } from '@/lib/logger';
import { RETENTION_DAYS } from '@/lib/retention';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const authError = verifyCronSecret(request);
  if (authError) return authError;

  const run = startCronRun('data-purge');
  try {
    const now = new Date();
    const daysAgo = (days: number) => new Date(now.getTime() - days * ONE_DAY_MS);

    // Delete abandoned DLQ emails. Two conditions joined by OR:
    //   1. attempts exhausted (EMAIL_DLQ_MAX_ATTEMPTS) AND older than 30 days → standard case.
    //   2. any row older than 60 days → safety net for entries stuck below
    //      the attempt cap so privacy retention never becomes unbounded.
    const emailDeadLetters = await prisma.emailDeadLetter.deleteMany({
      where: {
        OR: [
          { updatedAt: { lt: daysAgo(RETENTION_DAYS.abandonedMail) }, attempts: { gte: EMAIL_DLQ_MAX_ATTEMPTS } },
          { updatedAt: { lt: daysAgo(RETENTION_DAYS.queuedMail) } },
        ],
      },
    });

    // Email-tracking audit rows carry the full rendered email body (recipient,
    // subject, previewHtml/Text). They are delivery telemetry, not GDPR consent
    // proof, so they get 90 days rather than the 5 years kept for a proof;
    // otherwise bodies with personal data sit in JSONB for 5 years.
    // email.suppressed is NOT telemetry: it is the suppression list itself
    // (hard bounces, spam complaints — lib/email/audit.ts reads it on every
    // send). Purging it at 90 days made a complainant addressable again. It
    // holds an address and a reason, no body.
    const emailAuditLogs = await prisma.auditLog.deleteMany({
      where: {
        action: { startsWith: 'email.', not: 'email.suppressed' },
        createdAt: { lt: daysAgo(RETENTION_DAYS.sentMail) },
      },
    });

    // Scheduled-job traces (lib/cron-run.ts) are pure operational telemetry:
    // a cron slug, counters, a duration. No personal data in them, but hourly
    // jobs would pile up for the 5 years of the catch-all below. 90 days is far more than the "has this job stopped running?"
    // question needs.
    const cronRunLogs = await prisma.auditLog.deleteMany({
      where: {
        action: { startsWith: 'cron.' },
        createdAt: { lt: daysAgo(RETENTION_DAYS.jobRun) },
      },
    });

    // Sign-ins, accepted or refused, are capped at 12 months by the privacy
    // policy. Runs before the catch-all below, which keeps the rest 5 years.
    const securityAuditLogs = await prisma.auditLog.deleteMany({
      where: {
        createdAt: { lt: daysAgo(RETENTION_DAYS.security) },
        action: { in: ['account.logged_in', 'account.login_failed'] },
      },
    });

    // What is left is the proof trail (an account opened, a report received,
    // who changed it): 5 years, the limitation period of article 2224 of the
    // French civil code.
    const gdprAuditLogs = await prisma.auditLog.deleteMany({
      where: { createdAt: { lt: daysAgo(RETENTION_DAYS.legalProof) } },
    });

    // Purge bug reports older than 90 days after they reached a terminal status
    // (closed, fixed or duplicate). resolvedAt only moves when a report goes
    // from open to resolved, so admin notes that follow do not extend retention.
    const bugReports = await prisma.bugReport.deleteMany({
      where: {
        status: { in: ['closed', 'fixed', 'duplicate'] },
        resolvedAt: { lt: daysAgo(RETENTION_DAYS.closedReport), not: null },
      },
    });

    // Safety net: purge non-terminal bug reports with no activity for 1 year.
    // Non-terminal statuses without an admin touch for a year are forgotten
    // tickets — purging them avoids pinning user-attributed metadata
    // indefinitely (GDPR art. 5.1.e). updatedAt advances on every admin note or
    // status change, so an actively triaged ticket is never caught.
    const staleBugReports = await prisma.bugReport.deleteMany({
      where: {
        status: { in: ['new', 'triaged', 'in_progress', 'waiting_user'] },
        updatedAt: { lt: daysAgo(RETENTION_DAYS.forgottenReport) },
      },
    });

    // Sign-ups whose link has expired: an address whose owner never answered.
    const pendingUsers = await prisma.pendingUser.deleteMany({ where: { expiresAt: { lt: now } } });

    const purged = {
      emailDeadLetters: emailDeadLetters.count,
      emailAuditLogs: emailAuditLogs.count,
      cronRunLogs: cronRunLogs.count,
      securityAuditLogs: securityAuditLogs.count,
      gdprAuditLogs: gdprAuditLogs.count,
      bugReports: bugReports.count,
      staleBugReports: staleBugReports.count,
      pendingUsers: pendingUsers.count,
    };
    for (const [key, count] of Object.entries(purged)) run.count(key, count);
    logger.info('CRON:data-purge', 'Data purge completed', purged);
    return NextResponse.json({ ok: true, purged, timestamp: now.toISOString() });
  } catch (error) {
    run.markFailed(error);
    await logger.cronError('data-purge', 'Data purge failed', error);
    return NextResponse.json({ ok: false, error: 'Data purge failed' }, { status: 500 });
  } finally {
    await run.finish();
  }
}
