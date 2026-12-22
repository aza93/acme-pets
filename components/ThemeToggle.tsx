'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Sun, Moon } from 'lucide-react';

export function ThemeToggle() {
  const t = useTranslations('common');
  const [mounted, setMounted] = useState(false);
  const { setTheme, resolvedTheme } = useTheme();
  const isDark = mounted && resolvedTheme === 'dark';

  // One-shot mount flag used to avoid hydration mismatch on `resolvedTheme`
  // (next-themes resolves the theme only on the client). The single setState
  // after mount is intentional — there is no external store to subscribe to.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const toggleTheme = () => {
    if (mounted) {
      setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
    }
  };

  return (
    <button
      onClick={toggleTheme}
      aria-pressed={isDark}
      data-active={isDark}
      className={`app-icon-button flex h-11 w-11 items-center justify-center rounded-[16px] ${
        isDark ? 'text-yellow-500 dark:text-yellow-400' : ''
      }`}
      aria-label={t('toggleTheme')}
    >
      {/* Sun icon - visible in dark mode */}
      <Sun
        aria-hidden="true"
        className="hidden h-[1.125rem] w-[1.125rem] text-yellow-500 dark:block"
      />
      {/* Moon icon - visible in light mode */}
      <Moon
        aria-hidden="true"
        className="block h-[1.125rem] w-[1.125rem] text-slate-700 dark:hidden"
      />
    </button>
  );
}
