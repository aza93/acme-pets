import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PRODUCT_NAME } from '@/constants/brand';
import { APP_LOCALES, DEFAULT_APP_LOCALE, isAppLocale } from '@/lib/locales';
import { SITE_URL } from '@/lib/site-url';

/** The pages a search engine may show (lib/site-pages.test.ts keeps the list complete). */
export const INDEXED_PATHS = ['/', '/kibble-check', '/pricing'];

export function localizedUrl(locale: string, path: string): string {
  return `${SITE_URL}/${locale}${path === '/' ? '' : path}`;
}

/** The five versions of a page, and the one for everybody else. */
export function languageAlternates(path: string): Record<string, string> {
  return {
    ...Object.fromEntries(APP_LOCALES.map((code) => [code, localizedUrl(code, path)])),
    'x-default': localizedUrl(DEFAULT_APP_LOCALE, path),
  };
}

/** Title, description, canonical address and one hreflang per language. */
export function constructMetadata({ title, description, locale, path, noIndex = false }: {
  title: string;
  description?: string;
  locale: string;
  path: string;
  noIndex?: boolean;
}): Metadata {
  // /de/pricing: the layout answers 404, the tab must not say "Pricing".
  if (!isAppLocale(locale)) notFound();
  const canonical = localizedUrl(locale, path);
  return {
    title,
    description,
    openGraph: { title, description, url: canonical, siteName: PRODUCT_NAME, locale, type: 'website' },
    ...(noIndex
      ? { robots: { index: false, follow: false } }
      : { alternates: { canonical, languages: languageAlternates(path) } }),
  };
}

// JSON.stringify does NOT escape `</script>` or `<!--`: one of them in a
// translated text could break the page or open an injection. Replacing every
// `<` keeps the JSON valid and stops the HTML parser from closing the script.
export function serializeJsonLd(schema: object): string {
  return JSON.stringify(schema).replace(/</g, '\\u003c');
}

export function generateFAQSchema(faqs: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer },
    })),
  };
}
