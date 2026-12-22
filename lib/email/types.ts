// Tracking metadata attached to every transactional send. The audit row in
// `AuditLog` is keyed by these fields, so adding a new email type means
// extending the `emailType` union here first.

export type EmailTrackingContext = {
  emailType:
    | 'verification'
    | 'account_exists'
    | 'password_reset'
    | 'welcome'
    | 'trial_ending'
    | 'payment_failed'
    | 'bug_report'
    | 'bug_report_received'
    | 'reminders'
    | 'productNews';
  locale?: string;
  userId?: string | null;
  /** What the audit log keeps of the body. Required: a mail that carries a
   *  token or someone's words must not be stored whole by omission. */
  contentMode: 'exact' | 'redacted' | 'hidden';
  /** Store a MASKED recipient in the audit row: for mail sent after an
   *  erasure, where the address must not come back into the database. */
  maskRecipient?: boolean;
  redactValues?: string[];
  contentRedactionReason?: string;
};

// Retries of a failed email before it is given up. Same value as the default of
// EmailDeadLetter.maxAttempts in prisma/schema.prisma.
export const EMAIL_DLQ_MAX_ATTEMPTS = 5;

// How long a pausable email waits when its mailbox keeps bouncing.
export const EMAIL_DLQ_TRANSIENT_BACKOFF_DEFER_MS = 6 * 60 * 60 * 1000;
