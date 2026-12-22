import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Toaster } from 'sonner';
import { DemoSessionProvider } from '@/components/demo/DemoSession';
import { LocaleCookie } from '@/components/demo/LocaleCookie';
import { getAuthSession } from '@/lib/auth';
import { isAppLocale } from '@/lib/locales';
import '../globals.css';

export const metadata: Metadata = { title: 'Product' };

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);
  const session = await getAuthSession();

  return (
    <html lang={locale}>
      <body className="min-h-dvh antialiased">
        <NextIntlClientProvider>
          <DemoSessionProvider status={session ? 'authenticated' : 'unauthenticated'}>
            <LocaleCookie locale={locale} />
            {children}
            <Toaster position="top-center" richColors />
          </DemoSessionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
