'use client';

import { createPortal } from 'react-dom';
import { useSession, signOut } from "next-auth/react";
import { Link, usePathname } from '@/i18n/navigation';
import { useState, useRef, useEffect, useCallback } from "react";
import { useLocale, useTranslations } from 'next-intl';
import { ThemeToggle } from "./ThemeToggle";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { ChevronDown, Home, LifeBuoy, LogOut, Tag, Utensils } from 'lucide-react';
import { BugReportDialog } from '@/components/bug-report/BugReportDialog';
import { useFocusTrap } from '@/hooks/useFocusTrap';

export function UserMenu() {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const { data: session } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // On a phone the panel covers the page: Tab stays inside.
  const dialogRef = useFocusTrap(isOpen && isMobileViewport);
  const menuItemsRef = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const syncViewport = () => setIsMobileViewport(mediaQuery.matches);

    syncViewport();
    mediaQuery.addEventListener('change', syncViewport);

    return () => {
      mediaQuery.removeEventListener('change', syncViewport);
    };
  }, []);

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const isInsideTrigger = menuRef.current?.contains(target);
      const isInsidePanel = dialogRef.current?.contains(target);

      if (!isInsideTrigger && !isInsidePanel) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [dialogRef, isOpen]);

  // Focus first menuitem when menu opens
  useEffect(() => {
    if (isOpen) {
      // Small delay to ensure DOM is rendered
      requestAnimationFrame(() => {
        if (isMobileViewport) {
          dialogRef.current?.scrollTo({ top: 0 });
          dialogRef.current?.focus();
          return;
        }

        menuItemsRef.current[0]?.focus();
      });
    }
  }, [dialogRef, isMobileViewport, isOpen]);

  useEffect(() => {
    if (!isOpen || !isMobileViewport) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isMobileViewport, isOpen]);

  // Keyboard navigation for the dropdown menu
  const handleMenuKeyDown = useCallback((e: React.KeyboardEvent) => {
    const items = menuItemsRef.current.filter(Boolean) as HTMLElement[];
    const currentIndex = items.findIndex(item => item === document.activeElement);

    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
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
    }
  }, []);

  if (!session?.user) return null;

  // Most accounts have NO name: the registration form never asks for one. Fall
  // back to the local part of the address, which is at least the person's own word.
  const displayEmail = session.user.email;
  const displayName = session.user.name || displayEmail?.split('@')[0] || t('common.loading');
  const isActive = (href: string) => {
    if (!pathname) return false;
    if (href === '/') {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const getInitials = (name: string | null | undefined) => {
    if (!name) return "U";
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  // The product also lists the pet space and the settings here.
  const navEntries = [
    { href: '/' as const, icon: Home, label: t('userMenu.home') },
    { href: '/kibble-check' as const, icon: Utensils, label: t('nav.kibbleCheck') },
    { href: '/pricing' as const, icon: Tag, label: t('nav.pricing') },
  ];

  const dropdownContent = (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="flex items-center gap-2.5 px-2.5 py-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-[13px] bg-orange-600 shadow-[0_16px_30px_-20px_rgba(234,88,12,0.42)]">
          <span className="text-[0.78rem] font-bold text-white">
            {getInitials(displayName)}
          </span>
        </div>
        <div className="min-w-0">
          <p className="truncate text-[0.82rem] font-semibold text-slate-900 dark:text-white">
            {displayName}
          </p>
          <p className="mt-0.5 truncate text-[10.5px] text-slate-500 dark:text-slate-300">
            {displayEmail}
          </p>
        </div>
      </div>

      <div className="mx-2 h-px bg-slate-900/8 dark:bg-white/10" />

      <div className="p-1">
        <div className="space-y-1">
          {navEntries.map(({ href, icon: Icon, label }, index) => (
            <Link
              key={href}
              ref={(el: HTMLAnchorElement | null) => { menuItemsRef.current[index] = el; }}
              href={href}
              onClick={() => setIsOpen(false)}
              data-active={isActive(href)}
              className={`app-menu-item flex items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-[0.84rem] font-medium transition-colors ${
                isActive(href)
                  ? 'text-slate-950 dark:text-white'
                  : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-slate-900/4 text-slate-700 dark:bg-white/6 dark:text-slate-200">
                <Icon aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
              {label}
            </Link>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 p-2 sm:hidden">
        <LocaleSwitcher align="left" />
        <ThemeToggle />
      </div>

      <div className="mx-2 h-px bg-slate-900/8 dark:bg-white/10" />

      <div className="p-1">
        {/* A menu entry is where an invested user looks for it, with zero
            screen noise: the floating button this replaced got no report. */}
        <button
          ref={(el: HTMLButtonElement | null) => { menuItemsRef.current[navEntries.length] = el; }}
          onClick={() => {
            // This entry goes away with the menu. The window gives the keyboard
            // back to what had it when it opened: that must still be there.
            triggerRef.current?.focus();
            setIsOpen(false);
            setBugReportOpen(true);
          }}
          className="app-menu-item flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-[0.84rem] font-medium text-slate-700 transition-colors dark:text-slate-200"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-slate-900/4 text-slate-700 dark:bg-white/6 dark:text-slate-200">
            <LifeBuoy aria-hidden="true" className="h-3.5 w-3.5" />
          </span>
          {t('userMenu.reportBug')}
        </button>
        <button
          ref={(el: HTMLButtonElement | null) => { menuItemsRef.current[navEntries.length + 1] = el; }}
          onClick={() => { void signOut({ callbackUrl: `/${locale}` }); }}
          className="app-menu-item flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-[0.84rem] font-medium text-red-600 transition-colors dark:text-red-300"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-red-500/8 text-red-600 dark:bg-red-500/10 dark:text-red-300">
            <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
          </span>
          {t('userMenu.logout')}
        </button>
      </div>
    </div>
  );

  const dropdownPanel = (
    <div
      id="user-dropdown-menu"
      ref={dialogRef}
      role="dialog"
      aria-label={t('userMenu.ariaLabel')}
      tabIndex={-1}
      onKeyDown={handleMenuKeyDown}
      className={
        isMobileViewport
          ? 'app-dropdown fixed right-3 top-3 z-[70] w-[calc(100%-1.5rem)] max-w-sm max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-[28px] p-2.5'
          : 'app-dropdown absolute right-0 top-[calc(100%+0.7rem)] z-[70] w-[16rem] max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-[24px] p-2'
      }
    >
      {dropdownContent}
    </div>
  );

  return (
    <>
      <div className="relative z-[60]" ref={menuRef}>
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden items-center gap-2 sm:flex sm:gap-3">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>

          <button
            ref={triggerRef}
            onClick={() => setIsOpen(!isOpen)}
            className="flex min-h-[2.75rem] items-center gap-2 rounded-[20px] px-1.5 py-1 transition-colors hover:bg-slate-100/60 sm:gap-2.5 dark:hover:bg-white/5"
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            aria-controls="user-dropdown-menu"
          >
            <span className="hidden truncate text-sm font-semibold text-slate-900 sm:block dark:text-white">
              {displayName}
            </span>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[13px] bg-orange-600 shadow-[0_14px_28px_-20px_rgba(234,88,12,0.42)]">
              <span className="text-sm font-bold text-white">
                {getInitials(displayName)}
              </span>
            </div>
            <ChevronDown
              aria-hidden="true"
              className={`hidden h-4 w-4 text-slate-500 transition-transform sm:block dark:text-slate-300 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
            <span className="sr-only">{t('userMenu.ariaLabel')}</span>
          </button>
        </div>

        {isOpen && isMobileViewport && typeof document !== 'undefined'
          ? createPortal(
              <>
                <button
                  type="button"
                  aria-hidden="true"
                  tabIndex={-1}
                  className="fixed inset-0 z-[65] bg-slate-950/52 backdrop-blur-md"
                  onClick={() => setIsOpen(false)}
                />
                {dropdownPanel}
              </>,
              document.body
            )
          : null}

        {isOpen && !isMobileViewport ? dropdownPanel : null}
      </div>

      <BugReportDialog open={bugReportOpen} onClose={() => setBugReportOpen(false)} />
    </>
  );
}
