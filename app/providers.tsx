'use client';

import type { ReactNode } from 'react';
import { SessionProvider } from 'next-auth/react';
import { ThemeProvider } from 'next-themes';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider refetchOnWindowFocus={false}>
      <ThemeProvider
        attribute="class"
        // Follow the phone's setting on the first visit; the toggle in the
        // header wins once it has been used.
        defaultTheme="system"
        enableSystem
        storageKey="site-theme"
        // Its inline script runs from the server's HTML only. A language
        // switch builds this tree again in the browser, where React warns about
        // a <script> it will never run: there it is a block of plain text.
        scriptProps={{ type: typeof window === 'undefined' ? 'text/javascript' : 'text/plain' }}
      >
        {children}
      </ThemeProvider>
    </SessionProvider>
  );
}
