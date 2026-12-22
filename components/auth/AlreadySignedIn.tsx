import { getTranslations } from 'next-intl/server';
import { User } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { authSubmitClass } from '@/components/auth/field-class';
import { SignOutButton } from '@/components/auth/SignOutButton';
import { Link } from '@/i18n/navigation';

/** In place of the sign-in and sign-up forms, for someone who has a session. */
export async function AlreadySignedIn({ email }: { email: string }) {
  const t = await getTranslations();
  return (
    <AuthShell
      pageLabel={t('auth.login.title')}
      title={t('auth.alreadySignedIn.title')}
      description={t('auth.alreadySignedIn.description', { email })}
      icon={<User aria-hidden="true" className="h-8 w-8" />}
    >
      <div className="space-y-3">
        <Link href="/" className={authSubmitClass}>{t('auth.login.backToHome')}</Link>
        <SignOutButton className="app-action-secondary min-h-11 w-full">{t('userMenu.logout')}</SignOutButton>
      </div>
    </AuthShell>
  );
}
