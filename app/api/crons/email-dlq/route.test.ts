import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dlq-1',
    to: 'reader@example.com',
    userId: 'user-1' as string | null,
    emailType: 'productNews',
    subject: 'What is new',
    html: '<p>Your news</p>',
    text: 'Your news',
    replyTo: null,
    unsubscribeUrl: 'http://localhost:4610/unsubscribe/test',
    createdAt: new Date(Date.now() - DAY),
    nextRetryAt: new Date(Date.now() - MINUTE),
    attempts: 1,
    maxAttempts: 5,
    lastError: 'SMTP unavailable',
    ...overrides,
  };
}
type Entry = ReturnType<typeof entry>;
type Write = {
  where: Partial<Entry> & { id: string };
  data: Partial<Omit<Entry, 'attempts'>> & { attempts?: number | { increment: number } };
};

const mocks = vi.hoisted(() => ({
  queue: new Map<string, unknown>(),
  remove: vi.fn(),
  account: vi.fn(),
  send: vi.fn(),
  track: vi.fn(),
  backoff: vi.fn(),
  audit: vi.fn(),
}));
const queue = mocks.queue as Map<string, Entry>;

// The queue, in memory: a write only touches the row its WHERE still matches,
// as in the database. That is what the two-runs-at-once cases rest on.
vi.mock('@/lib/prisma', () => ({
  prisma: {
    emailDeadLetter: {
      findMany: async ({ where }: { where: { nextRetryAt: { lte: Date }; attempts: { lt: number } } }) =>
        [...queue.values()].filter((row) => row.nextRetryAt <= where.nextRetryAt.lte && row.attempts < where.attempts.lt),
      updateMany: async ({ where, data: { attempts, ...data } }: Write) => {
        const row = queue.get(where.id);
        const matches = row
          && (where.nextRetryAt === undefined || where.nextRetryAt.getTime() === row.nextRetryAt.getTime())
          && (where.attempts === undefined || where.attempts === row.attempts);
        if (!matches) return { count: 0 };
        const spent = typeof attempts === 'object' ? row.attempts + attempts.increment : attempts ?? row.attempts;
        queue.set(where.id, { ...row, ...data, attempts: spent });
        return { count: 1 };
      },
      deleteMany: mocks.remove,
    },
    user: { findUnique: mocks.account },
  },
}));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/email', () => ({ sendRawEmail: mocks.send }));
vi.mock('@/lib/email/audit', () => ({
  trackEmailEvent: mocks.track,
  isTransientPausableEmailType: (type: string) => type === 'productNews',
  isInTransientBounceBackoff: mocks.backoff,
}));
vi.mock('@/lib/api/withCron', () => ({ verifyCronSecret: () => null }));
vi.mock('@/lib/cron-run', () => ({
  startCronRun: () => ({ count: vi.fn(), fail: vi.fn(), markFailed: vi.fn(), finish: vi.fn() }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), cronError: vi.fn() },
  maskEmail: (email: string) => email,
}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

const { GET } = await import('./route');

function enqueue(...rows: Entry[]) {
  for (const row of rows) queue.set(row.id, row);
}

async function runCron() {
  const response = await GET(new Request('http://localhost:4610/api/crons/email-dlq') as never);
  expect(response.status).toBe(200);
  return response.json();
}

beforeEach(() => {
  vi.resetAllMocks();
  queue.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-04T10:00:00Z'));
  mocks.remove.mockImplementation(async ({ where }) => ({ count: Number(queue.delete(where.id)) }));
  mocks.account.mockResolvedValue({ settings: null });
  mocks.backoff.mockResolvedValue(false);
  mocks.send.mockResolvedValue({ sent: true });
});
afterEach(() => vi.useRealTimers());

describe('schedule', () => {
  it.each(['2026-07-04', '2026-12-04'])('runs inside Paris daytime on %s', (day) => {
    const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] };
    const [minute, hour] = config.crons.find((cron) => cron.path === '/api/crons/email-dlq')!.schedule.split(' ');
    const date = new Date(`${day}T${hour.padStart(2, '0')}:${minute.padStart(2, '0')}:00Z`);
    const localHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(date));
    expect(localHour).toBeGreaterThanOrEqual(8);
    expect(localHour).toBeLessThan(21);
  });
});

describe('a mail that can leave', () => {
  it('is sent as it was stored, tracked without its body, then removed from the queue', async () => {
    const queued = entry();
    enqueue(queued);
    expect(await runCron()).toMatchObject({ sent: 1, failed: 0, abandoned: 0, dropped: 0 });
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: queued.to, subject: queued.subject, html: queued.html }));
    expect(mocks.track).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent', tracking: expect.objectContaining({ contentMode: 'hidden' }) }));
    expect(queue.size).toBe(0);
  });

  it('is counted apart when the recipient is suppressed, never as a delivery', async () => {
    mocks.send.mockResolvedValue({ sent: false });
    enqueue(entry());
    expect(await runCron()).toMatchObject({ sent: 0, suppressed: 1 });
    expect(mocks.track).not.toHaveBeenCalled();
    expect(queue.size).toBe(0);
  });
});

