import type { AuditAction } from '@/lib/audit';
import { ownValue } from '@/lib/admin/labels';

// Human-readable labels for AuditAction codes. The raw code stays the
// canonical value in the database (filterable, greppable, stable across UI
// rewrites) — this mapping only drives what operators see in the admin.
//
// Record<AuditAction, …> so an action without a label does not compile: two
// codes once went live without one, and the filter silently ignored them and
// showed the whole journal instead.
export const ACTION_LABELS: Record<AuditAction, { label: string; hint: string }> = {
  'account.activated': {
    label: 'Account activated',
    hint: 'The account was confirmed and its language was fixed for the e-mails.',
  },
  'account.logged_in': { label: 'Sign-in', hint: 'The user opened a new session.' },
  'account.login_failed': {
    label: 'Sign-in failed',
    hint: 'A sign-in was refused (password, e-mail not verified, etc.).',
  },
  'password.reset.requested': { label: 'Password reset requested', hint: 'A request to reset the password was recorded.' },
  'email.sent': {
    label: 'E-mail sent',
    hint: 'E-mail accepted by the provider. A preview is kept for support, with one-time links masked.',
  },
  'email.failed': { label: 'E-mail failed', hint: 'The send failed for good and was not queued for a retry.' },
  'email.queued_dlq': { label: 'E-mail queued for retry', hint: 'The e-mail failed and was put in the retry queue.' },
  'email.retry_skipped': {
    label: 'Retry dropped',
    hint: 'A failed e-mail was not sent again. The reason is in the details: opted out meanwhile, account deleted, or more than 7 days old.',
  },
  'email.suppressed': {
    label: 'Bounce reported',
    hint: 'Bounce or complaint reported by the provider. Only PERMANENT bounces and complaints block later sends: a full mailbox blocks nothing.',
  },
  'email.skipped_suppressed': {
    label: 'E-mail not sent (blocked address)',
    hint: 'The address has a permanent bounce or a complaint on record.',
  },
  'email.skipped_backoff': {
    label: 'E-mail held back (recent bounce)',
    hint: 'This address bounced recently and the safety pause is still running.',
  },
  'cron.run': {
    label: 'Scheduled job ran',
    hint: 'Trace of one run: counters, duration and failures. It is what shows a job that no longer runs.',
  },
  'stripe.webhook.processed': { label: 'Stripe webhook processed', hint: 'A Stripe event was applied to the account.' },
  'stripe.webhook.attention': {
    label: 'Stripe webhook to look at',
    hint: 'Stripe got an OK but the expected work did not happen. Stripe will not send it again, so someone has to act. The code field says which case it is.',
  },
  'subscription.plan_changed': { label: 'Plan changed', hint: 'The subscription moved from one plan to another.' },
  'cgu.accepted': { label: 'Terms accepted', hint: 'The user accepted the terms of service.' },
  'gdpr.export.requested': {
    label: 'GDPR export requested',
    hint: 'The user downloaded a copy of their data (article 20).',
  },
  'gdpr.erasure.completed': {
    label: 'GDPR erasure completed',
    hint: 'The account and the data attached to it were deleted.',
  },
  'bug_report.created': { label: 'Bug reported', hint: 'A customer sent a bug report from the app.' },
  'admin.bug_report.updated': {
    label: 'Bug report updated',
    hint: 'An admin changed the status, the severity or the internal note of a report.',
  },
  'admin.space_view': {
    label: 'Customer space viewed (admin)',
    hint: "An admin opened this customer's space in read-only mode. It shows all of their data, so it leaves a trace.",
  },
  '2fa.enabled': { label: '2FA enabled', hint: 'The user turned two-factor authentication on.' },
  '2fa.challenge_failed': { label: '2FA code refused', hint: 'A wrong two-factor code was typed.' },
};

export function labelForAction(action: string): string {
  return ownValue(ACTION_LABELS, action)?.label ?? action;
}

export function hintForAction(action: string): string | null {
  return ownValue(ACTION_LABELS, action)?.hint ?? null;
}

/**
 * THE severity colour of an audit action.
 *
 * There used to be two of these — one on the client's page, one on the full
 * journal — and they disagreed on the same row: a failed email showed red on
 * `/admin/users/[id]` and orange on `/admin/audit-logs`, with a link between
 * the two screens. Colour IS the severity signal here, so two answers means the
 * reader cannot trust either. This is the union of both, taking the stricter
 * verdict wherever they differed.
 *
 * Order matters: the narrow codes (`email.failed`) must be tested BEFORE their
 * families (`email.`), otherwise a failure would read as routine.
 */
export function toneForAction(action: string): 'danger' | 'warning' | 'info' | 'success' | 'neutral' {
  if (
    action.startsWith('gdpr.erasure') ||
    action === 'email.failed' ||
    // Money that came in without its counterpart going out. Tested before the
    // families below so it never reads as routine.
    action === 'stripe.webhook.attention'
  ) {
    return 'danger';
  }
  if (
    action === 'email.queued_dlq' ||
    action === 'account.login_failed' ||
    // A rejected 2FA code is a failed authentication attempt, same family as a
    // failed login. It used to fall into the neutral fallback, so a refused
    // code and an accepted one rendered in the same grey — a security signal
    // made invisible.
    action === '2fa.challenge_failed' ||
    action.startsWith('bug_report.') ||
    action.startsWith('admin.')
  ) {
    return 'warning';
  }
  if (
    action.startsWith('email.') ||
    action.startsWith('gdpr.export') ||
    action === 'password.reset.requested' ||
    action === 'stripe.webhook.processed' ||
    action === 'cron.run'
  ) {
    return 'info';
  }
  if (
    action === 'account.activated' ||
    action === 'account.logged_in' ||
    action === 'cgu.accepted' ||
    action === '2fa.enabled'
  ) {
    return 'success';
  }
  return 'neutral';
}
