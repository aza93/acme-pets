'use client';

import { useEffect } from 'react';

// The bug report route reads this cookie to answer a visitor without an
// account in the language of the page.
export function LocaleCookie({ locale }: { locale: string }) {
  useEffect(() => {
    document.cookie = `NEXT_LOCALE=${locale}; path=/; samesite=lax`;
  }, [locale]);
  return null;
}
