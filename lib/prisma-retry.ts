import { logger } from '@/lib/logger';

// Bounded retry for Postgres serialization failures.
//
// Every quota we enforce against a concurrent double-submit (pets limit,
// caregiver seats, last-admin protection) does its counting INSIDE a
// Serializable transaction. That is the right call — it is what makes the
// ceiling hold — but Serializable answers a lost race with an ABORT, which
// Prisma surfaces as P2034 "write conflict or deadlock, please retry". The
// database is telling us to retry; nobody was. The loser of the race got a
// generic 500 while its quota slot was still free (hunt 25/08: two
// simultaneous pet creations on two free slots, 3 rounds out of 3).
//
// This helper is deliberately prisma-agnostic: it takes the thunk that runs
// the transaction, so each call site keeps its own fully-typed `tx` callback
// and the retry policy lives in one place.

/** Prisma's code for "transaction failed due to a write conflict or a deadlock". */
export const WRITE_CONFLICT_PRISMA_CODE = 'P2034';

// Postgres SQLSTATEs for the same thing, one layer below. They matter because
// a conflict detected at COMMIT time never goes through Prisma's error mapper:
// the pg driver adapter rethrows it as `DriverAdapterError:
// TransactionWriteConflict` with the raw SQLSTATE on `cause`, and a detector
// that only knew P2034 let exactly those through as a 500 (observed live on
// the caregiver invite race, 25/08).
const SERIALIZATION_SQLSTATES = new Set([
  '40001', // serialization_failure
  '40P01', // deadlock_detected
]);

/** Delay before retry N. Length = number of retries AFTER the first attempt. */
const DEFAULT_BACKOFF_MS: readonly number[] = [50, 150];

/**
 * Raised when every attempt lost the race. Call sites translate it into a
 * 409 with a `write_conflict` code so the client can say "retry" instead of
 * showing the catch-all error.
 */
export class WriteConflictError extends Error {
  constructor(public readonly label: string) {
    super(`write_conflict:${label}`);
    this.name = 'WriteConflictError';
  }
}

/**
 * True for either shape of "your transaction lost the race": the mapped Prisma
 * error (P2034) and the driver-adapter error a commit-time abort produces.
 */
export function isWriteConflictError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as { code?: unknown; message?: unknown; cause?: unknown };
  if (record.code === WRITE_CONFLICT_PRISMA_CODE) return true;
  if (record.message === 'TransactionWriteConflict') return true;
  if (typeof record.code === 'string' && SERIALIZATION_SQLSTATES.has(record.code)) return true;
  const cause = record.cause;
  if (typeof cause === 'object' && cause !== null) {
    const { originalCode, code } = cause as { originalCode?: unknown; code?: unknown };
    if (typeof originalCode === 'string' && SERIALIZATION_SQLSTATES.has(originalCode)) return true;
    if (typeof code === 'string' && SERIALIZATION_SQLSTATES.has(code)) return true;
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run `operation` (typically a Serializable `prisma.$transaction`) and retry
 * it on P2034 only. Business errors thrown inside the transaction, and any
 * other Prisma error, propagate untouched on the first attempt.
 *
 * @param label short identifier used in logs and in the thrown error
 * @param operation the transaction thunk — re-executed from scratch on retry,
 *                  so it must not depend on partial state from a lost attempt
 * @param backoffMs delay before each retry; its length sets the retry count
 */
export async function withWriteConflictRetry<T>(
  label: string,
  operation: () => Promise<T>,
  backoffMs: readonly number[] = DEFAULT_BACKOFF_MS,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isWriteConflictError(error)) throw error;
      if (attempt >= backoffMs.length) {
        logger.warn(
          'DB:write_conflict',
          `Gave up after ${attempt + 1} attempts - label: ${label}`,
        );
        throw new WriteConflictError(label);
      }
      logger.info(
        'DB:write_conflict',
        `Retrying after write conflict - label: ${label}, attempt: ${attempt + 1}`,
      );
      await sleep(backoffMs[attempt]);
    }
  }
}
