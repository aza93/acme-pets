import { beforeEach, describe, expect, it, vi } from 'vitest';

// The rules every admin campaign shares, driven on an in-memory queue: what
// a batch claims, what it hands back when it dies, when it stops (time
// budget, daily quota), and how each recipient ends up counted.

let sentToday = 0;
let quotaHit = false;
// The day's counter and the provider-refusal memory (lib/email-daily-counter),
// as the runner reads them.
vi.mock('@/lib/email-daily-counter', () => ({
  emailsSentToday: async () => sentToday,
  providerQuotaHitToday: async () => quotaHit,
  rememberProviderQuotaHit: async () => {
    quotaHit = true;
  },
}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  maskEmail: (e: string) => e,
}));

const { runQueueBatch, campaignQuotaRemaining, looksLikeQuotaError } = await import('./email-queue');
type Queue = Parameters<typeof runQueueBatch>[0];
type Row = Parameters<Queue['send']>[0] & {
  status: string;
  batchId: string | null;
  claimedAt: Date | null;
  sentAt: Date | null;
  error: string | null;
};

const rows: Row[] = [];
// Rows another campaign of the same kind is mailing right now.
let inFlightElsewhere = 0;
const sent: string[] = [];
const failing = new Map<string, Error>();
const suppressed = new Set<string>();
let closed = 0;

function seed(count: number, overrides: Partial<Row> = {}) {
  for (let i = 0; i < count; i++) {
    rows.push({
      id: `r-${i}`,
      userId: `u-${i}`,
      email: `u${i}@example.com`,
      user: { name: null, locale: 'fr', settings: null },
      status: 'pending',
      batchId: null,
      claimedAt: null,
      sentAt: null,
      error: null,
      ...overrides,
    });
  }
}

function queue(overrides: Partial<Queue> = {}): Queue {
  return {
    label: 'TEST',
    campaignId: 'camp-1',
    plannedCount: rows.length,
    store: {
      findPending: async (take) => rows.filter((r) => r.status === 'pending').slice(0, take).map((r) => ({ id: r.id })),
      claim: async (ids, batchId, now) => {
        const taken = rows.filter((r) => ids.includes(r.id) && r.status === 'pending');
        for (const r of taken) Object.assign(r, { status: 'sending', batchId, claimedAt: now });
        return taken.length;
      },
      readClaimed: async (batchId) => rows.filter((r) => r.batchId === batchId),
      update: async (id, data) => {
        Object.assign(rows.find((r) => r.id === id)!, data);
      },
      markLost: async (before) => {
        for (const r of rows) if (r.status === 'sending' && r.claimedAt && r.claimedAt < before) Object.assign(r, { status: 'lost', error: 'Lot interrompu avant confirmation' });
      },
      handBack: async (batchId, exceptId) => {
        for (const r of rows) if (r.batchId === batchId && r.status === 'sending' && r.id !== exceptId) Object.assign(r, { status: 'pending', batchId: null, claimedAt: null });
      },
      countByStatus: async () => {
        const counts = new Map<string, number>();
        for (const r of rows) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
        return counts;
      },
      countInFlight: async () => inFlightElsewhere + rows.filter((r) => r.status === 'sending').length,
      idleSince: async () => null,
    },
    send: async (row) => {
      const error = failing.get(row.email);
      if (error) throw error;
      if (suppressed.has(row.email)) return { sent: false };
      sent.push(row.email);
      return { sent: true };
    },
    close: async (progress) => {
      if (progress.pendingCount > 0) return progress;
      closed++;
      return { ...progress, status: 'done' };
    },
    ...overrides,
  };
}

beforeEach(() => {
  rows.length = 0;
  sent.length = 0;
  failing.clear();
  suppressed.clear();
  closed = 0;
  sentToday = 0;
  quotaHit = false;
  inFlightElsewhere = 0;
  delete process.env.EMAIL_DAILY_QUOTA;
  delete process.env.EMAIL_QUOTA_RESERVE;
});

