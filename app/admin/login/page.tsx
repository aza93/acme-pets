import { redirect } from 'next/navigation';
import { Panel } from '@/app/admin/_components/ui';
import { DemoSignIn } from '@/components/auth/DemoSignIn';
import { requireAdmin } from '@/lib/admin';
import { isDemoSignInEnabled } from '@/lib/auth';

// STAND-IN for the product's sign-in page (password, then a mandatory TOTP
// code). See lib/auth.ts.
export default async function AdminLoginPage() {
  if (await requireAdmin()) redirect('/admin/bug-reports');

  return (
    <main id="admin-main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <Panel className="p-6 sm:p-8">
        <h1 className="admin-page-title">Back office</h1>
        <p className="admin-page-description">The product asks for a password and a two-factor code here.</p>
        {isDemoSignInEnabled() && (
          <DemoSignIn account="admin" href="/admin/bug-reports" failureText="Sign-in failed. Is the database running?" className="admin-button mt-6 w-full bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-lg shadow-orange-500/20 hover:from-orange-400 hover:to-orange-500">
            Sign in as the demo admin
          </DemoSignIn>
        )}
      </Panel>
    </main>
  );
}
