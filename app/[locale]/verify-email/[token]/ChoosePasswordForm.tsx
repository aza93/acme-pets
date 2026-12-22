'use client';

import { useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { announceAccountReady } from '@/components/auth/AccountReadyMessage';
import { EmailField } from '@/components/auth/EmailField';
import { authErrorClass } from '@/components/auth/field-class';
import { PasswordField } from '@/components/auth/PasswordField';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { SubmitButton } from '@/components/auth/SubmitButton';
import { signInWithPassword } from '@/lib/sign-in';
import { isPasswordTooLong, isPasswordValid } from '@/lib/validation';

export function ChoosePasswordForm({ email, token }: { email: string; token: string }) {
  const t = useTranslations('auth.choosePassword');
  const tRegister = useTranslations('auth.register');
  const tVerify = useTranslations('auth.verifyEmail');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Said while typing: the four rules below cannot say it.
  const problem = isPasswordTooLong(password) ? tRegister('passwordTooLong') : failure;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!isPasswordValid(password)) {
      setFailure(tRegister('passwordHelp'));
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const response = await fetch('/api/auth/choose-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      if (response.status === 201) {
        // The account exists whatever happens to this sign-in: at worst its
        // owner types the password they have just chosen. The button stays busy
        // until the next page is there.
        const opened = await signInWithPassword(email, password).then(({ ok }) => ok, () => false);
        announceAccountReady();
        window.location.replace(opened ? `/${locale}` : `/${locale}/login`);
        return;
      }
      setFailure(response.status === 410 ? tVerify('expiredMessage') : tCommon('genericError'));
    } catch {
      setFailure(tCommon('genericError'));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {/* Read-only, and there for password managers: they save the pair. */}
      <EmailField id="account-email" label={t('emailLabel')} value={email} autoComplete="username" />
      <PasswordField
        id="new-password"
        label={tRegister('passwordLabel')}
        placeholder={tRegister('passwordPlaceholder')}
        value={password}
        onChange={(value) => { setPassword(value); setFailure(null); }}
        invalid={Boolean(problem)}
        describedBy="password-rules"
        autoComplete="new-password"
      />
      <PasswordStrength id="password-rules" password={password} />
      <SubmitButton busy={busy} busyLabel={t('submitting')}>{t('submitButton')}</SubmitButton>
      {problem && <p role="alert" className={`text-center ${authErrorClass}`}>{problem}</p>}
    </form>
  );
}
