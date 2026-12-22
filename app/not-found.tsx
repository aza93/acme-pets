import type { Metadata } from 'next';
import { fontVariables } from '@/app/fonts';
import { NotFoundMessage } from '@/components/NotFoundMessage';
import { PRODUCT_NAME } from '@/constants/brand';
import { DEFAULT_APP_LOCALE } from '@/lib/locales';
import './globals.css';

export const metadata: Metadata = { title: `404 | ${PRODUCT_NAME}` };

/**
 * An address outside the site and the back office, or in a language that does
 * not exist. No layout applies here, so the page brings its own document.
 *
 * In the default language, without looking for the reader's in a cookie: Next
 * prepares this page along with every other one, so a cookie read here has the
 * whole site rendered again at each visit.
 */
export default function NotFound() {
  return (
    <html lang={DEFAULT_APP_LOCALE}>
      <body className={`${fontVariables} font-sans antialiased`}>
        <main><NotFoundMessage locale={DEFAULT_APP_LOCALE} /></main>
      </body>
    </html>
  );
}
