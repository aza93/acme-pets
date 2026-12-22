import { describe, it, expect } from 'vitest';
import {
  WriteConflictError,
  isWriteConflictError,
  withWriteConflictRetry,
} from './prisma-retry';

/** Shaped like the Prisma error: what the helper keys off is `code`. */
const writeConflict = () => Object.assign(new Error('write conflict'), { code: 'P2034' });

/** No real waiting in tests; the length still sets the retry budget. */
const NO_BACKOFF = [0, 0] as const;

describe('isWriteConflictError', () => {
  it('recognises the mapped Prisma error', () => {
    expect(isWriteConflictError(writeConflict())).toBe(true);
  });

  // Observed live: a conflict detected at COMMIT time bypasses Prisma's error
  // mapper and arrives as a driver-adapter error carrying the SQLSTATE.
  it('recognises the driver-adapter shape of a commit-time abort', () => {
    const adapterError = Object.assign(new Error('TransactionWriteConflict'), {
      name: 'DriverAdapterError',
      cause: { originalCode: '40001' },
    });
    expect(isWriteConflictError(adapterError)).toBe(true);
    expect(
      isWriteConflictError(Object.assign(new Error('boom'), { cause: { code: '40P01' } })),
    ).toBe(true);
    expect(isWriteConflictError(Object.assign(new Error('boom'), { code: '40001' }))).toBe(true);
  });

  it('rejects everything else', () => {
    expect(isWriteConflictError(Object.assign(new Error('x'), { code: 'P2002' }))).toBe(false);
    expect(isWriteConflictError(Object.assign(new Error('x'), { cause: { originalCode: '23505' } }))).toBe(false);
    expect(isWriteConflictError(new Error('plain'))).toBe(false);
    expect(isWriteConflictError(null)).toBe(false);
    expect(isWriteConflictError(undefined)).toBe(false);
    expect(isWriteConflictError('P2034')).toBe(false);
  });
});

describe('withWriteConflictRetry', () => {
  it('does not retry when the first attempt succeeds', async () => {
    let calls = 0;
    const result = await withWriteConflictRetry('t', async () => {
      calls++;
      return 'ok';
    }, NO_BACKOFF);
    expect(result).toBe('ok');
    expect(calls).toBe(1);
  });

  it('retries a write conflict and returns the winning attempt', async () => {
    let calls = 0;
    const result = await withWriteConflictRetry('t', async () => {
      calls++;
      if (calls < 3) throw writeConflict();
      return 'ok';
    }, NO_BACKOFF);
    expect(result).toBe('ok');
    expect(calls).toBe(3);
  });

  it('gives up after the bounded number of attempts', async () => {
    let calls = 0;
    await expect(
      withWriteConflictRetry('orders.create', async () => {
        calls++;
        throw writeConflict();
      }, NO_BACKOFF),
    ).rejects.toBeInstanceOf(WriteConflictError);
    // 1 initial attempt + one per backoff entry, never more.
    expect(calls).toBe(3);
  });

  it('never retries a business error thrown inside the transaction', async () => {
    let calls = 0;
    await expect(
      withWriteConflictRetry('t', async () => {
        calls++;
        throw new Error('last_admin_protected');
      }, NO_BACKOFF),
    ).rejects.toThrow('last_admin_protected');
    expect(calls).toBe(1);
  });

  it('lets any other Prisma error through untouched', async () => {
    let calls = 0;
    await expect(
      withWriteConflictRetry('t', async () => {
        calls++;
        throw Object.assign(new Error('unique constraint'), { code: 'P2002' });
      }, NO_BACKOFF),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(calls).toBe(1);
  });
});
