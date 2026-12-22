import { NextRequest, NextResponse } from 'next/server';
import { guardPublicJson } from '@/lib/api/public-json';
import { mailboxHash } from '@/lib/inbox-key';
import { logger, maskEmail } from '@/lib/logger';
import { checkRateLimitRedis, RATE_LIMIT_PROFILES, rateLimitResponse } from '@/lib/rate-limit';
import { RegisterSchema } from '@/lib/schemas';
import { requestSignup } from '@/lib/signup';

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guarded = await guardPublicJson(request, {
    rateLimitKeyPrefix: 'register',
    rateLimitProfile: RATE_LIMIT_PROFILES.register,
    maxBytes: 2048,
    schema: RegisterSchema,
  });
  if (!guarded.ok) return guarded.response;
  const { email } = guarded.data;

  // The limit per network is sized for a mobile carrier shared by thousands
  // of phones: alone, it does not stop someone from flooding ONE mailbox.
  const blocked = rateLimitResponse(await checkRateLimitRedis(`register-inbox:${mailboxHash(email)}`, RATE_LIMIT_PROFILES.registerInbox));
  if (blocked) return blocked;

  try {
    await requestSignup(guarded.data);
  } catch (error) {
    logger.error('REGISTER', `Sign-up failed - email: ${maskEmail(email)}`, error instanceof Error ? error : undefined);
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 });
  }
  // The same answer for a free address, a pending one and a customer's.
  return NextResponse.json({ ok: true });
}
