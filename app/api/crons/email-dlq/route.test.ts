import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Prisma } from '@/lib/generated/prisma/client';

const mocks = vi.hoisted(() => ({
  pets: vi.fn(),
  candidates: vi.fn(),
  lease: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  settings: vi.fn(),
  eligibility: vi.fn(),
  send: vi.fn(),
  audit: vi.fn(),
  track: vi.fn(),
  backoff: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    pet: { findMany: mocks.pets },
    emailDeadLetter: {
      findMany: mocks.candidates,
      updateMany: mocks.lease,
      update: mocks.update,
      delete: mocks.remove,
    },
    userSettings: { findUnique: mocks.settings },
  },
}));
vi.mock('@/lib/email-campaign-retry', () => ({
  CAMPAIGN_PAUSED_RETRY: 'campaign_paused', CAMPAIGN_IN_PROGRESS_RETRY: 'campaign_in_progress',
  campaignRetrySkipReason: mocks.eligibility, confirmCampaignRetryDelivery: mocks.confirm,
  prepareVetValidatedRetry: async (entry: { html: string; text: string | null }) => ({ html: entry.html, text: entry.text }),
}));
vi.mock('@/lib/email', () => ({ sendRawEmail: mocks.send }));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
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
const DAY = 24 * 60 * 60 * 1000;

function entry(campaignKind: 'free' | 'news' = 'free') {
  return {
    id: 'dlq-1',
    to: 'reader@example.com',
    userId: 'user-1',
    emailType: 'productNews',
    subject: 'Rappel',
    html: '<p>Votre rappel</p>',
    text: 'Votre rappel',
    replyTo: null,
    unsubscribeUrl: 'http://localhost:5000/unsubscribe/test',
    createdAt: new Date(Date.now() - DAY),
    nextRetryAt: new Date(Date.now() - 60_000),
    attempts: 1,
    maxAttempts: 5,
    lastError: 'SMTP unavailable',
    retryContext: {
      campaignKind,
      campaignRecipientId: 'recipient-1',
      sourceCampaignRef: 'free:source-1',
      audience: 'EMAIL_NOT_CLICKED',
    } as Prisma.JsonValue | null,
  };
}

async function runCron() {
  const response = await GET(new Request('http://localhost:5000/api/crons/email-dlq') as never);
  expect(response.status).toBe(200);
  return response.json();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pets.mockResolvedValue([{ id: 'home', name: 'Home', homemadeSharePct: 100 }]);
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-04T10:00:00Z'));
  mocks.backoff.mockResolvedValue(false);
  mocks.confirm.mockResolvedValue(undefined);
  mocks.candidates.mockResolvedValue([entry()]);
  mocks.lease.mockResolvedValue({ count: 1 });
  mocks.update.mockResolvedValue({});
  mocks.remove.mockResolvedValue({});
  mocks.settings.mockResolvedValue(null);
  mocks.eligibility.mockResolvedValue(null);
  mocks.send.mockResolvedValue({ sent: true });
});
afterEach(() => vi.useRealTimers());

describe('campaign replay send window', () => {
  it.each([
    ['2026-10-04T03:30:00Z', '2026-10-04T06:00:00Z', false],
    ['2026-12-04T21:30:00Z', '2026-12-05T07:00:00Z', true],
  ])('defers %s to the next Paris opening without taking an attempt', async (now, opening, legacy) => {
    vi.setSystemTime(new Date(now));
    const queued = { ...entry(), ...(legacy ? { retryContext: null } : {}) };
    mocks.candidates.mockResolvedValue([queued]);
    expect(await runCron()).toMatchObject({ sent: 0, failed: 0, deferredWindow: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.lease).toHaveBeenCalledExactlyOnceWith({
      where: { id: queued.id, attempts: queued.attempts, nextRetryAt: queued.nextRetryAt },
      data: { nextRetryAt: new Date(opening) },
    });
  });

  it('sends the campaign at the first daytime passage', async () => {
    vi.setSystemTime(new Date('2026-10-04T07:30:00Z'));
    mocks.candidates.mockResolvedValue([entry()]);
    expect(await runCron()).toMatchObject({ sent: 1, deferredWindow: 0 });
  });

  it('never holds a transactional message at night', async () => {
    vi.setSystemTime(new Date('2026-10-04T03:30:00Z'));
    mocks.candidates.mockResolvedValue([{ ...entry(), emailType: 'payment_failed', retryContext: null }]);
    expect(await runCron()).toMatchObject({ sent: 1 });
  });

  it.each(['2026-07-04', '2026-12-04'])('schedules the daily passage inside Paris daytime on %s', (day) => {
    const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] };
    const [minute, hour] = config.crons.find((cron) => cron.path === '/api/crons/email-dlq')!.schedule.split(' ');
    const date = new Date(`${day}T${hour.padStart(2, '0')}:${minute.padStart(2, '0')}:00Z`);
    const localHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(date));
    expect(localHour).toBeGreaterThanOrEqual(8);
    expect(localHour).toBeLessThan(21);
  });
});

