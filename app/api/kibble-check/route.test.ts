import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const limit = vi.hoisted(() => vi.fn());
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/rate-limit', async (original) => ({ ...(await original<typeof import('@/lib/rate-limit')>()), checkRateLimitRedis: limit }));

const { POST } = await import('./route');

const DOG = { species: 'dog', weightKg: 10, ageMonths: 48, neutered: true, activity: 'moderate', gramsPerDay: 150 };
async function post(body: unknown) {
  const response = await POST(new NextRequest('http://localhost:4610/api/kibble-check', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  return { status: response.status, retryAfter: response.headers.get('Retry-After'), body: await response.json() };
}

beforeEach(() => {
  limit.mockReset();
  limit.mockResolvedValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
});

describe('POST /api/kibble-check', () => {
  it('answers with the figures', async () => {
    expect(await post(DOG)).toMatchObject({ status: 200, body: { result: { recommendedGrams: 148, band: 'just' } } });
  });

  it('names the reason when the engine refuses the pet', async () => {
    expect(await post({ ...DOG, weightKg: 500 })).toMatchObject({ status: 422, body: { code: 'implausible_weight' } });
    expect(await post({ ...DOG, ageMonths: 1 })).toMatchObject({ status: 422, body: { code: 'too_young' } });
    expect(await post({ ...DOG, ageMonths: 6, expectedAdultWeightKg: 9 })).toMatchObject({ status: 422, body: { code: 'adult_weight_below_current' } });
  });

  it.each([{ species: 'bird' }, { weightKg: '10' }, { ageMonths: 4.5 }, { gramsPerDay: 0 }, { gramsPerDay: 2001 }, { species: 'cat', weightKg: 4, gramsPerDay: 501 }, { kcalPer100g: 100 }, { expectedAdultWeightKg: 101 }, { sickness: 'none' }])('refuses %o before the engine', async (change) => {
    expect(await post({ ...DOG, ...change })).toMatchObject({ status: 400, body: { code: 'invalid' } });
  });

  it('gives the form a code for each way of failing', async () => {
    limit.mockResolvedValue({ allowed: false, remaining: 0, retryAfterMs: 1_000 });
    expect(await post(DOG)).toEqual({ status: 429, retryAfter: '1', body: { code: 'rateLimit' } });
    limit.mockResolvedValue({ allowed: false, remaining: 0, retryAfterMs: 1_000, serviceUnavailable: true });
    expect(await post(DOG)).toMatchObject({ status: 503, body: { code: 'failed' } });
    limit.mockRejectedValue(new Error('unexpected'));
    expect(await post(DOG)).toMatchObject({ status: 500, body: { code: 'failed' } });
  });
});
