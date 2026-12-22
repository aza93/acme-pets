import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ signup: vi.fn(), limit: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/signup', () => ({ requestSignup: mocks.signup }));
vi.mock('@/lib/logger', async (original) => ({ ...(await original<typeof import('@/lib/logger')>()), logger: { info: vi.fn(), warn: vi.fn(), error: mocks.error } }));
vi.mock('@/lib/rate-limit', async (original) => ({ ...(await original<typeof import('@/lib/rate-limit')>()), checkRateLimitRedis: mocks.limit }));

const { POST } = await import('./route');

const post = (body: unknown) => POST(new NextRequest('http://localhost:4610/api/auth/register', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
  body: JSON.stringify(body),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.limit.mockResolvedValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
});

describe('POST /api/auth/register', () => {
  it('normalises the address and defaults to a Premium trial in English', async () => {
    const response = await post({ email: ' Emma@Example.COM ' });
    expect([response.status, await response.json()]).toEqual([200, { ok: true }]);
    expect(mocks.signup).toHaveBeenCalledExactlyOnceWith({ email: 'emma@example.com', locale: 'en', plan: 'premium' });
  });

  it.each([{}, { email: 'x<emma@example.com>' }, { email: 'emma@example.com', plan: 'gold' }, { email: 'emma@example.com', locale: 'de' }])('refuses %o', async (body) => {
    expect((await post(body)).status).toBe(400);
    expect(mocks.signup).not.toHaveBeenCalled();
  });

  it('protects one mailbox from many senders', async () => {
    mocks.limit.mockImplementation(async (key: string) => key.startsWith('register-inbox:')
      ? { allowed: false, remaining: 0, retryAfterMs: 120_000 }
      : { allowed: true, remaining: 1, retryAfterMs: 0 });
    const response = await post({ email: 'emma+7@gmail.com' });
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ retryMinutes: 2 });
    expect(mocks.signup).not.toHaveBeenCalled();
    // The counter does not spell the address.
    expect(mocks.limit.mock.calls.map(([key]) => key)).toEqual(['register:203.0.113.7', expect.stringMatching(/^register-inbox:[0-9a-f]{32}$/)]);
  });

  it('counts the aliases of a company with its mailbox', async () => {
    for (const email of ['ann+1@acme.com', 'ann+2@acme.com']) await post({ email });
    const [, first, , second] = mocks.limit.mock.calls.map(([key]) => key);
    expect(second).toBe(first);
    // Two sign-ups all the same: they may be two accounts.
    expect(mocks.signup).toHaveBeenCalledTimes(2);
  });

  it('logs a failure without the whole address, and gives no detail', async () => {
    mocks.signup.mockRejectedValue(new Error('SMTP refused emma'));
    const response = await post({ email: 'emma@example.com' });
    expect([response.status, await response.json()]).toEqual([500, { error: 'Registration failed' }]);
    expect(mocks.error.mock.calls[0][1]).not.toContain('emma@example.com');
  });
});
