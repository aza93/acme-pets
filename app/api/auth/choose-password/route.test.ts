import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ activate: vi.fn(), limit: vi.fn() }));

vi.mock('@/lib/signup', () => ({ activateSignup: mocks.activate }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/rate-limit', async (original) => ({ ...(await original<typeof import('@/lib/rate-limit')>()), checkRateLimitRedis: mocks.limit }));

const { POST } = await import('./route');

const post = (body: unknown) => POST(new NextRequest('http://localhost:4610/api/auth/choose-password', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.limit.mockResolvedValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
});

describe('POST /api/auth/choose-password', () => {
  it('creates the account of the link', async () => {
    mocks.activate.mockResolvedValue(true);
    const response = await post({ token: 'abc', password: 'Correct-Horse-9' });
    expect([response.status, await response.json()]).toEqual([201, { ok: true }]);
    expect(mocks.activate).toHaveBeenCalledExactlyOnceWith('abc', 'Correct-Horse-9');
  });

  it('says that a link is gone', async () => {
    mocks.activate.mockResolvedValue(false);
    expect((await post({ token: 'abc', password: 'Correct-Horse-9' })).status).toBe(410);
  });

  it.each(['weak', `Aa1${'x'.repeat(70)}`])('checks the password again: %s', async (password) => {
    expect((await post({ token: 'abc', password })).status).toBe(400);
    expect(mocks.activate).not.toHaveBeenCalled();
  });

  it('hides why it failed', async () => {
    mocks.activate.mockRejectedValue(new Error('Database is down'));
    const response = await post({ token: 'abc', password: 'Correct-Horse-9' });
    expect([response.status, await response.json()]).toEqual([500, { error: 'Account creation failed' }]);
  });
});
