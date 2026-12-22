import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import HomeHero from '@/app/[locale]/_components/HomeHero';
import HomeSections from '@/app/[locale]/_components/HomeSections';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { JsonLd } from '@/components/JsonLd';
import { formatPriceCents } from '@/lib/formatters';
import { PRICING, TRIAL_DAYS } from '@/lib/pricing';
import { constructMetadata, generateFAQSchema } from '@/lib/seo';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'seo' });
  return constructMetadata({
    title: t('home.title'),
    description: t('home.description', { days: TRIAL_DAYS }),
    locale,
    path: '/',
  });
}

export default async function Home({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'home' });

  // The same answers feed the page and the structured data. The prices come
  // from lib/pricing, never from the texts.
  const values = {
    days: String(TRIAL_DAYS),
    essentialMonthly: formatPriceCents(PRICING.essential.monthly, locale),
    essentialYearly: formatPriceCents(PRICING.essential.yearly, locale),
    monthly: formatPriceCents(PRICING.premium.monthly, locale),
    yearly: formatPriceCents(PRICING.premium.yearly, locale),
  };
  const faq = (t.raw('securityFaq.items') as { q: string; a: string }[]).map((item, index) => ({
    question: item.q,
    answer: t(`securityFaq.items.${index}.a`, values),
  }));

  return (
    <>
      <div className="marketing-background min-h-screen">
        <Header />
        <main id="main-content">
          <HomeHero />
          <HomeSections faq={faq} />
        </main>
        <Footer />
      </div>
      <JsonLd schema={generateFAQSchema(faq)} />
    </>
  );
}
