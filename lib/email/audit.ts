import { prisma } from '../prisma';
import { logger, maskEmail } from '../logger';
import { auditLog } from '../audit';
import { normalizeAppLocale } from '../locales';
import type { EmailTrackingContext } from './types';
import { escapeHtml } from '../email-templates/escape-html';

export async function resolveAuditUserId(
  to: string,
  explicitUserId: string | null | undefined,
): Promise<string | null> {
  if (explicitUserId !== undefined) {
    return explicitUserId;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email: to },
      select: { id: true },
    });
    return user?.id ?? null;
  } catch (error) {
    logger.warn(
      'EMAIL',
      'Could not resolve audit user for email tracking',
      error instanceof Error ? error : new Error(String(error)),
    );
    return null;
  }
}

// Bounce classes that are NOT a proof the address is dead (see the filter
// below): the suppression list ignores them, and so does the pending signup's
// « adresse introuvable » (app/api/resend-webhook).
const NON_BLOCKING_BOUNCE_REASONS = ['Transient', 'Undetermined'] as const;

/** True when a suppression journal reason stops future sends for good. */
export function isBlockingSuppressionReason(reason: string): boolean {
  return !(NON_BLOCKING_BOUNCE_REASONS as readonly string[]).includes(reason);
}

export async function getSuppressionState(
  to: string,
): Promise<{ suppressed: boolean; userId: string | null }> {
  const normalizedTo = to.trim().toLowerCase();
  const userId = await resolveAuditUserId(normalizedTo, undefined);
  const existingSuppression = await prisma.auditLog.findFirst({
    where: {
      action: 'email.suppressed',
      // A TRANSIENT bounce (full mailbox, temporary provider block) must
      // never block an address for good: the journal keeps the entry for
      // visibility, but only permanent bounces, complaints and provider
      // suppressions stop future sends. Seen live 08/08: one full Gmail
      // mailbox on the welcome email would have silently cut a real,
      // Google-signed-in customer off every future email.
      // 'Undetermined' too: Resend could not classify the bounce, so it is
      // not a proof the address is dead — treating it as permanent cut a
      // customer off every e-mail with no way back (review 28/08).
      NOT: NON_BLOCKING_BOUNCE_REASONS.map((reason) => ({ metadata: { path: ['reason'], equals: reason } })),
      OR: [
        ...(userId ? [{ userId }] : []),
        // The ADDRESS that bounced, not the whole account: after an e-mail
        // change the new address starts clean, and the old address's hard
        // bounce must not follow the account (review 28/08).
        { metadata: { path: ['to'], equals: normalizedTo } },
      ],
    },
    select: { id: true },
  });

  return { suppressed: !!existingSuppression, userId };
}

// Soft backoff on REPEATED transient bounces. A single full-mailbox bounce
// must not block anyone (see getSuppressionState above) — but one customer's
// mailbox stayed full four mornings in a row, and every daily reminder kept
// bouncing into it. Pattern: after enough consecutive transient bounces, the
// nice-to-have emails pause and retry later; the emails that decide something
// (verification, trial deadlines, security) keep trying regardless.
//
// The state is derived, not stored: ≥3 transient-bounce journal entries in the
// last 7 days AND the latest one under 72 h old. A successful delivery writes
// no bounce, so the 72 h clock simply runs out and sends resume; a fresh
// bounce restarts it. No counter to maintain, no reset path to forget.
const TRANSIENT_BACKOFF_MIN_BOUNCES = 3;
const TRANSIENT_BACKOFF_WINDOW_DAYS = 7;
const TRANSIENT_BACKOFF_PAUSE_HOURS = 72;

// Email types worth pausing: recurring comfort emails whose next edition
// carries the same information. Everything NOT listed keeps sending —
// deliberately an allowlist of pausables, so a new email type is critical by
// default until someone decides otherwise.
const TRANSIENT_PAUSABLE_EMAIL_TYPES = new Set([
  'mealReminder',
  'meal_reminder_evening',
  'day_two_nudge',
  'pet_follow_up',
  'first_batch_cook_reminder',
  'first_batch_first_day_reminder',
  'first_batch_thaw_reminder',
  'first_batch_ending_reminder',
  'weekly_menus',
  'reminders',
  'productNews',
  'calculator_nurture',
  'comeback_reminder',
  'win_back',
  'win_back_paid',
  'pricing_nudge',
  'activation_reminder',
  'trial_start_reminder',
  // « Semaine offerte automatique »: paused like the announcements that carry
  // the manual week. Nothing is lost — the week is only granted when its mail
  // can leave (lib/gift-week-service giftWeekDeliverable), and the hourly cron
  // tries again once the pause is over.
  'gift_week_started',
  // « Programme poids de forme »: paused like the 30-day weigh-in reminder.
  // Nothing is lost — the cron gives the week (or the report) back when the
  // mail did not leave, and tries again at its next run.
  'weight_program_weigh',
  'weight_program_report',
  // « Sa ration vous attend »: same — the claim is given back when the mail
  // did not leave, and the hourly cron tries again at its next run.
  'locked_bowl_reminder_j1',
  'locked_bowl_reminder_j3',
]);

