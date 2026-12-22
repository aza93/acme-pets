'use client';

import { useState, useRef, useEffect, useCallback, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, usePathname } from '@/i18n/navigation';
import { useSession } from 'next-auth/react';
import { ChevronDown, Check } from 'lucide-react';
import { LocaleFlag } from '@/components/LocaleFlag';

const localeConfig = {
  fr: { label: 'FR' },
  en: { label: 'EN' },
  es: { label: 'ES' },
  it: { label: 'IT' },
  pt: { label: 'PT' },
} as const;

type Locale = keyof typeof localeConfig;

export function LocaleSwitcher({ align = 'right' }: { align?: 'left' | 'right' }) {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('localeSwitcher');
  const [isPending, startTransition] = useTransition();
  const { status } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const current = localeConfig[locale] ?? localeConfig.fr;

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [open]);

  // Move focus into the listbox when it opens so ArrowUp/ArrowDown work
  // immediately. The trigger is keyboard-only without this; tab order would
  // otherwise leave the listbox unreachable until the user tabs again.
  useEffect(() => {
    if (!open) return;
    const activeIndex = (Object.keys(localeConfig) as Locale[]).indexOf(locale);
    const target = optionRefs.current[activeIndex >= 0 ? activeIndex : 0];
    target?.focus();
  }, [open, locale]);

  // Keyboard navigation for the listbox. It also opens inside the user menu,
  // which listens to the same keys: what is handled here stops here.
  const handleListboxKeyDown = useCallback((e: React.KeyboardEvent) => {
    const items = optionRefs.current.filter(Boolean) as HTMLButtonElement[];
    const currentIndex = items.findIndex(item => item === document.activeElement);
    if (['Escape', 'ArrowDown', 'ArrowUp'].includes(e.key)) e.stopPropagation();

    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        break;
      case 'ArrowDown':
        e.preventDefault();
        if (currentIndex < items.length - 1) {
          items[currentIndex + 1]?.focus();
        } else {
          items[0]?.focus();
        }
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (currentIndex > 0) {
          items[currentIndex - 1]?.focus();
        } else {
          items[items.length - 1]?.focus();
        }
        break;
      case 'Tab':
        // The browser goes on from where the list was.
        setOpen(false);
        break;
    }
  }, []);

  const handleSwitch = (targetLocale: Locale) => {
    setOpen(false);
    if (targetLocale === locale) return;

    // The language of the account decides the language of its e-mails. The page
    // does not wait: `keepalive` lets the request end after it. If it fails, the
    // account keeps the old language.
    if (status === 'authenticated') {
      fetch('/api/user/locale', {
        method: 'PATCH',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale: targetLocale }),
      }).catch(() => undefined);
    }

    // Keep the query string: switching language must translate the page being
    // looked at, not reset it. Read window.location rather than
    // useSearchParams() — that hook would force a Suspense boundary on every
    // static page mounting the header.
    const query = Object.fromEntries(new URLSearchParams(window.location.search));
    startTransition(() => {
      router.replace({ pathname, query }, { locale: targetLocale });
    });
  };

  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        onClick={() => setOpen(!open)}
        disabled={isPending}
        aria-label={`${current.label} - ${t('switchLabel')}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="app-icon-button relative inline-flex h-10 items-center before:absolute before:inset-x-0 before:-inset-y-[3px] gap-1.5 rounded-[16px] px-3 text-xs font-semibold text-slate-600 disabled:opacity-70 dark:text-slate-300 max-[359px]:px-2.5"
      >
        <LocaleFlag locale={locale} className="h-3 w-[18px] shrink-0" />
        {/* Below 360 px the pill would push the burger out of the header: the flag alone says the language. */}
        <span className="max-[359px]:sr-only">{current.label}</span>
        <ChevronDown
          aria-hidden="true"
          className={`h-3 w-3 text-slate-500 transition-transform dark:text-slate-300 ${open ? 'rotate-180' : ''}`}
          strokeWidth={2.5}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t('switchLabel')}
          onKeyDown={handleListboxKeyDown}
          className={`locale-switcher-menu absolute ${align === 'left' ? 'left-0' : 'right-0'} top-full z-[60] mt-2 w-28`}
        >
          {(Object.keys(localeConfig) as Locale[]).map((loc, index) => {
            const config = localeConfig[loc];
            const isActive = loc === locale;
            return (
              <button
                key={loc}
                ref={(el) => { optionRefs.current[index] = el; }}
                role="option"
                aria-selected={isActive}
                tabIndex={-1}
                onClick={() => handleSwitch(loc)}
                data-active={isActive}
                className={`locale-switcher-option flex w-full items-center gap-2 text-left text-xs font-semibold transition-colors ${
                  isActive
                    ? 'text-orange-700 dark:text-orange-200'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                <LocaleFlag locale={loc} className="h-3 w-[18px] shrink-0" />
                <span>{config.label}</span>
                {isActive && (
                  <Check aria-hidden="true" className="ml-auto h-3.5 w-3.5 text-orange-600 dark:text-orange-300" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
