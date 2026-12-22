import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Field } from '@/app/admin/_components/recordFormat';
import { Badge, PageHeader, Panel } from '@/app/admin/_components/ui';
import { formatAdminDate } from '@/lib/admin/format';
import { languageLabel, planLabel } from '@/lib/admin/user-labels';
import { requireAdminPage } from '@/lib/admin-page-guard';
import { prisma } from '@/lib/prisma';

// STAND-IN: the few lines the other screens link to. The product's page shows
// the whole account.
export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();

  const { id } = await params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      locale: true,
      createdAt: true,
      lastSeenAt: true,
      subscription: { select: { plan: true, status: true } },
      adminMembership: { select: { id: true } },
      statsExclusion: { select: { reason: true } },
      _count: { select: { bugReports: true } },
    },
  });
  if (!user) notFound();

  return (
    <>
      <PageHeader title={user.name ?? user.email} description={user.email} />
      <Panel className="p-5">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Field label="Language" value={languageLabel(user.locale)} />
          <Field label="Plan" value={planLabel(user.subscription?.plan, user.subscription?.status)} />
          <Field label="Signed up" value={formatAdminDate(user.createdAt)} />
          <Field label="Last seen" value={formatAdminDate(user.lastSeenAt)} />
          <Field
            label="Statistics"
            value={
              user.adminMembership || user.statsExclusion ? (
                <Badge tone="neutral">not counted: {user.adminMembership ? 'team' : (user.statsExclusion?.reason ?? 'marked')}</Badge>
              ) : (
                'counted'
              )
            }
          />
          <Field label="Bug reports" value={user._count.bugReports} />
        </div>
      </Panel>
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        <Link href={{ pathname: '/admin/audit-logs', query: { userId: user.id } }} className="text-orange-300 hover:text-orange-200">
          Audit log of this account
        </Link>
        <Link href={{ pathname: '/admin/bug-reports', query: { q: user.email } }} className="text-orange-300 hover:text-orange-200">
          Bug reports of this account
        </Link>
      </div>
    </>
  );
}
