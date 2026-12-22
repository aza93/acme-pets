import { redirect } from 'next/navigation';
import { signInAsAdmin } from '@/app/demo-actions';
import { Button, Panel } from '@/app/admin/_components/ui';
import { requireAdmin } from '@/lib/admin';

// STAND-IN for the product's sign-in page (password, then a mandatory TOTP
// code). See lib/auth.ts.
export default async function AdminLoginPage() {
  if (await requireAdmin()) redirect('/admin/bug-reports');

  return (
    <main id="admin-main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <Panel className="p-6 sm:p-8">
        <h1 className="admin-page-title">Back office</h1>
        <p className="admin-page-description">
          Demo sign-in. The product asks for a password and a two-factor code here.
        </p>
        <form action={signInAsAdmin} className="mt-6">
          <Button type="submit" variant="primary" className="w-full">
            Sign in as the demo admin
          </Button>
        </form>
      </Panel>
    </main>
  );
}
