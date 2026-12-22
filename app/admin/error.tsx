'use client';

import { useEffect } from 'react';
import { logger } from '@/lib/logger';

export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    logger.error('ADMIN:error', 'A page failed to render', error);
  }, [error]);

  return (
    <main id="admin-main" className="mx-auto max-w-xl px-4 py-24">
      <h1 className="text-2xl font-semibold text-white">This page could not be loaded</h1>
      <p className="mt-3 text-sm text-zinc-300">Nothing you did was lost. If it happens again, look for the reference in the server logs.</p>
      {error.digest && <p className="mt-3 text-xs text-zinc-400">Reference: {error.digest}</p>}
      <button type="button" onClick={retry} className="mt-6 min-h-11 rounded-lg bg-orange-600 px-5 text-sm font-semibold text-white hover:bg-orange-700">Try again</button>
    </main>
  );
}
