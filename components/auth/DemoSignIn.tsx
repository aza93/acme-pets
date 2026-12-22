'use client';

import { useState, type ReactNode } from 'react';
import { signInAsDemo } from '@/lib/sign-in';

/** EXTRACT ONLY: opens a seeded account in one click (see lib/auth.ts). */
export function DemoSignIn({ account, href, failureText, className, children }: {
  account: 'customer' | 'admin';
  /** Where the account opens. */
  href: string;
  failureText: string;
  className: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');

  async function open() {
    setState('busy');
    const { ok } = await signInAsDemo(account).catch(() => ({ ok: false }));
    // The button stays busy until the next page is there.
    if (ok) window.location.assign(href);
    else setState('failed');
  }

  return (
    <>
      <button type="button" className={className} disabled={state === 'busy'} onClick={() => { void open(); }}>{children}</button>
      {state === 'failed' && <p role="alert" className="mt-2 text-sm font-medium text-red-700 dark:text-red-300">{failureText}</p>}
    </>
  );
}
