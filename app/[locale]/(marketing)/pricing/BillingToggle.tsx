'use client';

import { useTranslations } from 'next-intl';
import { monthsFreeOnYearly, PRICING, type BillingInterval } from '@/lib/pricing';

export function BillingToggle({ value, onChange }: { value: BillingInterval; onChange: (interval: BillingInterval) => void }) {
  const t = useTranslations('pricing.billing');
  const yearly = value === 'yearly';
  // Both plans save the same number of months; the badge follows the prices.
  const monthsFree = Math.min(monthsFreeOnYearly(PRICING.essential), monthsFreeOnYearly(PRICING.premium));
  const labelClass = (active: boolean) =>
    `text-sm font-semibold transition-colors ${active ? 'text-slate-950 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`;

  return (
    <div className="billing-toggle">
      <span className={labelClass(!yearly)}>{t('monthly')}</span>
      <button
        type="button"
        role="switch"
        aria-checked={yearly}
        aria-labelledby="billing-yearly"
        onClick={() => onChange(yearly ? 'monthly' : 'yearly')}
        className="billing-switch"
      >
        <span className="billing-switch-thumb" />
      </button>
      <span id="billing-yearly" className={labelClass(yearly)}>{t('yearly')}</span>
      {/* Kept in the page when hidden, so that the switch does not move. */}
      <span className="billing-discount-badge" data-visible={yearly && monthsFree > 0} aria-hidden={!yearly || monthsFree === 0}>
        {t('discount', { months: monthsFree })}
      </span>
    </div>
  );
}