describe('a batch', () => {
  it('closes a transient bounce pause as failed and leaves its retry to the dead-letter queue', async () => {
    seed(1);
    const send = vi.fn(async () => ({ sent: false, notSentReason: 'backoff' as const }));
    const onSendFailure = vi.fn();
    expect(await runQueueBatch(queue({ send }), { onSendFailure })).toMatchObject({
      status: 'done', failedCount: 1, suppressedCount: 0, pendingCount: 0,
    });
    expect(rows[0]).toMatchObject({ status: 'failed', error: expect.stringContaining('Pause de rebond temporaire') });
    expect(onSendFailure).not.toHaveBeenCalled();
    await runQueueBatch(queue({ send }));
    expect(send).toHaveBeenCalledOnce();
  });

  it('mails the batch, leaves the rest queued, and closes on the empty queue', async () => {
    seed(12);
    const first = await runQueueBatch(queue(), { size: 10 });
    expect(first).toMatchObject({ status: 'sending', sentCount: 10, pendingCount: 2, claimedCount: 10, quotaReached: false });
    expect(closed).toBe(0);
    const second = await runQueueBatch(queue(), { size: 10 });
    expect(second).toMatchObject({ status: 'done', sentCount: 12, pendingCount: 0, claimedCount: 2 });
    expect(closed).toBe(1);
    expect(new Set(sent).size).toBe(12);
  });

  it('counts a bounced address as suppressed, a dead-lettered one as failed, and goes on', async () => {
    seed(3);
    suppressed.add('u0@example.com');
    failing.set('u1@example.com', new Error('connection reset by peer'));
    const progress = await runQueueBatch(queue());
    expect(progress).toMatchObject({ status: 'done', sentCount: 1, suppressedCount: 1, failedCount: 1, quotaReached: false });
    expect(rows[1]).toMatchObject({ status: 'failed', error: 'connection reset by peer' });
  });

  it('does not mail an account that opted out after being queued, nor stamp it', async () => {
    seed(2);
    rows[0].user.settings = { productNewsEnabled: false };
    const beforeSend = vi.fn(async () => 'send' as const);
    const progress = await runQueueBatch(queue({ beforeSend }));
    expect(progress).toMatchObject({ status: 'done', sentCount: 1, optedOutCount: 1 });
    expect(beforeSend).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(['u1@example.com']);
  });

  it('skips a recipient the one-shot ledger already knows', async () => {
    seed(2);
    const progress = await runQueueBatch(queue({ beforeSend: async (row) => (row.id === 'r-0' ? 'skipped' : 'send') }));
    expect(progress).toMatchObject({ status: 'done', sentCount: 1, skippedCount: 1 });
  });
});

describe('a batch that dies', () => {
  it('hands the recipients it had not reached back to the queue, keeps the one in flight', async () => {
    seed(3);
    let sends = 0;
    const q = queue({
      send: async (row) => {
        sends++;
        // The status write of the FIRST send explodes after the mail left.
        if (sends === 1) {
          q.store.update = async () => {
            q.store.update = queue().store.update;
            throw new Error('database gone');
          };
        }
        sent.push(row.email);
        return { sent: true };
      },
    });
    await expect(runQueueBatch(q)).rejects.toThrow('database gone');
    // The first row was mailed but never confirmed: stays claimed (lost after
    // 10 min), never re-mailed. The two others were not posted: back in line.
    expect(rows.map((r) => r.status)).toEqual(['sending', 'pending', 'pending']);
    expect(rows[1].batchId).toBeNull();
  });

  it('closes a batch that never confirmed as lost, and does NOT mail it again', async () => {
    seed(3);
    rows[0].status = 'sending';
    rows[0].batchId = 'dead';
    rows[0].claimedAt = new Date(Date.now() - 15 * 60_000);
    const progress = await runQueueBatch(queue());
    expect(progress).toMatchObject({ status: 'done', lostCount: 1, sentCount: 2 });
    expect(sent).not.toContain('u0@example.com');
  });

  it('stops at its time budget and leaves the rest to the next request', async () => {
    seed(3);
    const first = await runQueueBatch(queue(), { budgetMs: 0 });
    expect(first).toMatchObject({ status: 'sending', sentCount: 1, pendingCount: 2, claimedCount: 3 });
    expect(rows.filter((r) => r.status === 'pending')).toHaveLength(2);
  });
});

