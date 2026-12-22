import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Toaster } from 'sonner';
import { fontVariables } from '@/app/fonts';
import { Providers } from '@/app/providers';
import { AccountReadyMessage } from '@/components/auth/AccountReadyMessage';
import { LocaleCookie } from '@/components/LocaleCookie';
import { SkipLink } from '@/components/SkipLink';
import { PRODUCT_NAME } from '@/constants/brand';
import { APP_LOCALES, isAppLocale } from '@/lib/locales';
import '../globals.css';

export const metadata: Metadata = { title: PRODUCT_NAME };

export function generateStaticParams() {
  return APP_LOCALES.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);

  return (
    // next-themes writes the class of the theme before React starts.
    <html lang={locale} suppressHydrationWarning>
      <body className={`${fontVariables} font-sans antialiased`}>
        <NextIntlClientProvider>
          <SkipLink />
          <Providers>
            <LocaleCookie locale={locale} />
            {children}
            {/* Under the header, which is fixed. */}
            <Toaster position="top-center" richColors offset={{ top: 96 }} mobileOffset={{ top: 88 }} />
            {/* After the Toaster: it has to be listening first. */}
            <AccountReadyMessage />
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
