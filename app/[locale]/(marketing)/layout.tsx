import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';

export default async function MarketingLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  // Here too, not only in the layout above: they render side by side, and the
  // footer would read the language first and fix it to the default one.
  setRequestLocale(locale);

  return (
    <div className="marketing-background flex min-h-screen flex-col">
      <Header />
      <main id="main-content" className="flex-1 pt-24">{children}</main>
      <Footer />
    </div>
  );
}
