import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn(), check: vi.fn(), audit: vi.fn(), presence: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock('@/lib/login', () => ({ checkCredentials: mocks.check }));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/account-presence', () => ({ touchAccountPresence: mocks.presence }));
vi.mock('@/lib/logger', () => ({ logger: { error: mocks.error } }));

type Authorize = (credentials: Record<string, string>, request: { headers: Record<string, string> }) => Promise<{ id: string } | null>;

/** The providers are listed when the module loads, from the environment. */
async function load(demo?: string) {
  vi.resetModules();
  vi.stubEnv('DEMO_SIGN_IN', demo);
  const { authOptions } = await import('./auth');
  const provider = (id: string) => authOptions.providers.find((entry) => (entry.options?.id ?? entry.id) === id);
  const authorize = (id: string, credentials: Record<string, string>, headers = {}) =>
    (provider(id)!.options as unknown as { authorize: Authorize }).authorize(credentials, { headers });
  return { authOptions, provider, authorize };
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe('e-mail and password', () => {
  it('passes the address of the caller on, and gives back an id only', async () => {
    mocks.check.mockResolvedValue({ ok: true, userId: 'user-1' });
    const { authorize } = await load();
    expect(await authorize('credentials', { email: 'emma@example.com', password: 'x' }, { 'x-forwarded-for': '203.0.113.7' })).toEqual({ id: 'user-1' });
    expect(mocks.check).toHaveBeenCalledExactlyOnceWith({ email: 'emma@example.com', password: 'x', ip: '203.0.113.7' });
  });

  it('says how long to wait after too many attempts, and nothing else', async () => {
    const { authorize } = await load();
    mocks.check.mockResolvedValue({ ok: false, error: 'rate_limited', retryMinutes: 12 });
    await expect(authorize('credentials', { email: 'a', password: 'b' })).rejects.toThrow(/^RATE_LIMITED:12$/);
    mocks.check.mockResolvedValue({ ok: false, error: 'invalid' });
    expect(await authorize('credentials', { email: 'a', password: 'b' })).toBeNull();
    mocks.check.mockClear();
    expect(await authorize('credentials', { email: 'a', password: '' })).toBeNull();
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it('never shows the browser what broke: the message ends up in an address', async () => {
    const { authorize } = await load('true');
    const outage = new Error("Can't reach database server at `db.internal:5432`");
    mocks.check.mockRejectedValue(outage);
    mocks.user.mockRejectedValue(outage);
    await expect(authorize('credentials', { email: 'a', password: 'b' })).rejects.toThrow(/^UNAVAILABLE$/);
    await expect(authorize('demo', { account: 'admin' })).rejects.toThrow(/^UNAVAILABLE$/);
    expect(mocks.error.mock.calls.map(([, , error]) => error)).toEqual([outage, outage]);
    // Same word when nothing broke but nothing could be checked.
    mocks.check.mockResolvedValue({ ok: false, error: 'unavailable' });
    await expect(authorize('credentials', { email: 'a', password: 'b' })).rejects.toThrow(/^UNAVAILABLE$/);
  });
});

describe('the demo accounts', () => {
  it('do not exist unless the environment asks for them', async () => {
    for (const value of [undefined, '', 'false', '1']) expect((await load(value)).provider('demo')).toBeUndefined();
    expect((await load('true')).provider('demo')).toBeDefined();
  });

  it('are two fixed accounts, whatever the browser sends', async () => {
    const { authorize } = await load('true');
    await authorize('demo', { account: 'admin' });
    await authorize('demo', { account: 'customer', email: 'hugo.martin@example.com' });
    await authorize('demo', { account: 'hugo.martin@example.com' });
    expect(mocks.user.mock.calls.map(([query]) => query.where.email)).toEqual(['admin@example.com', 'emma.clarke@example.com', 'emma.clarke@example.com']);
  });
});

describe('the session', () => {
  const session = { expires: '2027-01-01', user: { id: '', email: '', name: null } };
  const read = async (token: object) => (await load()).authOptions.callbacks!.session!({ session, token } as never);

  it('reads the account each time, and notes that it was seen', async () => {
    const user = { id: 'user-1', email: 'emma@example.com', name: 'Emma' };
    const lastSeenAt = new Date('2026-12-22T10:00:00Z');
    mocks.user.mockResolvedValue({ ...user, lastSeenAt });
    expect(await read({ sub: 'user-1' })).toEqual({ expires: '2027-01-01', user });
    expect(mocks.presence).toHaveBeenCalledExactlyOnceWith('user-1', lastSeenAt);
  });

  it('is empty once the account is gone, which NextAuth reads as signed out', async () => {
    mocks.user.mockResolvedValue(null);
    expect(await read({ sub: 'user-1' })).toEqual({});
    expect(await read({})).toEqual({});
    expect(mocks.presence).not.toHaveBeenCalled();
  });

  it('survives a database that does not answer: an error thrown here would erase the cookie', async () => {
    mocks.user.mockRejectedValue(new Error('Database is down'));
    expect(await read({ sub: 'user-1' })).toEqual({});
    expect(mocks.error).toHaveBeenCalledOnce();
  });
});

it('every sign-in leaves a trace, with the way it was made', async () => {
  const { authOptions } = await load();
  await authOptions.events!.signIn!({ user: { id: 'user-1' }, account: { provider: 'demo' } } as never);
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith({ userId: 'user-1', action: 'account.logged_in', metadata: { provider: 'demo' } });
});
