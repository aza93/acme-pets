import * as Sentry from '@sentry/nextjs';
import { auditLog } from './audit';
import { logger } from './logger';

// Durable trace of every scheduled job execution, and the ONE place a cron
// run turns into an alert.
//
// WHY THIS EXISTS. Two failure modes were invisible in production and both
// cost real money:
//
//  1. A cron that stops running entirely. Vercel schedules live in
//     vercel.json; a renamed folder, a dropped entry or a plan downgrade
//     silences a job with no error anywhere — there is no failure to log
//     because the code never executes. Only the ABSENCE of a run reveals it,
//     which means the run itself has to leave a mark. `/admin/health` reads
//     these marks and compares them to the declared schedule.
//
//  2. A cron whose every item fails while the job still answers HTTP 200.
//     The per-item `logger.error(...)` calls inside the loops enqueue a
//     Sentry event but never flush it, and Vercel lambdas freeze the instant
//     the response goes out — so a run where 100 % of the sends failed
//     produced a green cron, a `sent: 0` body, and zero Sentry issues. This
//     is the exact shape of the Google Ads hole (08/08→25/08/2026): refused
//     every single time, logged at a level nobody reads, caller testing
//     nothing. `finish()` emits ONE aggregated issue per run and flushes it,
//     so a fully-failing job is loud without spamming an issue per item.
//
// Counters are plain integers and the cron slug is a constant: no personal
// data ever reaches this trace, which is why it can be kept and displayed.

const FLUSH_TIMEOUT_MS = 2000;

const isDev = process.env.NODE_ENV !== 'production';

// Names `finish()` owns. A caller counter using one of them is dropped rather
// than allowed to shadow the run verdict.
const RESERVED_METADATA_KEYS = new Set(['cron', 'ok', 'failed', 'durationMs', 'skipped', 'error']);

function safeCounts(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(counts).filter(([key]) => !RESERVED_METADATA_KEYS.has(key)),
  );
}

export interface CronRun {
  /** Increment a named counter (e.g. `sent`, `purged`, `skipped`). */
  count(key: string, delta?: number): void;
  /** Record one item-level failure. Drives the aggregated alert. */
  fail(delta?: number): void;
  /** The whole run threw. Message is kept for the aggregated alert. */
  markFailed(error: unknown): void;
  /** The run legitimately did nothing (beta off, nothing due). Not an alert. */
  skip(reason: string): void;
  /**
   * Write the durable trace and, when the run failed, raise ONE Sentry issue
   * and flush it before the lambda freezes. Never throws.
   * Call it from a `finally` so every return path is covered.
   */
  finish(): Promise<void>;
}

export function startCronRun(cron: string): CronRun {
  const startedAt = Date.now();
  const counts: Record<string, number> = {};
  let failed = 0;
  let fatal: string | null = null;
  let skipped: string | null = null;
  let done = false;

  return {
    count(key, delta = 1) {
      counts[key] = (counts[key] ?? 0) + delta;
    },
    fail(delta = 1) {
      failed += delta;
    },
    markFailed(error) {
      fatal = error instanceof Error ? error.message : String(error);
    },
    skip(reason) {
      skipped = reason;
    },
    async finish() {
      // A `finally` can run twice if a caller nests one by mistake; the trace
      // must stay one row per run.
      if (done) return;
      done = true;

      const durationMs = Date.now() - startedAt;
      const ok = fatal === null && failed === 0;

      try {
        await auditLog({
          userId: null,
          action: 'cron.run',
          metadata: {
            // Caller counters are stripped of the reserved names and spread
            // FIRST, so the canonical fields below always win. A cron that
            // naturally counts its own `failed` or `skipped` items would
            // otherwise overwrite the aggregate verdict this whole file exists
            // to produce — turning a broken run green, or putting a number
            // where /admin/health expects a skip reason.
            ...safeCounts(counts),
            cron,
            ok,
            failed,
            durationMs,
            ...(skipped ? { skipped } : {}),
            ...(fatal ? { error: fatal.slice(0, 300) } : {}),
          },
        });
      } catch {
        // auditLog already swallows and logs its own failures; this guard only
        // protects against an unexpected throw. Instrumentation must never
        // break the job it observes.
      }

      if (ok) return;

      // Aggregated alert. One issue per RUN, not per item: a 500-recipient
      // job that is entirely broken should page once, not 500 times.
      const summary = fatal
        ? `Cron ${cron} failed: ${fatal.slice(0, 200)}`
        : `Cron ${cron} finished with ${failed} item failure(s)`;

      if (isDev) {
        logger.warn('CRON:run', summary, { cron, failed, durationMs, ...counts });
        return;
      }

      Sentry.captureMessage(summary, {
        level: fatal ? 'error' : 'warning',
        tags: { component: 'cron', cron },
        extra: { failed, durationMs, ...counts },
      });
      // Vercel cron lambdas freeze the moment the response is returned, which
      // drops any Sentry event still sitting in the transport queue. Same
      // reason `logger.cronError` flushes. Swallow the timeout: losing the
      // issue is better than hanging the job.
      await Sentry.flush(FLUSH_TIMEOUT_MS).catch(() => undefined);
    },
  };
}
