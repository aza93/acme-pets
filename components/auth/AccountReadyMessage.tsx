'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

const KEY = 'account-ready';

/** Called just before the full page load that follows the choice of a password:
 *  a message shown there and then would not survive it. */
export function announceAccountReady(): void {
  try {
    window.sessionStorage.setItem(KEY, '1');
  } catch {
    // Without storage the account is just as open, only without a word.
  }
}

/** Says it once, on the page that comes next. */
export function AccountReadyMessage() {
  const t = useTranslations('auth.choosePassword');
  useEffect(() => {
    try {
      if (!window.sessionStorage.getItem(KEY)) return;
      window.sessionStorage.removeItem(KEY);
    } catch {
      return;
    }
    toast.success(t('ready'));
  }, [t]);
  return null;
}
