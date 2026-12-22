import { NextRequest, NextResponse } from 'next/server';
import { withAdmin } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { checkRateLimitRedis, rateLimitResponse, RATE_LIMIT_PROFILES } from '@/lib/rate-limit';

// Typeahead behind the admin user pickers (audit journal, bug reports): a few
// suggestions, never a listing. Deliberately UNFILTERED by the stats
// exclusions — these are support filters, and the team's own accounts are
// looked up more often than any other.
const SUGGESTION_COUNT = 8;

export const GET = withAdmin(async (request: NextRequest, session) => {
  const rl = await checkRateLimitRedis(
    `admin-user-search:${session.user.id}`,
    RATE_LIMIT_PROFILES.adminUserSearch,
  );
  const blocked = rateLimitResponse(rl);
  if (blocked) return blocked;

  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 100);

  const users = await prisma.user.findMany({
    where: q
      ? {
          OR: [
            { email: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
            { id: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {},
    // Empty query = the accounts most recently seen in the tool: the person
    // being searched for is almost always the one who just did something.
    orderBy: [{ lastSeenAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    take: SUGGESTION_COUNT,
    select: { id: true, email: true, name: true },
  });

  return NextResponse.json({ users });
});
