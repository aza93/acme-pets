'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { logger } from '@/lib/logger';

export default function SiteError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations('error');

  useEffect(() => {
    logger.error('SITE:error', 'A page failed to render', error);
  }, [error]);

  return (
    <main id="main-content" className="mx-auto max-w-xl px-4 py-20 text-center sm:py-28">
      <h1 className="text-balance font-display text-3xl font-semibold tracking-tight text-slate-950 dark:text-white sm:text-4xl">{t('title')}</h1>
      <p className="mt-4 text-slate-600 dark:text-slate-300">{t('description')}</p>
      {/* The same number is in the server logs. The message itself stays there. */}
      {error.digest && <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">{t('reference', { digest: error.digest })}</p>}
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={retry} className="app-action-primary">{t('retry')}</button>
        <Link href="/" className="app-action-secondary">{t('backToHome')}</Link>
      </div>
    </main>
  );
}
