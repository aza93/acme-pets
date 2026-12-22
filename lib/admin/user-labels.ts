import { ownLabel } from '@/lib/admin/labels';

const EMAIL_TYPE_LABELS: Record<string, string> = {
  verification: 'Address verification',
  password_reset: 'Password reset',
  welcome: 'Welcome',
  trial_ending: 'Trial ending',
  payment_failed: 'Payment failed',
  bug_report: 'Bug report, sent to the team',
  bug_report_received: 'Bug report, receipt for the customer',
  reminders: 'Reminder',
  productNews: 'Product news',
};

export function emailTypeLabel(emailType: string | null | undefined): string | null {
  if (!emailType) return null;
  return ownLabel(EMAIL_TYPE_LABELS, emailType, emailType);
}
