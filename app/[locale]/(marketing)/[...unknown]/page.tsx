import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PRODUCT_NAME } from '@/constants/brand';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'notFound' });
  return { title: `${t('title')} | ${PRODUCT_NAME}` };
}

/**
 * Any address the site does not know. Without this route Next answers with a
 * bare page in English; from here, the 404 keeps the header and the language.
 */
export default async function UnknownPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  notFound();
}
