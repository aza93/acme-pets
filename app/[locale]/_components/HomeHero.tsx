import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ArrowRight, Check } from 'lucide-react';
import PetHeroScene from '@/components/illustrations/PetHeroScene';
import HomeStickyCalculate from '@/app/[locale]/_components/HomeStickyCalculate';
import { TRUST_PILL_CLASS } from '@/components/marketing/trust-pill';

// Server-rendered hero with a client island for the mobile bar. The product's
// main button opens its ration calculator; here it opens the kibble check.
export default async function HomeHero() {
  const t = await getTranslations('home');
  const benefits = [
    { label: t('hero.benefit2'), tone: 'orange' as const },
    { label: t('hero.benefit3'), tone: 'yellow' as const },
  ];
  const toneClass: Record<string, string> = {
    orange: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300',
    yellow: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  };

  const trustPills = (
    <ul className="mt-8 flex flex-wrap items-start justify-center gap-2.5 lg:justify-start">
      {benefits.map((benefit) => (
        // The tick must not shrink nor drift when the label wraps to two
        // lines on a phone: it is centred on the whole pill, and the
        // wrapped text stays left-aligned under itself.
        <li key={benefit.label} className={`${TRUST_PILL_CLASS} ${toneClass[benefit.tone]}`}>
          <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 self-center" />
          {benefit.label}
        </li>
      ))}
    </ul>
  );

  return (
    <section className="relative overflow-hidden">
      {/* vivid ambient blobs — drift slowly for a living, premium backdrop */}
      <div aria-hidden="true" className="marketing-hero-drift pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-orange-300/40 blur-3xl dark:bg-orange-500/20" />
      <div aria-hidden="true" className="marketing-hero-drift-slow pointer-events-none absolute top-10 right-0 h-80 w-80 rounded-full bg-amber-200/50 blur-3xl dark:bg-amber-500/15" />
      <div aria-hidden="true" className="marketing-hero-drift pointer-events-none absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-green-200/40 blur-3xl dark:bg-green-500/10" />

      <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 pt-24 sm:px-6 lg:grid-cols-2 lg:gap-8 lg:px-8 lg:pt-28">
        {/* Left: copy */}
        <div className="marketing-hero-reveal text-center lg:text-left">
          <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-slate-900 sm:text-5xl lg:text-6xl dark:text-white">
            {t('hero.title')}
          </h1>

          <p className="mx-auto mt-6 max-w-xl text-lg leading-8 text-slate-600 lg:mx-0 dark:text-slate-300">
            {t('hero.subtitle')}
          </p>

          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row lg:justify-start">
            <Link
              id="home-hero-calculate"
              href="/kibble-check"
              prefetch={false}
              className="inline-flex min-h-13 items-center gap-2 rounded-full bg-gradient-to-br from-orange-500 to-orange-600 px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-orange-500/25 transition-all hover:-translate-y-0.5 hover:shadow-xl hover:shadow-orange-500/30"
            >
              {t('hero.cta1')}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            {/* A discreet text link: one dominant button per screen. */}
            <Link
              href="/pricing"
              prefetch={false}
              className="inline-flex min-h-11 items-center gap-1 text-base font-semibold text-orange-600 transition-colors hover:text-orange-500 dark:text-orange-300"
            >
              {t('hero.cta2')}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>

          {trustPills}

          <p className="mt-6 text-xs font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
            {t('hero.vetDisclaimer')}
          </p>
        </div>

        {/* Right: illustration */}
        <div className="marketing-hero-reveal marketing-hero-reveal-delay-1 relative mx-auto w-full max-w-lg lg:max-w-none">
          <div className="marketing-hero-float relative rounded-[2.5rem] bg-gradient-to-br from-amber-50 via-orange-50 to-green-50 p-4 ring-1 ring-orange-100/70 dark:from-white/[0.06] dark:via-white/[0.03] dark:to-white/[0.05] dark:ring-white/10 sm:p-8">
            <PetHeroScene className="h-auto w-full" label={t('heroSceneAlt')} />
          </div>
        </div>
      </div>
      <HomeStickyCalculate label={t('hero.cta1')} />
    </section>
  );
}
