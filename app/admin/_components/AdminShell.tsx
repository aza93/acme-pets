'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { Activity, Bug, LogOut, Menu, ScrollText, X, type LucideIcon } from 'lucide-react';
import { PRODUCT_NAME } from '@/constants/brand';
import { useAdminOverlay } from './useAdminOverlay';

// Navigation frame of the admin: a fixed column on a computer, a drawer on a
// phone. Short version, written for this extract: the product's own frame
// carries some thirty screens and a notification centre. The markup, the
// class names and the drawer's focus handling (useAdminOverlay) are the same.

const NAV_ITEMS: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: '/admin/bug-reports', label: 'Bug reports', icon: Bug },
  { href: '/admin/audit-logs', label: 'Audit log', icon: ScrollText },
  { href: '/admin/health', label: 'Health', icon: Activity },
];

export function AdminShell({
  adminEmail,
  unseenBugReportsCount,
  children,
}: {
  adminEmail: string;
  unseenBugReportsCount: number;
  children: React.ReactNode;
}) {
  const t = useTranslations('adminUi');
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  useAdminOverlay({ open: drawerOpen, onClose: closeDrawer, triggerRef: menuButtonRef, contentRef: drawerRef, lockScroll: true });

  return (
    <div className="admin-shell">
      <div aria-hidden="true" data-open={drawerOpen} className="admin-nav-backdrop" onClick={closeDrawer} />

      <aside className="admin-sidebar" data-open={drawerOpen}>
        <div ref={drawerRef} className="admin-sidebar-inner">
          <div className="admin-sidebar-header">
            <p className="text-lg font-semibold tracking-tight text-zinc-50">{PRODUCT_NAME}</p>
            <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-zinc-400">Back office</p>
            <button type="button" aria-label={t('closeNavigation')} onClick={closeDrawer} className="admin-nav-close">
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>

          <nav className="admin-sidebar-nav" aria-label={t('navigation')}>
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link key={href} href={href} aria-current={active ? 'page' : undefined} onClick={closeDrawer} className="admin-nav-link">
                  <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span className="font-medium">{label}</span>
                  {href === '/admin/bug-reports' && unseenBugReportsCount > 0 && (
                    <span
                      aria-label={`${unseenBugReportsCount} not opened yet`}
                      title={`${unseenBugReportsCount} not opened yet`}
                      className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-amber-300/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200 ring-1 ring-amber-300/30"
                    >
                      {unseenBugReportsCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="shrink-0 border-t border-white/5 p-3">
            <p className="px-3 py-2 text-xs font-medium [overflow-wrap:anywhere]">{adminEmail}</p>
            <button type="button" onClick={() => { void signOut({ callbackUrl: '/admin/login' }); }} className="admin-nav-link w-full">
              <LogOut aria-hidden="true" className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <main id="admin-main" className="flex-1 min-w-0 overflow-x-clip" inert={drawerOpen}>
        <header className="admin-toolbar">
          <div className="admin-toolbar-inner">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label={t('openNavigation')}
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="admin-menu-button"
            >
              <Menu aria-hidden="true" className="h-5 w-5" />
            </button>
            <p className="ml-auto text-xs text-zinc-500">Paris time</p>
            <Link href="/en" className="text-sm text-zinc-400 hover:text-zinc-100">
              Open the site
            </Link>
          </div>
        </header>
        <div className="admin-content">{children}</div>
      </main>
    </div>
  );
}
