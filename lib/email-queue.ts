import { logger, maskEmail } from '@/lib/logger';
import { emailsSentToday, providerQuotaHitToday, rememberProviderQuotaHit } from '@/lib/email-daily-counter';
import { CAMPAIGN_BATCH_SIZE, LOST_BATCH_AFTER_MS } from '@/lib/email-queue-limits';
import adminHelpFr from '@/messages/fr/adminOperationsHelp.json';

// The batch runner behind every admin email campaign (« Email libre » and the
// « Nouveautés » announcements). A campaign is a QUEUE of recipient rows; a
// driver asks for one batch at a time and gets the progress back. The main
// driver is the server itself: each batch request posts the next one
// (lib/email-campaign-chain), so a campaign keeps going once its page is
// closed. The page, the 15-minute cron and the hourly cron of scheduled
// announcements are drivers too — they re-arm a chain that stopped.
//
// Why a queue: one request used to mail the whole audience in sequence — 114
// recipients took 2 min 47 with a spinner and nothing else, and Vercel's
// 300 s function cap would have cut a 200-recipient campaign in the middle,
// silently. Now no request ever waits on more than a batch.
//
// Row statuses: pending → sending → sent | suppressed (address on the
// suppression list) | skipped (already served by a one-shot model) |
// opted_out (unsubscribed between the queue and the batch) | failed (mailer
// failed three times, dead-lettered, the DLQ cron retries) | lost (a batch
// that never confirmed: NOT mailed again — an email cannot be unsent).
//
// Campaign statuses: sending → done, with `paused` in between when the admin
// pauses it: the queue stays open (and blocks a new campaign) but no batch
// starts until « Reprendre » sets `sending` again. A batch already running
// when the pause lands finishes its few recipients.

export { CAMPAIGN_BATCH_SIZE, LOST_BATCH_AFTER_MS };

export type QueueStatus = 'sending' | 'paused' | 'done';

/** Statuses of a queue still open: it may hold recipients to mail. */
export const OPEN_CAMPAIGN_STATUSES: string[] = ['sending', 'paused'];

/** The stored campaign status, as the progress reports it. */
export function queueStatus(stored: string): QueueStatus {
  return stored === 'done' || stored === 'paused' ? stored : 'sending';
}

// A batch stops taking new recipients past this budget and hands the rest
// back to the queue: with the mailer's timeouts (lib/email/transport.ts) one
// stubborn mailbox costs ~2 min at worst, so a batch always ends under the
// 300 s its route declares.
export const BATCH_TIME_BUDGET_MS = 120 * 1000;

// The mail provider's daily allowance. The cap is OFF unless the environment
// sets it: `EMAIL_DAILY_QUOTA` (0 or unset = unlimited) and
// `EMAIL_QUOTA_RESERVE` (default 20, kept for the transactional emails —
// verification, password, reminders — so that nothing an admin sends may
// block a signup). A provider refusal for volume still stops every campaign
// until the day turns, cap or no cap (see rememberProviderQuotaHit).
const DEFAULT_QUOTA_RESERVE = 20;

/** The daily cap the environment set, 0 when campaigns are unbounded. */
export function emailDailyQuota(): number {
  const value = Number(process.env.EMAIL_DAILY_QUOTA);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function emailQuotaReserve(): number {
  const value = Number(process.env.EMAIL_QUOTA_RESERVE);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : DEFAULT_QUOTA_RESERVE;
}

/**
 * How many campaign emails may still leave today. Rows another batch is
 * mailing right now (`inFlight`) count as spent: two drivers reading the
 * allowance at the same instant can still both claim, so the overshoot is
 * bounded by one batch — the reserve absorbs it. `Infinity` when unbounded.
 */
export async function campaignQuotaRemaining(inFlight = 0, now: Date = new Date()): Promise<number> {
  if (await providerQuotaHitToday(now)) return 0;
  const quota = emailDailyQuota();
  if (quota === 0) return Number.POSITIVE_INFINITY;
  const sent = await emailsSentToday(now);
  return Math.max(0, quota - emailQuotaReserve() - sent - inFlight);
}

/**
 * A reader's progress (the page's poll, the composer's first render) says
 * « quota » like the batch that hit it: a sending queue the day's allowance
 * stopped (provider refusal, or EMAIL_DAILY_QUOTA spent) would otherwise read
 * « arrêté depuis plus de 10 minutes » and offer a « Reprendre » that cannot
 * mail anything before tomorrow.
 */
export async function withQuotaState<P extends QueueProgress>(progress: P, now: Date = new Date()): Promise<P> {
  if (progress.status !== 'sending' || progress.pendingCount === 0 || progress.inFlightCount > 0 || progress.quotaReached) {
    return progress;
  }
  return (await campaignQuotaRemaining(0, now)) === 0 ? { ...progress, quotaReached: true } : progress;
}

/** The provider refusing for the day's VOLUME, as seen through nodemailer's
 *  error. Transient throttles (« too many connections », « rate limit »)
 *  are deliberately NOT matched: a batch retried later is the right answer
 *  to those, not a campaign frozen until tomorrow. */
export function looksLikeQuotaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /quota|daily limit|sending limit/i.test(message);
}

