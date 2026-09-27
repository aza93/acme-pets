// The figures of the admin campaign queue (lib/email-queue) that the admin
// screen needs as well. No dependency on purpose: a client component reads
// them without pulling the runner (Prisma, Redis, the mailer) into the
// browser bundle.

/** Recipients one batch request takes at most. */
export const CAMPAIGN_BATCH_SIZE = 10;

/** A batch claimed this long ago and never confirmed (process death between
 *  the claim and the status write) is counted as lost and NOT mailed again.
 *  The screen uses the same bound to call a campaign that claimed nothing for
 *  that long « stopped ». */
export const LOST_BATCH_AFTER_MS = 10 * 60 * 1000;
