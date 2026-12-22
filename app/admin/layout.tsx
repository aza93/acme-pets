import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import adminUi from '@/messages/en/adminUi.json';
import adminControlHelp from '@/messages/en/adminControlHelp.json';
import adminOperationsHelp from '@/messages/en/adminOperationsHelp.json';
import '../globals.css';
import './admin.css';

export const metadata: Metadata = {
  title: 'Admin',
  description: 'Back office',
  robots: { index: false, follow: false, nocache: true },
};

// Root layout for the admin. Provides html/body only — auth-gating and the
// navigation shell live in the (app) route group so `/admin/login` can bypass
// them without redirect loops.
export const dynamic = 'force-dynamic';

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="admin-theme font-sans antialiased bg-zinc-950 text-zinc-100 min-h-screen">
        {/* WCAG 2.4.1 — admin-only skip link. Hidden visually until focused so
            keyboard users can jump straight to the main content without
            tabbing through the navigation. */}
        <a
          href="#admin-main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-orange-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to content
        </a>
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={{ adminUi, adminControlHelp, adminOperationsHelp }}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