describe('transient bounce retry', () => {
  it('keeps the paused message for six hours without consuming an attempt', async () => {
    mocks.backoff.mockResolvedValue(true);
    const queued = entry();
    expect(await runCron()).toMatchObject({ sent: 0, failed: 0, suppressed: 0, deferredBackoff: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.lease).toHaveBeenCalledExactlyOnceWith({
      where: { id: queued.id, attempts: queued.attempts, nextRetryAt: queued.nextRetryAt },
      data: { nextRetryAt: new Date(Date.now() + 6 * 60 * 60 * 1000) },
    });
  });

  it('delivers once the pause has lifted', async () => {
    expect(await runCron()).toMatchObject({ sent: 1, deferredBackoff: 0 });
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.confirm).toHaveBeenCalledWith(entry(), { sent: true });
  });

  it('does not retry an accepted message when campaign confirmation fails', async () => {
    mocks.confirm.mockRejectedValue(new Error('database unavailable'));
    expect(await runCron()).toMatchObject({ sent: 1, failed: 0, confirmationFailures: 1 });
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('keeps a permanent suppression out of delivery counts', async () => {
    mocks.send.mockResolvedValue({ sent: false });
    expect(await runCron()).toMatchObject({ sent: 0, suppressed: 1 });
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.track).not.toHaveBeenCalled();
    expect(mocks.confirm).toHaveBeenCalledWith(entry(), { sent: false });
  });
});

describe('campaign dead-letter eligibility at retry time', () => {
  it('waits six hours for a campaign still sending, without consuming a retry or changing its count', async () => {
    mocks.eligibility.mockResolvedValue('campaign_in_progress');
    expect(await runCron()).toMatchObject({ sent: 0, abandoned: 0, failed: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'dlq-1' },
      data: { attempts: { decrement: 1 }, nextRetryAt: new Date(Date.now() + 6 * 60 * 60 * 1000) },
    });
  });

  it.each(['free', 'news'] as const)('abandons a failed %s reminder if the source was clicked before retry', async (kind) => {
    const failed = entry(kind);
    mocks.candidates.mockResolvedValue([failed]);
    mocks.eligibility.mockResolvedValue('source_clicked');

    expect(await runCron()).toMatchObject({ sent: 0, failed: 0, abandoned: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.eligibility).toHaveBeenCalledWith(failed);
    expect(mocks.lease.mock.invocationCallOrder[0]).toBeLessThan(mocks.eligibility.mock.invocationCallOrder[0]);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: failed.id },
      data: expect.objectContaining({ attempts: failed.maxAttempts, lastError: 'Retry skipped: source_clicked', nextRetryAt: expect.any(Date) }),
    });
    expect(mocks.update.mock.calls[0][0].data.nextRetryAt.getTime()).toBeGreaterThan(Date.now() + 300 * DAY);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'email.retry_skipped', metadata: expect.objectContaining({ reason: 'source_clicked' }) }));
    expect(mocks.track).not.toHaveBeenCalled();
  });

  it.each(['free', 'news'] as const)('sends a failed %s reminder when the source is still unclicked', async (kind) => {
    const failed = entry(kind);
    mocks.candidates.mockResolvedValue([failed]);

    expect(await runCron()).toMatchObject({ sent: 1, failed: 0, abandoned: 0 });
    expect(mocks.eligibility).toHaveBeenCalledWith(failed);
    expect(mocks.eligibility.mock.invocationCallOrder[0]).toBeLessThan(mocks.send.mock.invocationCallOrder[0]);
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ to: failed.to, subject: failed.subject, html: failed.html }));
    expect(mocks.remove).toHaveBeenCalledWith({ where: { id: failed.id } });
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.track).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent' }));
  });

  it.each(['audience_no_longer_matches', 'unsubscribed', 'user_deleted', 'campaign_stopped'])('audits and abandons %s without replaying the payload', async (reason) => {
    mocks.eligibility.mockResolvedValue(reason);
    if (reason === 'unsubscribed') mocks.settings.mockResolvedValue({ productNewsEnabled: false });

    expect(await runCron()).toMatchObject({ sent: 0, abandoned: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'email.retry_skipped', metadata: expect.objectContaining({ reason }) }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ attempts: 5, lastError: `Retry skipped: ${reason}` }) }));
  });

  it('postpones a mail whose campaign is paused, its retry slot handed back, nothing audited', async () => {
    mocks.eligibility.mockResolvedValue('campaign_paused');

    expect(await runCron()).toMatchObject({ sent: 0, abandoned: 0, failed: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
    const postponed = mocks.update.mock.calls.at(-1)![0];
    expect(postponed.data.attempts).toEqual({ decrement: 1 });
    expect(postponed.data.nextRetryAt.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    expect(postponed.data.nextRetryAt.getTime()).toBeLessThan(Date.now() + 25 * 60 * 60 * 1000);
  });

  it('does not evaluate or send a row leased by another invocation', async () => {
    mocks.lease.mockResolvedValue({ count: 0 });

    expect(await runCron()).toMatchObject({ sent: 0, abandoned: 0 });
    expect(mocks.eligibility).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('replays once when two cron invocations select the same failed campaign recipient', async () => {
    let claimed = false;
    mocks.lease.mockImplementation(async () => {
      if (claimed) return { count: 0 };
      claimed = true;
      return { count: 1 };
    });

    const results = await Promise.all([runCron(), runCron()]);
    expect(results.reduce((count, result) => count + result.sent, 0)).toBe(1);
    expect(mocks.eligibility).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.remove).toHaveBeenCalledOnce();
  });

  it('preserves replay of a legacy dead letter without campaign context', async () => {
    mocks.candidates.mockResolvedValue([{ ...entry(), retryContext: null }]);

    expect(await runCron()).toMatchObject({ sent: 1, abandoned: 0 });
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});

// The four home-cooking service reminders. Their own hourly cron re-sends an
// unstamped account with fresh eligibility, inside the household's own window;
// this daily queue can only arrive after that window has closed.
describe('first-batch service reminders in the dead-letter queue', () => {
  const FIRST_BATCH_TYPES = [
    'first_batch_cook_reminder',
    'first_batch_first_day_reminder',
    'first_batch_thaw_reminder',
    'first_batch_ending_reminder',
  ] as const;

  function reminder(emailType: string) {
    return { ...entry(), emailType, retryContext: null, subject: 'Ce soir, sortez la barquette de Rocky' };
  }

  it.each(FIRST_BATCH_TYPES)('drops %s instead of replaying it, and says why', async (emailType) => {
    const queued = reminder(emailType);
    mocks.candidates.mockResolvedValue([queued]);

    expect(await runCron()).toMatchObject({ sent: 0, failed: 0, abandoned: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.track).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledWith({ where: { id: queued.id } });
    expect(mocks.audit).toHaveBeenCalledWith({
      userId: queued.userId,
      action: 'email.retry_skipped',
      metadata: { dlqId: queued.id, reason: 'own_cron_owns_retry', emailType },
    });
  });

  it('drops the reminder WITHOUT burning a retry slot or taking the lease', async () => {
    mocks.candidates.mockResolvedValue([reminder('first_batch_thaw_reminder')]);

    await runCron();
    expect(mocks.lease).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.eligibility).not.toHaveBeenCalled();
  });

  it('still replays the other mails queued in the same run', async () => {
    const other = { ...entry(), id: 'dlq-2', retryContext: null };
    mocks.candidates.mockResolvedValue([reminder('first_batch_cook_reminder'), other]);

    expect(await runCron()).toMatchObject({ sent: 1, abandoned: 1 });
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ subject: other.subject }));
  });
});


describe('DLQ mode revalidation', () => {
  it.each(['weekly_menus', 'mealReminder', 'meal_reminder_evening', 'day_two_nudge', 'reminders'])('drops stale %s after a switch without sending', async (emailType) => {
    mocks.candidates.mockResolvedValue([{ ...entry(), emailType, retryContext: null }]);
    mocks.pets.mockResolvedValue([{ id: 'pet', name: 'Pet', homemadeSharePct: 0 }]);
    const result = await runCron();
    expect(result).toMatchObject({ sent: 0, abandoned: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledWith({ where: { id: 'dlq-1' } });
  });
});
