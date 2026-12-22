import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  up: true,
  // The counter and the seconds it has left; -1 = no expiry, as Redis says it.
  counters: new Map<string, { count: number; ttl: number }>(),
  incr: vi.fn(),
  sentry: vi.fn(),
}));

vi.mock('@/lib/redis', () => ({
  isRedisAvailable: () => mocks.up,
  redis: {
    set: async (key: string, value: string, { ex }: { ex: number }) => {
      if (mocks.counters.has(key)) return null;
      mocks.counters.set(key, { count: Number(value), ttl: ex });
      return 'OK';
    },
    incr: mocks.incr,
    ttl: async (key: string) => mocks.counters.get(key)!.ttl,
    expire: async (key: string, ttl: number) => {
      mocks.counters.get(key)!.ttl = ttl;
      return 1;
    },
  },
}));
vi.mock('@/lib/logger', async (original) => ({
  ...(await original<typeof import('@/lib/logger')>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@sentry/nextjs', () => ({ captureException: mocks.sentry }));

const { checkRateLimitRedis, rateLimitResponse } = await import('./rate-limit');

const THREE_PER_MINUTE = { maxAttempts: 3, windowMs: 60_000 };
const attempt = (key: string) => checkRateLimitRedis(key, THREE_PER_MINUTE);

beforeEach(() => {
  mocks.sentry.mockClear();
  mocks.up = true;
  mocks.counters.clear();
  mocks.incr.mockImplementation(async (key: string) => (mocks.counters.get(key)!.count += 1));
  vi.stubEnv('NODE_ENV', 'production');
});
afterEach(() => vi.unstubAllEnvs());

describe('the limiter', () => {
  it('lets three attempts through and refuses the fourth, for each key', async () => {
    const answers = [await attempt('a'), await attempt('a'), await attempt('a'), await attempt('a')];
    expect(answers.map(({ allowed, remaining }) => [allowed, remaining])).toEqual([[true, 2], [true, 1], [true, 0], [false, 0]]);
    expect((await attempt('b')).allowed).toBe(true);
  });

  it('says how long to wait: what is left of the window, not a new one', async () => {
    mocks.counters.set('ratelimit:a', { count: 3, ttl: 12 });
    const response = rateLimitResponse(await attempt('a'))!;
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('12');
    expect(await response.json()).toMatchObject({ errorCode: 'RATE_LIMITED', retryMinutes: 1 });
  });

  it('gives an expiry back to a counter that lost it', async () => {
    mocks.counters.set('ratelimit:a', { count: 1, ttl: -1 });
    await attempt('a');
    expect(mocks.counters.get('ratelimit:a')!.ttl).toBe(60);
  });
});

describe('when Redis is down', () => {
  it.each([
    ['not connected', () => { mocks.up = false; }],
    ['lost in the middle of a call', () => {
      mocks.counters.set('ratelimit:a', { count: 1, ttl: 60 });
      mocks.incr.mockRejectedValue(new Error('connection reset'));
    }],
  ])('refuses in production, as an outage and not as an abuse: %s', async (_, breakRedis) => {
    breakRedis();
    const response = rateLimitResponse(await attempt('a'))!;
    expect(response.status).toBe(503);
  });

  it('raises one alert, without the visitor’s address', async () => {
    mocks.up = false;
    vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000 });
    await attempt('bug-report:public:203.0.113.42');
    await attempt('bug-report:public:203.0.113.43');
    vi.useRealTimers();
    expect(mocks.sentry).toHaveBeenCalledOnce();
    expect(mocks.sentry.mock.calls[0][1].extra).toEqual({ sample_key: 'bug-report:public:[redacted-ip]' });
  });

  it('still counts on a developer’s machine', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    mocks.up = false;
    const answers = [await attempt('dev'), await attempt('dev'), await attempt('dev'), await attempt('dev')];
    expect(answers.map(({ allowed }) => allowed)).toEqual([true, true, true, false]);
  });
});
