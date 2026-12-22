'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { Menu, X } from 'lucide-react';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { UserMenu } from '@/components/UserMenu';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { Link, usePathname } from '@/i18n/navigation';

const ACTIVE_CLASS = 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-100 dark:bg-orange-500/10 dark:text-orange-200 dark:ring-orange-400/20';
const HOVER_CLASS = 'transition-all hover:bg-orange-50 hover:text-orange-700 dark:hover:bg-orange-500/10 dark:hover:text-orange-200';

const desktopLinkClass = (active: boolean) =>
  `whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold hover:-translate-y-0.5 ${HOVER_CLASS} ${active ? ACTIVE_CLASS : 'text-slate-600 dark:text-slate-300'}`;
const mobileLinkClass = (active: boolean) =>
  `rounded-2xl px-4 py-3.5 text-base font-semibold ${HOVER_CLASS} ${active ? ACTIVE_CLASS : 'text-slate-900 dark:text-white'}`;

export function Header() {
  const t = useTranslations('nav');
  const { status } = useSession();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useFocusTrap(mobileMenuOpen, () => setMobileMenuOpen(false));

  // Lock body scroll while the mobile menu is open. The attribute also hides
  // the home page's sticky button (HomeStickyCalculate). A tablet turned on its
  // side gets the full menu: the panel closes, or the page would stay locked
  // under nothing.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.dataset.mobileMenuOpen = 'true';
    const fullMenu = window.matchMedia('(min-width: 1024px)');
    const closeWhenWide = () => { if (fullMenu.matches) setMobileMenuOpen(false); };
    fullMenu.addEventListener('change', closeWhenWide);
    return () => {
      document.body.style.overflow = previousOverflow;
      delete document.body.dataset.mobileMenuOpen;
      fullMenu.removeEventListener('change', closeWhenWide);
    };
  }, [mobileMenuOpen]);

  const isAuthenticated = status === 'authenticated';
  // The pages are static: who is looking is only known a moment later. Until
  // then a customer must not read "Log in".
  const isVisitor = status === 'unauthenticated';
  const visitorLinkClass = isVisitor ? '' : 'invisible';
  const navLinks = [
    { href: '/', label: t('home') },
    { href: '/kibble-check', label: t('kibbleCheck') },
    { href: '/pricing', label: t('pricing') },
  ] as const;
  const isActive = (href: string) => pathname === href;
  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-6">
        <div className="marketing-shell mx-auto max-w-7xl rounded-[24px] px-3 sm:px-4">
          <div className="flex h-16 items-center justify-between">
            <Link href="/" className="group flex items-center gap-3">
              <Logo className="transition-opacity group-hover:opacity-80" />
            </Link>

            {/* The full menu needs its longest language (Portuguese) on one
                line: below 1024 px the burger carries the same links. */}
            <nav className="hidden items-center gap-1 lg:flex" aria-label={t('desktopNavLabel')}>
              {navLinks.map((link) => (
                <Link key={link.href} href={link.href} aria-current={isActive(link.href) ? 'page' : undefined} className={desktopLinkClass(isActive(link.href))}>
                  {link.label}
                </Link>
              ))}

              <div className="mx-2 h-6 w-px bg-slate-200 dark:bg-white/10" />

              {isAuthenticated ? (
                // The user menu carries the language and theme controls too.
                <div className="ml-2"><UserMenu /></div>
              ) : (
                <>
                  <Link href="/login" aria-current={isActive('/login') ? 'page' : undefined} className={`${desktopLinkClass(isActive('/login'))} ${visitorLinkClass}`}>
                    {t('login')}
                  </Link>
                  <Link
                    href="/register"
                    className={`${visitorLinkClass} ml-2 whitespace-nowrap rounded-[18px] bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_18px_40px_-24px_rgba(234,88,12,0.55)] transition-all hover:-translate-y-0.5 hover:bg-orange-700`}
                  >
                    {t('startFreeTrial')}
                  </Link>
                  <div className="ml-2 flex items-center gap-2">
                    <LocaleSwitcher />
                    <ThemeToggle />
                  </div>
                </>
              )}
            </nav>

            <div className="flex items-center gap-2 lg:hidden">
              {isAuthenticated ? <UserMenu /> : (
                <>
                  <LocaleSwitcher />
                  <ThemeToggle />
                </>
              )}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((open) => !open)}
                className="app-icon-button flex h-11 w-11 items-center justify-center rounded-[16px]"
                aria-label={mobileMenuOpen ? t('closeMenu') : t('openMenu')}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-menu"
              >
                {mobileMenuOpen ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Outside the header: its backdrop blur creates a stacking context. */}
      {mobileMenuOpen && (
        <div className="mobile-menu-overlay fixed inset-0 z-[70] bg-slate-950/42 px-4 pt-24 backdrop-blur-md lg:hidden" onClick={closeMobileMenu}>
          <div
            id="mobile-menu"
            ref={mobileMenuRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-menu-title"
            className="mobile-menu-panel marketing-shell mx-auto max-h-[calc(100vh-7rem)] max-w-sm overflow-y-auto rounded-[28px] p-2.5"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-2 pt-2">
              <h2 id="mobile-menu-title" className="sr-only">{t('mobileMenuLabel')}</h2>
              <Link href="/" className="flex items-center gap-2.5" onClick={closeMobileMenu}><Logo /></Link>
              <button
                type="button"
                onClick={closeMobileMenu}
                className="app-icon-button flex h-11 w-11 items-center justify-center rounded-[16px]"
                aria-label={t('closeMenu')}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav className="flex flex-col gap-1 px-3 pb-4 pt-2" aria-label={t('mobileMenuLabel')}>
              {navLinks.map((link) => (
                <Link key={link.href} href={link.href} onClick={closeMobileMenu} aria-current={isActive(link.href) ? 'page' : undefined} className={mobileLinkClass(isActive(link.href))}>
                  {link.label}
                </Link>
              ))}

              {isVisitor && (
                <>
                  <div className="my-2 h-px bg-slate-200 dark:bg-white/10" />
                  <Link href="/login" onClick={closeMobileMenu} aria-current={isActive('/login') ? 'page' : undefined} className={mobileLinkClass(isActive('/login'))}>
                    {t('login')}
                  </Link>
                  <Link
                    href="/register"
                    onClick={closeMobileMenu}
                    className="mt-2 flex items-center justify-center rounded-[20px] bg-orange-600 px-5 py-3.5 text-base font-semibold text-white shadow-[0_18px_40px_-24px_rgba(234,88,12,0.65)] transition-all hover:bg-orange-700"
                  >
                    {t('startFreeTrial')}
                  </Link>
                </>
              )}
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
