// Cron (vercel.json): "30 7 * * *" — daily inside the Paris send window.
// Retries queued failed emails. `nextRetryAt` keeps the fine-grained backoff
// schedule so higher-frequency plans can pick it up sooner, but on Hobby the
// actual polling cadence is once per day.
import { NextRequest, NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { verifyCronSecret } from '@/lib/api/withCron';
import { startCronRun } from '@/lib/cron-run';
import { prisma } from '@/lib/prisma';
import { logger, maskEmail } from '@/lib/logger';
import { sendRawEmail } from '@/lib/email';
import { trackEmailEvent, isInTransientBounceBackoff, isTransientPausableEmailType } from '@/lib/email/audit';
import type { EmailTrackingContext } from '@/lib/email/types';
import { EMAIL_DLQ_TRANSIENT_BACKOFF_DEFER_MS } from '@/lib/email/types';

export const dynamic = 'force-dynamic';

// How many DLQ rows we try per run. The cron is daily on Hobby, so keep the
// batch bounded while still draining a moderate backlog.
const BATCH_SIZE = 50;
const DLQ_MAX_ATTEMPTS = 5;

// Exponential backoff schedule between retries (minutes): 15m, 1h, 4h, 12h, 24h.
// The timestamps remain precise even if the Hobby cron only polls daily.
const BACKOFF_MINUTES = [15, 60, 240, 720, 1440];
const PROCESSING_LEASE_DAYS = 60;

// A dated e-mail (a trial deadline, a code, this week's reminders) is noise or
// worse when it lands weeks later. 7 days is past every retry schedule; older
// rows are dropped rather than replayed as-is — a 59-day-old e-mail once went
// out verbatim.
const REPLAY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// The recurring emails are the only payloads a user can opt out of. Every type
// that carries an unsubscribe link belongs here: a replay a day later must
// honour an opt-out taken in between.
const OPT_OUT_FLAG: Record<string, 'remindersEnabled' | 'productNewsEnabled'> = {
  reminders: 'remindersEnabled',
  productNews: 'productNewsEnabled',
};

export async function GET(request: NextRequest) {
  const authError = verifyCronSecret(request);
  if (authError) return authError;

  const run = startCronRun('email-dlq');
  try {
    const now = new Date();
    const candidates = await prisma.emailDeadLetter.findMany({
      where: {
        nextRetryAt: { lte: now },
        attempts: { lt: DLQ_MAX_ATTEMPTS },
      },
      take: BATCH_SIZE,
      orderBy: { nextRetryAt: 'asc' },
    });

    let sent = 0;
    let failed = 0;
    let abandoned = 0;
    let deleteFailures = 0;
    // A suppressed recipient (permanent bounce, complaint) makes sendRawEmail
    // answer {sent:false} WITHOUT throwing: nothing left, so it belongs here
    // and never in sent.
    let suppressed = 0;
    let deferredBackoff = 0;

    for (const entry of candidates) {
      try {
        if (now.getTime() - entry.createdAt.getTime() > REPLAY_MAX_AGE_MS) {
          await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
          abandoned++;
          continue;
        }
        // Unsubscribed AFTER the original send failed: honour it, drop the row
        // instead of re-sending a now-unwanted email days later.
        const optOutFlag = entry.userId && entry.emailType ? OPT_OUT_FLAG[entry.emailType] : undefined;
        if (entry.userId && optOutFlag) {
          const settings = await prisma.userSettings.findUnique({
            where: { userId: entry.userId },
            select: { remindersEnabled: true, productNewsEnabled: true },
          });
          if (settings && settings[optOutFlag] === false) {
            await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
            continue;
          }
        }

        // Raw replay must honour the same temporary pause as the first send.
        // A deferred message consumes no attempt and retains its retry owner.
        if (isTransientPausableEmailType(entry.emailType)
          && await isInTransientBounceBackoff(entry.to, entry.userId)) {
          const deferred = await prisma.emailDeadLetter.updateMany({
            where: { id: entry.id, attempts: entry.attempts, nextRetryAt: entry.nextRetryAt },
            data: { nextRetryAt: new Date(now.getTime() + EMAIL_DLQ_TRANSIENT_BACKOFF_DEFER_MS) },
          });
          if (deferred.count === 1) deferredBackoff++;
          continue;
        }

        const processingLeaseUntil = new Date(now.getTime() + PROCESSING_LEASE_DAYS * 24 * 60 * 60 * 1000);
        // Increment attempts at lease time so a process death between this
        // update and sendRawEmail still consumes one retry slot — otherwise
        // a poisoned payload could loop forever.
        // Conditional CLAIM, not a blind write: the WHERE pins the nextRetryAt
        // read at selection time, so of two overlapping invocations exactly one
        // takes the lease and only that one replays the payload. A blind update
        // let both proceed and the recipient received the queued email twice.
        const lease = await prisma.emailDeadLetter.updateMany({
          where: { id: entry.id, nextRetryAt: entry.nextRetryAt },
          data: { nextRetryAt: processingLeaseUntil, attempts: { increment: 1 } },
        });
        if (lease.count !== 1) continue;

        const outcome = await sendRawEmail({
          to: entry.to,
          subject: entry.subject,
          html: entry.html,
          text: entry.text,
          replyTo: entry.replyTo,
          unsubscribeUrl: entry.unsubscribeUrl,
        });

        // Emit the delivery event so a DLQ-recovered send is visible in email
        // analytics (the in-process path tracks 'sent' too; sendRawEmail
        // itself stays side-effect free). trackEmailEvent swallows its own
        // errors, so this never blocks the purge below.
        // Only for a message that REALLY left. sendRawEmail answers
        // {sent:false} without throwing for a suppressed recipient, and this
        // block used to run anyway — writing a 'sent' analytics row for a mail
        // nobody received, straight into the admin email funnel.
        if (entry.emailType && outcome.sent) {
          await trackEmailEvent({
            tracking: {
              emailType: entry.emailType as EmailTrackingContext['emailType'],
              userId: entry.userId,
              // The DLQ row does not carry the original contentMode/redaction,
              // so hide the body in the audit preview rather than risk leaking a
              // sensitive payload in plaintext on recovery (defense in depth;
              // sensitive types also set skipDlq and never reach the DLQ).
              contentMode: 'hidden',
            },
            to: entry.to,
            subject: entry.subject,
            html: entry.html,
            text: entry.text ?? '',
            status: 'sent',
          });
        }

        let purged = false;
        try {
          await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
          purged = true;
        } catch (deleteError) {
          deleteFailures++;
          run.fail();
          logger.error('CRON:email-dlq', `Resent DLQ entry ${entry.id} but purge failed`, deleteError);
          Sentry.captureException(deleteError, {
            tags: { component: 'cron', cron: 'email-dlq', phase: 'delete-after-send' },
            extra: { dlqId: entry.id, to: maskEmail(entry.to) },
          });
        }
        // The row is dropped either way — a permanently bounced address will
        // never take this message, and keeping it would burn a retry slot every
        // run until maxAttempts. But it is NOT a resend, so it stays out of the
        // `sent` figure the health panel reads.
        if (!outcome.sent) {
          suppressed++;
          logger.warn('CRON:email-dlq', `DLQ entry ${entry.id} dropped: recipient is suppressed`);
          continue;
        }
        sent++;
        logger.info('CRON:email-dlq', purged
          ? `Resent and purged DLQ entry ${entry.id}`
          : `Resent DLQ entry ${entry.id}; purge deferred by processing lease`);
      } catch (error) {
        run.fail();
        const nextAttempts = entry.attempts + 1;
        const errMessage = error instanceof Error ? error.message : String(error);

        if (nextAttempts >= entry.maxAttempts) {
          await prisma.emailDeadLetter.update({
            where: { id: entry.id },
            data: {
              attempts: nextAttempts,
              lastError: errMessage.slice(0, 2000),
              // Push far into the future so data-purge can sweep it.
              nextRetryAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
            },
          });
          abandoned++;
          logger.error('CRON:email-dlq', `Abandoned DLQ entry ${entry.id} after ${nextAttempts} attempts`, error);
          Sentry.captureException(error instanceof Error ? error : new Error(errMessage), {
            tags: { component: 'cron', cron: 'email-dlq', phase: 'abandoned' },
            extra: { dlqId: entry.id, to: maskEmail(entry.to), attempts: nextAttempts },
          });
        } else {
          const backoffIndex = Math.min(nextAttempts - 1, BACKOFF_MINUTES.length - 1);
          const nextRetryAt = new Date(now.getTime() + BACKOFF_MINUTES[backoffIndex] * 60 * 1000);
          await prisma.emailDeadLetter.update({
            where: { id: entry.id },
            data: {
              attempts: nextAttempts,
              lastError: errMessage.slice(0, 2000),
              nextRetryAt,
            },
          });
          failed++;
          logger.warn('CRON:email-dlq', `Retry ${nextAttempts}/${entry.maxAttempts} failed for ${entry.id}, next at ${nextRetryAt.toISOString()}`);
        }
      }
    }

    logger.info('CRON:email-dlq', 'DLQ processing completed', {
      candidates: candidates.length,
      sent,
      failed,
      abandoned,
      suppressed,
      deleteFailures,
      deferredBackoff,
    });

    run.count('sent', sent);
    run.count('abandoned', abandoned);
    run.count('suppressed', suppressed);
    run.count('deleteFailures', deleteFailures);
    run.count('deferredBackoff', deferredBackoff);
    return NextResponse.json({
      ok: true,
      candidates: candidates.length,
      sent,
      failed,
      abandoned,
      suppressed,
      deleteFailures,
      deferredBackoff,
      timestamp: now.toISOString(),
    });
  } catch (error) {
    run.markFailed(error);
    await logger.cronError('email-dlq', 'Cron failed', error);
    return NextResponse.json({ ok: false, error: 'Email DLQ cron failed' }, { status: 500 });
  } finally {
    await run.finish();
  }
}