describe("the day's quota", () => {
  it('claims nothing once the allowance minus the reserve is spent, and says so', async () => {
    process.env.EMAIL_DAILY_QUOTA = '100';
    process.env.EMAIL_QUOTA_RESERVE = '20';
    sentToday = 80;
    seed(5);
    expect(await campaignQuotaRemaining()).toBe(0);
    const progress = await runQueueBatch(queue());
    expect(progress).toMatchObject({ status: 'sending', quotaReached: true, claimedCount: 0, pendingCount: 5 });
    expect(sent).toEqual([]);
    expect(closed).toBe(0);
  });

  it('takes only what the allowance leaves', async () => {
    process.env.EMAIL_DAILY_QUOTA = '100';
    process.env.EMAIL_QUOTA_RESERVE = '20';
    sentToday = 77;
    seed(10);
    const progress = await runQueueBatch(queue(), { size: 10 });
    expect(progress).toMatchObject({ sentCount: 3, pendingCount: 7, claimedCount: 3 });
  });

  it('stops the batch when the provider refuses for volume, hands the rest back, and remembers it for the day', async () => {
    seed(5);
    failing.set('u1@example.com', new Error('450 Daily quota exceeded'));
    const progress = await runQueueBatch(queue());
    expect(progress).toMatchObject({ status: 'sending', quotaReached: true, sentCount: 1, failedCount: 1, pendingCount: 3 });
    expect(rows.slice(2).every((r) => r.status === 'pending')).toBe(true);
    // The next driver — a click on « Reprendre », the hourly cron — claims
    // nothing more today instead of dead-lettering one recipient per knock.
    const again = await runQueueBatch(queue());
    expect(again).toMatchObject({ quotaReached: true, claimedCount: 0, sentCount: 1, pendingCount: 3 });
  });

  it('tells a volume refusal from a transient throttle', () => {
    expect(looksLikeQuotaError(new Error('450 Daily quota exceeded'))).toBe(true);
    expect(looksLikeQuotaError(new Error('You have reached your daily limit'))).toBe(true);
    // A throttle is answered by the next batch, not by a day of silence.
    expect(looksLikeQuotaError(new Error('421 Too many concurrent connections'))).toBe(false);
    expect(looksLikeQuotaError(new Error('rate limit exceeded, retry later'))).toBe(false);
    expect(looksLikeQuotaError(new Error('connection reset'))).toBe(false);
  });

  it('counts the rows another batch is mailing right now as spent', async () => {
    process.env.EMAIL_DAILY_QUOTA = '100';
    process.env.EMAIL_QUOTA_RESERVE = '20';
    sentToday = 77;
    inFlightElsewhere = 3;
    seed(5);
    const progress = await runQueueBatch(queue());
    expect(progress).toMatchObject({ quotaReached: true, claimedCount: 0, sentCount: 0 });
  });

  it('still closes a queue with nothing left when the allowance is spent', async () => {
    process.env.EMAIL_DAILY_QUOTA = '100';
    sentToday = 100;
    seed(2, { status: 'sent' });
    const progress = await runQueueBatch(queue());
    expect(progress).toMatchObject({ status: 'done', quotaReached: true, pendingCount: 0 });
    expect(closed).toBe(1);
  });

  it('is unbounded unless the environment sets a cap', async () => {
    sentToday = 5000;
    seed(3);
    const progress = await runQueueBatch(queue());
    expect(progress).toMatchObject({ status: 'done', sentCount: 3, quotaReached: false });
    expect(await campaignQuotaRemaining()).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('a claim that cannot be read back', () => {
  it('returns every claimed row to the queue: nothing was posted', async () => {
    seed(4);
    const q = queue();
    q.store.readClaimed = async () => {
      throw new Error('database gone');
    };
    await expect(runQueueBatch(q)).rejects.toThrow('database gone');
    expect(rows.every((r) => r.status === 'pending' && r.batchId === null)).toBe(true);
  });
});


describe('recipient preparation', () => {
  it('pauses before SMTP, keeps unsent rows pending and resumes without mailing delivered accounts twice', async () => {
    seed(3);
    let broken = true;
    const beforeSend = vi.fn(async () => 'send' as const);
    const q = queue({
      prepare: async (row) => {
        if (row.id === 'r-1' && broken) throw new Error('Referral code unavailable');
        return 'send';
      },
      beforeSend,
    });
    await expect(runQueueBatch(q)).rejects.toThrow('Referral code unavailable');
    expect(rows.map((row) => row.status)).toEqual(['sent', 'pending', 'pending']);
    expect(beforeSend).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(['u0@example.com']);
    broken = false;
    expect(await runQueueBatch(q)).toMatchObject({ status: 'done', sentCount: 3, failedCount: 0, pendingCount: 0 });
    expect(sent).toEqual(['u0@example.com', 'u1@example.com', 'u2@example.com']);
  });

  it('checks marketing consent before generating a personal offer', async () => {
    seed(1, { user: { name: null, locale: 'fr', settings: { productNewsEnabled: false } } });
    const prepare = vi.fn(async () => 'send' as const);
    expect(await runQueueBatch(queue({ prepare }))).toMatchObject({ optedOutCount: 1, sentCount: 0 });
    expect(prepare).not.toHaveBeenCalled();
  });
});


describe('campaign provider correlation', () => {
  it('persists the provider message id and actual subject returned by the mailer', async () => {
    rows.length = 0;
    seed(1);
    sentToday = 0;
    quotaHit = false;
    inFlightElsewhere = 0;
    const q = queue({ send: async () => ({ sent: true, providerMessageId: '<smtp-id@example.com>', subject: 'Localized subject' }) });
    await runQueueBatch(q);
    expect(rows[0]).toMatchObject({ status: 'sent', providerMessageId: '<smtp-id@example.com>', subject: 'Localized subject' });
  });
});
