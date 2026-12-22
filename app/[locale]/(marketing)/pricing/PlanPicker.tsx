'use client';

import { useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, Check } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import type { PlanType } from '@/lib/generated/prisma/enums';
import { formatPriceCentsCurrency } from '@/lib/formatters';
import { perDayCents, PRICING, WEEK_RECIPES, type BillingInterval } from '@/lib/pricing';
import { BillingToggle } from './BillingToggle';

/** The switch and the two paid cards. The free card, static, comes as `children`. */
export function PlanPicker({ children }: { children: ReactNode }) {
  const [interval, setInterval] = useState<BillingInterval>('yearly');
  return (
    <>
      <div className="mt-8 flex justify-center">
        <BillingToggle value={interval} onChange={setInterval} />
      </div>
      {/* Premium first at EVERY width, by the order of the markup alone (no
          responsive `order-*`): the screen reader, the phone and the desktop
          tell the same story. */}
      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        <PlanCard plan="premium" interval={interval} />
        <PlanCard plan="essential" interval={interval} />
        {children}
      </div>
    </>
  );
}

function PlanCard({ plan, interval }: { plan: PlanType; interval: BillingInterval }) {
  const t = useTranslations('pricing');
  const locale = useLocale();
  const money = (cents: number) => formatPriceCentsCurrency(cents, locale);

  const { monthly, yearly } = PRICING[plan];
  const yearlyBilling = interval === 'yearly';
  const recommended = plan === 'premium';
  const features = (t.raw(`${plan}.features`) as string[])
    .map((_, index) => t(`${plan}.features.${index}`, { recipesMax: WEEK_RECIPES.max, recipesDefault: WEEK_RECIPES.byDefault }));

  return (
    <section className={`relative flex min-w-0 flex-col rounded-3xl border bg-white/80 p-5 dark:bg-white/[0.04] sm:p-6 ${recommended ? 'border-orange-500/70' : 'border-slate-200 dark:border-white/15'}`}>
      {recommended && (
        <span className="absolute -top-3 left-6 rounded-full bg-orange-700 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm">
          {t('premium.badge')}
        </span>
      )}
      <h2 className="text-lg font-semibold text-slate-950 dark:text-white">{t(`${plan}.title`)}</h2>
      {/* The per-day price leads: a monthly figure compares itself to other
          subscriptions, a daily one to what the bowl already costs. */}
      <p className="mt-3 font-display text-3xl font-extrabold leading-none tracking-tight text-orange-600 dark:text-orange-300">
        {t('checkout.perDay', { amount: money(perDayCents(plan, interval)) })}
      </p>
      {/* Always a per-month figure, so that the two billing periods compare;
          the amount really billed stands right under it. */}
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
        {money(yearlyBilling ? Math.round(yearly / 12) : monthly)}
        <span className="ml-1 text-sm font-medium tracking-normal text-slate-500 dark:text-slate-400">{t('premium.perMonth')}</span>
      </p>
      {yearlyBilling && (
        <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
          {t('billing.billedYearly', { total: `${money(yearly)}${t('premium.perYear')}` })}
        </p>
      )}
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t(`plans.${plan}.description`)}</p>
      <ul className="my-5 space-y-2.5">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
            <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-300" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      <Link
        href={{ pathname: '/register', query: { plan } }}
        className={`${recommended ? 'app-action-primary' : 'app-action-secondary'} mt-auto flex min-h-11 items-center justify-center gap-2 text-center`}
      >
        {/* Each card names its own plan: with one shared label a visitor
            could not tell which one they were choosing. */}
        {t(`plans.${plan}.cta`)}
        <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
      </Link>
    </section>
  );
}
