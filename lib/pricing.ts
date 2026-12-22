import type { PlanType } from '@/lib/generated/prisma/enums';

// Integer cents, never floats. In the product an admin sets these amounts and
// every page, e-mail and Stripe price reads them; here they are constants.
export const PRICING = {
  essential: { monthly: 390, yearly: 3500 },
  premium: { monthly: 690, yearly: 5900 },
} as const satisfies Record<PlanType, { monthly: number; yearly: number }>;

export const TRIAL_DAYS = 7;

export const BILLING_INTERVALS = ['monthly', 'yearly'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** Recipes per week: what the Premium pages announce. */
export const WEEK_RECIPES = { max: 2, byDefault: 2 } as const;

/**
 * The per-day price OF THE PLAN ON SCREEN: a month spread over 30 days, a year
 * over 365. One function, so that no screen says 23 cents while the customer is
 * buying the yearly plan at 16.
 */
export function perDayCents(plan: PlanType, interval: BillingInterval): number {
  const { monthly, yearly } = PRICING[plan];
  return interval === 'yearly' ? Math.round(yearly / 365) : Math.round(monthly / 30);
}

/**
 * How many monthly payments the yearly plan saves; 0 hides the badge. Floored,
 * never rounded: a customer can redo this promise on paper, and rounding 4.56
 * up to 5 overstates the discount.
 */
export function monthsFreeOnYearly({ monthly, yearly }: { monthly: number; yearly: number }): number {
  return Math.max(0, Math.floor((monthly * 12 - yearly) / monthly));
}