export interface QueueProgress {
  status: QueueStatus;
  plannedCount: number;
  /** Accepted by the mailer at the first attempt. */
  sentCount: number;
  /** Address on the suppression list (bounce, complaint): never mailed. */
  suppressedCount: number;
  /** Already served by this one-shot model (ledger hit at send time). */
  skippedCount: number;
  /** Opted out of product news between the queue and the batch: not mailed. */
  optedOutCount: number;
  /** Mailer failed three times: dead-lettered, the DLQ cron retries it. */
  failedCount: number;
  /** Batch that never confirmed (process died): NOT mailed again. */
  lostCount: number;
  /** Still queued, or being mailed by a batch right now. */
  pendingCount: number;
  /** Part of pendingCount a batch is mailing right now. */
  inFlightCount: number;
  /** Seconds since a batch last took recipients of this campaign (since the
   *  queue was built when none ever did): how the screen tells a chain that
   *  stopped from one that is just between two batches. Null: empty queue. */
  idleSeconds: number | null;
  /** Recipients THIS batch request took — 0 means « nothing to claim now ». */
  claimedCount: number;
  /** The day's allowance is spent: the queue resumes tomorrow. */
  quotaReached: boolean;
}

export interface QueueRecipient {
  id: string;
  userId: string;
  email: string;
  user: { name: string | null; locale: string; settings: { productNewsEnabled: boolean } | null };
}

/** The rows of ONE campaign, as the runner needs to touch them. Both campaign
 *  tables carry the same columns; each store binds its own Prisma model. */
export interface RecipientStore<R extends QueueRecipient> {
  findPending(take: number): Promise<{ id: string }[]>;
  /** status pending → sending, guarded on `pending`: returns how many were taken. */
  claim(ids: string[], batchId: string, now: Date): Promise<number>;
  readClaimed(batchId: string): Promise<R[]>;
  update(id: string, data: { status: string; sentAt?: Date; error?: string; providerMessageId?: string; subject?: string }): Promise<void>;
  /** Rows `sending` since before `before` → lost. */
  markLost(before: Date): Promise<void>;
  /** Rows of the batch still `sending` (but `exceptId`) → back to pending. */
  handBack(batchId: string, exceptId: string | null): Promise<void>;
  countByStatus(): Promise<Map<string, number>>;
  /** Rows `sending` right now, whatever the campaign of this kind. */
  countInFlight(): Promise<number>;
  /** When a batch last claimed rows of this campaign — when the queue was
   *  built if none ever did; null for an empty queue. */
  idleSince(): Promise<Date | null>;
}

export interface CampaignQueue<R extends QueueRecipient> {
  /** For the logs. */
  label: string;
  campaignId: string;
  plannedCount: number;
  store: RecipientStore<R>;
  /** Reversible preparation before the ledger and mailer; failures leave rows pending for resume. */
  prepare?: (row: R) => Promise<'send' | 'skipped'>;
  /** The one-shot ledger of a model: 'skipped' when this account was already served. */
  beforeSend?: (row: R) => Promise<'send' | 'skipped'>;
  send: (row: R) => Promise<{ sent: boolean; providerMessageId?: string; subject?: string; notSentReason?: 'suppressed' | 'backoff' }>;
  /** Flip the campaign to done once nothing is pending; guarded server-side. */
  close: (progress: QueueProgress) => Promise<QueueProgress>;
}

export async function queueProgress<R extends QueueRecipient>(
  queue: Pick<CampaignQueue<R>, 'store' | 'plannedCount'>,
  status: QueueStatus,
): Promise<QueueProgress> {
  const [counts, idleSince] = await Promise.all([queue.store.countByStatus(), queue.store.idleSince()]);
  const count = (key: string) => counts.get(key) ?? 0;
  return {
    status,
    plannedCount: queue.plannedCount,
    sentCount: count('sent'),
    suppressedCount: count('suppressed'),
    skippedCount: count('skipped'),
    optedOutCount: count('opted_out'),
    failedCount: count('failed'),
    lostCount: count('lost'),
    // A row a batch is working on right now still counts as pending on screen.
    pendingCount: count('pending') + count('sending'),
    inFlightCount: count('sending'),
    idleSeconds: idleSince ? Math.max(0, Math.floor((Date.now() - idleSince.getTime()) / 1000)) : null,
    claimedCount: 0,
    quotaReached: false,
  };
}

/**
 * Mail the next batch of a queue and report the progress.
 *
 * Claims are atomic (`claim` is guarded on `status: 'pending'`, then read
 * back by batch id): two drivers draining the same campaign never mail the
 * same account twice. A row is marked BEFORE the mailer is called only for
 * the one-shot ledger (`beforeSend`); everything else is written after the
 * send, so an unexpected error hands the unreached rows back to the queue
 * and leaves at most ONE row (the one in flight) to be counted lost.
 */
