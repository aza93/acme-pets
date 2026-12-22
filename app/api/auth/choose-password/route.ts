import { NextRequest, NextResponse } from 'next/server';
import { guardPublicJson } from '@/lib/api/public-json';
import { logger } from '@/lib/logger';
import { RATE_LIMIT_PROFILES } from '@/lib/rate-limit';
import { ChoosePasswordSchema } from '@/lib/schemas';
import { activateSignup } from '@/lib/signup';

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guarded = await guardPublicJson(request, {
    rateLimitKeyPrefix: 'choose-password',
    rateLimitProfile: RATE_LIMIT_PROFILES.choosePassword,
    maxBytes: 2048,
    schema: ChoosePasswordSchema,
  });
  if (!guarded.ok) return guarded.response;

  try {
    const created = await activateSignup(guarded.data.token, guarded.data.password);
    return created
      ? NextResponse.json({ ok: true }, { status: 201 })
      : NextResponse.json({ error: 'Link expired or already used' }, { status: 410 });
  } catch (error) {
    logger.error('REGISTER:activate', 'Account creation failed', error instanceof Error ? error : undefined);
    return NextResponse.json({ error: 'Account creation failed' }, { status: 500 });
  }
}
