import { neutralizeFeedingReplay } from '@/lib/email-templates/feeding-replay';
import { communicationPets } from '@/lib/email-feeding-policy';
import { feedingReplayAllowed } from '@/lib/email-feeding-policy';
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
import { auditLog } from '@/lib/audit';
import { CAMPAIGN_PAUSED_RETRY, CAMPAIGN_IN_PROGRESS_RETRY, campaignRetrySkipReason, confirmCampaignRetryDelivery, prepareVetValidatedRetry } from '@/lib/email-campaign-retry';
import { FIRST_BATCH_REMINDER_EMAIL_TYPES } from '@/lib/first-batch-reminder';
import type { EmailTrackingContext } from '@/lib/email/types';
import { EMAIL_DLQ_TRANSIENT_BACKOFF_DEFER_MS } from '@/lib/email/types';
import { nextSendWindowOpening, withinSendWindow } from '@/lib/send-window';

export const dynamic = 'force-dynamic';

// How many DLQ rows we try per run. The cron is daily on Hobby, so keep the
// batch bounded while still draining a moderate backlog.
const BATCH_SIZE = 50;
const DLQ_MAX_ATTEMPTS = 5;

// Exponential backoff schedule between retries (minutes): 15m, 1h, 4h, 12h, 24h.
// The timestamps remain precise even if the Hobby cron only polls daily.
const BACKOFF_MINUTES = [15, 60, 240, 720, 1440];
const PROCESSING_LEASE_DAYS = 60;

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
    let deferredWindow = 0;
    let deferredBackoff = 0;
    let confirmationFailures = 0;

    // A dated e-mail (this week's menus, a trial deadline, a code) is noise
    // or worse when it lands weeks later. 7 days is past every retry
    // schedule; older rows are dropped rather than replayed as-is (review
    // 28/08 — a 59-day-old e-mail went out verbatim).
    const REPLAY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

    for (const entry of candidates) {
      let retryRedactValues: string[] = [];
      try {
        if (now.getTime() - entry.createdAt.getTime() > REPLAY_MAX_AGE_MS) {
          await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
          abandoned++;
          continue;
        }
        // Recurring emails (weekly menus / reminders / trial reminders) are the
        // only DLQ payloads a user can opt out of. If they unsubscribed AFTER
        // the original send failed, honour it — drop the row instead of
        // re-sending a now-unwanted email days later. (Account deletion already
        // clears DLQ rows; suppression bounces are handled in sendRawEmail.)
        // Every lifecycle type that carries an unsubscribe link, not just the
        // three that were listed first: a replay a day later must honour an
        // opt-out taken in between, whichever email it was.
        const OPT_OUT_FLAG: Record<
          string,
          | 'weeklyMenusEmailEnabled'
          | 'remindersEnabled'
          | 'trialReminderEnabled'
          | 'productNewsEnabled'
          | 'mealReminderEnabled'
        > = {
          weekly_menus: 'weeklyMenusEmailEnabled',
          reminders: 'remindersEnabled',
          // Keyed on the emailType string the send actually writes
          // ('mealReminder'), and on its OWN settings flag — the daily
          // reminder has one, it never rode on remindersEnabled.
          mealReminder: 'mealReminderEnabled',
          meal_reminder_evening: 'mealReminderEnabled',
          day_two_nudge: 'mealReminderEnabled',
          trial_ending: 'trialReminderEnabled',
          trial_ended: 'trialReminderEnabled',
          win_back: 'trialReminderEnabled',
          activation_reminder: 'trialReminderEnabled',
          productNews: 'productNewsEnabled',
          pricing_nudge: 'productNewsEnabled',
          // Missing until 28/08: a replay ignored the opt-out for these three
          // and mailed someone who had unsubscribed.
          win_back_paid: 'trialReminderEnabled',
          beta_ending_warning: 'productNewsEnabled',
          beta_ended: 'productNewsEnabled',
        };
        const optOutFlag = entry.userId && entry.emailType ? OPT_OUT_FLAG[entry.emailType] : undefined;
        if (entry.retryContext == null && entry.userId && optOutFlag) {
          const settings = await prisma.userSettings.findUnique({
            where: { userId: entry.userId },
            select: {
              weeklyMenusEmailEnabled: true,
              remindersEnabled: true,
              trialReminderEnabled: true,
              productNewsEnabled: true,
              mealReminderEnabled: true,
            },
          });
          if (settings && settings[optOutFlag] === false) {
            await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
            continue;
          }
        }

        // USERLESS payloads escape the check above entirely (entry.userId is
        // null, so no UserSettings row exists to read): their consent lives in
        // their OWN table, and it has to be re-read here or a replay a day
        // later delivers an email the recipient already refused.
        //
        // calculator_nurture: unsubscribing DELETES the CalculatorLead row —
        // the privacy policy promises « votre adresse est supprimée dès la
        // désinscription ». Replaying step 2 the next morning both broke that
        // promise and mailed an address that had been erased. Only a lead that
        // still exists AND is still 'active' may be re-sent: 'unsubscribed'
        // marks a suppressed (bounced) address and 'converted' means they
        // signed up, and neither is ever nurtured again.
        if (entry.emailType === 'calculator_nurture') {
          const lead = await prisma.calculatorLead.findUnique({
            where: { email: entry.to },
            select: { status: true },
          });
          if (lead === null || lead.status !== 'active'
            || await prisma.user.findUnique({ where: { email: entry.to }, select: { id: true } })
            || await prisma.firstResultPurchase.findFirst({ where: { buyerEmail: entry.to, product: 'weight_program', status: { in: ['paid', 'refunded'] } }, select: { id: true } })) {
            await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
            continue;
          }
        }

        // comeback_reminder*: the CalculatorComebackReminder row is the retry
        // owner — the comeback cron leases it for the duration of one attempt
        // (claimedAt), sends, and deletes it only once the send succeeded, so a
        // failure leaves the row and its retry exactly where they were. The
        // send sets skipDlq accordingly. Rows queued BEFORE that change are
        // pure duplicates — replaying one hands the prospect the same weaning
        // email the comeback cron is still due to send. Drop them.
        if (entry.emailType === 'comeback_reminder' || entry.emailType === 'comeback_reminder_vet_check') {
          await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
          continue;
        }

        // first_batch_*: the four home-cooking service reminders own their
        // retry in their OWN cron, exactly like the comeback rows above own
        // theirs. app/api/crons/first-batch-reminder runs EVERY HOUR, and its
        // delivery stamp is written only on a real send: a failed send leaves
        // the account unstamped, so the next hourly run selects it again with
        // fresh eligibility (opt-out, checkout, deletion all re-read) and
        // inside the household's own window.
        //
        // Replaying the stored payload here could only do one of two wrong
        // things. Either the hourly cron has meanwhile delivered the mail and
        // this is a second copy; or it has not, and this copy arrives outside
        // the moment the sentence describes — each of these four mails is
        // valid inside ONE short window on the owner's clock (3 h for the
        // first day, 4 h for the cooking evening and the thaw, 6 h for the
        // last day), and three of them on ONE calendar day only. This cron
        // polls once a day, so by the time it picks a row up that window has
        // closed: « ce soir, sortez la barquette » read the next morning is
        // simply false.
        //
        // Nothing is lost by dropping it: the cooking reminder comes back
        // every evening for two weeks until the trays are made, and the three
        // others describe a day that is over. The reason goes in the journal.
        if (entry.emailType !== null && FIRST_BATCH_REMINDER_EMAIL_TYPES.has(entry.emailType)) {
          await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
          await auditLog({
            userId: entry.userId,
            action: 'email.retry_skipped',
            metadata: { dlqId: entry.id, reason: 'own_cron_owns_retry', emailType: entry.emailType },
          });
          abandoned++;
          logger.info(
            'CRON:email-dlq',
            `DLQ entry ${entry.id} dropped: ${entry.emailType} is retried by its own hourly cron, inside its own window`,
          );
          continue;
        }

        // Both Product campaign kinds use productNews, including legacy
        // rows without retryContext. Transactional messages remain immediate.
        if ((entry.emailType === 'productNews' || entry.retryContext != null) && !withinSendWindow(now)) {
          const deferred = await prisma.emailDeadLetter.updateMany({
            where: { id: entry.id, attempts: entry.attempts, nextRetryAt: entry.nextRetryAt },
            data: { nextRetryAt: nextSendWindowOpening(now) },
          });
          if (deferred.count === 1) deferredWindow++;
          continue;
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

        let skipReason = await campaignRetrySkipReason(entry);
        let campaignReplay = { subject: entry.subject, html: entry.html, text: entry.text };
        if (!skipReason) {
          const prepared = await prepareVetValidatedRetry(entry);
          skipReason = prepared.skipReason ?? null;
          campaignReplay = { subject: prepared.subject ?? entry.subject, html: prepared.html, text: prepared.text };
          retryRedactValues = prepared.redactValues ?? [];
        }
        if (skipReason === CAMPAIGN_PAUSED_RETRY || skipReason === CAMPAIGN_IN_PROGRESS_RETRY) {
          // Waiting for the original queue is not a failed send. Paused queues
          // wait a day; an active queue is checked again in six hours.
          const deferMs = skipReason === CAMPAIGN_PAUSED_RETRY
            ? 24 * 60 * 60 * 1000
            : EMAIL_DLQ_TRANSIENT_BACKOFF_DEFER_MS;
          await prisma.emailDeadLetter.update({
            where: { id: entry.id },
            data: { attempts: { decrement: 1 }, nextRetryAt: new Date(now.getTime() + deferMs) },
          });
          logger.info('CRON:email-dlq', `DLQ entry ${entry.id} postponed: ${skipReason}`);
          continue;
        }
        if (skipReason) {
          await prisma.emailDeadLetter.update({
            where: { id: entry.id },
            data: {
              attempts: Math.max(entry.maxAttempts, DLQ_MAX_ATTEMPTS),
              lastError: `Retry skipped: ${skipReason}`,
              nextRetryAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
            },
          });
          await auditLog({
            userId: skipReason === 'user_deleted' ? null : entry.userId,
            action: 'email.retry_skipped',
            metadata: { dlqId: entry.id, reason: skipReason, retryContext: entry.retryContext },
          });
          abandoned++;
          continue;
        }

        if (!await feedingReplayAllowed(entry.userId, entry.emailType)) {
          await prisma.emailDeadLetter.delete({ where: { id: entry.id } });
          abandoned++;
          continue;
        }
        const transactionalFeeding = ['subscription_activated', 'trial_started', 'beta_ending_warning', 'beta_ended'].includes(entry.emailType ?? '');
        const replay = transactionalFeeding && entry.userId
          && (await communicationPets(entry.userId)).some((pet) => pet.homemadeSharePct === 0)
          ? neutralizeFeedingReplay(entry.emailType!, entry.html)
          : campaignReplay;
        const outcome = await sendRawEmail({
          to: entry.to,
          subject: campaignReplay.subject,
          html: replay.html,
          text: replay.text,
          replyTo: entry.replyTo,
          unsubscribeUrl: entry.unsubscribeUrl,
        });

        // SMTP already accepted (or permanently suppressed) this message.
        // A receipt write must never send an accepted message a second time.
        try {
          await confirmCampaignRetryDelivery({ ...entry, subject: campaignReplay.subject }, outcome);
        } catch (confirmationError) {
          confirmationFailures++;
          run.fail();
          logger.error('CRON:email-dlq', `Failed to confirm campaign recipient for ${entry.id}`, confirmationError);
          Sentry.captureException(confirmationError, {
            tags: { component: 'cron', cron: 'email-dlq', phase: 'confirm-after-send' },
            extra: { dlqId: entry.id },
          });
        }

        // Emit the delivery event so a DLQ-recovered send is visible in email
        // analytics (the in-process path tracks 'sent' too; sendRawEmail
        // itself stays side-effect free). Also for USERLESS rows (the nurture
        // sequence goes to prospect addresses): the admin funnel counts sends
        // from this very trail, and the initial 'queued_dlq' row already
        // carries the same address — tracking the recovery adds nothing new
        // GDPR-wise. trackEmailEvent swallows its own errors, so this never
        // blocks the purge below.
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
              ...(retryRedactValues.length > 0 ? { redactValues: retryRedactValues } : {}),
            },
            to: entry.to,
            subject: campaignReplay.subject,
            html: replay.html,
            text: replay.text ?? '',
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
        const errMessage = retryRedactValues.reduce((message, token) => message.replaceAll(token, '[REDACTED]'),
          error instanceof Error ? error.message : String(error));
        const safeError = retryRedactValues.length > 0 ? new Error(errMessage) : error;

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
          logger.error('CRON:email-dlq', `Abandoned DLQ entry ${entry.id} after ${nextAttempts} attempts`, safeError);
          Sentry.captureException(safeError instanceof Error ? safeError : new Error(errMessage), {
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
      deferredWindow,
      deferredBackoff,
      confirmationFailures,
    });

    run.count('sent', sent);
    run.count('abandoned', abandoned);
    run.count('suppressed', suppressed);
    run.count('deleteFailures', deleteFailures);
    run.count('deferredWindow', deferredWindow);
    run.count('deferredBackoff', deferredBackoff);
    run.count('confirmationFailures', confirmationFailures);
    return NextResponse.json({
      ok: true,
      candidates: candidates.length,
      sent,
      failed,
      abandoned,
      suppressed,
      deleteFailures,
      deferredWindow,
      deferredBackoff,
      confirmationFailures,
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
