import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { constructMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'legal' });
  return constructMetadata({ title: t('privacyTitle'), locale, path: '/legal/privacy', noIndex: true });
}

// STAND-IN: the bug report window and the footer link to the product's policy.
export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('legal');

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 sm:px-6">
      <h1 className="font-display text-4xl font-bold text-slate-950 dark:text-white">{t('privacyTitle')}</h1>
      <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">{t('privacyText')}</p>
    </div>
  );
}
