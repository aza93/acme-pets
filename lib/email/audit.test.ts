import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn(), first: vi.fn(), many: vi.fn(), audit: vi.fn() }));

vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: mocks.user }, auditLog: { findFirst: mocks.first, findMany: mocks.many } },
}));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  maskEmail: () => 'e***@example.com',
}));

const { getSuppressionState, isInTransientBounceBackoff, trackEmailEvent } = await import('./audit');

const HOUR = 60 * 60 * 1000;
const bounces = (...hoursAgo: number[]) => hoursAgo.map((hours) => ({ createdAt: new Date(Date.now() - hours * HOUR) }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: 'user-1' });
  mocks.first.mockResolvedValue(null);
  mocks.many.mockResolvedValue([]);
});

describe('a bounce follows the address, never the account', () => {
  // Someone whose old address bounced changes it: the new one must work.
  it.each([
    ['for good', getSuppressionState, mocks.first],
    ['for a while', isInTransientBounceBackoff, mocks.many],
  ])('%s', async (_, check, query) => {
    await check('  New@Example.com ');
    const where = JSON.stringify(query.mock.calls[0][0].where);
    expect(where).toContain('"path":["to"],"equals":"new@example.com"');
    expect(where).not.toContain('user-1');
  });

  it('blocks the address on record, and says whose it is', async () => {
    mocks.first.mockResolvedValue({ id: 'row-1' });
    expect(await getSuppressionState('emma@example.com')).toEqual({ suppressed: true, userId: 'user-1' });
  });
});

describe('the pause after repeated temporary bounces', () => {
  it.each([
    ['three bounces, the last one today', bounces(5, 30, 60), true],
    ['only two', bounces(5, 30), false],
    ['three, but none for 72 hours', bounces(73, 80, 90), false],
  ])('%s', async (_, rows, paused) => {
    mocks.many.mockResolvedValue(rows);
    expect(await isInTransientBounceBackoff('emma@example.com')).toBe(paused);
  });

  it('sends anyway when it cannot be read', async () => {
    mocks.many.mockRejectedValue(new Error('database unavailable'));
    expect(await isInTransientBounceBackoff('emma@example.com')).toBe(false);
  });
});

describe('what the audit log keeps of a mail', () => {
  const TOKEN = 'a+b&c';
  const track = (contentMode: 'exact' | 'redacted' | 'hidden') =>
    trackEmailEvent({
      tracking: { emailType: 'password_reset', userId: 'user-1', contentMode, redactValues: [TOKEN] },
      to: 'emma@example.com',
      subject: 'Reset',
      html: `<a href="https://www.example.com/reset?token=${encodeURIComponent(TOKEN)}">a+b&amp;c</a>`,
      text: `https://www.example.com/reset?token=${TOKEN}`,
      status: 'sent',
    });
  const stored = () => mocks.audit.mock.calls[0][0].metadata;

  it('hides a secret however it was written: raw, in a link, in HTML', async () => {
    await track('redacted');
    expect(stored()).toMatchObject({
      previewHtml: '<a href="https://www.example.com/reset?token=[redacted-token]">[redacted-token]</a>',
      previewText: 'https://www.example.com/reset?token=[redacted-token]',
    });
  });

  it('keeps no body at all when told to hide it', async () => {
    await track('hidden');
    expect(stored()).toMatchObject({ previewHtml: null, previewText: null, contentMode: 'hidden' });
  });

  it('never makes the send fail', async () => {
    mocks.audit.mockRejectedValue(new Error('database unavailable'));
    await expect(track('exact')).resolves.toBeUndefined();
  });
});
