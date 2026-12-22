import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isAppLocale } from '@/lib/locales';

// STAND-IN: the bug report window links to the product's privacy policy.
export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('demo');

  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-950">{t('privacyTitle')}</h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">{t('privacyText')}</p>
      <Link href={`/${locale}`} className="mt-6 inline-block text-sm font-medium text-orange-700 hover:underline">
        {t('back')}
      </Link>
    </main>
  );
}
