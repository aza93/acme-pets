import type { ReactNode, Ref } from 'react';
import { ArrowLeft } from 'lucide-react';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Link } from '@/i18n/navigation';

interface AuthShellProps {
  pageLabel: string;
  title: string;
  /** For a screen that replaces another without a page load, and has to take the focus. */
  titleRef?: Ref<HTMLHeadingElement>;
  description: string;
  icon: ReactNode;
  /** Left out where the page is a decision: a way out shown at that moment is taken. */
  backHref?: string;
  backLabel?: string;
  children: ReactNode;
  aside?: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({
  pageLabel,
  title,
  titleRef,
  description,
  icon,
  backHref,
  backLabel,
  children,
  aside,
  footer,
}: AuthShellProps) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-50 dark:bg-slate-950">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[640px] opacity-70 [mask-image:radial-gradient(ellipse_80%_55%_at_50%_0%,#000_60%,transparent_110%)] bg-[linear-gradient(to_right,rgba(15,23,42,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,23,42,0.08)_1px,transparent_1px)] bg-[size:5rem_4rem] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.06)_1px,transparent_1px)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[65%] h-[520px] w-[1100px] -translate-x-1/2 rounded-[100%] bg-[radial-gradient(closest-side,rgba(249,115,22,0.22),transparent_78%)] blur-2xl"
      />

      <header className="relative z-20 px-4 pt-5 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <Link href="/" className="inline-flex items-center">
            <Logo />
          </Link>

          <div className="flex items-center gap-2">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="relative z-10 mx-auto flex max-w-7xl px-4 pb-16 pt-4 sm:px-6 sm:pt-10 lg:px-8 lg:pt-16"
      >
        <div className="grid w-full gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          {/* On a phone the title is compact so that the form starts above the
              fold; the icon, the chip and the back link only exist from sm: up,
              and the back link comes again at the very bottom. */}
          <section className="flex flex-col justify-center">
            <div className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-orange-600 text-white shadow-[0_20px_38px_-24px_rgba(234,88,12,0.5)] sm:flex">
              {icon}
            </div>

            <span className="hidden w-fit rounded-full border border-slate-200/80 bg-white/70 px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 sm:mt-8 sm:inline-flex">
              {pageLabel}
            </span>

            <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="outline-none font-display text-3xl font-semibold leading-[1.06] tracking-[-0.04em] text-slate-950 dark:text-white sm:mt-5 sm:text-5xl sm:leading-[1.02] sm:tracking-[-0.05em] lg:text-[3.35rem]">
              {title}
            </h1>
            {description ? (
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 dark:text-slate-300 sm:mt-5 sm:text-lg sm:leading-8">
                {description}
              </p>
            ) : null}

            {backHref && backLabel && (
            <div className="mt-8 hidden sm:block">
              <Link
                href={backHref}
                className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
              >
                <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                {backLabel}
              </Link>
            </div>
            )}

            {aside ? (
              <div className="mt-10 hidden lg:block">
                {aside}
              </div>
            ) : null}
          </section>

          {/* min-w-0: a grid item defaults to min-width:auto, so a wide child
              would push the card off a 320 px screen. */}
          <section className="flex min-w-0 flex-col rounded-3xl border border-slate-200/80 bg-white/70 p-5 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] sm:p-8 lg:p-10">
            <div className="flex flex-1 flex-col justify-center">
              {children}
            </div>

            {footer ? (
              <div className="mt-8 border-t border-slate-200/80 pt-6 dark:border-white/10">
                {footer}
              </div>
            ) : null}
          </section>

          {aside ? <div className="lg:hidden">{aside}</div> : null}

          {backHref && backLabel && (
          <div className="flex justify-center sm:hidden">
            <Link
              href={backHref}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              {backLabel}
            </Link>
          </div>
          )}
        </div>
      </main>
    </div>
  );
}
