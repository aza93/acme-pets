'use client';

import type { ReactNode } from 'react';
import { signOut } from 'next-auth/react';

/** Signs out and stays on the page, which then shows what a visitor sees. */
export function SignOutButton({ className, children }: { className: string; children: ReactNode }) {
  return <button type="button" onClick={() => { void signOut({ callbackUrl: window.location.href }); }} className={className}>{children}</button>;
}
