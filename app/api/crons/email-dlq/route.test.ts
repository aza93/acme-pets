import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const mocks = vi.hoisted(() => ({
  candidates: vi.fn(),
  lease: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  settings: vi.fn(),
  send: vi.fn(),
  track: vi.fn(),
  backoff: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    emailDeadLetter: {
      findMany: mocks.candidates,
      updateMany: mocks.lease,
      update: mocks.update,
      delete: mocks.remove,
    },
    userSettings: { findUnique: mocks.settings },
  },
}));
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
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dlq-1',
    to: 'reader@example.com',
    userId: 'user-1',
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

async function runCron() {
  const response = await GET(new Request('http://localhost:4610/api/crons/email-dlq') as never);
  expect(response.status).toBe(200);
  return response.json();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-04T10:00:00Z'));
  mocks.backoff.mockResolvedValue(false);
  mocks.candidates.mockResolvedValue([entry()]);
  mocks.lease.mockResolvedValue({ count: 1 });
  mocks.update.mockResolvedValue({});
  mocks.remove.mockResolvedValue({});
  mocks.settings.mockResolvedValue(null);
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
    mocks.candidates.mockResolvedValue([queued]);
    expect(await runCron()).toMatchObject({ sent: 1, failed: 0, abandoned: 0 });
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: queued.to, subject: queued.subject, html: queued.html }));
    expect(mocks.track).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent', tracking: expect.objectContaining({ contentMode: 'hidden' }) }));
    expect(mocks.remove).toHaveBeenCalledWith({ where: { id: queued.id } });
  });

  it('is not sent again when removing it from the queue fails', async () => {
    mocks.remove.mockRejectedValue(new Error('database unavailable'));
    expect(await runCron()).toMatchObject({ sent: 1, failed: 0, deleteFailures: 1 });
    // The 60-day lease taken before the send is what keeps it out of the next runs.
    const lease = mocks.lease.mock.calls[0][0];
    expect(lease.data.nextRetryAt.getTime()).toBe(Date.now() + 60 * DAY);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('is counted apart when the recipient is suppressed, never as a delivery', async () => {
    mocks.send.mockResolvedValue({ sent: false });
    expect(await runCron()).toMatchObject({ sent: 0, suppressed: 1 });
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.track).not.toHaveBeenCalled();
  });
});

describe('two runs at the same time', () => {
  it('leaves alone a row leased by another run', async () => {
    mocks.lease.mockResolvedValue({ count: 0 });
    expect(await runCron()).toMatchObject({ sent: 0, abandoned: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('sends once when both select the same row', async () => {
    let claimed = false;
    mocks.lease.mockImplementation(async () => {
      if (claimed) return { count: 0 };
      claimed = true;
      return { count: 1 };
    });
    const results = await Promise.all([runCron(), runCron()]);
    expect(results.reduce((count, result) => count + result.sent, 0)).toBe(1);
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.remove).toHaveBeenCalledOnce();
  });

  it('claims the row on the retry date it read, and spends an attempt before sending', async () => {
    const queued = entry();
    mocks.candidates.mockResolvedValue([queued]);
    await runCron();
    expect(mocks.lease).toHaveBeenCalledExactlyOnceWith({
      where: { id: queued.id, nextRetryAt: queued.nextRetryAt },
      data: { nextRetryAt: new Date(Date.now() + 60 * DAY), attempts: { increment: 1 } },
    });
    expect(mocks.lease.mock.invocationCallOrder[0]).toBeLessThan(mocks.send.mock.invocationCallOrder[0]);
  });
});

describe('a mail that must not leave', () => {
  it('waits six hours while the mailbox keeps bouncing, without spending an attempt', async () => {
    mocks.backoff.mockResolvedValue(true);
    const queued = entry();
    mocks.candidates.mockResolvedValue([queued]);
    expect(await runCron()).toMatchObject({ sent: 0, failed: 0, suppressed: 0, deferredBackoff: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.lease).toHaveBeenCalledExactlyOnceWith({
      where: { id: queued.id, attempts: queued.attempts, nextRetryAt: queued.nextRetryAt },
      data: { nextRetryAt: new Date(Date.now() + 6 * 60 * MINUTE) },
    });
  });

  it('never pauses a mail that decides something', async () => {
    mocks.backoff.mockResolvedValue(true);
    mocks.candidates.mockResolvedValue([entry({ emailType: 'payment_failed' })]);
    expect(await runCron()).toMatchObject({ sent: 1, deferredBackoff: 0 });
  });

  it('is dropped when the person unsubscribed after the first failure', async () => {
    mocks.settings.mockResolvedValue({ remindersEnabled: true, productNewsEnabled: false });
    expect(await runCron()).toMatchObject({ sent: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledOnce();
  });

  it('is dropped after seven days instead of being sent out of date', async () => {
    mocks.candidates.mockResolvedValue([entry({ createdAt: new Date(Date.now() - 7 * DAY - MINUTE) })]);
    expect(await runCron()).toMatchObject({ sent: 0, abandoned: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.lease).not.toHaveBeenCalled();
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
    mocks.candidates.mockResolvedValue([entry({ attempts })]);
    expect(await runCron()).toMatchObject({ sent: 0, failed: 1, abandoned: 0 });
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'dlq-1' },
      data: { attempts: attempts + 1, lastError: 'SMTP unavailable', nextRetryAt: new Date(Date.now() + minutes * MINUTE) },
    });
  });

  it('is abandoned at the last attempt and parked for the purge', async () => {
    mocks.candidates.mockResolvedValue([entry({ attempts: 4 })]);
    expect(await runCron()).toMatchObject({ sent: 0, failed: 0, abandoned: 1 });
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'dlq-1' },
      data: { attempts: 5, lastError: 'SMTP unavailable', nextRetryAt: new Date(Date.now() + 365 * DAY) },
    });
  });

  it('does not stop the rest of the queue', async () => {
    mocks.send.mockRejectedValueOnce(new Error('SMTP unavailable')).mockResolvedValue({ sent: true });
    mocks.candidates.mockResolvedValue([entry(), entry({ id: 'dlq-2' })]);
    expect(await runCron()).toMatchObject({ sent: 1, failed: 1 });
  });
});
