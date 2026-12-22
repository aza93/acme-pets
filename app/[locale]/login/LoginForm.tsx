'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { User } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { EmailField } from '@/components/auth/EmailField';
import { authErrorClass } from '@/components/auth/field-class';
import { PasswordField } from '@/components/auth/PasswordField';
import { SubmitButton } from '@/components/auth/SubmitButton';
import { Link } from '@/i18n/navigation';
import { rateLimitedMinutes } from '@/lib/login-errors';
import { signInWithPassword } from '@/lib/sign-in';
import { emailError } from '@/lib/validation';

export function LoginForm({ demo }: { demo: ReactNode }) {
  const t = useTranslations('auth.login');
  const tCommon = useTranslations('common');
  const tToast = useTranslations('toasts.login');
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (busy || emailError(email)) return;
    setBusy(true);
    setFailure(null);
    try {
      const { ok, error } = await signInWithPassword(email, password);
      if (ok) {
        // A full load, not a client navigation: every page must read the new session.
        window.location.replace(`/${locale}`);
        return;
      }
      const minutes = rateLimitedMinutes(error);
      if (minutes) setFailure(tCommon('rateLimitWithTime', { minutes }));
      // Anything but a refusal of the pair is an outage: never "wrong password".
      else setFailure(error === 'CredentialsSignin' ? tToast('invalidCredentials') : tCommon('genericError'));
    } catch {
      setFailure(tCommon('genericError'));
    }
    setBusy(false);
  }

  return (
    <AuthShell
      pageLabel={t('title')}
      title={t('welcomeBack')}
      description={t('subtitle')}
      icon={<User aria-hidden="true" className="h-8 w-8" />}
      backHref="/"
      backLabel={t('backToHome')}
      aside={demo}
      footer={(
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t('noAccount')}{' '}
          <Link href="/register" className="auth-inline-link font-semibold">{t('createAccount')}</Link>
        </p>
      )}
    >
      <form onSubmit={submit} noValidate className="space-y-6">
        <EmailField
          id="login-email"
          label={t('emailLabel')}
          placeholder={t('emailPlaceholder')}
          value={email}
          onChange={(value) => { setEmail(value); setFailure(null); }}
          error={submitted ? emailError(email) : null}
          invalid={Boolean(failure)}
        />
        <PasswordField
          id="login-password"
          label={t('passwordLabel')}
          placeholder={t('passwordPlaceholder')}
          value={password}
          onChange={(value) => { setPassword(value); setFailure(null); }}
          invalid={Boolean(failure)}
          describedBy={failure ? 'login-error' : undefined}
          autoComplete="current-password"
        />
        {/* Which of the two is wrong is never said. */}
        {failure && <p id="login-error" role="alert" className={authErrorClass}>{failure}</p>}
        <SubmitButton busy={busy} busyLabel={t('submitting')}>{t('submitButton')}</SubmitButton>
      </form>
    </AuthShell>
  );
}
