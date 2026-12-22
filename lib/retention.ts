/**
 * How long each thing is kept, in days. The purge job deletes by these numbers
 * and the privacy page prints them: one cannot promise what the other forgets.
 */
export const RETENTION_DAYS = {
  /** A mail in the retry queue, once every attempt has failed. */
  abandonedMail: 30,
  /** The same queue, whatever the state: nothing stays in it for good. */
  queuedMail: 60,
  /** The copy of a mail that was sent. */
  sentMail: 90,
  jobRun: 90,
  /** Sign-ins, accepted or refused. */
  security: 365,
  /** The rest of the audit log: article 2224 of the French civil code. */
  legalProof: 5 * 365,
  closedReport: 90,
  /** A report nobody has touched since. */
  forgottenReport: 365,
} as const;