export async function runQueueBatch<R extends QueueRecipient>(
  queue: CampaignQueue<R>,
  options: { size?: number; budgetMs?: number; now?: Date; onSendFailure?: () => void } = {},
): Promise<QueueProgress> {
  const size = options.size ?? CAMPAIGN_BATCH_SIZE;
  const budgetMs = options.budgetMs ?? BATCH_TIME_BUDGET_MS;
  const now = options.now ?? new Date();
  const startedAt = Date.now();

  await queue.store.markLost(new Date(now.getTime() - LOST_BATCH_AFTER_MS));

  // The day's allowance decides how many this batch may take — none when it
  // is spent: the driver is told to come back tomorrow, nothing is claimed.
  // A queue with nothing left is still closed on the way out.
  const allowance = await campaignQuotaRemaining(await queue.store.countInFlight(), now);
  if (allowance === 0) {
    logger.warn(queue.label, `Campaign ${queue.campaignId} paused: daily email quota reached`);
    const paused = await queueProgress(queue, 'sending');
    return { ...(paused.pendingCount === 0 ? await queue.close(paused) : paused), quotaReached: true };
  }

  const batchId = crypto.randomUUID();
  // The row whose email may already be out: the mailer was called and its
  // status not written yet. Everything else still `sending` in this batch has
  // NOT been posted, and goes back to the queue if the loop dies, the budget
  // runs out or the provider refuses for volume.
  let inFlightId: string | null = null;
  let quotaReached = false;
  let claimed: R[] = [];
  let handled = 0;
  try {
    const candidates = await queue.store.findPending(Math.min(size, allowance));
    if (candidates.length > 0) {
      await queue.store.claim(candidates.map((row) => row.id), batchId, now);
    }
    claimed = await queue.store.readClaimed(batchId);

    for (const row of claimed) {
      if (quotaReached) break;
      // Past the budget, the rest of the batch is the next request's.
      if (handled > 0 && Date.now() - startedAt >= budgetMs) break;
      handled++;
      // The consent is re-read at send time: an account that opted out of
      // product news between the queue and this batch is not mailed, and not
      // stamped in any ledger either (same rule as getProductNewsRecipients).
      if (row.user.settings && !row.user.settings.productNewsEnabled) {
        await queue.store.update(row.id, { status: 'opted_out' });
        continue;
      }
      // No SMTP call has happened yet: a preparation error must hand the row
      // back to the queue, never claim the mailer's dead-letter retry exists.
      if (queue.prepare && (await queue.prepare(row)) === 'skipped') {
        await queue.store.update(row.id, { status: 'skipped' });
        continue;
      }
      if (queue.beforeSend && (await queue.beforeSend(row)) === 'skipped') {
        await queue.store.update(row.id, { status: 'skipped' });
        continue;
      }
      inFlightId = row.id;
      let outcome: Awaited<ReturnType<CampaignQueue<R>['send']>>;
      try {
        outcome = await queue.send(row);
      } catch (error) {
        // Report before later writes or cleanup can interrupt this batch.
        options.onSendFailure?.();
        // One failing mailbox must not abort the batch; the failure is already
        // dead-lettered by sendEmail's retry pipeline. A provider refusing for
        // VOLUME is different: the rest of the batch would fail the same way,
        // so it goes back to the queue, and the refusal is remembered for the
        // day so no other driver knocks again.
        logger.error(
          queue.label,
          `Send failed for ${maskEmail(row.email)} (userId: ${row.userId})`,
          error instanceof Error ? error : new Error(String(error)),
        );
        await queue.store.update(row.id, {
          status: 'failed',
          error: (error instanceof Error ? error.message : String(error)).slice(0, 500),
        });
        if (looksLikeQuotaError(error)) {
          quotaReached = true;
          await rememberProviderQuotaHit(now);
        }
        inFlightId = null;
        continue;
      }
      // Written OUTSIDE the catch above: the email is out, so a failing status
      // write must not turn the row into a « failed, retried later » — it stays
      // in flight and is counted lost, the honest word for « unknown ».
      await queue.store.update(
        row.id,
        outcome.sent
          ? { status: 'sent', sentAt: new Date(), ...(outcome.providerMessageId ? { providerMessageId: outcome.providerMessageId } : {}), ...(outcome.subject ? { subject: outcome.subject } : {}) }
          : outcome.notSentReason === 'backoff'
            ? { status: 'failed', error: adminHelpFr.campaignBouncePauseError }
            : { status: 'suppressed' },
      );
      inFlightId = null;
    }
  } finally {
    // Also covers a claim that never got read back: nothing was posted, so
    // every row of the batch returns to the queue.
    await queue.store.handBack(batchId, inFlightId);
  }

  const progress = quotaReached
    ? await queueProgress(queue, 'sending')
    : await queue.close(await queueProgress(queue, 'sending'));
  return { ...progress, claimedCount: claimed.length, quotaReached };
}
