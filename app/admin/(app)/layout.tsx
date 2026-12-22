import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/admin';
import { AdminShell } from '@/app/admin/_components/AdminShell';
import { prisma } from '@/lib/prisma';

// Auth-gated layout. Wraps every authenticated admin page in the nav shell.
// The login page sits outside this route group and therefore bypasses the
// guard, avoiding a redirect loop.
//
// This redirect is a courtesy, not the lock: see lib/admin-page-guard.ts.
export default async function AdminAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAdmin();
  if (!session) {
    redirect('/admin/login');
  }

  // Not scoped by the statistics exclusion: this badge measures work to do.
  const unseenBugReportsCount = await prisma.bugReport.count({ where: { adminSeenAt: null } });

  return (
    <AdminShell adminEmail={session.user.email} unseenBugReportsCount={unseenBugReportsCount}>
      {children}
    </AdminShell>
  );
}
