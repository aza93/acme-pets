import { describe, expect, it } from 'vitest';
import { formatPriceCents, formatPriceCentsCurrency, parseDecimalInput } from './formatters';
import { monthsFreeOnYearly, perDayCents, PRICING } from './pricing';

describe('prices', () => {
  it('are whole cents, and the yearly plan is the cheaper one per day', () => {
    for (const plan of ['essential', 'premium'] as const) {
      const { monthly, yearly } = PRICING[plan];
      expect([monthly, yearly].every(Number.isInteger)).toBe(true);
      expect(perDayCents(plan, 'yearly')).toBeLessThan(perDayCents(plan, 'monthly'));
    }
    expect([perDayCents('premium', 'monthly'), perDayCents('premium', 'yearly')]).toEqual([23, 16]);
  });

  it('never announce more free months than there are', () => {
    // 12 x 6.90 - 59 = 23.80, or 3.4 months.
    expect(monthsFreeOnYearly(PRICING.premium)).toBe(3);
    // 4.6 months are not 5, and a dearer year is not a gift.
    expect(monthsFreeOnYearly({ monthly: 690, yearly: 5135 })).toBe(4);
    expect(monthsFreeOnYearly({ monthly: 500, yearly: 6500 })).toBe(0);
  });

  it('are written the way each language does, without decimals when they are round', () => {
    expect(formatPriceCents(690, 'fr')).toBe('6,90');
    expect(formatPriceCents(5900, 'it')).toBe('59');
    expect(formatPriceCentsCurrency(690, 'en')).toBe('€6.90');
    expect(formatPriceCentsCurrency(5900, 'fr')).toBe('59\u00a0€');
  });
});

describe('parseDecimalInput', () => {
  it('takes a comma or a dot, and nothing that is not a number', () => {
    expect(['12,5', ' 12.5 ', '0', '', '  ', 'abc', '1,2,3', 'Infinity'].map(parseDecimalInput)).toEqual([12.5, 12.5, 0, null, null, null, null, null]);
  });
});