describe('neither lost nor sent twice', () => {
  it('is sent the next day when the run was killed before the send', async () => {
    enqueue(entry());
    mocks.send.mockReturnValueOnce(new Promise(() => {}));
    void runCron();
    await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledOnce());

    // Until the lease runs out, another run could still be sending it.
    expect(await runCron()).toMatchObject({ candidates: 0 });
    vi.setSystemTime(Date.now() + DAY);
    expect(await runCron()).toMatchObject({ sent: 1 });
    expect(queue.size).toBe(0);
  });

  it('is not sent again when removing it from the queue fails', async () => {
    enqueue(entry());
    mocks.remove.mockRejectedValueOnce(new Error('database unavailable'));
    expect(await runCron()).toMatchObject({ sent: 1, failed: 0, deleteFailures: 1 });
    vi.setSystemTime(Date.now() + DAY);
    expect(await runCron()).toMatchObject({ candidates: 0 });
    expect(mocks.send).toHaveBeenCalledOnce();
  });

  it('is sent once when two runs pick the same row', async () => {
    enqueue(entry());
    const results = await Promise.all([runCron(), runCron()]);
    expect(results.map((result) => result.candidates)).toEqual([1, 1]);
    expect(results.reduce((count, result) => count + result.sent, 0)).toBe(1);
    expect(mocks.send).toHaveBeenCalledOnce();
  });

  it('is dropped once, and noted once, when two runs pick the same row', async () => {
    mocks.account.mockResolvedValue(null);
    enqueue(entry());
    await Promise.all([runCron(), runCron()]);
    expect(mocks.audit).toHaveBeenCalledOnce();
  });
});

describe('a mail that must not leave', () => {
  afterEach(() => expect(mocks.send).not.toHaveBeenCalled());

  it('waits six hours while the mailbox keeps bouncing, without spending an attempt', async () => {
    mocks.backoff.mockResolvedValue(true);
    const queued = entry();
    enqueue(queued);
    expect(await runCron()).toMatchObject({ deferredBackoff: 1, dropped: 0 });
    expect(queue.get(queued.id)).toEqual({ ...queued, nextRetryAt: new Date(Date.now() + 6 * 60 * MINUTE) });
  });

  it.each([
    ['unsubscribed', { settings: { remindersEnabled: true, productNewsEnabled: false } }, {}, 'user-1'],
    // No account left to name in the audit log.
    ['account_deleted', null, {}, null],
    ['too_old', { settings: null }, { createdAt: new Date('2026-09-27T09:59:00Z') }, 'user-1'],
  ])('is dropped, and the reason noted: %s', async (reason, account, overrides, userId) => {
    mocks.account.mockResolvedValue(account);
    enqueue(entry(overrides));
    expect(await runCron()).toMatchObject({ sent: 0, dropped: 1 });
    expect(queue.size).toBe(0);
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith({
      userId,
      action: 'email.retry_skipped',
      metadata: { dlqId: 'dlq-1', emailType: 'productNews', reason },
    });
  });
});

describe('what never holds a mail back', () => {
  it('a full mailbox, when the mail decides something', async () => {
    mocks.backoff.mockResolvedValue(true);
    enqueue(entry({ emailType: 'payment_failed' }));
    expect(await runCron()).toMatchObject({ sent: 1, deferredBackoff: 0 });
  });

  it('a missing account, when the mail never belonged to one', async () => {
    mocks.account.mockResolvedValue(null);
    enqueue(entry({ userId: null, emailType: 'bug_report' }));
    expect(await runCron()).toMatchObject({ sent: 1, dropped: 0 });
  });
});

describe('a mail that fails again', () => {
  beforeEach(() => {
    mocks.send.mockRejectedValue(new Error('SMTP unavailable'));
  });

  it.each([
    [0, 15],
    [1, 60],
    [2, 240],
    [3, 720],
  ])('after %i earlier attempts, waits %i minutes', async (attempts, minutes) => {
    enqueue(entry({ attempts }));
    expect(await runCron()).toMatchObject({ sent: 0, failed: 1, abandoned: 0 });
    expect(queue.get('dlq-1')).toMatchObject({ attempts: attempts + 1, lastError: 'SMTP unavailable', nextRetryAt: new Date(Date.now() + minutes * MINUTE) });
  });

  it('is given up at the last attempt, and kept for the purge', async () => {
    enqueue(entry({ attempts: 4 }));
    expect(await runCron()).toMatchObject({ sent: 0, failed: 0, abandoned: 1 });
    expect(queue.get('dlq-1')).toMatchObject({ attempts: 5, lastError: 'SMTP unavailable' });
    vi.setSystemTime(Date.now() + 30 * DAY);
    expect(await runCron()).toMatchObject({ candidates: 0 });
  });

  it('is never tried again once it has been given up', async () => {
    enqueue(entry({ attempts: 5 }));
    expect(await runCron()).toMatchObject({ candidates: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(queue.size).toBe(1);
  });

  it('does not stop the rest of the queue', async () => {
    mocks.send.mockRejectedValueOnce(new Error('SMTP unavailable')).mockResolvedValue({ sent: true });
    enqueue(entry(), entry({ id: 'dlq-2' }));
    expect(await runCron()).toMatchObject({ sent: 1, failed: 1 });
  });
});
