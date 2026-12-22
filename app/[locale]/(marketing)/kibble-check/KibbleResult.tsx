'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Scale } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { formatKibbleGap, formatKibbleNumber, hasExtremeKibbleGap } from '@/lib/kibble-check/presentation';
import { KIBBLE_JUST_THRESHOLD, type KibbleCheckInput, type KibbleCheckResult } from '@/lib/kibble-check/types';
import { ADULT_AGE_MONTHS } from '@/lib/ration/fediaf';
import { cardClass, KibbleHelp, primaryClass } from './fields';

const bandClass = {
  above: 'text-orange-700 dark:text-orange-300',
  just: 'text-green-700 dark:text-green-400',
  below: 'text-amber-700 dark:text-amber-300',
};

function GapScale({ gap }: { gap: number }) {
  const t = useTranslations('kibbleCheck');
  // The middle third is the "just right" band; the outer thirds end at ±100 %.
  const magnitude = Math.abs(gap);
  const offset = magnitude <= KIBBLE_JUST_THRESHOLD
    ? magnitude / KIBBLE_JUST_THRESHOLD / 6
    : 1 / 6 + Math.min(1, (magnitude - KIBBLE_JUST_THRESHOLD) / (100 - KIBBLE_JUST_THRESHOLD)) / 3;
  const position = (0.5 + Math.sign(gap) * offset) * 100;
  return (
    <div className="mt-7" aria-hidden="true">
      <div className="relative">
        <div className="grid grid-cols-3 gap-1.5">
          {['bg-amber-300 dark:bg-amber-400', 'bg-green-500', 'bg-orange-400'].map((color) => (
            <div key={color} className="flex gap-1.5">
              {[0, 1, 2].map((index) => <span key={index} className={`h-4 min-w-0 flex-1 rounded-full ${color}`} />)}
            </div>
          ))}
        </div>
        <span
          className="absolute -top-1 h-6 w-2 -translate-x-1/2 rounded-full bg-slate-950 ring-2 ring-orange-50 dark:bg-white dark:ring-slate-950"
          style={{ left: `clamp(4px, ${position}%, calc(100% - 4px))` }}
        />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">
        <span>{t('scale.below')}</span>
        <span className="text-center">{t('scale.just')}</span>
        <span className="text-right">{t('scale.above')}</span>
      </div>
    </div>
  );
}

export function KibbleResult({ input, result }: { input: KibbleCheckInput; result: KibbleCheckResult }) {
  const t = useTranslations('kibbleCheck');
  const tHome = useTranslations('home');
  const locale = useLocale();
  const format = (value: number, digits = 0) => formatKibbleNumber(value, locale, digits);

  const gapText = formatKibbleGap(result.gapPercent, locale);
  // On a tiny pet the right bowl can be 11% off (see checkKibble): the mark stays in the green.
  const shownGap = Math.round(result.gapPercent);
  const scaleGap = result.band === 'just' ? Math.sign(shownGap) * Math.min(Math.abs(shownGap), KIBBLE_JUST_THRESHOLD) : shownGap;
  const received = result.range
    ? `${format(result.range.min.receivedKcal)} – ${format(result.range.max.receivedKcal)}`
    : format(result.receivedKcal);

  return (
    <>
      {hasExtremeKibbleGap(result.gapPercent) && (
        <p className="mb-3 text-sm font-semibold leading-5 text-amber-800 dark:text-amber-200">{t('extremeWarning')}</p>
      )}
      <div className="flex flex-wrap items-center gap-3 pt-2 min-[375px]:gap-4">
        <span className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[22px] bg-orange-100 text-orange-700 dark:bg-slate-800 dark:text-orange-300 min-[375px]:h-[76px] min-[375px]:w-[76px]">
          <Scale aria-hidden="true" className="h-8 w-8" strokeWidth={1.5} />
        </span>
        <div className="min-w-0 flex-1 basis-40">
          <h2 className="flex flex-wrap items-baseline gap-x-2 font-display font-semibold leading-none tracking-[-0.05em] text-slate-950 dark:text-white">
            {result.estimated && <span className="text-[28px] tracking-tight text-slate-600 dark:text-slate-300">≈</span>}
            <span className={`whitespace-nowrap tabular-nums ${gapText.length > 7 ? 'text-[36px] min-[375px]:text-[44px]' : 'text-[48px] min-[375px]:text-[58px]'}`}>{gapText}</span>
          </h2>
          <p className={`mt-2 text-base font-extrabold leading-5 ${bandClass[result.band]}`}>{t(result.band)}</p>
          {input.ageMonths < ADULT_AGE_MONTHS && (
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t(input.species === 'dog' ? 'puppy' : 'kitten')}</p>
          )}
        </div>
      </div>

      <GapScale gap={scaleGap} />

      <div className={`${cardClass} mt-5`}>
        <KibbleHelp label={<h3 className="text-[13px] font-bold leading-5 text-orange-700 dark:text-orange-300">{t(result.band === 'just' ? 'balanced' : 'referenceLabel')}</h3>}>
          {t('received', { received, need: format(result.needKcal) })}{' '}
          {result.estimated && <>{t('estimatedRange')}{' '}</>}
          {t('recommended', { grams: format(result.recommendedGrams) })}
        </KibbleHelp>
        {result.band === 'just' ? (
          <p className="mt-1 font-display text-[25px] font-semibold leading-tight tracking-tight text-slate-950 dark:text-white">{t('balancedMessage')}</p>
        ) : (
          <>
            <p className="mt-1 font-display font-semibold leading-tight tracking-[-0.03em] text-slate-950 dark:text-white">
              {t.rich('dailyAmount', {
                grams: format(result.recommendedGrams),
                amount: (chunks) => <span className="text-[36px] tabular-nums min-[375px]:text-[42px]">{chunks}</span>,
                unit: (chunks) => <span className="text-lg tracking-tight">{chunks}</span>,
              })}
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t('insteadOf', { grams: format(input.gramsPerDay) })}</p>
            <p className="mt-4 text-[13px] leading-5 text-slate-600 dark:text-slate-300">
              {t(result.band === 'below' ? 'monthlyBelow' : 'monthlyAbove', { kg: format(Math.abs(result.monthlyKg), Number.isInteger(result.monthlyKg) ? 0 : 1) })}
            </p>
          </>
        )}
        <Link href="/pricing" className={`${primaryClass} mt-5`}>{tHome('hero.cta2')}</Link>
      </div>
    </>
  );
}
