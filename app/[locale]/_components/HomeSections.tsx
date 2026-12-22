import { getLocale, getTranslations } from 'next-intl/server';
import OwnerFeedingScene from '@/components/illustrations/OwnerFeedingScene';
import { FaqList } from '@/components/marketing/FaqList';
import { Link } from '@/i18n/navigation';
import { formatPriceCentsCurrency } from '@/lib/formatters';
import { PRICING, TRIAL_DAYS, WEEK_RECIPES } from '@/lib/pricing';
import {
  ArrowRight,
  Check,
  X,
} from 'lucide-react';

// Marketing sections below the hero. Server component: static content only.
export default async function HomeSections({ faq }: { faq: { question: string; answer: string }[] }) {
  const t = await getTranslations('home');
  const locale = await getLocale();

  const recipeValues = { recipesMax: WEEK_RECIPES.max, recipesDefault: WEEK_RECIPES.byDefault };
  const steps = [
    { title: t('how.step1Title'), text: t('how.step1Text') },
    { title: t('how.step2Title'), text: t('how.step2Text') },
    { title: t('how.step3Title'), text: t('how.step3Text', recipeValues) },
  ];
  const ownPoints = (t.raw('recipeCompare.ownPoints') as string[]).map((_, i) => t(`recipeCompare.ownPoints.${i}`, recipeValues));
  const onlinePoints = t.raw('recipeCompare.onlinePoints') as string[];

  // Two offers, a few words each: the pricing page owns the full cards, so
  // repeating them here only made the visitor read the same list twice.
  const plans = [
    { id: 'essential', name: t('features.essential'), points: t.raw('features.essentialPoints') as string[] },
    { id: 'premium', name: t('features.premium'), points: t.raw('features.premiumPoints') as string[] },
  ];

  return (
    <>
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <h2 className="font-display text-center text-3xl font-bold text-slate-950 dark:text-white">
          {t('how.title')}
        </h2>
        <p className="mt-3 text-center text-slate-600 dark:text-slate-300">{t('how.subtitle')}</p>
        <ol className="mt-10 grid gap-6 sm:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="rounded-3xl border border-slate-200/80 bg-white/70 p-6 dark:border-white/10 dark:bg-white/[0.03]">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-600 text-sm font-bold text-white">
                {index + 1}
              </span>
              <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        {/* Longer than the other section titles because it carries both
            prices: one step down on the narrow screen, same size from sm. */}
        <h2 className="font-display text-center text-2xl font-bold text-balance text-slate-950 sm:text-3xl dark:text-white">
          {t('features.title', {
            essentialMonthly: formatPriceCentsCurrency(PRICING.essential.monthly, locale),
            monthly: formatPriceCentsCurrency(PRICING.premium.monthly, locale),
          })}
        </h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {plans.map((plan) => (
            <div key={plan.id} className={`rounded-3xl bg-white/70 p-6 dark:bg-white/[0.03] ${plan.id === 'premium' ? 'border-2 border-orange-500/60' : 'border border-slate-200/80 dark:border-white/10'}`}>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{plan.name}</h3>
              <ul className="mt-4 space-y-2.5">
                {plan.points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-sm leading-6 text-slate-700 dark:text-slate-200">
                    <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-300" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-8 flex justify-center">
          <Link
            href="/pricing"
            prefetch={false}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-400 dark:border-white/15 dark:text-slate-200"
          >
            {t('features.cta')}
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Neutralizes the core objection: "why pay, free recipes exist online".
          Answer-first (H2 question + direct subtitle), no health promise. */}
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <h2 className="font-display text-center text-3xl font-bold text-slate-950 dark:text-white">
          {t('recipeCompare.title')}
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-slate-600 dark:text-slate-300">
          {t('recipeCompare.subtitle')}
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <div className="rounded-3xl border border-slate-200/80 bg-white/70 p-6 dark:border-white/10 dark:bg-white/[0.03]">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{t('recipeCompare.onlineTitle')}</h3>
            <ul className="mt-4 space-y-3">
              {onlinePoints.map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  <X aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl border-2 border-orange-500/60 bg-white/80 p-6 dark:bg-white/[0.05]">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{t('recipeCompare.ownTitle')}</h3>
            <ul className="mt-4 space-y-3">
              {ownPoints.map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm leading-6 text-slate-700 dark:text-slate-200">
                  <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <h2 className="font-display text-center text-3xl font-bold text-slate-950 dark:text-white">
          {t('securityFaq.title')}
        </h2>
        <FaqList items={faq} />
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-24 text-center sm:px-6 lg:px-8">
        <OwnerFeedingScene className="mx-auto mb-8 h-auto w-full max-w-md" label={t('feedingSceneAlt')} />
        <h2 className="font-display text-3xl font-bold text-slate-950 dark:text-white">
          {t('finalCta.title', { days: TRIAL_DAYS })}
        </h2>
        <Link
          href="/register"
          prefetch={false}
          className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-orange-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-orange-500"
        >
          {t('finalCta.cta')}
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </section>
    </>
  );
}
