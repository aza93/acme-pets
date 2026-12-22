import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { z } from 'zod/v4';

const limit = vi.hoisted(() => vi.fn());
vi.mock('@/lib/rate-limit', async (original) => ({ ...(await original<typeof import('@/lib/rate-limit')>()), checkRateLimitRedis: limit }));

const { guardPublicJson } = await import('./public-json');

const PROFILE = { maxAttempts: 2, windowMs: 60_000 };

function call(body: BodyInit, headers: Record<string, string> = {}, url = 'http://localhost:4610/api/thing', countBy?: string) {
  // `duplex` is required by Node for a streamed body.
  const init = { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...headers }, body, duplex: 'half' };
  return guardPublicJson(new NextRequest(url, init as ConstructorParameters<typeof NextRequest>[1]), {
    rateLimitKeyPrefix: 'thing', countBy, rateLimitProfile: PROFILE, maxBytes: 20, schema: z.object({ n: z.number(), text: z.string().optional() }),
  });
}
const status = async (result: ReturnType<typeof call>) => {
  const answer = await result;
  return answer.ok ? 200 : answer.response.status;
};

beforeEach(() => {
  limit.mockReset();
  limit.mockResolvedValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
});
afterEach(() => vi.unstubAllEnvs());

describe('guardPublicJson', () => {
  it('hands over the checked body and the address of the caller', async () => {
    expect(await call('{"n":1}')).toEqual({ ok: true, data: { n: 1 }, ip: '203.0.113.7' });
    expect(limit).toHaveBeenCalledExactlyOnceWith('thing:203.0.113.7', PROFILE);
  });

  it('counts a network, or whoever the endpoint names', async () => {
    await call('{"n":1}', { 'x-forwarded-for': '2001:db8:1:2::7' });
    await call('{"n":1}', { 'x-forwarded-for': '2001:db8:1:2:ffff::8' });
    await call('{"n":1}', {}, undefined, 'user:user-1');
    expect(limit.mock.calls.map(([key]) => key)).toEqual(['thing:2001:db8:1:2::/64', 'thing:2001:db8:1:2::/64', 'thing:user:user-1']);
  });

  it('refuses what is not JSON, not valid, or not the right shape', async () => {
    expect(await status(call('{"n":1}', { 'content-type': 'text/plain' }))).toBe(415);
    expect(await status(call('{"n":'))).toBe(400);
    expect(await status(call('{"n":"1"}'))).toBe(400);
    expect(await status(call(''))).toBe(400);
  });

  it('counts bytes on the stream when no length is declared', async () => {
    const chunked = (text: string) => new ReadableStream({
      start(controller) {
        for (const byte of new TextEncoder().encode(text)) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    });
    // Exactly the 20 bytes allowed, with a letter cut in two on the way.
    expect(await call(chunked('{"n":10,"text":"é"}'))).toMatchObject({ ok: true, data: { n: 10, text: 'é' } });
    expect(await status(call(chunked(`{"n":1${' '.repeat(14)}}`)))).toBe(413);
    // 12 characters more, but 24 bytes.
    expect(await status(call(chunked(`{"é${'é'.repeat(11)}":1}`)))).toBe(413);
  });

  it('believes a declared length only to refuse', async () => {
    expect(await status(call('{"n":1}', { 'content-length': '21' }))).toBe(413);
    expect(await status(call('{"n":1}', { 'content-length': 'many' }))).toBe(413);
    expect(await status(call(`{"n":1${' '.repeat(20)}}`, { 'content-length': '5' }))).toBe(413);
  });

  it('turns another site away before anything is counted', async () => {
    expect(await status(call('{"n":1}', { origin: 'https://evil.example' }))).toBe(403);
    expect(await status(call('{"n":1}', { origin: 'null' }))).toBe(403);
    expect(limit).not.toHaveBeenCalled();
    expect(await status(call('{"n":1}', { origin: 'http://localhost:4610' }))).toBe(200);
  });

  it('lets a phone of the same network in during development only', async () => {
    const fromPhone = () => status(call('{"n":1}', { origin: 'http://192.168.1.20:4610', host: '192.168.1.20:4610' }, 'http://192.168.1.20:4610/api/thing'));
    expect(await fromPhone()).toBe(200);
    vi.stubEnv('NODE_ENV', 'production');
    expect(await fromPhone()).toBe(403);
  });

  it('tells a limit from a limiter that is down', async () => {
    limit.mockResolvedValue({ allowed: false, remaining: 0, retryAfterMs: 1_000 });
    expect(await status(call('{"n":1}'))).toBe(429);
    limit.mockResolvedValue({ allowed: false, remaining: 0, retryAfterMs: 1_000, serviceUnavailable: true });
    expect(await status(call('{"n":1}'))).toBe(503);
  });
});
