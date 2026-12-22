import { describe, expect, it } from 'vitest';
import { checkKibble } from './kibble-check';
import type { KibbleCheckInput } from './kibble-check/types';

// Needs 534.2 kcal a day (see lib/ration/energy.test.ts).
const DOG: KibbleCheckInput = { species: 'dog', weightKg: 10, ageMonths: 48, neutered: true, activity: 'moderate', gramsPerDay: 150 };

describe('checkKibble', () => {
  it('compares the bowl with the need, at the density of the packet', () => {
    const result = checkKibble({ ...DOG, gramsPerDay: 202, kcalPer100g: 400 });
    // 534.2 kcal at 400 kcal per 100 g: 133.6 g.
    expect(result).toMatchObject({ receivedKcal: 808, receivedRange: null, recommendedGrams: 134, band: 'above' });
    expect(result.needKcal).toBeCloseTo(534.2, 1);
    expect(result.gapPercent).toBeCloseTo((202 / 134 - 1) * 100);
    // 68 g too many, for 30 days.
    expect(result.monthlyKg).toBe(2);
  });

  it('gives a range when the packet is unknown', () => {
    const { recommendedGrams, receivedKcal, receivedRange } = checkKibble(DOG);
    expect({ recommendedGrams, receivedKcal }).toEqual({ recommendedGrams: 148, receivedKcal: 540 });
    expect(receivedRange!.min).toBeCloseTo(540 * 0.92);
    expect(receivedRange!.max).toBeCloseTo(540 * 1.08);
  });

  it('changes verdict exactly where the figure on screen does', () => {
    const band = (gramsPerDay: number) => {
      const { gapPercent, band: verdict } = checkKibble({ ...DOG, gramsPerDay, kcalPer100g: 400 });
      return [Math.round(gapPercent), verdict];
    };
    expect(band(148)).toEqual([10, 'just']);
    expect(band(149)).toEqual([11, 'above']);
    expect(band(120)).toEqual([-10, 'just']);
    expect(band(119)).toEqual([-11, 'below']);
  });

  it('never asks to change a bowl that holds the suggested amount', () => {
    for (const weightKg of [0.5, 1, 4, 10, 40, 100]) {
      const { recommendedGrams } = checkKibble({ ...DOG, weightKg });
      expect(checkKibble({ ...DOG, weightKg, gramsPerDay: recommendedGrams })).toMatchObject({ gapPercent: 0, band: 'just', monthlyKg: 0 });
    }
  });

  it('ignores an adult weight left behind in a hidden field', () => {
    expect(checkKibble({ ...DOG, expectedAdultWeightKg: 3 })).toEqual(checkKibble(DOG));
  });

  it.each([{ gramsPerDay: 0 }, { gramsPerDay: 2001 }, { gramsPerDay: 1.5 }, { kcalPer100g: 249 }, { kcalPer100g: 501 }, { kcalPer100g: Number.NaN }])('refuses %o', (change) => {
    expect(() => checkKibble({ ...DOG, ...change })).toThrow(RangeError);
  });
});
