import { prisma } from '@/lib/prisma';

// THE single definition of "who counts" in the admin statistics.
//
// An account is COUNTED unless it carries one of two markers:
//   - an AdminMembership row (the ops team — never a customer signal), or
//   - a StatsExclusion row (explicitly marked: family, friendly testers).
// Both are honoured together so revoking admin rights cannot silently push
// someone's test data back into the KPIs.
//
// Every admin surface that displays a NUMBER must go through this module.
// Management surfaces (the bug list, the audit trail, the notification badge)
// deliberately do NOT filter: they measure workload or serve support, not the
// market. That distinction is the whole reason this file exports predicates
// instead of patching Prisma globally.

// Rows of `User` that count. Spread into a where: `{ ...inPeriod, ...COUNTED_USER }`.
export const COUNTED_USER = {
  adminMembership: { is: null },
  statsExclusion: { is: null },
} as const;

// The mirror of COUNTED_USER, for `NOT`-style composition on nullable
// relations. NOT `as const`: the readonly tuple it would produce for `OR`
// fails Prisma's `Exact<>` check on the generated where inputs.
const EXCLUDED_USER = {
  OR: [{ adminMembership: { isNot: null } }, { statsExclusion: { isNot: null } }],
};

// Tables whose `user` relation is OPTIONAL. A row without an account must KEEP
// counting: `{ user: { is: COUNTED_USER } }` would drop it, because a null
// relation matches no `is`. Hence the double negative.
export const COUNTED_VIA_OPTIONAL_USER = { NOT: { user: { is: EXCLUDED_USER } } };

/** Ids of every account the statistics leave out, to badge rows in a list. */
export async function excludedUserIds(): Promise<string[]> {
  const rows = await prisma.user.findMany({ where: EXCLUDED_USER, select: { id: true } });
  return rows.map((row) => row.id);
}