export function isTransientPausableEmailType(emailType: string | null | undefined): boolean {
  return !!emailType && TRANSIENT_PAUSABLE_EMAIL_TYPES.has(emailType);
}

export async function isInTransientBounceBackoff(
  to: string,
  userId: string | null,
): Promise<boolean> {
  try {
    const since = new Date(Date.now() - TRANSIENT_BACKOFF_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const bounces = await prisma.auditLog.findMany({
      where: {
        action: 'email.suppressed',
        metadata: { path: ['reason'], equals: 'Transient' },
        createdAt: { gte: since },
        // Same dual match as getSuppressionState: the row carries a userId
        // when the address had an account, and the webhook's `to` can arrive
        // wrapped in a display name — the userId match covers those rows.
        OR: [
          ...(userId ? [{ userId }] : []),
          { metadata: { path: ['to'], equals: to.trim().toLowerCase() } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
      take: TRANSIENT_BACKOFF_MIN_BOUNCES,
    });
    if (bounces.length < TRANSIENT_BACKOFF_MIN_BOUNCES) return false;
    const latest = bounces[0].createdAt.getTime();
    return Date.now() - latest < TRANSIENT_BACKOFF_PAUSE_HOURS * 60 * 60 * 1000;
  } catch (error) {
    // The backoff is an optimisation: failing OPEN (send anyway) is the only
    // acceptable failure mode — a broken query must never mute a customer.
    logger.warn(
      'EMAIL',
      'Transient-bounce backoff check failed; sending anyway',
      error instanceof Error ? error : new Error(String(error)),
    );
    return false;
  }
}

function redactTrackedContent(content: string, values: string[] | undefined): string {
  if (!values || values.length === 0) {
    return content;
  }

  // The body carries the value HTML-escaped (free text from a user) or
  // URL-encoded (a token in a query string): a raw-only match left « O'Brien
  // & co » in clear inside an « aperçu masqué » (review 28/08).
  const forms = values
    .filter((value) => value.length > 0)
    .flatMap((value) => [value, escapeHtml(value), encodeURIComponent(value)]);
  return [...new Set(forms)].reduce(
    (current, value) => current.split(value).join('[redacted-token]'),
    content,
  );
}

function buildTrackedContent(params: {
  html: string;
  text: string;
  tracking: EmailTrackingContext;
}): {
  previewHtml: string | null;
  previewText: string | null;
  contentMode: 'exact' | 'redacted' | 'hidden';
  contentRedactionReason: string | null;
} {
  const contentMode = params.tracking.contentMode ?? 'exact';

  if (contentMode === 'hidden') {
    return {
      previewHtml: null,
      previewText: null,
      contentMode,
      contentRedactionReason: params.tracking.contentRedactionReason ?? null,
    };
  }

  if (contentMode === 'redacted') {
    return {
      previewHtml: redactTrackedContent(params.html, params.tracking.redactValues),
      previewText: redactTrackedContent(params.text, params.tracking.redactValues),
      contentMode,
      contentRedactionReason: params.tracking.contentRedactionReason ?? 'one_time_token',
    };
  }

  return {
    previewHtml: params.html,
    previewText: params.text,
    contentMode: 'exact',
    contentRedactionReason: null,
  };
}

export async function trackEmailEvent(params: {
  tracking?: EmailTrackingContext;
  to: string;
  subject: string;
  html: string;
  text: string;
  status: 'sent' | 'failed' | 'queued_dlq';
  messageId?: string;
  error?: string;
  dlqId?: string;
}) {
  if (!params.tracking) {
    return;
  }

  try {
    const trackedContent = buildTrackedContent({
      html: params.html,
      text: params.text,
      tracking: params.tracking,
    });
    const userId = await resolveAuditUserId(params.to, params.tracking.userId);
    await auditLog({
      userId,
      action:
        params.status === 'sent'
          ? 'email.sent'
          : params.status === 'queued_dlq'
            ? 'email.queued_dlq'
            : 'email.failed',
      metadata: {
        emailType: params.tracking.emailType,
        locale: normalizeAppLocale(params.tracking.locale),
        status: params.status,
        to: params.tracking.maskRecipient ? maskEmail(params.to) : params.to,
        subject: params.subject,
        providerMessageId: params.messageId ?? null,
        error: params.error ?? null,
        dlqId: params.dlqId ?? null,
        warningDay: params.tracking.warningDay ?? null,
        savingsCents: params.tracking.savingsCents ?? null,
        savingsKind: params.tracking.savingsKind ?? null,
        savingsBasis: params.tracking.savingsBasis ?? null,
        ...(params.tracking.albumTonight ? { albumTonight: true } : {}),
        ...(params.tracking.streakTrial ? { streakTrial: params.tracking.streakTrial } : {}),
        previewHtml: trackedContent.previewHtml,
        previewText: trackedContent.previewText,
        contentMode: trackedContent.contentMode,
        contentRedactionReason: trackedContent.contentRedactionReason,
      },
    });
  } catch (error) {
    logger.warn(
      'EMAIL',
      'Email audit tracking failed',
      error instanceof Error ? error : new Error(String(error)),
    );
  }
}
