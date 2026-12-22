import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AlreadySignedIn } from '@/components/auth/AlreadySignedIn';
import { DemoSignIn } from '@/components/auth/DemoSignIn';
import { getAuthSession, isDemoSignInEnabled } from '@/lib/auth';
import { constructMetadata } from '@/lib/seo';
import { LoginForm } from './LoginForm';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'seo' });
  return constructMetadata({ title: t('login.title'), locale, path: '/login', noIndex: true });
}

export default async function LoginPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await getAuthSession();
  if (session) return <AlreadySignedIn email={session.user.email} />;

  const t = await getTranslations('auth.login');
  const failureText = (await getTranslations('common'))('genericError');
  const demoButton = 'app-action-secondary flex min-h-11 w-full items-center justify-center text-center';

  return (
    <LoginForm
      demo={isDemoSignInEnabled() ? (
        <div className="auth-support-card rounded-[20px] p-4">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{t('demoTitle')}</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <DemoSignIn account="customer" href={`/${locale}`} failureText={failureText} className={demoButton}>{t('demoCustomer')}</DemoSignIn>
            <DemoSignIn account="admin" href="/admin/bug-reports" failureText={failureText} className={demoButton}>{t('demoAdmin')}</DemoSignIn>
          </div>
        </div>
      ) : null}
    />
  );
}
