import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@/lib/generated/prisma/client';

const mocks = vi.hoisted(() => ({
  candidates: vi.fn(),
  lease: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  settings: vi.fn(),
  eligibility: vi.fn(),
  send: vi.fn(),
  audit: vi.fn(),
  track: vi.fn(),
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
vi.mock('@/lib/email-campaign-retry', () => ({ CAMPAIGN_PAUSED_RETRY: 'campaign_paused', campaignRetrySkipReason: mocks.eligibility }));
vi.mock('@/lib/email', () => ({ sendRawEmail: mocks.send }));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/email/audit', () => ({ trackEmailEvent: mocks.track }));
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
  mocks.candidates.mockResolvedValue([entry()]);
  mocks.lease.mockResolvedValue({ count: 1 });
  mocks.update.mockResolvedValue({});
  mocks.remove.mockResolvedValue({});
  mocks.settings.mockResolvedValue(null);
  mocks.eligibility.mockResolvedValue(null);
  mocks.send.mockResolvedValue({ sent: true });
});

describe('campaign dead-letter eligibility at retry time', () => {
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

  it.each(['audience_no_longer_matches', 'unsubscribed', 'user_deleted'])('audits and abandons %s without replaying the payload', async (reason) => {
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
