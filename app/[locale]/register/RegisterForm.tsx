'use client';

import { useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, ShieldCheck, UserPlus } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { EmailField } from '@/components/auth/EmailField';
import { authErrorClass } from '@/components/auth/field-class';
import { SubmitButton } from '@/components/auth/SubmitButton';
import { Link } from '@/i18n/navigation';
import type { PlanType } from '@/lib/generated/prisma/enums';
import { emailError, normalizeEmail } from '@/lib/validation';
import { CheckEmail } from './CheckEmail';

export function RegisterForm({ chosenPlan }: { chosenPlan: PlanType | null }) {
  const t = useTranslations('auth.register');
  const tPricing = useTranslations('pricing');
  const tCommon = useTranslations('common');
  const tLegal = useTranslations('legal');
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Kept in the page and never in its address: a URL ends up in logs and history.
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (busy || emailError(email)) return;
    setBusy(true);
    setFailure(null);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, locale, ...(chosenPlan ? { plan: chosenPlan } : {}) }),
      });
      if (response.ok) {
        setSentTo(normalizeEmail(email));
        return;
      }
      const { retryMinutes } = await response.json().catch(() => ({})) as { retryMinutes?: number };
      setFailure(retryMinutes ? tCommon('rateLimitWithTime', { minutes: retryMinutes }) : tCommon('genericError'));
    } catch {
      setFailure(tCommon('genericError'));
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setSentTo(null);
    requestAnimationFrame(() => document.getElementById('register-email')?.focus());
  }

  if (sentTo) return <CheckEmail email={sentTo} onStartOver={startOver} />;

  return (
    <AuthShell
      pageLabel={t('title')}
      title={t('startFree')}
      description={t('subtitle')}
      icon={<UserPlus aria-hidden="true" className="h-8 w-8" />}
      aside={chosenPlan ? (
        <div className="auth-support-card flex items-start gap-3 rounded-[20px] p-3.5">
          <ArrowRight aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-orange-600 dark:text-orange-300" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {t('selectedPlan', { plan: tPricing(`${chosenPlan}.title`) })}
          </p>
        </div>
      ) : undefined}
      footer={(
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t('hasAccount')}{' '}
          <Link href="/login" className="auth-inline-link font-semibold">{t('loginLink')}</Link>
        </p>
      )}
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        <p className="mx-auto flex w-fit items-center gap-1.5 rounded-full border border-emerald-300/60 bg-emerald-50 px-4 py-1.5 text-sm font-semibold text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {t('freeBadge')}
        </p>
        {/* The address and nothing else: the password is chosen from the link
            of the mail, once the mailbox is proven. */}
        <EmailField
          id="register-email"
          label={t('emailLabel')}
          placeholder={t('emailPlaceholder')}
          value={email}
          onChange={(value) => { setEmail(value); setFailure(null); }}
          onBlur={() => { if (email) setTouched(true); }}
          error={touched ? emailError(email) : null}
        />
        <SubmitButton busy={busy} busyLabel={t('submitting')}>{t('submitButton')}</SubmitButton>
        {failure && <p role="alert" className={`text-center ${authErrorClass}`}>{failure}</p>}
        <p className="text-center text-xs leading-5 text-slate-600 dark:text-slate-300">
          {t('addressUse')}{' '}
          <Link href="/legal/privacy" className="auth-inline-link font-semibold">{tLegal('privacyTitle')}</Link>
        </p>
      </form>
    </AuthShell>
  );
}
