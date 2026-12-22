import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod/v4';
import { getAuthSession } from '@/lib/auth';
import { APP_LOCALES } from '@/lib/locales';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { parseBody } from '@/lib/schemas';

const LocaleSchema = z.object({ locale: z.enum(APP_LOCALES) });

/** The language of the account decides the language of its e-mails. */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = parseBody(LocaleSchema, await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    await prisma.user.update({ where: { id: session.user.id }, data: { locale: parsed.data.locale } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    logger.error('API:user:locale', 'Language not saved', error instanceof Error ? error : undefined);
    return NextResponse.json({ error: 'Language not saved' }, { status: 500 });
  }
}
