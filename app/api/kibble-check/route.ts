import { NextRequest, NextResponse } from 'next/server';
import { guardPublicJson } from '@/lib/api/public-json';
import { checkKibble } from '@/lib/kibble-check';
import { KibbleCheckSchema } from '@/lib/kibble-check/request';
import { logger } from '@/lib/logger';
import { RATE_LIMIT_PROFILES } from '@/lib/rate-limit';
import { RationRefusalError } from '@/lib/ration/types';

// Every answer that is not a result carries a `code`: the form owns the words.
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const guarded = await guardPublicJson(request, {
      rateLimitKeyPrefix: 'kibble-check',
      rateLimitProfile: RATE_LIMIT_PROFILES.kibbleCheck,
      maxBytes: 4096,
      schema: KibbleCheckSchema,
    });
    if (!guarded.ok) {
      const { status, headers } = guarded.response;
      return NextResponse.json({ code: status === 429 ? 'rateLimit' : status >= 500 ? 'failed' : 'invalid' }, { status, headers });
    }
    return NextResponse.json({ result: checkKibble(guarded.data) });
  } catch (error) {
    if (error instanceof RationRefusalError) {
      return NextResponse.json({ code: error.code }, { status: 422 });
    }
    logger.error('API:kibble-check', 'Kibble check failed', error instanceof Error ? error : undefined);
    return NextResponse.json({ code: 'failed' }, { status: 500 });
  }
}
