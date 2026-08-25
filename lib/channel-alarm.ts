import { logger } from './logger';

// A channel that is switched off by a missing environment variable is the
// quietest failure there is: no exception, no rejected request, no retry — the
// code simply returns early and everything downstream carries on as if the
// work had been done.
//
// That is precisely how the Google Ads conversion vanished for 17 days, and it
// is how a rotated Meta token, an unset VAPID key or a dropped CRON_SECRET
// would vanish too. `false` came back, nobody asked why.
//
// Raising it once per process (not once per call) keeps it honest without
// flooding: a broken config is a standing condition, not an event. Sentry
// groups on the message anyway, and `warnIssue` flushes, so the alert survives
// the Vercel lambda freeze that swallows ordinary warnings.

const announced = new Set<string>();

/**
 * Report that an outbound channel is disabled by configuration.
 * Fires at most once per channel per process.
 *
 * @param channel - Logger module name (e.g. `'MetaCAPI'`, `'PUSH'`)
 * @param reason - Short machine-readable cause, used as a Sentry tag
 * @param detail - Human-readable consequence: what stops working
 */
export async function reportChannelDisabled(
  channel: string,
  reason: string,
  detail: string,
): Promise<void> {
  const key = `${channel}:${reason}`;
  if (announced.has(key)) return;
  announced.add(key);
  await logger.warnIssue(channel, `Channel disabled — ${detail}`, { reason, channel });
}

/** Test seam: forget what has already been announced. */
export function resetChannelAlarms(): void {
  announced.clear();
}
