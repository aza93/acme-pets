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

export const dynamic = 'force-dynamic';

const DLQ_ABANDONED_RETENTION_DAYS = 30;
const DLQ_ORPHAN_MAX_DAYS = 60;
const EMAIL_AUDIT_RETENTION_DAYS = 90;
const CRON_RUN_RETENTION_DAYS = 90;
const SECURITY_AUDIT_RETENTION_DAYS = 365;
const GDPR_AUDIT_RETENTION_DAYS = 5 * 365;
const BUG_REPORT_RETENTION_DAYS_AFTER_CLOSE = 90;
const BUG_REPORT_STALE_OPEN_DAYS = 365;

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
          { updatedAt: { lt: daysAgo(DLQ_ABANDONED_RETENTION_DAYS) }, attempts: { gte: EMAIL_DLQ_MAX_ATTEMPTS } },
          { updatedAt: { lt: daysAgo(DLQ_ORPHAN_MAX_DAYS) } },
        ],
      },
    });

    // Email-tracking audit rows carry the full rendered email body (recipient,
    // subject, previewHtml/Text). They are delivery telemetry, not GDPR consent
    // proof, so they get a 90-day window rather than the 5-year consent statute;
    // otherwise bodies with personal data sit in JSONB for 5 years.
    // email.suppressed is NOT telemetry: it is the suppression list itself
    // (hard bounces, spam complaints — lib/email/audit.ts reads it on every
    // send). Purging it at 90 days made a complainant addressable again. It
    // holds an address and a reason, no body.
    const emailAuditLogs = await prisma.auditLog.deleteMany({
      where: {
        action: { startsWith: 'email.', not: 'email.suppressed' },
        createdAt: { lt: daysAgo(EMAIL_AUDIT_RETENTION_DAYS) },
      },
    });

    // Scheduled-job traces (lib/cron-run.ts) are pure operational telemetry:
    // a cron slug, counters, a duration. No personal data, so no consent
    // statute applies — but hourly jobs pile up under the 5-year catch-all
    // below. 90 days is far more than the "has this job stopped running?"
    // question needs.
    const cronRunLogs = await prisma.auditLog.deleteMany({
      where: {
        action: { startsWith: 'cron.' },
        createdAt: { lt: daysAgo(CRON_RUN_RETENTION_DAYS) },
      },
    });

    // Security logs (authentication, 2FA and password events) are capped at 12
    // months by the privacy policy. Purge them at 365 days, separately from the
    // consent/legal-proof trail below which needs the 5-year statute window.
    // Runs before the catch-all purge so these rows never reach 5 years.
    const securityAuditLogs = await prisma.auditLog.deleteMany({
      where: {
        createdAt: { lt: daysAgo(SECURITY_AUDIT_RETENTION_DAYS) },
        OR: [
          { action: { startsWith: '2fa.' } },
          { action: { in: ['account.logged_in', 'account.login_failed', 'password.reset.requested'] } },
        ],
      },
    });

    // Consent / legal-proof trail (cgu.accepted, gdpr.*, subscription.*,
    // admin.*, account lifecycle): 5 years, the consent-proof statute (art.
    // 2224 of the French civil code). Security rows are already gone, so this
    // only catches the longer-lived legal-proof rows.
    const gdprAuditLogs = await prisma.auditLog.deleteMany({
      where: { createdAt: { lt: daysAgo(GDPR_AUDIT_RETENTION_DAYS) } },
    });

    // Purge bug reports older than 90 days after they reached a terminal status
    // (closed, fixed or duplicate). resolvedAt only moves when a report goes
    // from open to resolved, so admin notes that follow do not extend retention.
    const bugReports = await prisma.bugReport.deleteMany({
      where: {
        status: { in: ['closed', 'fixed', 'duplicate'] },
        resolvedAt: { lt: daysAgo(BUG_REPORT_RETENTION_DAYS_AFTER_CLOSE), not: null },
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
        updatedAt: { lt: daysAgo(BUG_REPORT_STALE_OPEN_DAYS) },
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
