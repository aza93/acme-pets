import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export async function NotFoundMessage({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'notFound' });
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center sm:py-28">
      <p aria-hidden="true" className="font-display text-7xl font-extrabold tracking-tight text-orange-600 dark:text-orange-300">404</p>
      <h1 className="mt-4 text-balance font-display text-3xl font-semibold tracking-tight text-slate-950 dark:text-white sm:text-4xl">{t('title')}</h1>
      <p className="mt-4 text-slate-600 dark:text-slate-300">{t('description')}</p>
      <Link href={`/${locale}`} className="app-action-primary mt-8">{t('backToHome')}</Link>
    </div>
  );
}
