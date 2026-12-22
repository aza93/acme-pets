import { useTranslations } from 'next-intl';
import { ArrowUpRight, Globe, Shield, Sparkles } from 'lucide-react';
import { ReportProblemButton } from '@/components/bug-report/ReportProblemButton';
import { Logo } from '@/components/Logo';
import { Link } from '@/i18n/navigation';
import { WEEK_RECIPES } from '@/lib/pricing';

export function Footer() {
  const t = useTranslations('footer');
  const tNav = useTranslations('nav');

  const sections = [
    {
      title: t('product'),
      links: [
        { href: '/kibble-check', label: tNav('kibbleCheck') },
        { href: '/pricing', label: tNav('pricing') },
      ],
      reportProblem: false,
    },
    { title: t('legal'), links: [{ href: '/legal/privacy', label: t('privacy') }], reportProblem: true },
  ] as const;

  const trustItems = [
    { icon: Globe, label: t('europeanHosting') },
    { icon: Shield, label: t('dataSecured') },
    { icon: Sparkles, label: t('healthyOnly') },
  ] as const;

  return (
    <footer className="relative overflow-hidden border-t border-slate-200/80 bg-slate-50/80 text-slate-700 dark:border-white/10 dark:bg-slate-950 dark:text-slate-300">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 hidden h-[220px] w-[760px] -translate-x-1/2 rounded-[100%] bg-[radial-gradient(closest-side,rgba(249,115,22,0.07),transparent_75%)] blur-2xl md:block dark:bg-[radial-gradient(closest-side,rgba(249,115,22,0.12),transparent_75%)]"
      />

      <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(260px,1fr)_minmax(0,1.55fr)] lg:gap-16">
          <div>
            <Link href="/" prefetch={false} className="inline-flex items-center">
              <Logo className="text-2xl" />
            </Link>
            <p className="mt-4 max-w-md text-sm leading-6 text-slate-600 sm:mt-5 sm:text-base sm:leading-7 dark:text-slate-400">
              {t('descriptionReview2', { recipesMax: WEEK_RECIPES.max, recipesDefault: WEEK_RECIPES.byDefault })}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-8">
            {sections.map(({ title, links, reportProblem }) => (
              <nav key={title} aria-label={title} className="border-t border-slate-200/70 pt-5 dark:border-white/10 sm:border-t-0 sm:pt-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-700 dark:text-slate-300 sm:text-sm sm:tracking-[0.22em]">
                  {title}
                </p>
                <ul className="mt-3 space-y-2 sm:mt-5 sm:space-y-3.5">
                  {links.map(({ href, label }) => (
                    <li key={href}>
                      <Link
                        href={href}
                        prefetch={false}
                        className="group inline-flex min-h-7 items-center gap-1.5 text-sm leading-5 text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-white sm:min-h-8"
                      >
                        {label}
                        <ArrowUpRight
                          aria-hidden="true"
                          className="h-3.5 w-3.5 opacity-0 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100"
                        />
                      </Link>
                    </li>
                  ))}
                  {reportProblem && (
                    <li>
                      <ReportProblemButton className="inline-flex min-h-7 items-center text-sm leading-5 text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-white sm:min-h-8" />
                    </li>
                  )}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <ul className="mt-8 flex flex-wrap gap-2 border-t border-slate-200/70 pt-5 dark:border-white/10 sm:mt-10 sm:pt-6">
          {trustItems.map(({ icon: Icon, label }) => (
            <li
              key={label}
              className="inline-flex min-h-10 items-center justify-start gap-2 rounded-full border border-slate-200/80 bg-white/70 px-3.5 py-1.5 text-left text-xs font-medium leading-4 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-orange-600 dark:text-orange-300" />
              {label}
            </li>
          ))}
        </ul>

        <p className="mt-6 border-t border-slate-200/70 pt-5 text-xs text-slate-600 dark:border-white/10 dark:text-slate-300">
          {t('copyright', { year: new Date().getFullYear() })}
        </p>
      </div>
    </footer>
  );
}
