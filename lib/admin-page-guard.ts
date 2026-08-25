import { notFound } from 'next/navigation';
import { requireAdmin, type AdminSession } from '@/lib/admin';
import { prisma } from '@/lib/prisma';

/**
 * Page-level authorization for every server component under
 * app/admin/(app)/**.
 *
 * The group layout's redirect() is NOT a security boundary. App Router
 * renders the layout and the page IN PARALLEL, so a redirect() in the parent
 * layout does not stop a page's server component from running its Prisma
 * reads and flushing the result into the response body (full-document HTML
 * and the RSC flight payload alike). Every admin page must therefore assert
 * authorization ITSELF, as the first await in its component body, BEFORE any
 * data read.
 *
 * On refusal it calls notFound() — never redirect(). A redirect lets the page
 * keep rendering (that is the whole bug); notFound() throws immediately, so
 * no query below it ever runs and the response carries no admin data.
 *
 * Same two checks as withAdmin() for /api/admin/* (lib/admin.ts): admin
 * membership AND a verified 2FA secret. The session is returned for the pages
 * that need the admin identity. The (app) layout keeps its own redirect() so
 * a legitimate admin still lands on /admin/login or /admin/setup-2fa instead
 * of a bare 404.
 */
export async function requireAdminPage(): Promise<AdminSession> {
  const session = await requireAdmin();
  if (!session) notFound();

  const tfa = await prisma.twoFactorSecret.findUnique({
    where: { userId: session.user.id },
    select: { verifiedAt: true },
  });
  if (!tfa?.verifiedAt) notFound();

  return session;
}
