import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: vi.fn(), verify: vi.fn(), audit: vi.fn(), limit: vi.fn(), reset: vi.fn(),
  afterTasks: [] as Array<() => Promise<void>>,
}));

vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (task: () => Promise<void>) => mocks.afterTasks.push(task),
}));

vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock('@/lib/password', () => ({ verifyPassword: mocks.verify }));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));
vi.mock('@/lib/rate-limit', async (original) => ({
  ...(await original<typeof import('./rate-limit')>()),
  checkRateLimitRedis: mocks.limit,
  resetRateLimit: mocks.reset,
}));

const { checkCredentials } = await import('./login');
const { RATE_LIMIT_PROFILES } = await import('./rate-limit');

const login = (email = 'emma@example.com', ip = '203.0.113.7') => checkCredentials({ email, password: 'Correct-Horse-9', ip });
const limitKeys = () => mocks.limit.mock.calls.map(([key]) => key as string);

/** The reasons kept in the audit log. Nothing may be written before the answer is out. */
async function auditedReasons() {
  expect(mocks.audit).not.toHaveBeenCalled();
  for (const task of mocks.afterTasks) await task();
  return mocks.audit.mock.calls.map(([{ metadata }]) => {
    // Where the attempts come from is what the back office shows for them.
    expect(metadata.ip).toBe('203.0.113.7');
    return metadata.reason;
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.afterTasks.length = 0;
  mocks.limit.mockResolvedValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
  mocks.user.mockResolvedValue({ id: 'user-1', password: 'hash', twoFactorSecret: null });
  mocks.verify.mockResolvedValue(true);
});

describe('a correct password', () => {
  it('opens the account and forgets the failures of the inbox', async () => {
    expect(await login()).toEqual({ ok: true, userId: 'user-1' });
    expect(mocks.reset).toHaveBeenCalledExactlyOnceWith(limitKeys().find((key) => key.startsWith('login-failure:')));
    expect(await auditedReasons()).toEqual([]);
  });

  it('finds the account of an inbox, however the address is written', async () => {
    await login('E.m.m.a+news@GoogleMail.com');
    expect(mocks.user).toHaveBeenLastCalledWith(expect.objectContaining({ where: { canonicalEmail: 'emma@gmail.com' } }));
    // The form keeps the accents; the sign-up stored what the mail servers read.
    await login('jose@españa.es');
    expect(mocks.user).toHaveBeenLastCalledWith(expect.objectContaining({ where: { canonicalEmail: 'jose@xn--espaa-rta.es' } }));
  });

  it('is not enough for an account with a second factor', async () => {
    mocks.user.mockResolvedValue({ id: 'admin-1', password: 'hash', twoFactorSecret: { verifiedAt: new Date() } });
    expect(await login()).toEqual({ ok: false, error: 'invalid' });
    expect(await auditedReasons()).toEqual(['two_factor_required']);
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it('ignores a second factor that was never confirmed', async () => {
    mocks.user.mockResolvedValue({ id: 'user-1', password: 'hash', twoFactorSecret: { verifiedAt: null } });
    expect((await login()).ok).toBe(true);
  });
});

describe('a refusal', () => {
  it.each([
    ['an unknown address', null, []],
    ['an account without a password', { id: 'user-1', password: null, twoFactorSecret: null }, ['no_password']],
    ['a wrong password', { id: 'user-1', password: 'hash', twoFactorSecret: null }, ['invalid_password']],
  ])('answers the same for %s, after the same work', async (_, user, reasons) => {
    mocks.user.mockResolvedValue(user);
    mocks.verify.mockResolvedValue(false);
    expect(await login()).toEqual({ ok: false, error: 'invalid' });
    expect(mocks.verify).toHaveBeenCalledExactlyOnceWith('Correct-Horse-9', user?.password);
    expect(await auditedReasons()).toEqual(reasons);
    expect(mocks.reset).not.toHaveBeenCalled();
  });
});

describe('too many attempts', () => {
  /** A limiter that really counts. */
  function counting() {
    const counts = new Map<string, number>();
    mocks.limit.mockImplementation(async (key: string, { maxAttempts }: { maxAttempts: number }) => {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return { allowed: counts.get(key)! <= maxAttempts, remaining: 0, retryAfterMs: 60_000 };
    });
    mocks.reset.mockImplementation(async (key: string) => counts.delete(key));
  }

  it('has one budget per network, one per inbox and network, and one per inbox', async () => {
    await login();
    expect(mocks.limit.mock.calls).toEqual([
      ['login-ip:203.0.113.7', RATE_LIMIT_PROFILES.loginIp],
      [expect.stringMatching(/^login-failure:[0-9a-f]{32}:203\.0\.113\.7$/), RATE_LIMIT_PROFILES.loginFailure],
      [expect.stringMatching(/^login-inbox:[0-9a-f]{32}$/), RATE_LIMIT_PROFILES.loginInbox],
    ]);
  });

  it('stops the one who guesses, and not the owner of the account', async () => {
    counting();
    mocks.verify.mockResolvedValue(false);
    for (let guess = 0; guess < 10; guess += 1) expect(await login()).toEqual({ ok: false, error: 'invalid' });
    expect(await login()).toMatchObject({ error: 'rate_limited' });
    mocks.verify.mockResolvedValue(true);
    expect((await login('emma@example.com', '198.51.100.4')).ok).toBe(true);
  });

  it('stops guesses that come from everywhere', async () => {
    counting();
    mocks.verify.mockResolvedValue(false);
    const answers = [];
    for (let guess = 0; guess < 101; guess += 1) answers.push(await login('emma@example.com', `198.51.100.${guess}`));
    expect(answers.filter((answer) => !answer.ok && answer.error === 'rate_limited')).toHaveLength(1);
  });

  it('counts an IPv6 customer once, whatever address they pick in their network', async () => {
    counting();
    const answers = [];
    for (let i = 0; i < 101; i += 1) answers.push(await login(`dog${i}@example.com`, `2001:db8:1:2::${i.toString(16)}`));
    expect(answers.at(-1)).toMatchObject({ error: 'rate_limited' });
  });

  it('is not what a limiter that is down answers', async () => {
    mocks.limit.mockResolvedValue({ allowed: false, remaining: 0, retryAfterMs: 5_000, serviceUnavailable: true });
    expect(await login()).toEqual({ ok: false, error: 'unavailable' });
    expect(mocks.user).not.toHaveBeenCalled();
  });

  it('stops before the database, for each of the three', async () => {
    for (const blockedPrefix of ['login-ip:', 'login-failure:', 'login-inbox:']) {
      mocks.limit.mockImplementation(async (key: string) =>
        key.startsWith(blockedPrefix) ? { allowed: false, remaining: 0, retryAfterMs: 61_000 } : { allowed: true, remaining: 1, retryAfterMs: 0 });
      expect(await login()).toEqual({ ok: false, error: 'rate_limited', retryMinutes: 2 });
    }
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it('counts the aliases of one inbox together, and never stores the address', async () => {
    await login('emma+1@gmail.com');
    await login('em.ma+2@gmail.com');
    const keys = limitKeys().filter((key) => key.startsWith('login-failure:'));
    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).not.toContain('emma');
  });
});
