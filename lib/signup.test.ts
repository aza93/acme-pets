import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/lib/generated/prisma/client';

const mocks = vi.hoisted(() => ({
  account: vi.fn(), createUser: vi.fn(), audit: vi.fn(), verificationMail: vi.fn(), accountExistsMail: vi.fn(),
  pending: { create: vi.fn(), delete: vi.fn(), deleteMany: vi.fn(), findFirst: vi.fn() },
  exclusion: vi.fn(), hash: vi.fn(),
}));

vi.mock('@/lib/prisma', () => {
  const client = { user: { findUnique: mocks.account, create: mocks.createUser }, pendingUser: mocks.pending, statsExclusion: { updateMany: mocks.exclusion } };
  return { prisma: { ...client, $transaction: (run: (tx: typeof client) => unknown) => run(client) } };
});
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/email', () => ({ sendVerificationEmail: mocks.verificationMail, sendAccountExistsEmail: mocks.accountExistsMail }));
vi.mock('@/lib/password', () => ({ hashPassword: mocks.hash }));

const { activateSignup, findPendingSignup, requestSignup } = await import('./signup');

const NOW = new Date('2026-12-22T10:00:00Z');
const IN_7_DAYS = new Date('2026-12-29T10:00:00Z');
const PENDING = { id: 'pending-1', email: 'e.mma+dogs@gmail.com', canonicalEmail: 'emma@gmail.com', locale: 'it', plan: 'essential' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: NOW });
  mocks.account.mockResolvedValue(null);
  mocks.pending.create.mockResolvedValue({ id: 'pending-1' });
  mocks.pending.deleteMany.mockResolvedValue({ count: 1 });
  mocks.createUser.mockResolvedValue({ id: 'user-1' });
  mocks.hash.mockImplementation(async (password: string) => `hash of ${password}`);
});
afterEach(() => vi.useRealTimers());

describe('asking for an account', () => {
  const ask = (email = PENDING.email) => requestSignup({ email, locale: 'it', plan: 'essential' });

  it('sends a link that only the mail knows, and creates no account', async () => {
    await ask();
    const { token, to, locale } = mocks.verificationMail.mock.calls[0][0];
    expect({ to, locale }).toEqual({ to: PENDING.email, locale: 'it' });
    expect(token).toMatch(/^[\w-]{43}$/);
    const { data } = mocks.pending.create.mock.calls[0][0];
    expect(data).toEqual({ email: PENDING.email, canonicalEmail: 'emma@gmail.com', tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/), locale: 'it', plan: 'essential', expiresAt: IN_7_DAYS });
    expect(JSON.stringify(data)).not.toContain(token);
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('gives each mail a link of its own: asking twice leaves the first one valid', async () => {
    await ask();
    await ask();
    const [first, second] = mocks.verificationMail.mock.calls.map(([mail]) => mail.token);
    expect(first).not.toBe(second);
    expect(mocks.pending.deleteMany).not.toHaveBeenCalled();
  });

  it('writes to the owner of an account, at their own address and in their language', async () => {
    mocks.account.mockResolvedValue({ id: 'user-1', email: 'emma@gmail.com', locale: 'fr' });
    await ask();
    expect(mocks.account).toHaveBeenCalledWith(expect.objectContaining({ where: { canonicalEmail: 'emma@gmail.com' } }));
    expect(mocks.accountExistsMail).toHaveBeenCalledExactlyOnceWith({ to: 'emma@gmail.com', locale: 'fr', userId: 'user-1' });
    expect(mocks.verificationMail).not.toHaveBeenCalled();
    expect(mocks.pending.create).not.toHaveBeenCalled();
    // One write here too, and the links sent before the account existed die.
    expect(mocks.pending.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { canonicalEmail: 'emma@gmail.com' } });
  });

  it('keeps nothing when the mail could not leave', async () => {
    mocks.verificationMail.mockRejectedValue(new Error('Connection timeout'));
    await expect(ask()).rejects.toThrow('Connection timeout');
    expect(mocks.pending.delete).toHaveBeenCalledExactlyOnceWith({ where: { id: 'pending-1' } });
  });
});

describe('opening the account', () => {
  const activate = () => activateSignup('token-of-the-mail', 'Correct-Horse-9');

  it('takes everything from the sign-up, and only the password from the form', async () => {
    mocks.pending.findFirst.mockResolvedValue(PENDING);
    expect(await activate()).toBe(true);
    expect(mocks.createUser).toHaveBeenCalledExactlyOnceWith({
      data: {
        email: PENDING.email,
        canonicalEmail: 'emma@gmail.com',
        password: 'hash of Correct-Horse-9',
        emailVerified: NOW,
        locale: 'it',
        lastSeenAt: NOW,
        settings: { create: {} },
        subscription: { create: { plan: 'essential', status: 'trialing', trialEndsAt: IN_7_DAYS } },
      },
    });
    expect(mocks.pending.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { canonicalEmail: 'emma@gmail.com' } });
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ userId: 'user-1', action: 'account.activated' }));
    // A tester the team had marked by address stays out of the statistics.
    expect(mocks.exclusion).toHaveBeenCalledExactlyOnceWith({ where: { email: PENDING.email }, data: { userId: 'user-1' } });
  });

  it('looks for the hash of the link, and only while it is valid', async () => {
    mocks.pending.findFirst.mockResolvedValue(null);
    expect(await findPendingSignup('token-of-the-mail')).toBeNull();
    expect(mocks.pending.findFirst).toHaveBeenCalledExactlyOnceWith({
      where: { tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/), expiresAt: { gt: NOW } },
      select: { email: true },
    });
    // Not even the cost of hashing a password.
    expect(await activate()).toBe(false);
    expect(mocks.hash).not.toHaveBeenCalled();
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('checks the link again once the password is hashed', async () => {
    mocks.pending.findFirst.mockResolvedValueOnce(PENDING).mockResolvedValueOnce(null);
    expect(await activate()).toBe(false);
    expect(mocks.pending.findFirst.mock.calls[1][0].where).toEqual(mocks.pending.findFirst.mock.calls[0][0].where);
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('opens one account for two clicks at the same time', async () => {
    mocks.pending.findFirst.mockResolvedValue(PENDING);
    mocks.pending.deleteMany.mockResolvedValue({ count: 0 });
    expect(await activate()).toBe(false);
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('treats a mailbox that got its account meanwhile as a used link, and nothing else', async () => {
    mocks.pending.findFirst.mockResolvedValue(PENDING);
    mocks.createUser.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('Unique constraint', { code: 'P2002', clientVersion: '7' }));
    expect(await activate()).toBe(false);
    mocks.createUser.mockRejectedValueOnce(new Error('Database is down'));
    await expect(activate()).rejects.toThrow('Database is down');
  });
});
