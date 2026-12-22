import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CircleAlert, KeyRound } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { authSubmitClass } from '@/components/auth/field-class';
import { Link } from '@/i18n/navigation';
import { findPendingSignup } from '@/lib/signup';
import { ChoosePasswordForm } from './ChoosePasswordForm';

type Props = { params: Promise<{ locale: string; token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.choosePassword' });
  // The address of this page IS the key to the account: no search engine, and
  // nothing sent to the next site.
  return { title: t('title'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

// Opening the link writes nothing: the scanners of company mail servers open
// every link before their owner does. The password form creates the account.
export default async function VerifyEmailPage({ params }: Props) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const pending = await findPendingSignup(token);
  const t = await getTranslations('auth');

  if (pending) {
    return (
      <AuthShell
        pageLabel={t('choosePassword.pageLabel')}
        title={t('choosePassword.title')}
        description={t('choosePassword.subtitle')}
        icon={<KeyRound aria-hidden="true" className="h-8 w-8" />}
      >
        <ChoosePasswordForm email={pending.email} token={token} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      pageLabel={t('verifyEmail.pageLabel')}
      title={t('verifyEmail.expiredTitle')}
      description={t('verifyEmail.expiredMessage')}
      icon={<CircleAlert aria-hidden="true" className="h-8 w-8" />}
      backHref="/"
      backLabel={t('login.backToHome')}
    >
      <div className="space-y-4 text-center">
        <Link href="/register" className={authSubmitClass}>{t('verifyEmail.createNewAccount')}</Link>
        {/* The link of an account that exists already is a used link too. */}
        <Link href="/login" className="auth-inline-link inline-flex min-h-11 items-center text-sm font-semibold">{t('verifyEmail.loginButton')}</Link>
      </div>
    </AuthShell>
  );
}
