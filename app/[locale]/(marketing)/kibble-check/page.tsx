import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { JsonLd } from '@/components/JsonLd';
import { FaqList } from '@/components/marketing/FaqList';
import { checkKibble } from '@/lib/kibble-check';
import { formatKibbleNumber } from '@/lib/kibble-check/presentation';
import { KIBBLE_DENSITY_UNCERTAINTY, STANDARD_KIBBLE_DENSITY } from '@/lib/kibble-check/types';
import { MIN_AGE_MONTHS } from '@/lib/ration/fediaf';
import { constructMetadata, generateFAQSchema } from '@/lib/seo';
import KibbleCheck from './KibbleCheck';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'kibbleCheck' });
  return constructMetadata({ title: t('meta.title'), description: t('meta.description'), locale, path: '/kibble-check' });
}

export default async function KibbleCheckPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'kibbleCheck' });

  // The figures of the article below are computed, never typed: they cannot
  // drift from what the form answers.
  const common = { activity: 'moderate', gramsPerDay: 1, kcalPer100g: STANDARD_KIBBLE_DENSITY } as const;
  const dog10 = checkKibble({ ...common, species: 'dog', weightKg: 10, ageMonths: 48, neutered: true });
  const dog20 = checkKibble({ ...common, species: 'dog', weightKg: 20, ageMonths: 48, neutered: true });
  const cat4 = checkKibble({ ...common, species: 'cat', weightKg: 4, ageMonths: 48, neutered: true });
  const puppy = checkKibble({ ...common, species: 'dog', weightKg: 10, ageMonths: 4, expectedAdultWeightKg: 25, neutered: false });
  const format = (value: number) => formatKibbleNumber(value, locale);
  const values = {
    kcal10: format(dog10.needKcal), grams10: format(dog10.recommendedGrams),
    kcal20: format(dog20.needKcal), grams20: format(dog20.recommendedGrams),
    catKcal: format(cat4.needKcal), catGrams: format(cat4.recommendedGrams),
    puppyKcal: format(puppy.needKcal), puppyGrams: format(puppy.recommendedGrams),
    density: STANDARD_KIBBLE_DENSITY, uncertainty: KIBBLE_DENSITY_UNCERTAINTY * 100,
  };
  const faqs = [1, 2, 3, 4, 5].map((index) => ({
    question: t(`seo.faq${index}q`),
    answer: t(`seo.faq${index}a`, values),
  }));

  return (
    <div className="-mt-24 min-h-screen bg-orange-50 pt-24 dark:bg-slate-950">
      <JsonLd schema={generateFAQSchema(faqs)} />
      <KibbleCheck minAgeMonths={MIN_AGE_MONTHS} />
      <section aria-labelledby="kibble-seo-title" className="mx-auto max-w-2xl px-4 pb-16 text-sm leading-7 text-slate-700 dark:text-slate-300">
        <h2 id="kibble-seo-title" className="font-display text-xl font-semibold text-slate-950 dark:text-white">{t('seo.title')}</h2>
        <p className="mt-3">{t('seo.answer', values)}</p>
        <h2 className="mt-8 font-display text-xl font-semibold text-slate-950 dark:text-white">{t('seo.faqTitle')}</h2>
        <FaqList items={faqs} />
      </section>
    </div>
  );
}
