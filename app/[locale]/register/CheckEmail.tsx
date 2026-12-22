'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Mail, MailCheck } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { Link } from '@/i18n/navigation';

/** The same screen whatever the address: it never says whether an account exists. */
export function CheckEmail({ email, onStartOver }: { email: string; onStartOver: () => void }) {
  const t = useTranslations('auth.checkEmail');
  const at = email.lastIndexOf('@');
  // The form that had the focus is gone: a keyboard or a screen reader goes on
  // from the new title, not from the top of the page.
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus(), []);

  return (
    <AuthShell
      pageLabel={t('title')}
      title={t('title')}
      titleRef={titleRef}
      description={t('subtitle')}
      icon={<MailCheck aria-hidden="true" className="h-8 w-8" />}
      backHref="/"
      backLabel={t('backToHome')}
      aside={(
        <div className="auth-support-card rounded-[24px] p-5">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{t('nextStepsTitle')}</p>
          <ol className="mt-4 space-y-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
            {[t('step1'), t('step2')].map((step, index) => (
              <li key={step} className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-100 text-xs font-semibold text-orange-700 dark:bg-orange-900/30 dark:text-orange-200">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      footer={(
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t('alreadyVerified')}{' '}
          <Link href="/login" className="auth-inline-link font-semibold">{t('loginLink')}</Link>
        </p>
      )}
    >
      <div className="space-y-6">
        <div className="auth-support-card flex items-start gap-4 rounded-[28px] p-6" role="status">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-300">
            <Mail aria-hidden="true" className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">{t('emailSentTo')}</p>
            {/* An address too long for the line breaks before its "@" first. */}
            <p className="mt-2 break-words text-base font-semibold text-slate-900 dark:text-white">{email.slice(0, at)}<wbr />{email.slice(at)}</p>
          </div>
        </div>

        <div className="rounded-[28px] border border-slate-200/70 bg-white/55 p-6 text-sm leading-6 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white">{t('didntReceive')}</p>
          <p className="mt-2">{t('spamHint')}</p>
          <p className="mt-2">
            {t('wrongEmail')}{' '}
            <button type="button" onClick={onStartOver} className="auth-inline-link font-semibold">{t('editEmailLink')}</button>
          </p>
        </div>
      </div>
    </AuthShell>
  );
}
