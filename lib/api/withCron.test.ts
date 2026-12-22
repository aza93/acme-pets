import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ alarm: vi.fn(), afterTasks: [] as Array<() => unknown> }));

vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (task: () => unknown) => mocks.afterTasks.push(task),
}));
vi.mock('@/lib/channel-alarm', () => ({ reportChannelDisabled: mocks.alarm }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));

const { verifyCronSecret } = await import('./withCron');

const call = (authorization?: string) =>
  verifyCronSecret(new NextRequest('http://localhost:4610/api/crons/keepalive', { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.afterTasks.length = 0;
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('CRON_SECRET', 'the-secret');
});
afterEach(() => vi.unstubAllEnvs());

it('lets the scheduler in', () => {
  expect(call('Bearer the-secret')).toBeNull();
});

it.each([undefined, 'the-secret', 'Bearer the-secre', 'Bearer the-secret2', 'Bearer '])('refuses %j', (authorization) => {
  expect(call(authorization)?.status).toBe(401);
});

describe('when the secret is missing', () => {
  beforeEach(() => vi.stubEnv('CRON_SECRET', ''));

  it('refuses every job in production, and the alert outlives the answer', async () => {
    expect(call('Bearer ')?.status).toBe(503);
    expect(mocks.alarm).not.toHaveBeenCalled();
    for (const task of mocks.afterTasks) await task();
    expect(mocks.alarm).toHaveBeenCalledExactlyOnceWith('CRON', 'missing_secret', expect.any(String));
  });

  it('lets a developer run a job', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(call()).toBeNull();
  });
});
