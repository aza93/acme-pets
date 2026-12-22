import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Check } from 'lucide-react';
import PricingScene from '@/components/illustrations/PricingScene';
import { JsonLd } from '@/components/JsonLd';
import { FaqList } from '@/components/marketing/FaqList';
import { Link } from '@/i18n/navigation';
import { TRIAL_DAYS } from '@/lib/pricing';
import { constructMetadata, generateFAQSchema } from '@/lib/seo';
import { PlanPicker } from './PlanPicker';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'seo' });
  return constructMetadata({
    title: t('pricing.title'),
    description: t('pricing.description', { days: TRIAL_DAYS }),
    locale,
    path: '/pricing',
  });
}

export default async function PricingPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'pricing' });
  const faq = (t.raw('faq.items') as unknown[]).map((_, index) => ({
    question: t(`faq.items.${index}.question`),
    answer: t(`faq.items.${index}.answer`, { days: TRIAL_DAYS }),
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:px-8">
      <JsonLd schema={generateFAQSchema(faq)} />
      <PricingScene label={t('heroIllustrationAlt')} className="mx-auto mb-6 h-auto w-full max-w-md" />
      <h1 className="text-center font-display text-4xl font-bold text-slate-950 dark:text-white">{t('title')}</h1>
      <p className="mx-auto mt-4 max-w-2xl text-center text-lg text-slate-600 dark:text-slate-300">{t('subtitle', { days: TRIAL_DAYS })}</p>

      <PlanPicker>
        <section className="flex min-w-0 flex-col rounded-3xl border border-slate-200 bg-white/70 p-5 dark:border-white/10 dark:bg-white/[0.03] sm:p-6">
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">{t('free.title')}</h2>
          <p className="mt-3 text-4xl font-bold text-slate-950 dark:text-white">{t('free.price')}</p>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t('free.priceNote', { days: TRIAL_DAYS })}</p>
          <ul className="my-5 space-y-2.5">
            {(t.raw('free.features') as string[]).map((feature) => (
              <li key={feature} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
          <Link href="/kibble-check" className="app-action-secondary mt-auto flex min-h-11 items-center justify-center text-center">{t('free.cta')}</Link>
        </section>
      </PlanPicker>
      <p className="mt-5 text-center text-xs leading-5 text-slate-500 dark:text-slate-400">{t('vetDisclaimer')}</p>

      <section className="mx-auto mt-12 max-w-3xl">
        <h2 className="text-2xl font-semibold text-slate-950 dark:text-white">{t('faq.title')}</h2>
        <FaqList items={faq} />
      </section>
    </div>
  );
}
