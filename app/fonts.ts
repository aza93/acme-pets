import { Inter, Manrope, Space_Grotesk } from 'next/font/google';

// Shared font instance — declared once and reused across root layouts
// (app/[locale]/layout.tsx, app/not-found.tsx). Declaring it twice would
// trigger two separate font loads in production.
// Inter is referenced only as a CSS fallback after Manrope/Space Grotesk in
// globals.css. Preloading it would block the critical render path without
// participating in LCP, so we ship it lazy.
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
  preload: false,
  fallback: ['system-ui', 'arial'],
});

const manrope = Manrope({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-body',
  preload: true,
  fallback: ['system-ui', 'arial'],
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-display',
  preload: true,
  fallback: ['system-ui', 'arial'],
});

/** For the <body> of each document of the site. */
export const fontVariables = `${inter.variable} ${manrope.variable} ${spaceGrotesk.variable}`;
