import { NextRequest, NextResponse } from 'next/server';
import type { z } from 'zod/v4';
import { rateLimitAddress } from '@/lib/ip';
import { checkRateLimitRedis, getClientIpFromRequest, rateLimitResponse } from '@/lib/rate-limit';
import { parseBody } from '@/lib/schemas';
import { SITE_URL } from '@/lib/site-url';

// The shared defensive preamble of every PUBLIC JSON endpoint. One home instead
// of one copy per route:
//
//   1. same-origin guard   → 403 (a mismatching Origin is a third-party page; a
//      MISSING one passes, because some clients omit it)
//   2. rate limit          → 429/503 via rateLimitResponse
//   3. Content-Type gate   → 415
//   4. size cap            → 413, on the DECLARED length first (cheap) and then
//      ON THE STREAM: a chunked request can omit Content-Length entirely and
//      would sail past a header-only check into an unbounded buffer
//   5. JSON parse          → 400
//   6. Zod validation      → 400
//
// What belongs to one endpoint (session, per-recipient limit…) stays in its route.

interface PublicJsonOptions<T> {
  rateLimitKeyPrefix: string;
  /** Who is counted. The network of the caller unless an endpoint knows better. */
  countBy?: string;
  rateLimitProfile: { maxAttempts: number; windowMs: number };
  maxBytes: number;
  schema: z.ZodType<T>;
}

type PublicJsonResult<T> =
  | { ok: true; data: T; ip: string }
  | { ok: false; response: NextResponse };

/** Null the moment the cap is crossed, without buffering more than cap + one chunk. */
async function readBodyCapped(request: NextRequest, maxBytes: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  }
}

function isAllowedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  if (origin === new URL(SITE_URL).origin) return true;
  // Dev only: a phone on the same Wi-Fi opens http://<mac-ip>:4610, so its
  // Origin is the LAN address. The page and the API still share that host.
  const ownHost = request.headers.get('host');
  return process.env.NODE_ENV !== 'production'
    && ownHost !== null
    && origin === `${request.nextUrl.protocol}//${ownHost}`;
}

export async function guardPublicJson<T>(request: NextRequest, options: PublicJsonOptions<T>): Promise<PublicJsonResult<T>> {
  const refuse = (status: number, error: string): PublicJsonResult<T> =>
    ({ ok: false, response: NextResponse.json({ error }, { status }) });

  if (!isAllowedOrigin(request)) return refuse(403, 'Origin not allowed');

  const ip = getClientIpFromRequest(request);
  const counted = options.countBy ?? rateLimitAddress(ip);
  const blocked = rateLimitResponse(await checkRateLimitRedis(`${options.rateLimitKeyPrefix}:${counted}`, options.rateLimitProfile));
  if (blocked) return { ok: false, response: blocked };

  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.includes('application/json')) return refuse(415, 'Only JSON is accepted');

  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (!Number.isFinite(declaredLength) || declaredLength > options.maxBytes) return refuse(413, 'Body too large');
  const raw = await readBodyCapped(request, options.maxBytes);
  if (raw === null) return refuse(413, 'Body too large');

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return refuse(400, 'Invalid JSON body');
  }

  const parsed = parseBody(options.schema, body);
  return parsed.success ? { ok: true, data: parsed.data, ip } : refuse(400, parsed.error);
}
