import { ownLabel } from '@/lib/admin/labels';
import type { EmailTrackingContext } from '@/lib/email/types';

// What the back office writes in place of the codes the database holds.

type EmailType = EmailTrackingContext['emailType'];

/** Record<EmailType, …>: a new kind of e-mail without a name does not compile. */
export const EMAIL_TYPE_LABELS: Record<EmailType, string> = {
  verification: 'Address verification',
  account_exists: 'Sign-up with a known address',
  trial_ending: 'Trial ending',
  bug_report: 'Bug report, sent to the team',
  bug_report_received: 'Bug report, receipt for the customer',
  reminders: 'Reminder',
  productNews: 'Product news',
};

export const EMAIL_STATUS_LABELS: Record<string, string> = {
  sent: 'accepted by the mail server',
  failed: 'failed for good',
  queued_dlq: 'waiting for a retry',
};

export const SIGN_IN_LABELS: Record<string, string> = {
  credentials: 'Password',
  demo: 'Demo button',
};

export function emailTypeLabel(emailType: string | null | undefined): string | null {
  if (!emailType) return null;
  return ownLabel(EMAIL_TYPE_LABELS, emailType, emailType);
}

const LANGUAGES = new Intl.DisplayNames(['en'], { type: 'language' });

/** "it" gives "Italian". */
export function languageLabel(locale: string | null | undefined): string | null {
  return locale ? (LANGUAGES.of(locale) ?? locale) : null;
}

/** "Premium, trialing", or null for someone without a plan. */
export function planLabel(plan: string | null | undefined, status: string | null | undefined): string | null {
  if (!plan) return null;
  const name = plan.charAt(0).toUpperCase() + plan.slice(1);
  return status ? `${name}, ${status.replaceAll('_', ' ')}` : name;
}
