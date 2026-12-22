import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CONTACT_EMAIL_FALLBACK } from '@/lib/constants';
import { RETENTION_DAYS } from '@/lib/retention';
import { constructMetadata } from '@/lib/seo';
import { VERIFICATION_LINK_DAYS } from '@/lib/signup-link';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'legal' });
  return constructMetadata({ title: t('privacyTitle'), description: t('intro'), locale, path: '/legal/privacy', noIndex: true });
}

const headingClass = 'font-display text-xl font-semibold text-slate-950 dark:text-white';

export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('legal');
  const email = process.env.CONTACT_EMAIL || CONTACT_EMAIL_FALLBACK;
  const { closedReport: closed, forgottenReport: forgotten } = RETENTION_DAYS;
  const kept = [
    { key: 'account', until: t('kept.account.until') },
    { key: 'signUp', until: t('kept.signUp.until', { days: VERIFICATION_LINK_DAYS }) },
    { key: 'report', until: t('kept.report.until', { closed, forgotten }) },
    { key: 'mails', until: t('kept.mails.until', { days: RETENTION_DAYS.sentMail }) },
    { key: 'signIns', until: t('kept.signIns.until', { days: RETENTION_DAYS.security }) },
    { key: 'trace', until: t('kept.trace.until', { years: RETENTION_DAYS.legalProof / 365 }) },
  ] as const;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 text-slate-600 dark:text-slate-300 sm:px-6">
      <h1 className="font-display text-4xl font-bold text-slate-950 dark:text-white">{t('privacyTitle')}</h1>
      <p className="mt-4 text-lg">{t('intro')}</p>
      <p className="mt-4 rounded-2xl border border-slate-200/80 bg-white/70 px-4 py-3 text-sm leading-6 dark:border-white/10 dark:bg-white/[0.03]">{t('demo')}</p>

      <dl className="mt-10 divide-y divide-slate-200/80 border-y border-slate-200/80 dark:divide-white/10 dark:border-white/10">
        {kept.map(({ key, until }) => (
          <div key={key} className="grid gap-1 py-5 sm:grid-cols-[1fr_12rem] sm:gap-x-8">
            <dt className="font-semibold text-slate-950 dark:text-white">{t(`kept.${key}.what`)}</dt>
            <dd className="text-sm font-semibold leading-6 text-orange-700 dark:text-orange-300 sm:row-span-2 sm:text-right">{until}</dd>
            <dd className="text-sm leading-6">{t(`kept.${key}.text`)}</dd>
          </div>
        ))}
      </dl>

      <h2 className={`mt-10 ${headingClass}`}>{t('cookies.title')}</h2>
      <p className="mt-2 leading-7">{t('cookies.text')}</p>
      <h2 className={`mt-8 ${headingClass}`}>{t('rights.title')}</h2>
      <p className="mt-2 leading-7">{t('rights.text', { email })}</p>
    </div>
  );
}
